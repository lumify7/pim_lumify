'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { openBilling } from '@/lib/billing';
import { PlanPicker, usePlansForSignup } from '@/components/auth/PlanPicker';

/** «Completa tu alta»: la cuenta existe pero falta la suscripción (tarjeta y datos fiscales en Stripe). */
export function CompleteSignup({ selectedPlan, canManage }: { selectedPlan: string | null; canManage: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const cancelled = useSearchParams().get('pago') === 'cancelado';
  const { plans, trialDays } = usePlansForSignup();
  const [planCode, setPlanCode] = useState(selectedPlan ?? '');
  const plan = plans.some((p) => p.code === planCode) ? planCode : plans[0]?.code ?? '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    const r = await openBilling(supabase, { action: 'checkout', plan_code: plan });
    if (r.url) return window.location.assign(r.url);
    setBusy(false);
    setError(r.error ?? 'No se ha podido abrir la página de pago. Inténtalo de nuevo.');
  }

  if (!canManage) {
    return (
      <div className="login-hint">
        <div className="hint-dot" />
        <div>La cuenta de tu empresa todavía no está activada. Pide a la persona que la creó que complete los datos de facturación.</div>
      </div>
    );
  }

  return (
    <div>
      {cancelled && (
        <div className="login-hint" style={{ marginBottom: 14 }}>
          <div className="hint-dot" />
          <div>No se ha completado el pago y no se ha cobrado nada. Puedes intentarlo de nuevo cuando quieras.</div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
        <span>1. Tu cuenta ✓</span><span>→</span><span style={{ color: 'var(--accent)', fontWeight: 600 }}>2. Facturación y pago seguro</span>
      </div>
      <PlanPicker plans={plans} trialDays={trialDays} value={plan} onChange={setPlanCode} />
      <button className="btn-login" type="button" disabled={busy || !plan} onClick={go}>
        {busy ? 'Abriendo Stripe…' : 'Continuar · Datos de facturación →'}
      </button>
      {error && <div className="login-error" role="alert">{error}</div>}
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, textAlign: 'center', lineHeight: 1.5 }}>
        Introduces la razón social, el CIF, la dirección de facturación y la tarjeta en la página segura de Stripe.
      </div>
      <form action="/auth/signout" method="post" className="login-links">
        <button type="submit" style={{ background: 'none', border: 0, color: 'var(--text-muted)', cursor: 'pointer', font: 'inherit' }}>Cerrar sesión</button>
      </form>
    </div>
  );
}
