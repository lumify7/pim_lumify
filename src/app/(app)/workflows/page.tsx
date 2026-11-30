import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { canRead, canWrite } from '@/lib/permissions';
import { WorkflowsModule } from '@/components/workflows/WorkflowsModule';

export const metadata: Metadata = { title: 'Workflows' };

/**
 * Cualquier miembro puede entrar para ver «Mis tareas» (las etapas asignadas
 * a su usuario o a su rol); el resto de la vista exige permiso del módulo.
 */
export default async function WorkflowsPage() {
  const user = await requireUser();
  const perms = user.role.permissions;
  return (
    <Suspense>
      <WorkflowsModule canRead={canRead(perms, 'workflows', user.isPlatformAdmin)} canWrite={canWrite(perms, 'workflows', user.isPlatformAdmin)} />
    </Suspense>
  );
}
