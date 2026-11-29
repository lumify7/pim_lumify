import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="empty-state" style={{ paddingTop: 120 }}>
      <div className="empty-icon">◌</div>
      <div className="empty-title">Página no encontrada</div>
      <div className="empty-desc"><Link href="/dashboard" style={{ color: 'var(--accent)' }}>Volver al dashboard</Link></div>
    </div>
  );
}
