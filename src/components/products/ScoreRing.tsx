import { scoreColor } from '@/lib/products';

/** Anillo de puntuación de la maqueta (calidad y compliance). */
export function ScoreRing({ score, title }: { score: number; title?: string }) {
  const r = 14;
  const circ = 2 * Math.PI * r;
  const fill = (Math.max(0, Math.min(100, score)) / 100) * circ;
  const col = scoreColor(score);
  return (
    <div className="pdp-quality-ring" title={title}>
      <svg width="34" height="34" viewBox="0 0 34 34">
        <circle cx="17" cy="17" r={r} fill="none" stroke="var(--border)" strokeWidth="3" />
        <circle cx="17" cy="17" r={r} fill="none" stroke={col} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={`${fill.toFixed(1)} ${circ.toFixed(1)}`} />
      </svg>
      <div className="pdp-quality-num" style={{ color: col }}>{score}</div>
    </div>
  );
}
