// Edge Function «billing»: pago de planes con Stripe Checkout y portal del cliente.
// Quien llama necesita permiso de escritura en Configuración (billing_context lo comprueba).
//
// POST { action: 'checkout', plan_code, return_origin }  → { url }  (página de pago de Stripe)
//      En el alta incluye la prueba gratuita: se piden tarjeta y datos fiscales y se cobra al terminar.
// POST { action: 'portal', return_origin }               → { url }  (portal: tarjeta, plan, facturas)
// POST { action: 'cancel', return_origin }               → { url }  (portal, directamente en «cancelar suscripción»)
//
// Secretos: STRIPE_SECRET_KEY. Opcional: SITE_URL (origen permitido además de los conocidos).
import Stripe from 'npm:stripe@17.7.0';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const ALLOWED_ORIGINS = ['https://pim.lumify.es', 'https://pim-lumify.vercel.app', 'http://localhost:3000'];

function returnOrigin(o: unknown) {
  try {
    const origin = new URL(String(o)).origin;
    const extra = Deno.env.get('SITE_URL');
    return ALLOWED_ORIGINS.includes(origin) || (extra && new URL(extra).origin === origin) ? origin : ALLOWED_ORIGINS[0];
  } catch {
    return ALLOWED_ORIGINS[0];
  }
}

type Context = {
  organization_id: string; organization_name: string; email: string | null; customer_id: string | null;
  subscription_id: string | null; has_active_subscription: boolean; trial_days: number; prices: Record<string, string>;
};

/** IVA general (21 %, se suma al precio). Se crea una vez en la cuenta de Stripe y se reutiliza. */
async function vatRate(stripe: Stripe) {
  const list = await stripe.taxRates.list({ active: true, limit: 100 });
  const found = list.data.find((t) => t.metadata?.lumify === 'iva21' && t.percentage === 21 && !t.inclusive);
  if (found) return found.id;
  const created = await stripe.taxRates.create({
    display_name: 'IVA', description: 'IVA general España 21%', percentage: 21, inclusive: false,
    country: 'ES', jurisdiction: 'ES', tax_type: 'vat', metadata: { lumify: 'iva21' },
  });
  return created.id;
}

/** Configuración del portal del cliente (cambiar tarjeta y plan, ver facturas, cancelar a final de periodo). */
async function portalConfiguration(stripe: Stripe, priceIds: string[]) {
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const found = list.data.find((c) => c.metadata?.lumify === 'pim');
  const products = new Map<string, string[]>();
  for (const id of priceIds) {
    const price = await stripe.prices.retrieve(id);
    const product = typeof price.product === 'string' ? price.product : price.product.id;
    products.set(product, [...(products.get(product) ?? []), id]);
  }
  const params: Stripe.BillingPortal.ConfigurationCreateParams = {
    business_profile: { headline: 'Lumify PIM · Gestiona tu suscripción' },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address', 'tax_id'] },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: {
        enabled: products.size > 0, default_allowed_updates: ['price'], proration_behavior: 'create_prorations',
        products: [...products].map(([product, prices]) => ({ product, prices })),
      },
    },
    metadata: { lumify: 'pim' },
  };
  if (found) {
    const { metadata: _m, ...update } = params;
    return (await stripe.billingPortal.configurations.update(found.id, update)).id;
  }
  return (await stripe.billingPortal.configurations.create(params)).id;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const secret = Deno.env.get('STRIPE_SECRET_KEY');
  if (!secret) return json({ error: 'Los pagos todavía no están configurados (falta la clave de Stripe).' }, 503);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Petición no válida' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const stripe = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });
  const origin = returnOrigin(body.return_origin);

  const { data, error } = await asUser.rpc('billing_context');
  if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 400);
  const ctx = data as Context;

  try {
    // Cliente de Stripe de la empresa (se crea la primera vez)
    let customer = ctx.customer_id;
    if (!customer) {
      const created = await stripe.customers.create({
        email: ctx.email ?? undefined, name: ctx.organization_name, preferred_locales: ['es'],
        metadata: { organization_id: ctx.organization_id },
      });
      customer = created.id;
      const { error: saveError } = await admin.rpc('stripe_set_customer', { p_org: ctx.organization_id, p_customer: customer });
      if (saveError) throw new Error(saveError.message);
    }

    const portal = async (cancel = false) => {
      const configuration = await portalConfiguration(stripe, Object.values(ctx.prices));
      const session = await stripe.billingPortal.sessions.create({
        customer: customer!, configuration, locale: 'es', return_url: `${origin}/configuracion?facturacion=portal`,
        ...(cancel && ctx.subscription_id
          ? { flow_data: { type: 'subscription_cancel' as const, subscription_cancel: { subscription: ctx.subscription_id } } }
          : {}),
      });
      return json({ url: session.url });
    };

    if (body.action === 'portal') return await portal();
    if (body.action === 'cancel') return await portal(true);

    if (body.action === 'checkout') {
      // Con una suscripción en marcha, el cambio de plan se hace en el portal
      if (ctx.has_active_subscription) return await portal();
      const price = ctx.prices[String(body.plan_code ?? '')];
      if (!price) return json({ error: 'Ese plan no se puede contratar online.' }, 400);
      const taxRate = await vatRate(stripe);
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer,
        client_reference_id: ctx.organization_id,
        line_items: [{ price, quantity: 1, tax_rates: [taxRate] }],
        subscription_data: {
          metadata: { organization_id: ctx.organization_id },
          // Alta: prueba gratuita con tarjeta; si no hay método de pago al terminar, se cancela
          ...(ctx.trial_days > 0
            ? { trial_period_days: ctx.trial_days, trial_settings: { end_behavior: { missing_payment_method: 'cancel' as const } } }
            : {}),
        },
        payment_method_collection: 'always',
        metadata: { organization_id: ctx.organization_id },
        billing_address_collection: 'required',
        tax_id_collection: { enabled: true },
        customer_update: { address: 'auto', name: 'auto' },
        allow_promotion_codes: true,
        locale: 'es',
        success_url: ctx.trial_days > 0 ? `${origin}/dashboard?alta=ok` : `${origin}/configuracion?facturacion=ok`,
        cancel_url: ctx.trial_days > 0 ? `${origin}/alta?pago=cancelado` : `${origin}/configuracion?facturacion=cancelado`,
        custom_text: ctx.trial_days > 0
          ? { submit: { message: `Hoy no se cobra nada. La prueba gratuita dura ${ctx.trial_days} días y puedes cancelar cuando quieras desde Configuración → Facturación.` } }
          : undefined,
      });
      return json({ url: session.url });
    }

    return json({ error: 'Acción no válida' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: `Stripe: ${(e as Error).message}` }, 502);
  }
});
