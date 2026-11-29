import type { ModuleId } from '@/lib/modules';

export type AccessLevel = 'none' | 'read' | 'write';
export type Permissions = Partial<Record<ModuleId, AccessLevel>>;

/** El dashboard es siempre accesible para cualquier miembro. */
const OPEN_MODULES: ModuleId[] = ['dashboard'];

export function accessLevel(perms: Permissions, module: ModuleId, isPlatformAdmin = false): AccessLevel {
  if (isPlatformAdmin) return 'write';
  if (OPEN_MODULES.includes(module)) return perms[module] ?? 'read';
  return perms[module] ?? 'none';
}

export function canRead(perms: Permissions, module: ModuleId, isPlatformAdmin = false) {
  return accessLevel(perms, module, isPlatformAdmin) !== 'none';
}

export function canWrite(perms: Permissions, module: ModuleId, isPlatformAdmin = false) {
  return accessLevel(perms, module, isPlatformAdmin) === 'write';
}
