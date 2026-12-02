'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { friendlyProductError } from '@/hooks/useProducts';
import type { Json } from '@/lib/types/database';
import { toLabels, type Attribute, type AttributeGroup, type AttributeOption } from '@/lib/attributes';
import type { ComplianceIssue, ProductStatus } from '@/lib/products';
import { searchTerm, type AssetType } from '@/lib/dam';
import { uploadAssets, type UploadResult } from '@/lib/damUpload';

export type EditorProduct = {
  id: string; sku: string; name: string; status: ProductStatus; category_id: string | null; family_id: string | null;
  kind: ProductKind; parent_id: string | null;
  compliance_override: boolean; override_reason: string | null; override_at: string | null; override_by_name: string | null;
  completeness_score: number; quality_score: number;
};
export type ProductKind = 'simple' | 'parent' | 'variant';
export type ProductRef = { id: string; sku: string; name: string; kind: ProductKind };
export type VariantRow = { id: string; sku: string; name: string; status: ProductStatus; completeness_score: number; values: Record<string, Json> };
/** Datos de padre/variantes de la ficha. `parentValues`: key `${attributeId}|${locale}` → valor del padre. */
export type VariantContext = { parent: ProductRef | null; parentValues: ValueMap; variants: VariantRow[]; candidates: ProductRef[] };
export type NewVariant = { sku: string; name: string; values: Record<string, Json> };

export type EditorCompliance = { score: number; is_publishable: boolean; issues: ComplianceIssue[] };
export type HistoryItem = {
  id: number; field: string; locale: string; old_value: string | null; new_value: string | null;
  created_at: string; user_name: string | null;
};
export type EditorAsset = { id: string; file_name: string; file_type: AssetType; file_path: string; alt_text: string | null; is_main: boolean };
export type Regulation = {
  code: string; name: string; description: string | null; icon: string | null; deadline_label: string | null;
  applies_by_default: boolean; required_attributes: string[]; recommended_attributes: string[];
};
/** Datos para resolver la familia del producto (también con cambios sin guardar). */
export type FamilyContext = {
  categories: { id: string; parent_id: string | null; family_id: string | null }[];
  families: { id: string; name: string; regulation_codes: string[]; variant_axes: string[] }[];
  links: { family_id: string; attribute_id: string; required: boolean; sort_order: number }[];
};

/** key = `${attributeId}|${locale}` */
export type ValueMap = Record<string, Json>;
export const valueKey = (attributeId: string, locale: string) => `${attributeId}|${locale}`;

export function useProductEditor(productId: string | null) {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [product, setProduct] = useState<EditorProduct | null>(null);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [groups, setGroups] = useState<AttributeGroup[]>([]);
  const [values, setValues] = useState<ValueMap>({});
  const [compliance, setCompliance] = useState<EditorCompliance | null>(null);
  const [regulations, setRegulations] = useState<Regulation[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [variantCtx, setVariantCtx] = useState<VariantContext>({ parent: null, parentValues: {}, variants: [], candidates: [] });
  const [familyCtx, setFamilyCtx] = useState<FamilyContext>({ categories: [], families: [], links: [] });
  const [assets, setAssets] = useState<EditorAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    const [p, attrs, grps, vals, comp, regs, hist, ast, team, cats, fams, links, kids, cands] = await Promise.all([
      supabase.from('products').select('id, sku, name, status, category_id, family_id, kind, parent_id, compliance_override, override_reason, override_by, override_at, completeness_score, quality_score').eq('id', productId).single(),
      supabase.from('attributes')
        .select('id, code, name, labels, description, type, level, status, group_id, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, all_channels, options, regulation, sort_order')
        .eq('organization_id', orgId).eq('status', 'active').order('sort_order').order('name'),
      supabase.from('attribute_groups').select('id, name, sort_order, scope').eq('organization_id', orgId).order('sort_order'),
      supabase.from('product_attributes').select('attribute_id, locale, value').eq('product_id', productId),
      supabase.from('product_compliance').select('score, is_publishable, issues').eq('product_id', productId).maybeSingle(),
      supabase.from('compliance_regulations').select('code, name, description, icon, deadline_label, applies_by_default, required_attributes, recommended_attributes').eq('is_active', true).order('sort_order'),
      supabase.from('product_history').select('id, field, locale, old_value, new_value, created_at, user_id')
        .eq('product_id', productId).order('created_at', { ascending: false }).limit(100),
      supabase.from('product_assets').select('is_main, sort_order, created_at, assets(id, file_name, file_type, file_path, alt_text)')
        .eq('product_id', productId).order('sort_order').order('created_at'),
      supabase.from('users').select('id, full_name, email').eq('organization_id', orgId),
      supabase.from('categories').select('id, parent_id, family_id').eq('organization_id', orgId),
      supabase.from('product_families').select('id, name, regulation_codes, variant_axes').eq('organization_id', orgId).order('name'),
      supabase.from('family_attributes').select('family_id, attribute_id, required, sort_order').eq('organization_id', orgId),
      supabase.from('products').select('id, sku, name, status, completeness_score, product_attributes(attribute_id, locale, value)')
        .eq('parent_id', productId).order('sku'),
      supabase.from('products').select('id, sku, name, kind').eq('organization_id', orgId).neq('kind', 'variant').neq('id', productId).order('sku').limit(2000),
    ]);
    const names = new Map((team.data ?? []).map((u) => [u.id, u.full_name || u.email]));
    const err = p.error || attrs.error || grps.error || vals.error;
    if (err) {
      setError(friendlyProductError(err));
      setLoading(false);
      return;
    }
    const prod = p.data!;
    const { override_by, ...prodRest } = prod;
    setProduct({
      ...prodRest, kind: prod.kind as ProductKind, completeness_score: Number(prod.completeness_score),
      override_by_name: (override_by && names.get(override_by)) || null,
    });
    let parent: ProductRef | null = null;
    let parentValues: ValueMap = {};
    if (prod.parent_id) {
      const [pp, pv] = await Promise.all([
        supabase.from('products').select('id, sku, name, kind').eq('id', prod.parent_id).single(),
        supabase.from('product_attributes').select('attribute_id, locale, value').eq('product_id', prod.parent_id),
      ]);
      if (pp.data) parent = { ...pp.data, kind: pp.data.kind as ProductKind };
      parentValues = Object.fromEntries((pv.data ?? []).map((v) => [valueKey(v.attribute_id, v.locale), v.value]));
    }
    setVariantCtx({
      parent, parentValues,
      variants: (kids.data ?? []).map(({ product_attributes: pa, ...v }) => ({
        ...v, completeness_score: Number(v.completeness_score),
        values: Object.fromEntries((pa ?? []).map((x) => [valueKey(x.attribute_id, x.locale), x.value])),
      })),
      candidates: (cands.data ?? []).map((c) => ({ ...c, kind: c.kind as ProductKind })),
    });
    // Los atributos de grupos de activos (DAM) no forman parte de la ficha
    const assetGroups = new Set((grps.data ?? []).filter((g) => g.scope === 'asset').map((g) => g.id));
    setAttributes((attrs.data ?? []).filter((a) => !a.group_id || !assetGroups.has(a.group_id)).map((a) => ({
      ...a, labels: toLabels(a.labels), options: (Array.isArray(a.options) ? a.options : []) as AttributeOption[], channel_ids: [],
    })));
    setGroups((grps.data ?? []).filter((g) => g.scope !== 'asset'));
    setValues(Object.fromEntries((vals.data ?? []).map((v) => [valueKey(v.attribute_id, v.locale), v.value])));
    setCompliance(comp.data ? { ...comp.data, issues: (comp.data.issues ?? []) as unknown as ComplianceIssue[] } : null);
    setRegulations(regs.data ?? []);
    setFamilyCtx({ categories: cats.data ?? [], families: fams.data ?? [], links: links.data ?? [] });
    setHistory((hist.data ?? []).map(({ user_id, ...h }) => ({ ...h, user_name: (user_id && names.get(user_id)) || null })));
    setAssets((ast.data ?? []).flatMap((r) => (r.assets ? [{ ...r.assets, is_main: r.is_main }] : [])));
    setError(null);
    setLoading(false);
  }, [supabase, orgId, productId]);

  useEffect(() => {
    if (productId) load();
    else {
      setProduct(null);
      setValues({});
    }
  }, [productId, load]);

  /**
   * Guarda los datos base y los valores de atributos que han cambiado.
   * `changes`: key → nuevo valor (null = borrar).
   */
  async function save(base: Partial<Pick<EditorProduct, 'sku' | 'name' | 'category_id' | 'family_id' | 'kind' | 'parent_id'>>, changes: Record<string, Json | null>) {
    if (!product) return 'Producto no cargado';
    // Si pasa a ser variante de un producto simple, ese producto se convierte en padre
    if (base.kind === 'variant' && base.parent_id) {
      const target = variantCtx.candidates.find((c) => c.id === base.parent_id);
      if (target?.kind === 'simple') {
        const { error } = await supabase.from('products').update({ kind: 'parent' }).eq('id', target.id);
        if (error) return friendlyProductError(error);
      }
    }
    if (Object.keys(base).length) {
      const { error } = await supabase.from('products').update(base).eq('id', product.id);
      if (error) return friendlyProductError(error);
    }
    const upserts: { product_id: string; attribute_id: string; locale: string; organization_id: string; value: Json; updated_by: string }[] = [];
    const deletes: { attribute_id: string; locale: string }[] = [];
    for (const [key, value] of Object.entries(changes)) {
      const [attribute_id, locale] = key.split('|');
      if (value === null) deletes.push({ attribute_id, locale });
      else upserts.push({ product_id: product.id, attribute_id, locale, organization_id: orgId, value, updated_by: user.id });
    }
    if (upserts.length) {
      const { error } = await supabase.from('product_attributes').upsert(upserts, { onConflict: 'product_id,attribute_id,locale' });
      if (error) return friendlyProductError(error);
    }
    for (const d of deletes) {
      const { error } = await supabase.from('product_attributes').delete()
        .eq('product_id', product.id).eq('attribute_id', d.attribute_id).eq('locale', d.locale);
      if (error) return friendlyProductError(error);
    }
    await load();
    return null;
  }

  /** Crea variantes del producto (si era simple pasa a ser padre). Devuelve error o null. */
  async function createVariants(rows: NewVariant[], axes: string[]): Promise<string | null> {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.rpc('create_variants', { p_parent: product.id, p_rows: rows as unknown as Json, p_axes: axes });
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  /** Separa una variante de este padre: pasa a ser un producto simple. */
  async function unlinkVariant(id: string): Promise<string | null> {
    const { error } = await supabase.from('products').update({ parent_id: null, kind: 'simple' }).eq('id', id);
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  /** Publicación forzada (sin cumplir compliance), con motivo. */
  async function forcePublish(reason: string, publish: boolean): Promise<string | null> {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.rpc('force_publish', { p_product: product.id, p_reason: reason, p_publish: publish });
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  async function removeOverride(): Promise<string | null> {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.rpc('remove_compliance_override', { p_product: product.id });
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  async function setStatus(status: ProductStatus) {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.from('products').update({ status }).eq('id', product.id);
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  // ─── Activos vinculados ───────────────────────────────────────────
  async function setMainAsset(assetId: string) {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.rpc('set_main_asset', { p_product: product.id, p_asset: assetId });
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  async function unlinkAsset(assetId: string) {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.from('product_assets').delete().eq('product_id', product.id).eq('asset_id', assetId);
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  async function linkAssets(assetIds: string[]) {
    if (!product) return 'Producto no cargado';
    const current = new Set(assets.map((a) => a.id));
    const rows = assetIds.filter((id) => !current.has(id)).map((asset_id) => ({ asset_id, product_id: product.id, organization_id: orgId }));
    if (rows.length) {
      const { error } = await supabase.from('product_assets').insert(rows);
      if (error) return friendlyProductError(error);
    }
    await load();
    return null;
  }

  /** Busca activos del DAM por nombre (para vincular). */
  const searchAssets = useCallback(async (q: string) => {
    const t = searchTerm(q);
    let query = supabase.from('assets').select('id, file_name, file_type, file_path, alt_text')
      .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(40);
    if (t) query = query.ilike('file_name', `%${t}%`);
    const { data } = await query;
    return data ?? [];
  }, [supabase, orgId]);

  async function uploadToProduct(files: File[], _opts: { productIds?: string[]; channelIds?: string[] }, onEach?: (r: UploadResult) => void) {
    if (!product) return [];
    const results = await uploadAssets(supabase, orgId, user.id, files, { ..._opts, productIds: [product.id] }, onEach);
    await load();
    return results;
  }

  return {
    product, attributes, groups, values, compliance, regulations, history, assets, familyCtx, variantCtx, createVariants, unlinkVariant, forcePublish, removeOverride,
    loading, error, reload: load, save, setStatus,
    setMainAsset, unlinkAsset, linkAssets, searchAssets, uploadToProduct,
  };
}
