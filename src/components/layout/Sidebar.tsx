'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MODULES, SECTIONS } from '@/lib/modules';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePermissions } from '@/hooks/usePermissions';
import { cn, initials } from '@/lib/utils';

export function Sidebar() {
  const pathname = usePathname();
  const user = useCurrentUser();
  const { canRead } = usePermissions();
  const display = user.fullName || user.email;

  return (
    <nav className="sidebar">
      <div className="sidebar-header">
        <div className="sb-logo-mark">L</div>
        <div className="sb-logo-text">Lumify PIM</div>
      </div>

      {user.isPlatformAdmin && (
        <div className="sidebar-admin">
          <Link href="/admin" className={cn('nav-item admin', pathname.startsWith('/admin') && 'active')}>
            <span className="nav-icon">★</span> Panel de plataforma
          </Link>
        </div>
      )}

      {SECTIONS.map((section) => {
        const items = MODULES.filter((m) => m.section === section && (m.comingSoon || canRead(m.id)));
        if (items.length === 0) return null;
        return (
          <div className="sidebar-section" key={section}>
            <div className="sidebar-section-label">{section}</div>
            {items.map((m) =>
              m.comingSoon ? (
                <span key={m.id} className="nav-item disabled" aria-disabled="true" title="Próximamente">
                  <span className="nav-icon">{m.icon}</span> {m.label}
                  <span className="nav-badge badge-soon">Próximamente</span>
                </span>
              ) : (
                <Link key={m.id} href={m.href}
                  className={cn('nav-item', (pathname === m.href || pathname.startsWith(m.href + '/')) && 'active')}>
                  <span className="nav-icon">{m.icon}</span> {m.label}
                </Link>
              ),
            )}
          </div>
        );
      })}

      <div className="sidebar-footer">
        <div className="user-chip">
          <Link href="/perfil" title="Mi perfil" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}>
            <div className="user-avatar">{initials(display)}</div>
            <div className="user-info">
              <div className="user-name">{display}</div>
              <div className="user-role">{user.role.name}</div>
            </div>
          </Link>
          <form action="/auth/signout" method="post">
            <button className="logout-btn" type="submit" title="Cerrar sesión" aria-label="Cerrar sesión">✕</button>
          </form>
        </div>
      </div>
    </nav>
  );
}
