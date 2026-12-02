'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { formatPrice, groupNumber } from '@/lib/publicSite';

export type PickerPlan = {
  code: string; name: string; price_cents: number; currency: string; interval: string; trial_days: number; is_default: boolean;
  max_users: number | null; max_products: number | null; max_assets: number | null; max_storage_mb: number | null; contact_sales: boolean;
};

/** Planes que se pueden contratar online y días de prueba del alta. */
export function usePlansForSignup() {
  const supabase = useMemo(() => createClient(), []);
  const [plans, setPlans] = useState<PickerPlan[]>([]);
  const [trialDays, setTrialDays] = useState(0);
  useEffect(() => {
    supabase.rpc('public_plans').then(({ data }) => {
      const all = (data ?? []) as PickerPlan[];
      setPlans(all.filter((p) => p.price_cents > 0 && !p.contact_sales));
      setTrialDays(all.find((p) => p.is_default)?.trial_days ?? 0);
    });
  }, [supabase]);
  return { plans, trialDays };
}

/** Selector de plan del alta (mensual / anual) con el resumen de lo que se cobrará. */
export function PlanPicker({ plans, trialDays, value, onChange }: {
  plans: PickerPlan[]; trialDays: number; value: string; onChange: (code: string) => void;
}) {
  const monthly = plans.find((p) => p.interval === 'month');
  const selected = plans.find((p) => p.code === value) ?? plans[0];
  if (!plans.length) return <div className="form-group" style={{ fontSize: 13, color: 'var(--text-muted)' }}>Cargando planes…</div>;

  return (
    <div className="form-group">
      <span className="form-label">Plan {selected?.name}</span>
      <div role="radiogroup" aria-label="Periodicidad del plan" style={{ display: 'grid', gridTemplateColumns: `repeat(${plans.length}, 1fr)`, gap: 8 }}>
        {plans.map((p) => {
          const active = p.code === selected?.code;
          const saving = p.interval === 'year' && monthly ? monthly.price_cents * 12 - p.price_cents : 0;
          return (
            <button key={p.code} type="button" role="radio" aria-checked={active} onClick={() => onChange(p.code)}
              style={{
                textAlign: 'left', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', font: 'inherit',
                background: active ? 'var(--accent-soft)' : 'var(--bg-input)', color: 'var(--text-primary)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
              }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{p.interval === 'year' ? 'Anual' : 'Mensual'}</div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{formatPrice(p.price_cents, p.currency)}<span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-secondary)' }}>/{p.interval === 'year' ? 'año' : 'mes'}</span></div>
              <div style={{ fontSize: 11, color: saving ? 'var(--success)' : 'var(--text-muted)' }}>{saving ? `Ahorras ${formatPrice(saving, p.currency)}` : '+ IVA'}</div>
            </button>
          );
        })}
      </div>
      {selected && (
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
          {[selected.max_users && `${selected.max_users} usuarios`, selected.max_products && `${groupNumber(selected.max_products)} productos`,
            selected.max_assets && `${groupNumber(selected.max_assets)} assets`, selected.max_storage_mb && `${Math.round(selected.max_storage_mb / 1024)} GB`]
            .filter(Boolean).join(' · ')}
          <br />
          {trialDays > 0
            ? <><strong style={{ color: 'var(--text-primary)' }}>{trialDays} días gratis.</strong> Hoy no se cobra nada; después, {formatPrice(selected.price_cents, selected.currency)} + IVA {selected.interval === 'year' ? 'al año' : 'al mes'}. Cancela cuando quieras.</>
            : <>{formatPrice(selected.price_cents, selected.currency)} + IVA {selected.interval === 'year' ? 'al año' : 'al mes'}. Cancela cuando quieras.</>}
        </div>
      )}
    </div>
  );
}
