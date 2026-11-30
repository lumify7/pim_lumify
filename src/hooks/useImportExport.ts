'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Json } from '@/lib/types/database';
import { toLabels, type Attribute, type AttributeGroup, type AttributeOption } from '@/lib/attributes';
import type { Category, CategoryTree } from '@/lib/categories';
import { chunk, type ImportPayloadRow } from '@/lib/importExport';

export type IoLog = {
  id: string; type: 'import' | 'export' | 'template'; entity: string;
  status: 'processing' | 'completed' | 'completed_with_errors' | 'failed';
  file_name: string | null; rows_processed: number; rows_ok: number; rows_error: number;
  errors: { line?: number; sku?: string; code?: string; message?: string; reason?: string }[];
  created_at: string; user_name: string | null;
};

export type ImportResult = { line: number; sku: string; result: 'created' | 'updated' | 'error'; message: string | null };

export type ExportProduct = {
  id: string; sku: string; name: string; status: string; category_id: string | null;
  values: Record<string, Json>; // `${attributeId}|${locale}`
};

const PAGE = 1000;
const BATCH = 200;

export function useImportExport() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [trees, setTrees] = useState<CategoryTree[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [productCounts, setProductCounts] = useState<Record<string, number>>({});
  const [groups, setGroups] = useState<AttributeGroup[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [logs, setLogs] = useState<IoLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    const [{ data, error }, team] = await Promise.all([
      supabase.from('import_export_logs')
        .select('id, type, entity, status, file_name, rows_processed, rows_ok, rows_error, errors, created_at, created_by')
        .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(500),
      supabase.from('users').select('id, full_name, email').eq('organization_id', orgId),
    ]);
    if (error) return;
    const names = new Map((team.data ?? []).map((u) => [u.id, u.full_name || u.email]));
    setLogs((data ?? []).map(({ created_by, errors, ...l }) => ({
      ...l,
      errors: (Array.isArray(errors) ? errors : []) as IoLog['errors'],
      user_name: (created_by && names.get(created_by)) || null,
    })));
  }, [supabase, orgId]);

  const load = useCallback(async () => {
    const [tr, cats, counts, grps, attrs] = await Promise.all([
      supabase.from('category_trees').select('id, name').eq('organization_id', orgId).order('name'),
      supabase.from('categories').select('id, tree_id, parent_id, code, name, description, level, status, sort_order')
        .eq('organization_id', orgId).order('sort_order').order('name'),
      supabase.rpc('category_product_counts'),
      supabase.from('attribute_groups').select('id, name, sort_order').eq('organization_id', orgId).order('sort_order'),
      supabase.from('attributes')
        .select('id, code, name, labels, description, type, level, status, group_id, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, all_channels, options, regulation, sort_order')
        .eq('organization_id', orgId).neq('status', 'archived').order('sort_order').order('name'),
    ]);
    const err = tr.error || cats.error || grps.error || attrs.error;
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setTrees(tr.data ?? []);
    setCategories(cats.data ?? []);
    setProductCounts(Object.fromEntries((counts.data ?? []).map((c) => [c.category_id, Number(c.products)])));
    setGroups(grps.data ?? []);
    setAttributes((attrs.data ?? []).map((a) => ({
      ...a, labels: toLabels(a.labels), options: (Array.isArray(a.options) ? a.options : []) as AttributeOption[], channel_ids: [],
    })));
    await loadLogs();
    setError(null);
    setLoading(false);
  }, [supabase, orgId, loadLogs]);

  useEffect(() => {
    load();
  }, [load]);

  /** SKUs existentes de la empresa (para saber qué filas crean y cuáles actualizan). */
  async function fetchSkus(): Promise<Set<string>> {
    const skus = new Set<string>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.from('products').select('sku').eq('organization_id', orgId)
        .order('sku').range(from, from + PAGE - 1);
      if (error) throw error;
      (data ?? []).forEach((p) => skus.add(p.sku));
      if (!data || data.length < PAGE) break;
    }
    return skus;
  }

  /** Productos de unas categorías con todos sus valores, para exportar. */
  async function fetchProducts(categoryIds: string[]): Promise<ExportProduct[]> {
    const products: ExportProduct[] = [];
    for (const ids of chunk(categoryIds, 100)) {
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('products').select('id, sku, name, status, category_id')
          .eq('organization_id', orgId).in('category_id', ids).order('sku').range(from, from + PAGE - 1);
        if (error) throw error;
        (data ?? []).forEach((p) => products.push({ ...p, values: {} }));
        if (!data || data.length < PAGE) break;
      }
    }
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const ids of chunk(products.map((p) => p.id), 100)) {
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('product_attributes').select('product_id, attribute_id, locale, value')
          .in('product_id', ids).order('product_id').order('attribute_id').order('locale').range(from, from + PAGE - 1);
        if (error) throw error;
        (data ?? []).forEach((v) => {
          const p = byId.get(v.product_id);
          if (p) p.values[`${v.attribute_id}|${v.locale}`] = v.value;
        });
        if (!data || data.length < PAGE) break;
      }
    }
    return products.sort((a, b) => a.sku.localeCompare(b.sku));
  }

  async function logOperation(entry: {
    type: IoLog['type']; file_name: string; status: IoLog['status'];
    rows_processed: number; rows_ok: number; rows_error: number; errors?: Json;
  }) {
    await supabase.from('import_export_logs').insert({
      organization_id: orgId, entity: 'products', created_by: user.id, errors: entry.errors ?? [], ...entry,
    });
    await loadLogs();
  }

  /** Importa por lotes; `onProgress` recibe filas procesadas. */
  async function importRows(rows: ImportPayloadRow[], fileName: string, onProgress: (done: number) => void) {
    const results: ImportResult[] = [];
    for (const batch of chunk(rows, BATCH)) {
      const { data, error } = await supabase.rpc('import_products', { p_rows: batch as unknown as Json });
      if (error) {
        batch.forEach((r) => results.push({ line: r.line, sku: r.sku, result: 'error', message: error.message }));
      } else {
        results.push(...((data ?? []) as unknown as ImportResult[]));
      }
      onProgress(results.length);
    }
    return results;
  }

  return {
    trees, categories, productCounts, groups, attributes, logs, loading, error,
    reload: load, fetchSkus, fetchProducts, logOperation, importRows,
  };
}
