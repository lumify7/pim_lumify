import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { moduleBySlug } from '@/lib/modules';
import { canRead } from '@/lib/permissions';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AccessBlocked } from '@/components/layout/AccessBlocked';
import { EmptyState } from '@/components/ui/EmptyState';

/**
 * Página provisional de los módulos que aún no están construidos.
 * Cada módulo real tendrá su propia carpeta (que tiene prioridad sobre esta ruta).
 */
type Props = { params: Promise<{ module: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const mod = moduleBySlug((await params).module);
  return { title: mod?.label ?? 'No encontrado' };
}

export default async function ModulePlaceholder({ params }: Props) {
  const mod = moduleBySlug((await params).module);
  if (!mod || mod.id === 'dashboard') notFound();
  const user = await requireUser();

  return (
    <div className="page">
      <ModulePageHeader icon={mod.icon} iconBg={mod.iconBg} title={mod.title} subtitle={mod.description} />
      {mod.comingSoon ? (
        <EmptyState icon={mod.icon} title="Próximamente" description="Este módulo estará disponible en una próxima versión de Lumify PIM." />
      ) : !canRead(user.role.permissions, mod.id, user.isPlatformAdmin) ? (
        <AccessBlocked />
      ) : (
        <EmptyState icon={mod.icon} title="Módulo en construcción" description={`Se implementa en el paso ${mod.buildStep} del plan de trabajo.`} />
      )}
    </div>
  );
}
