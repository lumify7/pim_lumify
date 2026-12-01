'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { normalize, type Category, type CategoryInput, type CategoryTree, type LifecycleStatus } from '@/lib/categories';

function friendlyError(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe una categoría o árbol con ese código o nombre.';
  if (e.code === '23503') return 'No se puede eliminar: tiene subcategorías. Elimínalas o muévelas primero.';
  if (e.code === '42501') return 'No tienes permiso para realizar esta acción.';
  return e.message;
}

export type ImportRow = { code: string; name: string; description: string; tree: string; parentCode: string; status: string };
export type ImportResult = { added: number; skipped: { code: string; reason: string }[] };

const VALID_STATUS: LifecycleStatus[] = ['active', 'draft', 'archived'];

export function useCategories() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [categories, setCategories] = useState<Category[]>([]);
  const [trees, setTrees] = useState<CategoryTree[]>([]);
  const [productCounts, setProductCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [cats, trs, counts] = await Promise.all([
      supabase.from('categories').select('id, tree_id, parent_id, code, name, description, level, status, sort_order, family_id').eq('organization_id', orgId),
      supabase.from('category_trees').select('id, name').eq('organization_id', orgId).order('created_at'),
      supabase.rpc('category_product_counts'),
    ]);
    const err = cats.error || trs.error || counts.error;
    if (err) {
      setError(friendlyError(err));
    } else {
      setCategories(cats.data ?? []);
      setTrees(trs.data ?? []);
      setProductCounts(Object.fromEntries((counts.data ?? []).map((c) => [c.category_id, Number(c.products)])));
    }
    setLoading(false);
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(op: PromiseLike<{ error: { code?: string; message: string } | null }>) {
    const { error } = await op;
    if (error) return friendlyError(error);
    await load();
    return null;
  }

  const createCategory = (input: CategoryInput) =>
    run(supabase.from('categories').insert({ ...input, organization_id: orgId }));

  const updateCategory = (id: string, input: CategoryInput) => {
    const { code: _code, ...rest } = input; // el código no se cambia
    return run(supabase.from('categories').update(rest).eq('id', id));
  };

  const deleteCategory = (id: string) => run(supabase.from('categories').delete().eq('id', id));

  async function createTree(name: string): Promise<{ id?: string; error: string | null }> {
    const { data, error } = await supabase.from('category_trees').insert({ name, organization_id: orgId }).select('id').single();
    if (error) return { error: friendlyError(error) };
    await load();
    return { id: data.id, error: null };
  }

  const deleteTree = (id: string) => run(supabase.from('category_trees').delete().eq('id', id));

  /**
   * Importa filas de CSV. Crea los árboles que no existan, respeta el orden
   * padre → hijo aunque el CSV venga desordenado y omite códigos ya existentes.
   */
  async function importRows(rows: ImportRow[], fileName: string, defaultTreeId: string): Promise<ImportResult> {
    const skipped: ImportResult['skipped'] = [];
    const insertedTrees = new Map<string, string>(); // id insertado → árbol
    const codeToId = new Map(categories.map((c) => [c.code.toLowerCase(), c.id]));
    const treeByName = new Map(trees.map((t) => [normalize(t.name), t.id]));
    const seen = new Set<string>();

    let pending = rows.filter((r) => {
      const key = r.code.toLowerCase();
      if (!r.code || !r.name) { skipped.push({ code: r.code || '(vacío)', reason: 'Falta código o nombre' }); return false; }
      if (codeToId.has(key)) { skipped.push({ code: r.code, reason: 'Ya existe' }); return false; }
      if (seen.has(key)) { skipped.push({ code: r.code, reason: 'Repetido en el archivo' }); return false; }
      seen.add(key);
      return true;
    });

    // Árboles nuevos
    for (const r of pending) {
      const key = normalize(r.tree);
      if (r.tree && !treeByName.has(key)) {
        const { data, error } = await supabase.from('category_trees').insert({ name: r.tree.trim(), organization_id: orgId }).select('id').single();
        if (!error && data) treeByName.set(key, data.id);
      }
    }

    let added = 0;
    // Inserta por oleadas: primero las que tienen padre resuelto
    while (pending.length) {
      const ready = pending.filter((r) => !r.parentCode || codeToId.has(r.parentCode.toLowerCase()));
      if (!ready.length) break;
      const payload = ready.map((r) => ({
        organization_id: orgId,
        code: r.code,
        name: r.name,
        description: r.description || null,
        tree_id: r.parentCode
          ? categories.find((c) => c.id === codeToId.get(r.parentCode.toLowerCase()))?.tree_id
            ?? treeByName.get(normalize(r.tree)) ?? defaultTreeId
          : treeByName.get(normalize(r.tree)) ?? defaultTreeId,
        parent_id: r.parentCode ? codeToId.get(r.parentCode.toLowerCase())! : null,
        status: (VALID_STATUS.includes(r.status as LifecycleStatus) ? r.status : 'draft') as LifecycleStatus,
      }));
      // Si el padre se creó en esta importación, su árbol es el del padre insertado
      for (const p of payload) {
        if (p.parent_id) {
          const parentRow = insertedTrees.get(p.parent_id);
          if (parentRow) p.tree_id = parentRow;
        }
      }
      const { data, error } = await supabase.from('categories').insert(payload as never).select('id, code, tree_id');
      if (error) {
        ready.forEach((r) => skipped.push({ code: r.code, reason: friendlyError(error) }));
      } else {
        for (const c of data ?? []) {
          codeToId.set(c.code.toLowerCase(), c.id);
          insertedTrees.set(c.id, c.tree_id);
        }
        added += data?.length ?? 0;
      }
      pending = pending.filter((r) => !ready.includes(r));
    }
    pending.forEach((r) => skipped.push({ code: r.code, reason: `Categoría padre "${r.parentCode}" no encontrada` }));

    // Registro en el historial de Import/Export (si el rol tiene permiso)
    await supabase.from('import_export_logs').insert({
      organization_id: orgId, type: 'import', entity: 'categories', file_name: fileName,
      status: skipped.length ? (added ? 'completed_with_errors' : 'failed') : 'completed',
      rows_processed: rows.length, rows_ok: added, rows_error: skipped.length,
      errors: skipped.slice(0, 200),
    });

    await load();
    return { added, skipped };
  }

  return {
    categories, trees, productCounts, loading, error, reload: load,
    createCategory, updateCategory, deleteCategory, createTree, deleteTree, importRows,
  };
}
