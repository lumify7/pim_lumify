'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';

export type Family = {
  id: string; code: string; name: string; description: string | null;
  regulation_codes: string[]; variant_axes: string[]; updated_at: string;
};
export type FamilyAttribute = { family_id: string; attribute_id: string; required: boolean; sort_order: number };
export type Regulation = {
  code: string; name: string; icon: string | null; description: string | null; applies_by_default: boolean;
  required_attributes: string[]; recommended_attributes: string[]; is_active: boolean; check_type: string;
};
export type FamilyAttrRef = { id: string; code: string; name: string; type: string; group_id: string | null; status: string };
export type FamilyGroupRef = { id: string; name: string; scope: string };

export const FAMILY_TEMPLATES = [
  { id: '', label: 'Vacía', hint: 'Sin atributos: los eliges tú.' },
  { id: 'general', label: 'General', hint: 'Descripciones. Solo regulaciones generales (Omnibus, accesibilidad, green claims).' },
  { id: 'textil', label: 'Textil y moda', hint: 'Composición, cuidado, país de fabricación, DPP. Aplica Reg. 1007/2011 y DPP/ESPR.' },
  { id: 'cosmetica', label: 'Cosmética y perfumería', hint: 'INCI, contenido nominal, persona responsable, PAO. Aplica Reg. (CE) 1223/2009.' },
] as const;

function friendly(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe una familia con ese código.';
  if (e.code === '42501') return 'No tienes permiso para gestionar familias.';
  if (e.code === '23514') return 'Código no válido: solo minúsculas, números y _.';
  return e.message;
}

/** Lista ligera de familias (para selectores en categorías y fichas). */
export function useFamilyList() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const [families, setFamilies] = useState<{ id: string; code: string; name: string }[]>([]);
  useEffect(() => {
    supabase.from('product_families').select('id, code, name').eq('organization_id', user.organization.id).order('name')
      .then(({ data }) => setFamilies(data ?? []));
  }, [supabase, user.organization.id]);
  return families;
}

export function useFamilies() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;
  const [families, setFamilies] = useState<Family[]>([]);
  const [links, setLinks] = useState<FamilyAttribute[]>([]);
  const [attributes, setAttributes] = useState<FamilyAttrRef[]>([]);
  const [groups, setGroups] = useState<FamilyGroupRef[]>([]);
  const [regulations, setRegulations] = useState<Regulation[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [withoutFamily, setWithoutFamily] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [f, l, a, g, r, u] = await Promise.all([
      supabase.from('product_families').select('id, code, name, description, regulation_codes, variant_axes, updated_at').eq('organization_id', orgId).order('name'),
      supabase.from('family_attributes').select('family_id, attribute_id, required, sort_order').eq('organization_id', orgId).order('sort_order'),
      supabase.from('attributes').select('id, code, name, type, group_id, status').eq('organization_id', orgId).order('sort_order').order('name'),
      supabase.from('attribute_groups').select('id, name, scope').eq('organization_id', orgId).order('sort_order').order('name'),
      supabase.from('compliance_regulations').select('code, name, icon, description, applies_by_default, required_attributes, recommended_attributes, is_active, check_type').order('sort_order'),
      supabase.rpc('family_usage'),
    ]);
    const err = f.error || l.error || a.error || g.error || r.error || u.error;
    if (err) setError(friendly(err));
    else {
      setError(null);
      setFamilies(f.data ?? []);
      setLinks(l.data ?? []);
      setAttributes(a.data ?? []);
      setGroups(g.data ?? []);
      setRegulations((r.data ?? []) as Regulation[]);
      const map: Record<string, number> = {};
      let none = 0;
      for (const row of u.data ?? []) {
        if (row.family_id) map[row.family_id] = Number(row.products); else none = Number(row.products);
      }
      setUsage(map);
      setWithoutFamily(none);
    }
    setLoading(false);
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  async function createFamily(input: { name: string; code: string; template: string }): Promise<{ id?: string; error: string | null }> {
    if (input.template) {
      const { data, error } = await supabase.rpc('create_family_from_template', { p_template: input.template, p_name: input.name, p_code: input.code });
      if (error) return { error: friendly(error) };
      await load();
      return { id: data as string, error: null };
    }
    const { data, error } = await supabase.from('product_families')
      .insert({ organization_id: orgId, name: input.name, code: input.code }).select('id').single();
    if (error) return { error: friendly(error) };
    await load();
    return { id: data.id, error: null };
  }

  /** Guarda nombre, descripción, regulaciones y la lista de atributos (con obligatorio y orden). */
  async function saveFamily(id: string, patch: { name: string; description: string | null; regulation_codes: string[]; variant_axes: string[] },
    attrs: { attribute_id: string; required: boolean }[]): Promise<string | null> {
    const up = await supabase.from('product_families').update(patch).eq('id', id);
    if (up.error) return friendly(up.error);
    const current = links.filter((l) => l.family_id === id);
    const keep = new Set(attrs.map((a) => a.attribute_id));
    const removed = current.filter((l) => !keep.has(l.attribute_id)).map((l) => l.attribute_id);
    if (removed.length) {
      const del = await supabase.from('family_attributes').delete().eq('family_id', id).in('attribute_id', removed);
      if (del.error) return friendly(del.error);
    }
    const changed = attrs.map((a, i) => ({ ...a, sort_order: i }))
      .filter((a) => {
        const c = current.find((l) => l.attribute_id === a.attribute_id);
        return !c || c.required !== a.required || c.sort_order !== a.sort_order;
      });
    if (changed.length) {
      const ins = await supabase.from('family_attributes').upsert(
        changed.map((a) => ({ family_id: id, attribute_id: a.attribute_id, organization_id: orgId, required: a.required, sort_order: a.sort_order })),
      );
      if (ins.error) return friendly(ins.error);
    }
    await load();
    return null;
  }

  async function deleteFamily(id: string): Promise<string | null> {
    const { error } = await supabase.from('product_families').delete().eq('id', id);
    if (error) return friendly(error);
    await load();
    return null;
  }

  return { families, links, attributes, groups, regulations, usage, withoutFamily, loading, error, createFamily, saveFamily, deleteFamily, reload: load };
}
