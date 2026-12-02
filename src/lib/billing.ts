/** Tipos y utilidades de facturación (Configuración → Facturación y avisos). */
import type { createClient } from '@/lib/supabase/client';

export type BillingOverview = {
  plan: {
    code: string; name: string; price_cents: number; currency: string; interval: 'month' | 'year';
    max_users: number | null; max_products: number | null; max_assets: number | null; max_storage_mb: number | null; is_paid: boolean;
  } | null;
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  has_customer: boolean;
  has_stripe_subscription: boolean;
  read_only: boolean;
  can_manage: boolean;
  usage: { users: number; pending_invitations: number; products: number; assets: number; storage_bytes: number };
  invoices: {
    id: string; number: string | null; amount_cents: number; currency: string; status: string;
    issued_at: string | null; paid_at: string | null; hosted_invoice_url: string | null; pdf_url: string | null;
  }[];
};

export const BILLING_STATUS: Record<string, { label: string; tag: string }> = {
  trialing: { label: 'Periodo de prueba', tag: 'tag-blue' },
  active: { label: 'Activa', tag: 'tag-green' },
  past_due: { label: 'Pago pendiente', tag: 'tag-amber' },
  canceled: { label: 'Cancelada', tag: 'tag-gray' },
  unpaid: { label: 'Impagada', tag: 'tag-red' },
};

export const BILLING_INVOICE_STATUS: Record<string, { label: string; tag: string }> = {
  open: { label: 'Pendiente', tag: 'tag-amber' },
  paid: { label: 'Pagada', tag: 'tag-green' },
  void: { label: 'Anulada', tag: 'tag-gray' },
  uncollectible: { label: 'Incobrable', tag: 'tag-red' },
};

/** Días que quedan hasta una fecha (0 si ya pasó). */
export function daysLeft(iso: string | null) {
  if (!iso) return null;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

/** Llama a la Edge Function «billing» y devuelve la URL de Stripe a la que ir. */
export async function openBilling(
  supabase: ReturnType<typeof createClient>,
  body: { action: 'checkout'; plan_code: string } | { action: 'portal' } | { action: 'cancel' },
): Promise<{ url?: string; error?: string }> {
  const { data, error } = await supabase.functions.invoke('billing', { body: { ...body, return_origin: window.location.origin } });
  if (error) {
    let msg = (error as Error).message;
    try {
      const b = await (error as { context?: Response }).context?.json();
      if (b?.error) msg = b.error;
    } catch { /* sin cuerpo */ }
    return { error: msg };
  }
  return { url: (data as { url?: string })?.url };
}
