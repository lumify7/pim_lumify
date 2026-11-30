import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { DamModule } from '@/components/dam/DamModule';

export const metadata: Metadata = { title: 'DAM' };

export default async function DamPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'dam', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="⊡" iconBg="rgba(236,72,153,0.12)" title="DAM — Gestión de Activos Digitales" />
        <AccessBlocked />
      </div>
    );
  }
  return <DamModule canWrite={canWrite(perms, 'dam', user.isPlatformAdmin)} />;
}
