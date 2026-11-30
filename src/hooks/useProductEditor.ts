'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { friendlyProductError } from '@/hooks/useProducts';
import type { Json } from '@/lib/types/database';
import { toLabels, type Attribute, type AttributeGroup, type AttributeOption } from '@/lib/attributes';
import type { ComplianceIssue, ProductStatus } from '@/lib/products';

export type EditorProduct = {
  id: string; sku: string; name: string; status: ProductStatus; category_id: string | null;
  completeness_score: number; quality_score: number;
};
export type EditorCompliance = { score: number; is_publishable: boolean; issues: ComplianceIssue[] };
export type HistoryItem = {
  id: number; field: string; locale: string; old_value: string | null; new_value: string | null;
  created_at: string; user_name: string | null;
};
export type EditorAsset = { id: string; file_name: string; file_type: string; file_path: string; is_main: boolean };
export type Regulation = {
  code: string; name: string; description: string | null; icon: string | null; deadline_label: string | null;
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
  const [assets, setAssets] = useState<EditorAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    const [p, attrs, grps, vals, comp, regs, hist, ast, team] = await Promise.all([
      supabase.from('products').select('id, sku, name, status, category_id, completeness_score, quality_score').eq('id', productId).single(),
      supabase.from('attributes')
        .select('id, code, name, labels, description, type, level, status, group_id, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, all_channels, options, regulation, sort_order')
        .eq('organization_id', orgId).eq('status', 'active').order('sort_order').order('name'),
      supabase.from('attribute_groups').select('id, name, sort_order').eq('organization_id', orgId).order('sort_order'),
      supabase.from('product_attributes').select('attribute_id, locale, value').eq('product_id', productId),
      supabase.from('product_compliance').select('score, is_publishable, issues').eq('product_id', productId).maybeSingle(),
      supabase.from('compliance_regulations').select('code, name, description, icon, deadline_label').eq('is_active', true).order('sort_order'),
      supabase.from('product_history').select('id, field, locale, old_value, new_value, created_at, user_id')
        .eq('product_id', productId).order('created_at', { ascending: false }).limit(100),
      supabase.from('assets').select('id, file_name, file_type, file_path, is_main').eq('product_id', productId).order('sort_order'),
      supabase.from('users').select('id, full_name, email').eq('organization_id', orgId),
    ]);
    const names = new Map((team.data ?? []).map((u) => [u.id, u.full_name || u.email]));
    const err = p.error || attrs.error || grps.error || vals.error;
    if (err) {
      setError(friendlyProductError(err));
      setLoading(false);
      return;
    }
    setProduct({ ...p.data!, completeness_score: Number(p.data!.completeness_score) });
    setAttributes((attrs.data ?? []).map((a) => ({
      ...a, labels: toLabels(a.labels), options: (Array.isArray(a.options) ? a.options : []) as AttributeOption[], channel_ids: [],
    })));
    setGroups(grps.data ?? []);
    setValues(Object.fromEntries((vals.data ?? []).map((v) => [valueKey(v.attribute_id, v.locale), v.value])));
    setCompliance(comp.data ? { ...comp.data, issues: (comp.data.issues ?? []) as unknown as ComplianceIssue[] } : null);
    setRegulations(regs.data ?? []);
    setHistory((hist.data ?? []).map(({ user_id, ...h }) => ({ ...h, user_name: (user_id && names.get(user_id)) || null })));
    setAssets(ast.data ?? []);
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
  async function save(base: Partial<Pick<EditorProduct, 'sku' | 'name' | 'category_id'>>, changes: Record<string, Json | null>) {
    if (!product) return 'Producto no cargado';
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

  async function setStatus(status: ProductStatus) {
    if (!product) return 'Producto no cargado';
    const { error } = await supabase.from('products').update({ status }).eq('id', product.id);
    if (error) return friendlyProductError(error);
    await load();
    return null;
  }

  return {
    product, attributes, groups, values, compliance, regulations, history, assets,
    loading, error, reload: load, save, setStatus,
  };
}
