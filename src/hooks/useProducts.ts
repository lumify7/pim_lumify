'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { ProductRow, ProductStatus } from '@/lib/products';
import type { AttributeOption } from '@/lib/attributes';

export function friendlyProductError(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe un producto con ese SKU.';
  if (e.code === '42501') return 'No tienes permiso para realizar esta acción.';
  return e.message;
}

export type FilterableAttribute = {
  id: string; code: string; name: string; type: string; options: AttributeOption[];
};
export type CategoryOption = { id: string; name: string; level: number; tree_name: string };
export type ChannelOption = { id: string; name: string };

const PAGE = 1000;

/** Listado de productos de la organización + datos auxiliares para filtros. */
export function useProducts(locale: string) {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [channels, setChannels] = useState<ChannelOption[]>([]);
  const [filterable, setFilterable] = useState<FilterableAttribute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    // PostgREST devuelve como máximo 1000 filas por petición: paginamos
    const all: ProductRow[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.rpc('product_list', { p_locale: locale }).range(from, from + PAGE - 1);
      if (error) {
        setError(friendlyProductError(error));
        return;
      }
      all.push(...((data ?? []) as unknown as ProductRow[]));
      if (!data || data.length < PAGE) break;
    }
    setProducts(all);
    setError(null);
  }, [supabase, locale]);

  const load = useCallback(async () => {
    const [cats, chs, attrs] = await Promise.all([
      supabase.from('categories').select('id, name, level, category_trees(name)').eq('organization_id', orgId).order('name'),
      supabase.from('channels').select('id, name').eq('organization_id', orgId).order('name'),
      supabase.from('attributes').select('id, code, name, type, options, attribute_groups(scope)')
        .eq('organization_id', orgId).eq('is_filterable', true).neq('status', 'archived').order('name'),
    ]);
    setCategories((cats.data ?? []).map((c) => ({
      id: c.id, name: c.name, level: c.level,
      tree_name: (c.category_trees as unknown as { name: string } | null)?.name ?? '',
    })));
    setChannels(chs.data ?? []);
    setFilterable((attrs.data ?? [])
      .filter((a) => (a.attribute_groups as { scope: string } | null)?.scope !== 'asset') // los metadatos DAM no filtran productos
      .map(({ attribute_groups: _g, ...a }) => ({ ...a, options: (Array.isArray(a.options) ? a.options : []) as AttributeOption[] })));
    await loadProducts();
    setLoading(false);
  }, [supabase, orgId, loadProducts]);

  useEffect(() => {
    load();
  }, [load]);

  async function createProduct(input: { sku: string; name: string; category_id: string | null }) {
    const { data, error } = await supabase.from('products')
      .insert({ ...input, organization_id: orgId, created_by: user.id, status: 'draft' })
      .select('id').single();
    if (error) return { error: friendlyProductError(error) };
    await loadProducts();
    return { id: data.id, error: null };
  }

  /** Cambia el estado de varios productos; devuelve los que no se pudieron cambiar. */
  async function bulkStatus(ids: string[], status: ProductStatus) {
    const failed: { id: string; reason: string }[] = [];
    if (status === 'published') {
      // Uno a uno: la base de datos rechaza los que no cumplen compliance
      for (const id of ids) {
        const { error } = await supabase.from('products').update({ status }).eq('id', id);
        if (error) failed.push({ id, reason: friendlyProductError(error) });
      }
    } else {
      const { error } = await supabase.from('products').update({ status }).in('id', ids);
      if (error) ids.forEach((id) => failed.push({ id, reason: friendlyProductError(error) }));
    }
    await loadProducts();
    return failed;
  }

  /** Publica o despublica en un canal; devuelve los que fallaron con su motivo. */
  async function publishToChannel(channelId: string, ids: string[], on: boolean) {
    const failed: { id: string; reason: string }[] = [];
    for (let i = 0; i < ids.length; i += 500) {
      const batch = ids.slice(i, i + 500);
      const { data, error } = await supabase.rpc('publish_products', { p_channel: channelId, p_products: batch, p_publish: on });
      if (error) batch.forEach((id) => failed.push({ id, reason: friendlyProductError(error) }));
      else ((data ?? []) as unknown as { id: string; ok: boolean; message?: string }[])
        .filter((r) => !r.ok).forEach((r) => failed.push({ id: r.id, reason: r.message ?? 'Error' }));
    }
    await loadProducts();
    return failed;
  }

  async function deleteProducts(ids: string[]) {
    const { error } = await supabase.from('products').delete().in('id', ids);
    if (error) return friendlyProductError(error);
    await loadProducts();
    return null;
  }

  return {
    products, categories, channels, filterable, loading, error,
    reload: loadProducts, createProduct, bulkStatus, deleteProducts, publishToChannel,
  };
}
