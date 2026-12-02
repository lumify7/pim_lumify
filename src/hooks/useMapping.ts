'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Json } from '@/lib/types/database';
import { orgLocales } from '@/lib/locales';
import { optionLabel, type AttributeOption } from '@/lib/attributes';
import { BASE_FIELDS, evaluateProduct, type MappingProduct, type ProductReadiness, type Rule, type TargetField, type TemplateId } from '@/lib/mapping';
import type { Value } from '@/lib/formulas';

export type MappingProfile = {
  id: string; name: string; description: string | null; template: TemplateId; channel_id: string | null;
  locale: string | null; category_id: string | null; only_published: boolean;
  target_fields: TargetField[]; rules: Record<string, Rule>; block_publish: boolean; is_active: boolean;
  last_run_at: string | null; last_ready: number | null; last_total: number | null; updated_at: string;
};
export type ProfileInput = Omit<MappingProfile, 'id' | 'last_run_at' | 'last_ready' | 'last_total' | 'updated_at'>;
export type SourceField = { code: string; name: string; type: string; localizable: boolean };
type Cat = { id: string; parent_id: string | null; name: string; code: string };

const PAGE = 1000;
const COLS = 'id, name, description, template, channel_id, locale, category_id, only_published, target_fields, rules, block_publish, is_active, last_run_at, last_ready, last_total, updated_at';

function friendly(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe un perfil con ese nombre.';
  if (e.code === '42501') return 'No tienes permiso para realizar esta acción.';
  return e.message;
}

export function useMapping() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;
  const locales = orgLocales(user.organization.locales);

  const [profiles, setProfiles] = useState<MappingProfile[]>([]);
  const [attributes, setAttributes] = useState<SourceField[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, a, c, ch] = await Promise.all([
      supabase.from('mapping_profiles').select(COLS).eq('organization_id', orgId).order('name'),
      supabase.from('attributes').select('code, name, type, is_localizable').eq('organization_id', orgId).neq('status', 'archived').order('name'),
      supabase.from('categories').select('id, parent_id, name, code').eq('organization_id', orgId).order('name'),
      supabase.from('channels').select('id, name').eq('organization_id', orgId).order('name'),
    ]);
    if (p.error) setError(friendly(p.error));
    else setError(null);
    setProfiles((p.data ?? []) as unknown as MappingProfile[]);
    setAttributes((a.data ?? []).map((x) => ({ code: x.code, name: x.name, type: x.type, localizable: x.is_localizable })));
    setCategories(c.data ?? []);
    setChannels(ch.data ?? []);
    setLoading(false);
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Campos disponibles en reglas y fórmulas: base + atributos + traducciones @IDIOMA. */
  const sourceFields = useMemo(() => {
    const out: { code: string; label: string }[] = [
      { code: 'sku', label: 'SKU' }, { code: 'nombre', label: 'Nombre' }, { code: 'categoria', label: 'Categoría' },
      { code: 'categoria_codigo', label: 'Código de categoría' }, { code: 'estado', label: 'Estado' },
      { code: 'sku_padre', label: 'SKU del padre (variantes)' }, { code: 'tipo', label: 'Tipo (simple / padre / variante)' },
    ];
    for (const a of attributes) {
      out.push({ code: a.code, label: a.name });
      if (a.type === 'select' || a.type === 'multiselect') out.push({ code: `${a.code}_codigo`, label: `${a.name} (código interno)` });
      if (a.localizable) locales.slice(1).forEach((l) => out.push({ code: `${a.code}@${l}`, label: `${a.name} (${l})` }));
    }
    return out;
  }, [attributes, locales]);
  const knownFields = useMemo(() => new Set(sourceFields.map((f) => f.code)), [sourceFields]);

  async function saveProfile(input: ProfileInput, id?: string) {
    const row = { ...input, target_fields: input.target_fields as unknown as NonNullable<Json>, rules: input.rules as unknown as NonNullable<Json> };
    const res = id
      ? await supabase.from('mapping_profiles').update(row).eq('id', id).select('id').single()
      : await supabase.from('mapping_profiles').insert({ ...row, organization_id: orgId, created_by: user.id }).select('id').single();
    if (res.error) return { error: friendly(res.error) };
    await load();
    return { id: res.data.id as string, error: null };
  }

  async function deleteProfile(id: string) {
    const { error } = await supabase.from('mapping_profiles').delete().eq('id', id);
    if (error) return friendly(error);
    await load();
    return null;
  }

  /** Productos del alcance del perfil con sus valores (idioma del perfil + traducciones @IDIOMA). */
  const fetchProducts = useCallback(async (profile: Pick<MappingProfile, 'category_id' | 'only_published' | 'locale'>, onlyIds?: string[]): Promise<MappingProduct[]> => {
    let scope: string[] | null = null;
    if (profile.category_id) {
      scope = [profile.category_id];
      for (let grew = true; grew;) {
        grew = false;
        for (const c of categories) if (c.parent_id && scope.includes(c.parent_id) && !scope.includes(c.id)) { scope.push(c.id); grew = true; }
      }
    }
    type Row = { id: string; sku: string; name: string; status: string; category_id: string | null; kind: string; parent_id: string | null };
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = supabase.from('products').select('id, sku, name, status, category_id, kind, parent_id').eq('organization_id', orgId).order('sku').range(from, from + PAGE - 1);
      if (scope) q = q.in('category_id', scope);
      if (profile.only_published) q = q.eq('status', 'published');
      if (onlyIds) q = q.in('id', onlyIds);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
    // Un padre con variantes no se vende tal cual: se evalúan sus variantes (con lo que heredan de él)
    let parentsWithKids = new Set<string>();
    if (!onlyIds) {
      const kids: { parent_id: string | null }[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data } = await supabase.from('products').select('parent_id').eq('organization_id', orgId).not('parent_id', 'is', null).order('id').range(from, from + PAGE - 1);
        kids.push(...(data ?? []));
        if (!data || data.length < PAGE) break;
      }
      parentsWithKids = new Set(kids.map((k) => k.parent_id!));
    }
    const selected = rows.filter((p) => !(p.kind === 'parent' && parentsWithKids.has(p.id)));

    const catById = new Map(categories.map((c) => [c.id, c]));
    const attrById = new Map<string, { code: string; localizable: boolean; level: string; options: AttributeOption[] | null }>();
    {
      const { data } = await supabase.from('attributes').select('id, code, is_localizable, level, type, options').eq('organization_id', orgId);
      (data ?? []).forEach((a) => attrById.set(a.id, {
        code: a.code, localizable: a.is_localizable, level: a.level,
        options: a.type === 'select' || a.type === 'multiselect' ? ((Array.isArray(a.options) ? a.options : []) as AttributeOption[]) : null,
      }));
    }
    // Listas: en las reglas se usa la etiqueta (en el idioma) y el código queda en <atributo>_codigo
    const shown = (a: { options: AttributeOption[] | null }, v: Value, locale: string): Value => {
      if (!a.options) return v;
      const one = (x: Value) => {
        const o = a.options!.find((op) => op.value === String(x));
        return o ? optionLabel(o, locale) : x;
      };
      return Array.isArray(v) ? v.map(one) : v === null || v === undefined ? v : one(v);
    };
    const inheritable = new Set([...attrById.values()].filter((a) => a.level !== 'sku').map((a) => a.code));
    const base = profile.locale || locales[0];

    // Padres de las variantes (aunque no estén en el alcance), para heredar sus valores
    const parentIds = [...new Set(selected.map((p) => p.parent_id).filter((id): id is string => Boolean(id)))];
    const parentInfo = new Map<string, { sku: string; values: Record<string, Value> }>();
    rows.forEach((r) => parentIds.includes(r.id) && parentInfo.set(r.id, { sku: r.sku, values: {} }));
    const missing = parentIds.filter((id) => !parentInfo.has(id));
    for (let i = 0; i < missing.length; i += 100) {
      const { data } = await supabase.from('products').select('id, sku').in('id', missing.slice(i, i + 100));
      (data ?? []).forEach((r) => parentInfo.set(r.id, { sku: r.sku, values: {} }));
    }

    const products: MappingProduct[] = selected.map((p) => ({
      id: p.id, sku: p.sku, name: p.name, status: p.status, kind: p.kind,
      parent_sku: p.parent_id ? parentInfo.get(p.parent_id)?.sku ?? null : null,
      category: catById.get(p.category_id ?? '')?.name ?? null, category_code: catById.get(p.category_id ?? '')?.code ?? null,
      values: {},
    }));
    const targets = new Map<string, Record<string, Value>>(products.map((p) => [p.id, p.values]));
    parentInfo.forEach((info, id) => { if (!targets.has(id)) targets.set(id, info.values); });
    const ids = [...targets.keys()];
    for (let i = 0; i < ids.length; i += 100) {
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('product_attributes').select('product_id, attribute_id, locale, value')
          .in('product_id', ids.slice(i, i + 100)).order('product_id').order('attribute_id').order('locale').range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        for (const v of data ?? []) {
          const vals = targets.get(v.product_id); const a = attrById.get(v.attribute_id);
          if (!vals || !a) continue;
          const raw = v.value as Value;
          if (a.options) vals[`${a.code}_codigo`] = raw;
          if (!a.localizable || v.locale === '') {
            vals[a.code] = shown(a, raw, base);
            if (a.options) locales.forEach((l) => { vals[`${a.code}@${l}`] = shown(a, raw, l); });
          } else {
            vals[`${a.code}@${v.locale}`] = shown(a, raw, v.locale);
            if (v.locale === base) vals[a.code] = shown(a, raw, base);
            else if (v.locale === locales[0] && vals[a.code] === undefined) vals[a.code] = shown(a, raw, base);
          }
        }
        if (!data || data.length < PAGE) break;
      }
    }
    // Herencia: lo que la variante no tiene lo toma del padre (salvo atributos de nivel sku)
    for (const p of products) {
      const parentId = selected.find((r) => r.id === p.id)?.parent_id;
      const pv = parentId ? targets.get(parentId) : undefined;
      if (!pv) continue;
      for (const [k, v] of Object.entries(pv)) {
        if (p.values[k] === undefined && inheritable.has(k.split('@')[0].replace(/_codigo$/, ''))) p.values[k] = v;
      }
    }
    return products;
  }, [supabase, orgId, categories, locales]);

  /** Calcula la readiness de todo el alcance y guarda los resultados. */
  async function runReadiness(profile: MappingProfile, onProgress?: (done: number, total: number) => void) {
    const products = await fetchProducts(profile);
    const results: ProductReadiness[] = products.map((p) => evaluateProduct(profile.target_fields, profile.rules, p));
    const rows = results.map((r) => ({
      profile_id: profile.id, product_id: r.product_id, organization_id: orgId, ready: r.ready,
      issues: r.issues as unknown as NonNullable<Json>, computed_at: new Date().toISOString(),
    }));
    await supabase.from('mapping_readiness').delete().eq('profile_id', profile.id);
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from('mapping_readiness').upsert(rows.slice(i, i + 500));
      if (error) throw new Error(friendly(error));
      onProgress?.(Math.min(i + 500, rows.length), rows.length);
    }
    await supabase.from('mapping_profiles').update({
      last_run_at: new Date().toISOString(), last_ready: results.filter((r) => r.ready).length, last_total: results.length,
    }).eq('id', profile.id);
    await load();
    return { products, results };
  }

  return {
    profiles, attributes, categories, channels, locales, sourceFields, knownFields, loading, error,
    reload: load, saveProfile, deleteProfile, fetchProducts, runReadiness, BASE_FIELDS,
  };
}
