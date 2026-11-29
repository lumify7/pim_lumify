import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { MODULES } from '@/lib/modules';
import { canRead } from '@/lib/permissions';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const user = await requireUser();
  const modules = MODULES.filter(
    (m) => m.id !== 'dashboard' && (m.comingSoon || canRead(user.role.permissions, m.id, user.isPlatformAdmin)),
  );

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-title">Dashboard</div>
        <div className="page-sub">Resumen general de {user.organization.name} en Lumify PIM</div>
      </div>

      {/* Las métricas reales (KPIs, actividad y productos por canal) llegan en el módulo 2 */}

      <div style={{ marginBottom: 10, fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        Módulos del sistema
      </div>
      <div className="modules-grid">
        {modules.map((m) =>
          m.comingSoon ? (
            <div key={m.id} className="module-card" style={{ cursor: 'default', opacity: 0.6 }}>
              <div className="module-icon" style={{ background: m.iconBg }}>{m.icon}</div>
              <div>
                <div className="module-name">{m.label}</div>
                <div className="module-desc">{m.description}</div>
              </div>
              <div className="module-status status-beta">Próximamente</div>
            </div>
          ) : (
            <Link key={m.id} href={m.href} className="module-card">
              <div className="module-icon" style={{ background: m.iconBg }}>{m.icon}</div>
              <div>
                <div className="module-name">{m.label}</div>
                <div className="module-desc">{m.description}</div>
              </div>
              <div className="module-status status-active">Activo</div>
            </Link>
          ),
        )}
      </div>
    </div>
  );
}
