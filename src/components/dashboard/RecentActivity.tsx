import { timeAgo } from '@/lib/format';
import { MODULES } from '@/lib/modules';
import type { DashboardMetrics } from '@/lib/types/dashboard';

// Color del punto según el tipo de acción (mismos tokens que la maqueta)
const ACTION_COLOR: Record<string, string> = {
  created: 'var(--success)',
  updated: 'var(--accent)',
  deleted: 'var(--danger)',
};

export function RecentActivity({ items }: { items: DashboardMetrics['activity'] }) {
  return (
    <div className="panel">
      <div className="panel-title">Actividad reciente</div>
      {items.length === 0 ? (
        <div className="activity-time" style={{ padding: '10px 0' }}>
          Todavía no hay actividad. Aquí verás lo que hace tu equipo: productos, atributos, canales…
        </div>
      ) : (
        items.map((a) => (
          <div className="activity-item" key={a.id}>
            <div className="activity-dot" style={{ background: ACTION_COLOR[a.action] ?? 'var(--info)' }} />
            <div>
              <div className="activity-text">{a.message}</div>
              <div className="activity-time">
                {timeAgo(a.created_at)} · {MODULES.find((m) => m.id === a.module)?.label ?? a.module}
                {a.user_name ? ` · ${a.user_name}` : ''}
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
