import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { LocalesSettings } from '@/components/settings/LocalesSettings';
import { CompanySettings } from '@/components/settings/CompanySettings';
import { BillingSettings } from '@/components/settings/BillingSettings';
import { Suspense } from 'react';

export const metadata: Metadata = { title: 'Configuración' };

const HEADER = { icon: '⚙', iconBg: 'rgba(99,102,241,0.12)', title: 'Configuración de plataforma' };

export default async function SettingsPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'configuracion', user.isPlatformAdmin)) {
    return <div className="page"><ModulePageHeader {...HEADER} /><AccessBlocked /></div>;
  }
  const write = canWrite(perms, 'configuracion', user.isPlatformAdmin);
  return (
    <div className="page">
      <ModulePageHeader {...HEADER} subtitle={`Ajustes de ${user.organization.name}`} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 20, alignItems: 'start' }}>
        <CompanySettings canWrite={write} />
        <LocalesSettings canWrite={write} />
        <Suspense><BillingSettings /></Suspense>
      </div>
    </div>
  );
}
