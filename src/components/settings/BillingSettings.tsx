'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/hooks/useToast';
import { BILLING_INVOICE_STATUS, BILLING_STATUS, daysLeft, openBilling, type BillingOverview } from '@/lib/billing';
import { formatMoney } from '@/lib/admin';
import { formatBytes } from '@/lib/dam';
import { groupNumber as formatNumber } from '@/lib/publicSite';
import { cn } from '@/lib/utils';

type Plan = {
  code: string; name: string; description: string | null; price_cents: number; currency: string; interval: string;
  max_users: number | null; max_products: number | null; max_assets: number | null; max_storage_mb: number | null; contact_sales: boolean;
};

const BOOK_URL = 'https://www.lumify.es/book';
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const limitText = (n: number | null, unit: string) => (n == null ? `${unit} ilimitados` : `${formatNumber(n)} ${unit}`);
const storageText = (mb: number | null) => (mb == null ? 'Almacenamiento ilimitado' : mb >= 1024 ? `${String(Math.round((mb / 1024) * 10) / 10).replace('.', ',')} GB` : `${mb} MB`);

/** Barra de uso frente al límite del plan. */
function Usage({ label, used, limit, display, limitDisplay }: { label: string; used: number; limit: number | null; display?: string; limitDisplay?: string }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const color = pct >= 100 ? 'var(--danger)' : pct >= 80 ? 'var(--warning)' : 'var(--accent)';
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
        <span>{label}</span>
        <span style={{ color: 'var(--text-secondary)' }}>{display ?? formatNumber(used)}{limit != null ? ` de ${limitDisplay ?? formatNumber(limit)}` : ' · sin límite'}</span>
      </div>
      <div style={{ height: 6, borderRadius: 4, background: 'var(--bg-input)', overflow: 'hidden' }}>
        <div style={{ width: `${limit ? Math.max(pct, used ? 2 : 0) : 0}%`, height: '100%', background: color, transition: 'width .3s' }} />
      </div>
    </div>
  );
}

/** Configuración → Facturación: plan, uso, contratar/cambiar con Stripe y facturas. */
export function BillingSettings() {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<BillingOverview | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ov, pl] = await Promise.all([supabase.rpc('billing_overview'), supabase.rpc('public_plans')]);
    if (ov.error) return toast('No se ha podido cargar la facturación', ov.error.message, 'error');
    setData(ov.data as unknown as BillingOverview);
    setPlans(((pl.data ?? []) as Plan[]).filter((p) => p.price_cents > 0 || p.contact_sales));
    return ov.data as unknown as BillingOverview;
  }, [supabase, toast]);

  useEffect(() => {
    load();
    // Plan elegido al registrarse (mensual o anual)
    supabase.auth.getUser().then(({ data: u }) => {
      if (u.user?.user_metadata?.selected_plan === 'starter_anual') setPeriod('year');
    });
  }, [load, supabase]);

  // Vuelta desde Stripe: el webhook tarda unos segundos en confirmar el pago
  useEffect(() => {
    const r = params.get('facturacion');
    if (!r) return;
    if (r === 'ok') {
      toast('Pago completado', 'Estamos activando tu plan; puede tardar unos segundos.');
      let tries = 0;
      const t = setInterval(async () => {
        tries++;
        const d = await load();
        if ((d && d.has_stripe_subscription && d.status === 'active') || tries >= 10) clearInterval(t);
      }, 3000);
      return () => clearInterval(t);
    }
    if (r === 'cancelado') toast('Pago cancelado', 'No se ha realizado ningún cargo.');
    if (r === 'portal') load();
    router.replace('/configuracion#facturacion', { scroll: false });
  }, [params, load, router, toast]);

  async function go(body: { action: 'checkout'; plan_code: string } | { action: 'portal' } | { action: 'cancel' }, key: string) {
    setBusy(key);
    const r = await openBilling(supabase, body);
    if (r.error || !r.url) {
      setBusy(null);
      return toast('No se ha podido abrir Stripe', r.error ?? 'Inténtalo de nuevo.', 'error');
    }
    window.location.assign(r.url);
  }

  if (!data) return <div className="panel" id="facturacion"><div className="panel-title">Facturación</div><div className="activity-time">Cargando…</div></div>;

  const status = data.status ? BILLING_STATUS[data.status] : null;
  const trialDays = data.status === 'trialing' && !data.has_stripe_subscription ? daysLeft(data.trial_ends_at) : null;
  const onlinePlans = plans.filter((p) => !p.contact_sales);
  const intervals = Array.from(new Set(onlinePlans.map((p) => p.interval)));
  const visiblePlans = onlinePlans.filter((p) => p.interval === period);
  const customPlans = plans.filter((p) => p.contact_sales);
  const subscribed = data.has_stripe_subscription && data.status !== 'canceled';
  const lim = data.plan;

  return (
    <div className="panel" id="facturacion" style={{ gridColumn: '1 / -1' }}>
      <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        Facturación
        {status && <span className={cn('tag', status.tag)}>{status.label}</span>}
      </div>

      {data.read_only && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--danger-soft)', border: '1px solid rgba(239,68,68,0.3)', fontSize: 13, marginBottom: 14 }}>
          🔒 <strong>Tu cuenta está en modo solo lectura.</strong> {data.status === 'trialing' ? 'El periodo de prueba ha terminado.' : 'La suscripción no está activa.'} Puedes ver y exportar tus datos; para volver a editar, elige un plan.
        </div>
      )}
      {data.status === 'past_due' && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--warning-soft)', border: '1px solid rgba(245,158,11,0.3)', fontSize: 13, marginBottom: 14 }}>
          ⚠ No hemos podido cobrar el último pago. Actualiza tu tarjeta en «Gestionar suscripción» para evitar que la cuenta pase a solo lectura.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>
            {lim?.name ?? 'Sin plan'}
            {lim?.is_paid && <span style={{ fontSize: 14, color: 'var(--text-secondary)', fontWeight: 400 }}> · {formatMoney(lim.price_cents, lim.currency)}/{lim.interval === 'year' ? 'año' : 'mes'} + IVA</span>}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.6 }}>
            {trialDays != null && !data.read_only && <>Te quedan <strong>{trialDays} día{trialDays === 1 ? '' : 's'}</strong> de prueba (hasta el {fmtDate(data.trial_ends_at)}).</>}
            {subscribed && data.status === 'trialing' && !data.cancel_at_period_end && data.trial_ends_at && (
              <>Prueba gratuita hasta el <strong>{fmtDate(data.trial_ends_at)}</strong> ({daysLeft(data.trial_ends_at)} días). Ese día se hará el primer cobro{lim?.is_paid ? ` de ${formatMoney(Math.round(lim.price_cents * 1.21), lim.currency)} (IVA incluido)` : ''}.</>
            )}
            {subscribed && data.status !== 'trialing' && data.current_period_end && !data.cancel_at_period_end && (
              <>Próxima renovación: <strong>{fmtDate(data.current_period_end)}</strong>.</>
            )}
            {subscribed && data.cancel_at_period_end && (
              <>Suscripción cancelada: seguirá activa hasta el <strong>{fmtDate(data.status === 'trialing' ? data.trial_ends_at : data.current_period_end)}</strong> y después no se cobrará nada más.</>
            )}
          </div>
          {data.can_manage && subscribed && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              <button className="btn-secondary" disabled={busy !== null} onClick={() => go({ action: 'portal' }, 'portal')}>
                {busy === 'portal' ? 'Abriendo…' : '💳 Método de pago, datos fiscales y plan'}
              </button>
              {data.cancel_at_period_end ? (
                <button className="btn-secondary" disabled={busy !== null} onClick={() => go({ action: 'portal' }, 'renew')}>
                  {busy === 'renew' ? 'Abriendo…' : '↺ Reactivar la suscripción'}
                </button>
              ) : (
                <button className="btn-secondary" style={{ color: 'var(--danger)' }} disabled={busy !== null} onClick={() => go({ action: 'cancel' }, 'cancel')}>
                  {busy === 'cancel' ? 'Abriendo…' : 'Cancelar suscripción'}
                </button>
              )}
            </div>
          )}
          {data.can_manage && !subscribed && data.has_customer && (
            <button className="btn-secondary" style={{ marginTop: 14 }} disabled={busy !== null} onClick={() => go({ action: 'portal' }, 'portal')}>
              {busy === 'portal' ? 'Abriendo…' : '💳 Ver facturas y datos de pago'}
            </button>
          )}
          {!data.can_manage && <p className="mf-hint" style={{ marginTop: 12 }}>Solo quien tiene permiso de edición en Configuración puede contratar o cambiar el plan.</p>}
        </div>
        <div style={{ display: 'grid', gap: 14 }}>
          <Usage label="Usuarios" used={data.usage.users + data.usage.pending_invitations} limit={lim?.max_users ?? null}
            display={`${formatNumber(data.usage.users)}${data.usage.pending_invitations ? ` (+${data.usage.pending_invitations} invitados)` : ''}`} />
          <Usage label="Productos" used={data.usage.products} limit={lim?.max_products ?? null} />
          <Usage label="Assets" used={data.usage.assets} limit={lim?.max_assets ?? null} />
          <Usage label="Almacenamiento" used={data.usage.storage_bytes} limit={lim?.max_storage_mb != null ? lim.max_storage_mb * 1048576 : null}
            display={formatBytes(data.usage.storage_bytes)} limitDisplay={storageText(lim?.max_storage_mb ?? null)} />
        </div>
      </div>

      {data.can_manage && !subscribed && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '26px 0 12px', flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 600 }}>{data.read_only ? 'Elige un plan para volver a editar' : 'Elige tu plan'}</div>
            {intervals.length > 1 && (
              <div style={{ display: 'flex', gap: 4 }}>
                {(['month', 'year'] as const).map((k) => (
                  <button key={k} className={cn('pdp-lang-option', period === k && 'active')} style={{ fontSize: 12 }} onClick={() => setPeriod(k)}>
                    {k === 'month' ? 'Mensual' : 'Anual'}
                  </button>
                ))}
              </div>
            )}
            <span className="mf-hint" style={{ marginLeft: 'auto' }}>Precios sin IVA (21 %). Pago seguro con Stripe.</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {visiblePlans.map((p) => {
              const current = lim?.code === p.code && subscribed;
              return (
                <div key={p.code} className="ie-cat-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', gap: 6, borderColor: current ? 'var(--border-active)' : undefined }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div className="ie-cat-card-name" style={{ flex: 1 }}>{p.name}</div>
                    {current && <span className="tag tag-indigo">Tu plan</span>}
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{formatMoney(p.price_cents, p.currency)}<span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}> /{p.interval === 'year' ? 'año' : 'mes'} + IVA</span></div>
                  <div className="ie-cat-card-meta">{limitText(p.max_users, 'usuarios')} · {limitText(p.max_products, 'productos')} · {limitText(p.max_assets, 'assets')} · {storageText(p.max_storage_mb)}</div>
                  <button className="btn-primary" style={{ marginTop: 6 }} disabled={busy !== null || current}
                    onClick={() => go(subscribed ? { action: 'portal' } : { action: 'checkout', plan_code: p.code }, p.code)}>
                    {busy === p.code ? 'Abriendo Stripe…' : current ? 'Plan actual' : subscribed ? 'Cambiar a este plan' : `Contratar ${p.name}`}
                  </button>
                </div>
              );
            })}
            {customPlans.map((p) => (
              <div key={p.code} className="ie-cat-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="ie-cat-card-name">{p.name} <span className="tag tag-gray" style={{ marginLeft: 4 }}>A medida</span></div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>Consúltanos</div>
                <div className="ie-cat-card-meta">{limitText(p.max_users, 'usuarios')} · {limitText(p.max_products, 'productos')} · {limitText(p.max_assets, 'assets')} · {storageText(p.max_storage_mb)}</div>
                <a className="btn-secondary" style={{ marginTop: 6, textAlign: 'center', textDecoration: 'none' }} href={BOOK_URL} target="_blank" rel="noreferrer">Hablar con nosotros</a>
              </div>
            ))}
          </div>
        </>
      )}

      <div style={{ fontWeight: 600, margin: '26px 0 10px' }}>Facturas</div>
      {!data.invoices.length ? (
        <div className="activity-time">Todavía no hay facturas.</div>
      ) : (
        <div className="pdp-table-wrap">
          <table className="data-table">
            <thead><tr><th>Fecha</th><th>Número</th><th>Importe</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {data.invoices.map((i) => {
                const st = BILLING_INVOICE_STATUS[i.status];
                return (
                  <tr key={i.id}>
                    <td>{fmtDate(i.issued_at)}</td>
                    <td style={{ fontFamily: 'var(--font-dm-mono)' }}>{i.number ?? '—'}</td>
                    <td>{formatMoney(i.amount_cents, i.currency)}</td>
                    <td>{st ? <span className={cn('tag', st.tag)}>{st.label}</span> : i.status}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {i.pdf_url && <a className="mini-btn" href={i.pdf_url} target="_blank" rel="noreferrer">PDF</a>}{' '}
                      {i.hosted_invoice_url && <a className="mini-btn" href={i.hosted_invoice_url} target="_blank" rel="noreferrer">{i.status === 'open' ? 'Pagar' : 'Ver'}</a>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
