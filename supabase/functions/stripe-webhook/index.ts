// Edge Function «stripe-webhook»: recibe los avisos de Stripe y actualiza la
// suscripción y las facturas de cada empresa. Se despliega sin verificación de JWT:
// la autenticidad la garantiza la firma de Stripe (STRIPE_WEBHOOK_SECRET).
//
// Eventos: checkout.session.completed, customer.subscription.created|updated|deleted,
//          invoice.finalized|paid|payment_failed|voided|marked_uncollectible|updated
import Stripe from 'npm:stripe@17.7.0';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

let stripe: Stripe;
const crypto = Stripe.createSubtleCryptoProvider();
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const ts = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);
const id = (x: unknown) => (typeof x === 'string' ? x : (x as { id?: string } | null)?.id ?? null);

async function applySubscription(sub: Stripe.Subscription, org?: string | null) {
  const item = sub.items.data[0] as Stripe.SubscriptionItem & { current_period_start?: number; current_period_end?: number };
  const s = sub as Stripe.Subscription & { current_period_start?: number; current_period_end?: number };
  const { error } = await admin.rpc('stripe_apply_subscription', {
    p_org: org ?? sub.metadata?.organization_id ?? null,
    p_customer: id(sub.customer),
    p_subscription: sub.id,
    p_price: item?.price?.id ?? null,
    p_status: sub.status,
    p_period_start: ts(s.current_period_start ?? item?.current_period_start),
    p_period_end: ts(s.current_period_end ?? item?.current_period_end),
    p_cancel_at_period_end: sub.cancel_at_period_end || Boolean(sub.cancel_at),
    p_trial_end: ts(sub.trial_end),
  });
  if (error) throw new Error(error.message);
}

async function upsertInvoice(inv: Stripe.Invoice) {
  const i = inv as Stripe.Invoice & { subscription?: unknown; parent?: { subscription_details?: { subscription?: unknown } } };
  const { error } = await admin.rpc('stripe_upsert_invoice', {
    p_customer: id(i.customer),
    p_subscription: id(i.subscription) ?? id(i.parent?.subscription_details?.subscription),
    p_invoice: i.id,
    p_number: i.number,
    p_amount: i.total,
    p_currency: i.currency,
    p_status: i.status,
    p_issued: ts(i.status_transitions?.finalized_at ?? i.created),
    p_due: ts(i.due_date),
    p_paid: ts(i.status_transitions?.paid_at),
    p_hosted: i.hosted_invoice_url ?? null,
    p_pdf: i.invoice_pdf ?? null,
  });
  if (error) throw new Error(error.message);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  const apiKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!secret || !apiKey) return new Response('Faltan STRIPE_SECRET_KEY o STRIPE_WEBHOOK_SECRET', { status: 500 });
  stripe ??= new Stripe(apiKey, { httpClient: Stripe.createFetchHttpClient() });

  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, req.headers.get('stripe-signature') ?? '', secret, undefined, crypto);
  } catch {
    return new Response('Firma no válida', { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === 'subscription' && session.subscription) {
          const sub = await stripe.subscriptions.retrieve(id(session.subscription)!);
          await applySubscription(sub, session.client_reference_id ?? session.metadata?.organization_id);
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await applySubscription(event.data.object as Stripe.Subscription);
        break;
      case 'invoice.finalized':
      case 'invoice.paid':
      case 'invoice.payment_failed':
      case 'invoice.voided':
      case 'invoice.marked_uncollectible':
      case 'invoice.updated':
        await upsertInvoice(event.data.object as Stripe.Invoice);
        break;
      default:
        break;
    }
  } catch (e) {
    console.error(event.type, e);
    // 500 → Stripe reintenta el envío más tarde
    return new Response('Error procesando el evento', { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
});
