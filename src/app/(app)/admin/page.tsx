import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

export const metadata: Metadata = { title: 'Panel de plataforma' };

export default async function AdminPage() {
  const user = await requireUser();
  // Solo el owner/superadmin. Para cualquier otro usuario la ruta no existe.
  if (!user.isPlatformAdmin) notFound();

  return (
    <div className="page">
      <ModulePageHeader icon="★" iconBg="rgba(245,158,11,0.12)" title="Panel de plataforma"
        subtitle="Supervisión de empresas cliente, usuarios, planes y pagos" />
      <EmptyState icon="★" title="Panel en construcción"
        description="Listado de empresas, acceso a cada espacio, planes, suscripciones y facturas." />
    </div>
  );
}
