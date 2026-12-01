'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { PlansPanel } from '@/components/admin/PlansPanel';
import { SupportAdmin } from '@/components/admin/SupportAdmin';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/hooks/useToast';
import { AUDIT_LABEL, SUB_STATUS, formatMoney } from '@/lib/admin';
import { formatBytes } from '@/lib/dam';
import { formatNumber, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

export type OrgRow = {
  id: string; name: string; slug: string; status: 'active' | 'suspended'; created_at: string; locales: string[];
  plan_id: string | null; plan_name: string | null; plan_code: string | null; price_cents: number | null; interval: string | null;
  max_users: number | null; max_products: number | null; max_storage_mb: number | null;
  subscription_status: string | null; trial_ends_at: string | null; current_period_end: string | null;
  users: number; invited: number; products: number; storage_bytes: number; channels: number;
  last_activity: string | null; paid_cents: number; open_invoices: number;
};
type Totals = {
  organizations: number; active: number; suspended: number; users: number; trialing: number; paying: number;
  past_due: number; mrr_cents: number; revenue_cents: number; products: number; storage_bytes: number;
};
type AuditRow = { id: number; action: string; created_at: string; organization_id: string | null; details: Record<string, unknown> };

export function PlatformOverview() {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [tab, setTab] = useState<'orgs' | 'plans' | 'support' | 'audit'>('orgs');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ov, au] = await Promise.all([
      supabase.rpc('platform_overview'),
      supabase.from('admin_audit_log').select('id, action, created_at, organization_id, details').order('created_at', { ascending: false }).limit(100),
    ]);
    if (ov.error) return toast('No se ha podido cargar el panel', ov.error.message, 'error');
    const data = ov.data as unknown as { organizations: OrgRow[]; totals: Totals };
    setOrgs(data.organizations);
    setTotals(data.totals);
    setAudit((au.data ?? []) as AuditRow[]);
  }, [supabase, toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function enter(org: OrgRow) {
    setBusy(org.id);
    const { error } = await supabase.rpc('start_supervision', { p_org: org.id });
    if (error) {
      setBusy(null);
      return toast('No se ha podido entrar', error.message, 'error');
    }
    window.location.assign('/dashboard'); // recarga completa con la empresa supervisada
  }

  const list = orgs.filter((o) => {
    const t = search.trim().toLowerCase();
    if (t && !o.name.toLowerCase().includes(t) && !o.slug.includes(t)) return false;
    if (filter === 'suspended') return o.status === 'suspended';
    if (filter !== 'all') return o.subscription_status === filter;
    return true;
  });
  const orgName = (id: string | null) => orgs.find((o) => o.id === id)?.name ?? '—';

  return (
    <div className="page">
      <ModulePageHeader icon="★" iconBg="rgba(245,158,11,0.12)" title="Panel de plataforma"
        subtitle="Supervisión de empresas cliente, usuarios, planes y pagos" />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(totals?.active ?? 0)}</div><div className="stat-chip-lbl">Empresas activas</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(totals?.users ?? 0)}</div><div className="stat-chip-lbl">Usuarios</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatMoney(totals?.mrr_cents ?? 0)}</div><div className="stat-chip-lbl">MRR</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(totals?.trialing ?? 0)}</div><div className="stat-chip-lbl">En prueba</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(totals?.past_due ?? 0)}</div><div className="stat-chip-lbl">Pagos pendientes</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(totals?.suspended ?? 0)}</div><div className="stat-chip-lbl">Suspendidas</div></div>
      </div>

      <div className="ie-tabs">
        <button className={cn('ie-tab', tab === 'orgs' && 'active')} onClick={() => setTab('orgs')}>Empresas ({orgs.length})</button>
        <button className={cn('ie-tab', tab === 'plans' && 'active')} onClick={() => setTab('plans')}>Planes</button>
        <button className={cn('ie-tab', tab === 'support' && 'active')} onClick={() => setTab('support')}>🎧 Soporte</button>
        <button className={cn('ie-tab', tab === 'audit' && 'active')} onClick={() => setTab('audit')}>Auditoría</button>
      </div>

      {tab === 'orgs' && (
        <>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <input className="cat-search-input" style={{ flex: 1, minWidth: 200 }} placeholder="Buscar empresa…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="cat-filter-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar empresas">
              <option value="all">Todas</option>
              {Object.entries(SUB_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              <option value="suspended">Suspendidas</option>
            </select>
          </div>
          <div className="pdp-table-wrap" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ minWidth: 1000 }}>
              <thead><tr><th>Empresa</th><th>Plan</th><th>Suscripción</th><th>Usuarios</th><th>Productos</th><th>Almacenamiento</th><th>Última actividad</th><th /></tr></thead>
              <tbody>
                {!list.length ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>{totals ? 'No hay empresas con estos filtros.' : 'Cargando…'}</td></tr>
                ) : list.map((o) => {
                  const sub = o.subscription_status ? SUB_STATUS[o.subscription_status] : null;
                  return (
                    <tr key={o.id} style={{ opacity: o.status === 'suspended' ? 0.6 : 1 }}>
                      <td>
                        <Link href={`/admin/empresas/${o.id}`} style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{o.name}</Link>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{o.slug} · alta {new Date(o.created_at).toLocaleDateString('es-ES')}</div>
                      </td>
                      <td>{o.plan_name ?? '—'}{o.price_cents ? <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatMoney(o.price_cents)}/{o.interval === 'year' ? 'año' : 'mes'}</div> : null}</td>
                      <td>
                        {sub ? <span className={cn('tag', sub.tag)}>{sub.label}</span> : <span className="tag tag-gray">Sin plan</span>}
                        {o.status === 'suspended' && <span className="tag tag-red" style={{ marginLeft: 4 }}>Suspendida</span>}
                        {o.subscription_status === 'trialing' && o.trial_ends_at && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>hasta {new Date(o.trial_ends_at).toLocaleDateString('es-ES')}</div>}
                      </td>
                      <td>{formatNumber(o.users)}{o.max_users ? ` / ${o.max_users}` : ''}{o.invited ? <span style={{ fontSize: 11, color: 'var(--text-muted)' }}> (+{o.invited})</span> : null}</td>
                      <td>{formatNumber(o.products)}{o.max_products ? ` / ${formatNumber(o.max_products)}` : ''}</td>
                      <td>{formatBytes(o.storage_bytes)}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{o.last_activity ? timeAgo(o.last_activity) : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <Link className="mini-btn" href={`/admin/empresas/${o.id}`}>Ver</Link>{' '}
                        <button className="mini-btn" disabled={busy === o.id} onClick={() => enter(o)} title="Ver y gestionar su espacio como si fueras de la empresa">👁 Entrar</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'plans' && <PlansPanel onChanged={load} />}

      {tab === 'support' && <SupportAdmin orgName={orgName} />}

      {tab === 'audit' && (
        <div className="pdp-table-wrap">
          <table className="data-table">
            <thead><tr><th>Fecha</th><th>Acción</th><th>Empresa</th><th>Detalle</th></tr></thead>
            <tbody>
              {!audit.length ? <tr><td colSpan={4} style={{ color: 'var(--text-muted)' }}>Sin acciones registradas.</td></tr> : audit.map((a) => (
                <tr key={a.id}>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }} title={new Date(a.created_at).toLocaleString('es-ES')}>{timeAgo(a.created_at)}</td>
                  <td>{AUDIT_LABEL[a.action] ?? a.action}</td>
                  <td>{orgName(a.organization_id)}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{typeof a.details?.reason === 'string' ? a.details.reason : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
