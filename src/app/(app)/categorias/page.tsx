import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { CategoriesModule } from '@/components/categories/CategoriesModule';

export const metadata: Metadata = { title: 'Categorías' };

export default async function CategoriesPage() {
  const user = await requireUser();
  const perms = user.role.permissions;

  if (!canRead(perms, 'categorias', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="◫" iconBg="rgba(6,182,212,0.12)" title="Categorías & Taxonomías" />
        <AccessBlocked />
      </div>
    );
  }

  return <CategoriesModule canWrite={canWrite(perms, 'categorias', user.isPlatformAdmin)} />;
}
