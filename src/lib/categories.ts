import type { Database } from '@/lib/types/database';

export type LifecycleStatus = Database['public']['Enums']['lifecycle_status'];

export type Category = {
  id: string;
  tree_id: string;
  parent_id: string | null;
  code: string;
  name: string;
  description: string | null;
  level: number;
  status: LifecycleStatus;
  sort_order: number;
  family_id: string | null;
};

export type CategoryTree = { id: string; name: string };

export type CategoryInput = {
  code: string;
  name: string;
  description: string | null;
  tree_id: string;
  parent_id: string | null;
  status: LifecycleStatus;
  family_id?: string | null;
};

export const CAT_STATUSES: { value: LifecycleStatus; label: string; tag: string }[] = [
  { value: 'active', label: 'Activa', tag: 'tag-green' },
  { value: 'draft', label: 'Borrador', tag: 'tag-amber' },
  { value: 'archived', label: 'Archivada', tag: 'tag-red' },
];

export function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Ordena un árbol en profundidad (padre seguido de sus hijos), por orden y nombre. */
export function depthFirst(categories: Category[]): Category[] {
  const byParent = new Map<string | null, Category[]>();
  for (const c of categories) {
    const key = c.parent_id && categories.some((p) => p.id === c.parent_id) ? c.parent_id : null;
    byParent.set(key, [...(byParent.get(key) ?? []), c]);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es'));
  const out: Category[] = [];
  const walk = (parent: string | null) => {
    for (const c of byParent.get(parent) ?? []) {
      out.push(c);
      walk(c.id);
    }
  };
  walk(null);
  return out;
}

/** Ids de una categoría y todos sus descendientes. */
export function descendantIds(categories: Category[], id: string): Set<string> {
  const result = new Set<string>([id]);
  let added = true;
  while (added) {
    added = false;
    for (const c of categories) {
      if (c.parent_id && result.has(c.parent_id) && !result.has(c.id)) {
        result.add(c.id);
        added = true;
      }
    }
  }
  return result;
}

/** Siguiente código libre con el patrón de la maqueta: CAT-001, CAT-002… */
export function suggestCode(categories: Category[]) {
  const max = categories.reduce((m, c) => {
    const n = /^CAT-(\d+)$/i.exec(c.code)?.[1];
    return n ? Math.max(m, parseInt(n, 10)) : m;
  }, 0);
  return `CAT-${String(max + 1).padStart(3, '0')}`;
}
