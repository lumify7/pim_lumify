import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { MODULES } from '@/lib/modules';
import { canRead, canWrite } from '@/lib/permissions';
import { formatNumber, formatPercent } from '@/lib/format';
import type { DashboardMetrics } from '@/lib/types/dashboard';
import { KpiCard, type Delta } from '@/components/dashboard/KpiCard';
import { RecentActivity } from '@/components/dashboard/RecentActivity';
import { ProductsByChannel } from '@/components/dashboard/ProductsByChannel';

export const metadata: Metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('dashboard_metrics');
  const m = data as DashboardMetrics | null;

  const can = (id: Parameters<typeof canRead>[1]) => canRead(user.role.permissions, id, user.isPlatformAdmin);
  const modules = MODULES.filter((mod) => mod.id !== 'dashboard' && (mod.comingSoon || can(mod.id)));

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-title">Dashboard</div>
        <div className="page-sub">Resumen general de {user.organization.name} en Lumify PIM</div>
      </div>

      {error || !m ? (
        <div className="panel" style={{ marginBottom: 28, color: 'var(--danger)', fontSize: 13 }}>
          No se han podido cargar las métricas. Recarga la página o inténtalo más tarde.
        </div>
      ) : (
        <>
          <div className="kpi-grid">
            <KpiCard label="Productos totales" value={formatNumber(m.products.total)} color="var(--accent)"
              delta={productsDelta(m)} />
            <KpiCard label="Productos publicados" value={formatNumber(m.products.published)} color="var(--success)"
              delta={publishedDelta(m)} />
            <KpiCard label="Workflows activos" value={formatNumber(m.workflows.active)} color="var(--warning)"
              delta={workflowsDelta(m)} />
            <KpiCard label="Canales conectados" value={formatNumber(m.channels.connected)} color="var(--info)"
              delta={{ text: m.channels.total === 0 ? 'Sin canales configurados' : `de ${formatNumber(m.channels.total)} configurados`, tone: 'neutral' }} />
          </div>

          <div className="stats-row">
            <div className="stat-chip">
              <div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatPercent(m.products.avg_completeness)}</div>
              <div className="stat-chip-lbl">Completitud media</div>
            </div>
            <div className="stat-chip">
              <div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatPercent(m.compliance.avg_score)}</div>
              <div className="stat-chip-lbl">Compliance medio</div>
            </div>
            <div className="stat-chip">
              <div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(m.compliance.non_publishable)}</div>
              <div className="stat-chip-lbl">No publicables</div>
            </div>
            <div className="stat-chip">
              <div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(m.products.draft + m.products.incomplete)}</div>
              <div className="stat-chip-lbl">Borradores e incompletos</div>
            </div>
          </div>
        </>
      )}

      <div style={{ marginBottom: 10, fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        Módulos del sistema
      </div>
      <div className="modules-grid">
        {modules.map((mod) =>
          mod.comingSoon ? (
            <div key={mod.id} className="module-card" style={{ cursor: 'default', opacity: 0.6 }}>
              <div className="module-icon" style={{ background: mod.iconBg }}>{mod.icon}</div>
              <div>
                <div className="module-name">{mod.label}</div>
                <div className="module-desc">{mod.description}</div>
              </div>
              <div className="module-status status-beta">Próximamente</div>
            </div>
          ) : (
            <Link key={mod.id} href={mod.href} className="module-card">
              <div className="module-icon" style={{ background: mod.iconBg }}>{mod.icon}</div>
              <div>
                <div className="module-name">{mod.label}</div>
                <div className="module-desc">{mod.description}</div>
              </div>
              <div className="module-status status-active">Activo</div>
            </Link>
          ),
        )}
      </div>

      {m && (
        <div className="bottom-grid">
          <RecentActivity items={m.activity} />
          <ProductsByChannel channels={m.channels.by_channel} totalProducts={m.products.total}
            canManage={canWrite(user.role.permissions, 'canales', user.isPlatformAdmin)} />
        </div>
      )}
    </div>
  );
}

function productsDelta(m: DashboardMetrics): Delta {
  if (m.products.total === 0) return { text: 'Aún no hay productos', tone: 'neutral' };
  if (m.products.created_this_month === 0) return { text: 'Sin altas este mes', tone: 'neutral' };
  return { text: `▲ ${formatNumber(m.products.created_this_month)} nuevos este mes`, tone: 'up' };
}

function publishedDelta(m: DashboardMetrics): Delta {
  if (m.products.total === 0) return { text: '—', tone: 'neutral' };
  const pct = Math.round((m.products.published / m.products.total) * 100);
  return { text: `${pct}% del catálogo`, tone: pct >= 50 ? 'up' : 'neutral' };
}

function workflowsDelta(m: DashboardMetrics): Delta {
  if (m.workflows.blocked > 0) return { text: `▼ ${formatNumber(m.workflows.blocked)} bloqueados`, tone: 'down' };
  if (m.workflows.pending > 0) return { text: `${formatNumber(m.workflows.pending)} pendientes de aprobación`, tone: 'neutral' };
  return { text: 'Sin pendientes', tone: 'neutral' };
}
