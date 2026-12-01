import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { MappingModule } from '@/components/mapping/MappingModule';

export const metadata: Metadata = { title: 'Mapping & Readiness' };

export default async function MappingPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'mapping', user.isPlatformAdmin)) {
    return <div className="page"><ModulePageHeader icon="⇌" iconBg="rgba(251,191,36,0.12)" title="Mapping & Readiness" /><AccessBlocked /></div>;
  }
  return <MappingModule canWrite={canWrite(perms, 'mapping', user.isPlatformAdmin)} />;
}
