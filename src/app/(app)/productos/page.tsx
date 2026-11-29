import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { ProductsModule } from '@/components/products/ProductsModule';

export const metadata: Metadata = { title: 'Productos' };

export default async function ProductsPage() {
  const user = await requireUser();
  const perms = user.role.permissions;

  if (!canRead(perms, 'productos', user.isPlatformAdmin)) {
    return (
      <div className="page">
        <ModulePageHeader icon="◉" iconBg="rgba(59,130,246,0.12)" title="PDP / Búsqueda de Productos" />
        <AccessBlocked />
      </div>
    );
  }

  return (
    <Suspense>
      <ProductsModule canWrite={canWrite(perms, 'productos', user.isPlatformAdmin)} />
    </Suspense>
  );
}
