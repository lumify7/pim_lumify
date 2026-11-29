'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { moduleByHref } from '@/lib/modules';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePermissions } from '@/hooks/usePermissions';
import { initials } from '@/lib/utils';

export function Topbar() {
  const pathname = usePathname();
  const user = useCurrentUser();
  const { canRead } = usePermissions();
  const current = pathname.startsWith('/admin') ? 'Panel de plataforma' : moduleByHref(pathname)?.label ?? '';

  return (
    <div className="topbar">
      <div className="topbar-breadcrumb">
        {user.organization.name} / <span>{current}</span>
      </div>
      <div style={{ flex: 1 }} />
      <div className="topbar-actions">
        {canRead('configuracion') && (
          <Link href="/configuracion" className="topbar-btn">⚙ Configuración</Link>
        )}
        <div className="user-avatar" style={{ width: 32, height: 32, fontSize: 12 }} title={user.email}>
          {initials(user.fullName || user.email)}
        </div>
      </div>
    </div>
  );
}
