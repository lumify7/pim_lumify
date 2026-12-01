/**
 * Módulos de la plataforma: navegación, permisos y estado.
 * Los iconos son los mismos caracteres Unicode de la maqueta.
 */
export type ModuleId =
  | 'dashboard' | 'atributos' | 'productos' | 'categorias' | 'import' | 'mapping'
  | 'workflows' | 'canales' | 'gdsn' | 'dam' | 'usuarios' | 'configuracion' | 'compliance';

export type ModuleDef = {
  id: ModuleId;
  label: string;
  title: string;
  description: string;
  icon: string;
  iconBg: string;
  href: string;
  section: 'Principal' | 'Catálogo' | 'Operaciones' | 'Distribución' | 'Plataforma';
  comingSoon?: boolean;
  /** Número de módulo en el plan de trabajo (para mostrar "en construcción"). */
  buildStep?: number;
};

export const MODULES: ModuleDef[] = [
  { id: 'dashboard', label: 'Dashboard', title: 'Dashboard', description: 'Resumen general de la plataforma Lumify PIM', icon: '⊞', iconBg: 'rgba(99,102,241,0.12)', href: '/dashboard', section: 'Principal', buildStep: 2 },
  { id: 'atributos', label: 'Atributos', title: 'Gestión de Atributos PIM', description: 'Gestión de atributos y grupos', icon: '◈', iconBg: 'rgba(99,102,241,0.12)', href: '/atributos', section: 'Catálogo', buildStep: 3 },
  { id: 'productos', label: 'PDP / Búsqueda', title: 'PDP / Búsqueda de Productos', description: 'Fichas de producto y búsqueda', icon: '◉', iconBg: 'rgba(59,130,246,0.12)', href: '/productos', section: 'Catálogo', buildStep: 5 },
  { id: 'categorias', label: 'Categorías', title: 'Categorías & Taxonomías', description: 'Taxonomías y jerarquías', icon: '◫', iconBg: 'rgba(6,182,212,0.12)', href: '/categorias', section: 'Catálogo', buildStep: 4 },
  { id: 'compliance', label: 'Compliance', title: 'Compliance regulatorio', description: 'DPP, textil, Omnibus, EAA y green claims', icon: '⚖', iconBg: 'rgba(16,185,129,0.12)', href: '/compliance', section: 'Catálogo', buildStep: 5 },
  { id: 'import', label: 'Import / Export', title: 'Import / Export', description: 'Importación y exportación de datos', icon: '⇅', iconBg: 'rgba(16,185,129,0.12)', href: '/import-export', section: 'Operaciones', buildStep: 6 },
  { id: 'mapping', label: 'Mapping', title: 'Mapping & Readiness', description: 'Transformaciones y readiness por canal', icon: '⇌', iconBg: 'rgba(251,191,36,0.12)', href: '/mapping', section: 'Operaciones', buildStep: 11 },
  { id: 'workflows', label: 'Workflows', title: 'Workflows', description: 'Flujos de aprobación', icon: '⊹', iconBg: 'rgba(139,92,246,0.12)', href: '/workflows', section: 'Operaciones', buildStep: 9 },
  { id: 'canales', label: 'Canales', title: 'Canales & Conectividad', description: 'Conectividad y publicación', icon: '⊕', iconBg: 'rgba(239,68,68,0.12)', href: '/canales', section: 'Distribución', buildStep: 8 },
  { id: 'gdsn', label: 'GDSN / GS1', title: 'GDSN / GS1 Syndication', description: 'Sincronización global', icon: '◎', iconBg: 'rgba(20,184,166,0.12)', href: '/gdsn', section: 'Distribución', comingSoon: true },
  { id: 'dam', label: 'DAM', title: 'DAM — Gestión de Activos Digitales', description: 'Gestión de activos digitales', icon: '⊡', iconBg: 'rgba(236,72,153,0.12)', href: '/dam', section: 'Plataforma', buildStep: 7 },
  { id: 'usuarios', label: 'Usuarios / Roles', title: 'Usuarios, Roles & Permisos', description: 'Permisos y control de acceso', icon: '◑', iconBg: 'rgba(245,158,11,0.12)', href: '/usuarios', section: 'Plataforma', buildStep: 10 },
  { id: 'configuracion', label: 'Configuración', title: 'Configuración de plataforma', description: 'Empresa, locales y ajustes', icon: '⚙', iconBg: 'rgba(99,102,241,0.12)', href: '/configuracion', section: 'Plataforma', buildStep: 10 },
];

export const SECTIONS: ModuleDef['section'][] = ['Principal', 'Catálogo', 'Operaciones', 'Distribución', 'Plataforma'];

export function moduleByHref(pathname: string): ModuleDef | undefined {
  return MODULES.find((m) => pathname === m.href || pathname.startsWith(m.href + '/'));
}

export function moduleBySlug(slug: string): ModuleDef | undefined {
  return MODULES.find((m) => m.href === '/' + slug);
}
