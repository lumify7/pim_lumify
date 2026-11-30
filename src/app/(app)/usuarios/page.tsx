import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { UsersModule } from '@/components/users/UsersModule';

export const metadata: Metadata = { title: 'Usuarios y roles' };

export default async function UsersPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'usuarios', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="◑" iconBg="rgba(245,158,11,0.12)" title="Usuarios, Roles & Permisos" />
        <AccessBlocked />
      </div>
    );
  }
  return <UsersModule canWrite={canWrite(perms, 'usuarios', user.isPlatformAdmin)} />;
}
