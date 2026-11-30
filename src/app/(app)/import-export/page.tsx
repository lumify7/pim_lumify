import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { ImportExportModule } from '@/components/import-export/ImportExportModule';

export const metadata: Metadata = { title: 'Import / Export' };

export default async function ImportExportPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  if (!canRead(perms, 'import', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="⇅" iconBg="rgba(16,185,129,0.12)" title="Import / Export" />
        <AccessBlocked />
      </div>
    );
  }
  const write = canWrite(perms, 'import', user.isPlatformAdmin);
  return <ImportExportModule canWrite={write} canImport={write && canWrite(perms, 'productos', user.isPlatformAdmin)} />;
}
