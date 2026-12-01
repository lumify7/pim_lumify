import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { FamiliesModule } from '@/components/families/FamiliesModule';

export const metadata: Metadata = { title: 'Familias de producto' };

export default async function FamiliesPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'atributos', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="◆" iconBg="rgba(99,102,241,0.12)" title="Familias de producto" />
        <AccessBlocked />
      </div>
    );
  }
  return <FamiliesModule canWrite={canWrite(perms, 'atributos', user.isPlatformAdmin)} />;
}
