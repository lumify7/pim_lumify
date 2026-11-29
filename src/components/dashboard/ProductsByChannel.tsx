import Link from 'next/link';
import { formatNumber } from '@/lib/format';
import type { DashboardMetrics } from '@/lib/types/dashboard';

// Paleta de barras de la maqueta, en el mismo orden
const BAR_COLORS = ['var(--accent)', 'var(--success)', 'var(--info)', 'var(--warning)', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

export function ProductsByChannel({
  channels, totalProducts, canManage,
}: {
  channels: DashboardMetrics['channels']['by_channel'];
  totalProducts: number;
  canManage: boolean;
}) {
  return (
    <div className="panel">
      <div className="panel-title">
        Productos por canal
        {canManage && <Link href="/canales" className="panel-link">Gestionar canales</Link>}
      </div>
      {channels.length === 0 ? (
        <div className="activity-time" style={{ padding: '10px 0' }}>
          No hay canales configurados. Crea uno en Canales para empezar a publicar productos.
        </div>
      ) : (
        channels.map((c, i) => {
          const pct = totalProducts > 0 ? Math.round((c.published / totalProducts) * 100) : 0;
          return (
            <div className="channel-row" key={c.id}>
              <div className="channel-name">{c.name}</div>
              <div className="channel-bar-wrap" title={`${pct}% del catálogo`}>
                <div className="channel-bar" style={{ width: `${pct}%`, background: BAR_COLORS[i % BAR_COLORS.length] }} />
              </div>
              <div className="channel-count">{formatNumber(c.published)}</div>
            </div>
          );
        })
      )}
    </div>
  );
}
