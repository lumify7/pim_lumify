'use client';

import { useCurrentUser } from '@/hooks/useCurrentUser';
import { accessLevel } from '@/lib/permissions';
import type { ModuleId } from '@/lib/modules';

export function usePermissions() {
  const user = useCurrentUser();
  return {
    level: (m: ModuleId) => accessLevel(user.role.permissions, m, user.isPlatformAdmin),
    canRead: (m: ModuleId) => accessLevel(user.role.permissions, m, user.isPlatformAdmin) !== 'none',
    canWrite: (m: ModuleId) => accessLevel(user.role.permissions, m, user.isPlatformAdmin) === 'write',
  };
}
