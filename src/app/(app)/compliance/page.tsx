import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { canRead } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { ScoreRing } from '@/components/products/ScoreRing';
import { formatNumber } from '@/lib/format';

export const metadata: Metadata = { title: 'Compliance' };
export const dynamic = 'force-dynamic';

type Overview = {
  products: number;
  publishable: number;
  avg_score: number | null;
  regulations: {
    code: string; name: string; description: string | null; icon: string | null; deadline: string | null;
    check_type: string; required: string[]; recommended: string[]; failing: number; warnings: number;
  }[];
};

const HEADER = { icon: '⚖', iconBg: 'rgba(16,185,129,0.12)', title: 'Compliance regulatorio' };

export default async function CompliancePage() {
  const user = await requireUser();
  if (!canRead(user.role.permissions, 'compliance', user.isPlatformAdmin)) {
    return <div className="page"><ModulePageHeader {...HEADER} /><AccessBlocked /></div>;
  }

  const supabase = await createClient();
  const [{ data }, { data: blocked }] = await Promise.all([
    supabase.rpc('compliance_overview'),
    supabase.from('product_compliance')
      .select('product_id, score, issues, products!inner(sku, name, status)')
      .eq('organization_id', user.organization.id).eq('is_publishable', false)
      .order('score').limit(50),
  ]);
  const o = data as Overview | null;
  const canSeeProducts = canRead(user.role.permissions, 'productos', user.isPlatformAdmin);

  return (
    <div className="page">
      <ModulePageHeader {...HEADER}
        subtitle="Evaluación automática de cada producto frente a la normativa UE · se recalcula con cada cambio" />

      {!o ? (
        <div className="table-empty-state" style={{ color: 'var(--danger)' }}>No se ha podido cargar el resumen de compliance.</div>
      ) : (
        <>
          <div className="stats-row">
            <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(o.products)}</div><div className="stat-chip-lbl">Productos evaluados</div></div>
            <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(o.publishable)}</div><div className="stat-chip-lbl">Publicables</div></div>
            <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(o.products - o.publishable)}</div><div className="stat-chip-lbl">No publicables</div></div>
            <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#10b981' }}>{o.avg_score ?? '—'}</div><div className="stat-chip-lbl">Compliance medio</div></div>
          </div>

          <div className="bottom-grid">
            <div className="panel">
              <div className="panel-title">Regulaciones activas</div>
              {o.regulations.map((r) => {
                const col = r.failing ? '#ef4444' : r.warnings ? '#f59e0b' : '#10b981';
                return (
                  <div className="compliance-reg-card" key={r.code}>
                    <div className="compliance-reg-header" style={{ cursor: 'default' }}>
                      <span className="compliance-reg-icon">{r.icon}</span>
                      <span className="compliance-reg-name">{r.name}</span>
                      <span className="compliance-reg-deadline">{r.deadline}</span>
                      <div className="compliance-status-dot" style={{ background: col, marginLeft: 8 }} />
                    </div>
                    <div className="compliance-reg-body" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      <div style={{ marginBottom: 6 }}>{r.description}</div>
                      {r.check_type === 'fields' && (
                        <div style={{ marginBottom: 6 }}>
                          Obligatorios: {r.required.length ? r.required.map((c) => <code key={c} className="attr-tag" style={{ marginRight: 4 }}>{c}</code>) : '—'}
                          {r.recommended.length > 0 && <> · Recomendados: {r.recommended.map((c) => <code key={c} className="attr-tag" style={{ marginRight: 4 }}>{c}</code>)}</>}
                        </div>
                      )}
                      {r.check_type === 'banned_terms' && <div style={{ marginBottom: 6 }}>Analiza nombre y textos en busca de declaraciones medioambientales no verificadas.</div>}
                      {r.check_type === 'manual' && <div style={{ marginBottom: 6 }}>Revisión manual: no bloquea la publicación.</div>}
                      <span style={{ color: r.failing ? 'var(--danger)' : 'var(--success)' }}>
                        {r.failing ? `${formatNumber(r.failing)} producto(s) no cumplen` : 'Todos los productos cumplen'}
                      </span>
                      {r.warnings > 0 && <span style={{ color: 'var(--warning)' }}> · {formatNumber(r.warnings)} con avisos</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="panel">
              <div className="panel-title">Productos no publicables {blocked && blocked.length === 50 && <span className="panel-link">mostrando 50</span>}</div>
              {!blocked?.length ? (
                <div className="activity-time" style={{ padding: '10px 0' }}>
                  {o.products === 0 ? 'Aún no hay productos.' : '✅ Todos los productos cumplen los requisitos obligatorios.'}
                </div>
              ) : blocked.map((b) => {
                const p = b.products as unknown as { sku: string; name: string };
                const errs = ((b.issues ?? []) as { severity: string; message: string }[]).filter((i) => i.severity === 'error');
                return (
                  <div className="activity-item" key={b.product_id} style={{ alignItems: 'center' }}>
                    <ScoreRing score={b.score} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="activity-text"><span className="pdp-sku">{p.sku}</span> {p.name}</div>
                      <div className="activity-time">{errs.slice(0, 2).map((e) => e.message).join(' · ')}{errs.length > 2 ? ` · +${errs.length - 2}` : ''}</div>
                    </div>
                    {canSeeProducts && <Link className="mini-btn" href={`/productos?abrir=${b.product_id}`}>Corregir</Link>}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
