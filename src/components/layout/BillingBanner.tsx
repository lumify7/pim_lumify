'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { daysLeft, type BillingOverview } from '@/lib/billing';

/**
 * Aviso de facturación bajo la cabecera:
 * · solo lectura (prueba terminada o suscripción no activa),
 * · pago pendiente,
 * · últimos 7 días de prueba.
 */
export function BillingBanner() {
  const supabase = useMemo(() => createClient(), []);
  const pathname = usePathname();
  const [b, setB] = useState<BillingOverview | null>(null);

  useEffect(() => {
    supabase.rpc('billing_overview').then(({ data }) => setB((data ?? null) as unknown as BillingOverview | null));
  }, [supabase, pathname]);

  if (!b) return null;
  const trial = b.status === 'trialing' && !b.has_stripe_subscription ? daysLeft(b.trial_ends_at) : null;

  let tone: 'danger' | 'warning' | 'info' | null = null;
  let text: React.ReactNode = null;
  if (b.read_only) {
    tone = 'danger';
    text = <><strong>Cuenta en solo lectura.</strong> {b.status === 'trialing' ? 'Tu periodo de prueba ha terminado.' : 'Tu suscripción no está activa.'} Puedes consultar y exportar tus datos, pero no editarlos.</>;
  } else if (b.status === 'past_due') {
    tone = 'warning';
    text = <><strong>No hemos podido cobrar tu suscripción.</strong> Actualiza el método de pago para no perder el acceso de edición.</>;
  } else if (trial != null && trial <= 7) {
    tone = 'info';
    text = trial === 0 ? <><strong>Tu prueba termina hoy.</strong> Elige un plan para seguir editando tu catálogo.</>
      : <>Te quedan <strong>{trial} día{trial === 1 ? '' : 's'}</strong> de prueba gratuita.</>;
  }
  if (!tone) return null;

  const colors = {
    danger: { bg: 'var(--danger-soft)', border: 'rgba(239,68,68,0.35)', fg: 'var(--danger)' },
    warning: { bg: 'var(--warning-soft)', border: 'rgba(245,158,11,0.35)', fg: 'var(--warning)' },
    info: { bg: 'var(--accent-soft)', border: 'var(--border-active)', fg: 'var(--text-primary)' },
  }[tone];

  return (
    <div role="status" style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '8px 18px', fontSize: 13, flexWrap: 'wrap',
      background: colors.bg, borderBottom: `1px solid ${colors.border}`, color: colors.fg,
    }}>
      <span>{tone === 'danger' ? '🔒' : tone === 'warning' ? '⚠' : '⏳'}</span>
      <span style={{ flex: 1, minWidth: 200 }}>{text}</span>
      {b.can_manage
        ? <Link href="/configuracion#facturacion" className="btn-primary" style={{ fontSize: 12, padding: '5px 12px', textDecoration: 'none' }}>
            {b.status === 'past_due' ? 'Actualizar pago' : 'Elegir plan'}
          </Link>
        : <span style={{ fontSize: 12, opacity: 0.8 }}>Avisa a quien gestiona la cuenta.</span>}
    </div>
  );
}
