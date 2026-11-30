import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { ChannelsModule } from '@/components/channels/ChannelsModule';

export const metadata: Metadata = { title: 'Canales' };

export default async function ChannelsPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'canales', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="⊕" iconBg="rgba(239,68,68,0.12)" title="Canales & Conectividad" />
        <AccessBlocked />
      </div>
    );
  }
  return <ChannelsModule canWrite={canWrite(perms, 'canales', user.isPlatformAdmin)} />;
}
