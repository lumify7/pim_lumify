import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { LocalesSettings } from '@/components/settings/LocalesSettings';

export const metadata: Metadata = { title: 'Configuración' };

const HEADER = { icon: '⚙', iconBg: 'rgba(99,102,241,0.12)', title: 'Configuración de plataforma' };

export default async function SettingsPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'configuracion', user.isPlatformAdmin)) {
    return <div className="page"><ModulePageHeader {...HEADER} /><AccessBlocked /></div>;
  }
  return (
    <div className="page">
      <ModulePageHeader {...HEADER} subtitle={`Ajustes de ${user.organization.name}`} />
      <LocalesSettings canWrite={canWrite(perms, 'configuracion', user.isPlatformAdmin)} />
      <div className="activity-time" style={{ marginTop: 16 }}>
        Los datos de empresa, usuarios y roles se configurarán aquí con el módulo 10.
      </div>
    </div>
  );
}
