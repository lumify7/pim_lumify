'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Json } from '@/lib/types/database';
import { toLabels, type Attribute, type AttributeGroup, type AttributeOption } from '@/lib/attributes';
import type { Category, CategoryTree } from '@/lib/categories';
import {
  chunk, scopeCategoryIds,
  type ExportAsset, type ExportProduct, type ImportPayload, type IoEntity, type IoMode, type IoProfile, type ProfileConfig,
} from '@/lib/importExport';

export type IoLog = {
  id: string; type: 'import' | 'export' | 'template'; entity: string; profile_id: string | null;
  status: 'processing' | 'completed' | 'completed_with_errors' | 'failed';
  file_name: string | null; rows_processed: number; rows_ok: number; rows_error: number;
  errors: { line?: number; sku?: string; key?: string; code?: string; message?: string; reason?: string }[];
  created_at: string; user_name: string | null;
};

export type ImportResult = { line: number; key: string; result: 'created' | 'updated' | 'error'; message: string | null };
export type ProfileInput = Omit<IoProfile, 'id' | 'updated_at'>;

const PAGE = 1000;
const BATCH = 200;
const RPC: Record<IoEntity, 'import_products' | 'import_categories' | 'import_attributes' | 'import_attribute_options' | 'import_assets'> = {
  products: 'import_products',
  categories: 'import_categories',
  attributes: 'import_attributes',
  attribute_options: 'import_attribute_options',
  assets: 'import_assets',
};

function friendly(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe un perfil con ese nombre.';
  if (e.code === '42501') return 'No tienes permiso para realizar esta acción.';
  return e.message;
}

export function useImportExport() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [profiles, setProfiles] = useState<IoProfile[]>([]);
  const [trees, setTrees] = useState<CategoryTree[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [groups, setGroups] = useState<AttributeGroup[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [logs, setLogs] = useState<IoLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    const [{ data, error }, team] = await Promise.all([
      supabase.from('import_export_logs')
        .select('id, type, entity, profile_id, status, file_name, rows_processed, rows_ok, rows_error, errors, created_at, created_by')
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

  const loadProfiles = useCallback(async () => {
    const { data } = await supabase.from('io_profiles')
      .select('id, name, description, entity, usage, mode, config, updated_at')
      .eq('organization_id', orgId).order('entity').order('name');
    setProfiles((data ?? []).map((p) => ({ ...p, mode: p.mode as IoMode, config: (p.config ?? {}) as ProfileConfig })));
  }, [supabase, orgId]);

  /** Datos de referencia (categorías, atributos…). Se recargan tras cada importación. */
  const loadReference = useCallback(async () => {
    const [tr, cats, grps, attrs] = await Promise.all([
      supabase.from('category_trees').select('id, name').eq('organization_id', orgId).order('name'),
      supabase.from('categories').select('id, tree_id, parent_id, code, name, description, level, status, sort_order, family_id')
        .eq('organization_id', orgId).order('sort_order').order('name'),
      supabase.from('attribute_groups').select('id, name, sort_order, scope').eq('organization_id', orgId).order('sort_order'),
      supabase.from('attributes')
        .select('id, code, name, labels, description, type, level, status, group_id, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, all_channels, options, regulation, sort_order')
        .eq('organization_id', orgId).order('sort_order').order('name'),
    ]);
    const err = tr.error || cats.error || grps.error || attrs.error;
    if (err) {
      setError(err.message);
      return;
    }
    setTrees(tr.data ?? []);
    setCategories(cats.data ?? []);
    setGroups(grps.data ?? []);
    setAttributes((attrs.data ?? []).map((a) => ({
      ...a, labels: toLabels(a.labels), options: (Array.isArray(a.options) ? a.options : []) as AttributeOption[], channel_ids: [],
    })));
    setError(null);
  }, [supabase, orgId]);

  const load = useCallback(async () => {
    await Promise.all([loadReference(), loadProfiles(), loadLogs()]);
    setLoading(false);
  }, [loadReference, loadProfiles, loadLogs]);

  useEffect(() => {
    load();
  }, [load]);

  // ─── Perfiles ──────────────────────────────────────────────────────
  async function saveProfile(input: ProfileInput, id?: string): Promise<string | null> {
    const row = { ...input, config: input.config as NonNullable<Json> };
    const { error } = id
      ? await supabase.from('io_profiles').update(row).eq('id', id)
      : await supabase.from('io_profiles').insert({ ...row, organization_id: orgId, created_by: user.id });
    if (error) return friendly(error);
    await loadProfiles();
    return null;
  }

  async function createProfiles(list: ProfileInput[]): Promise<string | null> {
    const existing = new Set(profiles.map((p) => p.name.toLowerCase()));
    const rows = list.filter((p) => !existing.has(p.name.toLowerCase()))
      .map((p) => ({ ...p, config: p.config as NonNullable<Json>, organization_id: orgId, created_by: user.id }));
    if (!rows.length) return null;
    const { error } = await supabase.from('io_profiles').insert(rows);
    if (error) return friendly(error);
    await loadProfiles();
    return null;
  }

  async function deleteProfile(id: string): Promise<string | null> {
    const { error } = await supabase.from('io_profiles').delete().eq('id', id);
    if (error) return friendly(error);
    await loadProfiles();
    return null;
  }

  // ─── Lecturas para exportar / validar ──────────────────────────────
  async function paged<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await query(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      out.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
    return out;
  }

  /** Claves existentes de una entidad (para saber qué filas crean y cuáles actualizan). */
  async function fetchExistingKeys(entity: IoEntity): Promise<Set<string>> {
    if (entity === 'products') {
      const rows = await paged((f, t) => supabase.from('products').select('sku').eq('organization_id', orgId).order('sku').range(f, t));
      return new Set(rows.map((r) => r.sku));
    }
    if (entity === 'categories') return new Set(categories.map((c) => c.code));
    if (entity === 'attributes') return new Set(attributes.map((a) => a.code));
    if (entity === 'assets') {
      const rows = await paged((f, t) => supabase.from('assets').select('id').eq('organization_id', orgId).order('id').range(f, t));
      return new Set(rows.map((r) => r.id));
    }
    return new Set(attributes.flatMap((a) => a.options.map((o) => `${a.code}:${o.value}`)));
  }

  /** Productos del alcance de un perfil con todos sus valores. */
  async function fetchProducts(profile: IoProfile): Promise<ExportProduct[]> {
    const scope = scopeCategoryIds(profile, categories);
    const select = 'id, sku, name, status, category_id, kind, parent_id, family_id';
    const base: { id: string; sku: string; name: string; status: string; category_id: string | null; kind: string; parent_id: string | null; family_id: string | null }[] = [];
    if (scope) {
      for (const ids of chunk(Array.from(scope), 100)) {
        base.push(...await paged((f, t) => supabase.from('products').select(select).eq('organization_id', orgId).in('category_id', ids).order('sku').range(f, t)));
      }
    } else {
      base.push(...await paged((f, t) => supabase.from('products').select(select).eq('organization_id', orgId).order('sku').range(f, t)));
    }
    // SKU del padre (aunque el padre quede fuera del alcance) y código de familia
    const skuById = new Map(base.map((p) => [p.id, p.sku]));
    const missing = [...new Set(base.map((p) => p.parent_id).filter((id): id is string => Boolean(id && !skuById.has(id))))];
    for (const ids of chunk(missing, 100)) {
      const { data } = await supabase.from('products').select('id, sku').in('id', ids);
      (data ?? []).forEach((r) => skuById.set(r.id, r.sku));
    }
    const fams = await supabase.from('product_families').select('id, code').eq('organization_id', orgId);
    const famCode = new Map((fams.data ?? []).map((f) => [f.id, f.code]));
    const products: ExportProduct[] = base.map(({ parent_id, family_id, ...p }) => ({
      ...p, parent_sku: parent_id ? skuById.get(parent_id) ?? null : null, family_code: family_id ? famCode.get(family_id) ?? null : null, values: {},
    }));
    const byId = new Map(products.map((p) => [p.id, p]));
    const attrIds = new Set(attributes.filter((a) => (profile.config.attribute_codes ?? []).includes(a.code)).map((a) => a.id));
    if (attrIds.size) {
      for (const ids of chunk(products.map((p) => p.id), 100)) {
        const vals = await paged((f, t) => supabase.from('product_attributes').select('product_id, attribute_id, locale, value')
          .in('product_id', ids).in('attribute_id', Array.from(attrIds)).order('product_id').order('attribute_id').order('locale').range(f, t));
        vals.forEach((v) => {
          const p = byId.get(v.product_id);
          if (p) p.values[`${v.attribute_id}|${v.locale}`] = v.value;
        });
      }
    }
    // Cada padre seguido de sus variantes
    const key = (p: ExportProduct) => `${p.parent_sku ?? p.sku}\u0000${p.parent_sku ? p.sku : ''}`;
    return products.sort((a, b) => key(a).localeCompare(key(b)));
  }

  /** Activos con sus SKUs y canales, para exportar metadatos. */
  async function fetchAssets(): Promise<ExportAsset[]> {
    const [rows, links, chans, achs] = await Promise.all([
      paged((f, t) => supabase.from('assets').select('id, file_name, file_type, alt_text, metadata').eq('organization_id', orgId).order('created_at').range(f, t)),
      paged((f, t) => supabase.from('product_assets').select('asset_id, products(sku)').eq('organization_id', orgId).order('asset_id').order('product_id').range(f, t)),
      supabase.from('channels').select('id, name').eq('organization_id', orgId),
      paged((f, t) => supabase.from('asset_channels').select('asset_id, channel_id').eq('organization_id', orgId).order('asset_id').order('channel_id').range(f, t)),
    ]);
    const skus = new Map<string, string[]>();
    (links as unknown as { asset_id: string; products: { sku: string } | null }[]).forEach((l) => {
      if (l.products) skus.set(l.asset_id, [...(skus.get(l.asset_id) ?? []), l.products.sku]);
    });
    const chName = new Map((chans.data ?? []).map((c) => [c.id, c.name]));
    const chs = new Map<string, string[]>();
    achs.forEach((c) => chs.set(c.asset_id, [...(chs.get(c.asset_id) ?? []), chName.get(c.channel_id) ?? '']));
    return rows.map((a) => ({
      ...a, metadata: (a.metadata ?? {}) as Record<string, Json>, skus: skus.get(a.id) ?? [], channels: chs.get(a.id) ?? [],
    }));
  }

  async function logOperation(entry: {
    type: IoLog['type']; entity: IoEntity; profile_id: string | null; file_name: string; status: IoLog['status'];
    rows_processed: number; rows_ok: number; rows_error: number; errors?: Json;
  }) {
    const { errors, ...rest } = entry;
    await supabase.from('import_export_logs').insert({ ...rest, organization_id: orgId, created_by: user.id, errors: errors ?? [] });
    await loadLogs();
  }

  /** Importa por lotes con el importador de la entidad; `onProgress` recibe filas procesadas. */
  async function importRows(profile: IoProfile, rows: ImportPayload[], onProgress: (done: number) => void) {
    const results: ImportResult[] = [];
    for (const batch of chunk(rows, BATCH)) {
      const { data, error } = await supabase.rpc(RPC[profile.entity], { p_rows: batch as unknown as NonNullable<Json>, p_mode: profile.mode });
      if (error) {
        batch.forEach((r) => results.push({ line: r.line, key: '', result: 'error', message: error.message }));
      } else {
        results.push(...((data ?? []) as unknown as ImportResult[]));
      }
      onProgress(results.length);
    }
    await loadReference();
    return results;
  }

  return {
    profiles, trees, categories, groups, attributes, logs, loading, error,
    saveProfile, createProfiles, deleteProfile,
    fetchExistingKeys, fetchProducts, fetchAssets, logOperation, importRows,
  };
}
