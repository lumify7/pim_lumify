const nf = new Intl.NumberFormat('es-ES');

/** 12847 → "12.847" (formato de la maqueta) */
export function formatNumber(n: number | null | undefined) {
  return n == null ? '—' : nf.format(n);
}

export function formatPercent(n: number | null | undefined) {
  return n == null ? '—' : `${n}%`;
}

/** "Hace 12 minutos", "Hace 2 horas", "Ayer", "Hace 3 días", o fecha. */
export function timeAgo(iso: string, now = new Date()) {
  const date = new Date(iso);
  const sec = Math.max(0, Math.round((now.getTime() - date.getTime()) / 1000));
  if (sec < 60) return 'Hace un momento';
  const min = Math.round(sec / 60);
  if (min < 60) return `Hace ${min} ${min === 1 ? 'minuto' : 'minutos'}`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24);
  if (d === 1) return 'Ayer';
  if (d < 7) return `Hace ${d} días`;
  return date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
