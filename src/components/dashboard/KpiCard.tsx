import { cn } from '@/lib/utils';

export type Delta = { text: string; tone: 'up' | 'down' | 'neutral' };

/** .kpi-card de la maqueta */
export function KpiCard({ label, value, color, delta }: { label: string; value: string; color: string; delta?: Delta }) {
  return (
    <div className="kpi-card">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={{ color }}>{value}</div>
      {delta && (
        <div className={cn('kpi-delta', delta.tone === 'up' && 'delta-up', delta.tone === 'down' && 'delta-down', delta.tone === 'neutral' && 'delta-neutral')}>
          {delta.text}
        </div>
      )}
    </div>
  );
}
