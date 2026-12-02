import type { ModuleId } from '@/lib/modules';

export type AccessLevel = 'none' | 'read' | 'write';
/** Permisos por módulo y capacidades especiales (p. ej. forzar la publicación sin compliance). */
export type Permissions = Partial<Record<ModuleId, AccessLevel>> & { forzar_compliance?: AccessLevel };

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

/** ¿Puede publicar productos aunque no cumplan compliance? (PIM Manager por defecto) */
export function canForceCompliance(perms: Permissions, isPlatformAdmin = false) {
  return isPlatformAdmin || perms.forzar_compliance === 'write';
}
