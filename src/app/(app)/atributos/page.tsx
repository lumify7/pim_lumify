import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { AttributesModule } from '@/components/attributes/AttributesModule';

export const metadata: Metadata = { title: 'Atributos' };

export default async function AttributesPage() {
  const user = await requireUser();
  const perms = user.role.permissions;

  if (!canRead(perms, 'atributos', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="◈" iconBg="rgba(99,102,241,0.12)" title="Gestión de Atributos PIM" />
        <AccessBlocked />
      </div>
    );
  }

  return <AttributesModule canWrite={canWrite(perms, 'atributos', user.isPlatformAdmin)} />;
}
