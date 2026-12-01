'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Json } from '@/lib/types/database';
import { toLabels, type Attribute, type AttributeOption } from '@/lib/attributes';
import { MAX_UPLOAD_BYTES, assetTypeOf, searchTerm, storagePath, type Asset } from '@/lib/dam';
import { friendlyStorageError as friendly, imageSize, uploadAssets, type UploadResult } from '@/lib/damUpload';

const BUCKET = 'assets';
const PAGE = 1000;

export type ProductRef = { id: string; sku: string; name: string };
export type { UploadResult };
export type AssetPatch = {
  file_name?: string; alt_text?: string | null; metadata?: Record<string, Json>;
  channel_ids?: string[]; product_ids?: string[];
};


export function useDam() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [assets, setAssets] = useState<Asset[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [metaAttributes, setMetaAttributes] = useState<Attribute[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const rows: Omit<Asset, 'products' | 'channel_ids'>[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('assets')
          .select('id, file_name, file_path, file_type, mime_type, size_bytes, width, height, alt_text, metadata, created_at, uploaded_by')
          .eq('organization_id', orgId).order('created_at', { ascending: false }).range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data ?? []).map((a) => ({ ...a, metadata: (a.metadata ?? {}) as Record<string, Json> })));
        if (!data || data.length < PAGE) break;
      }
      const links: { asset_id: string; is_main: boolean; products: ProductRef | null }[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('product_assets')
          .select('asset_id, is_main, products(id, sku, name)')
          .eq('organization_id', orgId).order('asset_id').order('product_id').range(from, from + PAGE - 1);
        if (error) throw error;
        links.push(...((data ?? []) as unknown as typeof links));
        if (!data || data.length < PAGE) break;
      }
      const [chs, achs, attrs, team] = await Promise.all([
        supabase.from('channels').select('id, name').eq('organization_id', orgId).order('name'),
        supabase.from('asset_channels').select('asset_id, channel_id').eq('organization_id', orgId),
        supabase.from('attributes')
          .select('id, code, name, labels, description, type, level, status, group_id, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, all_channels, options, regulation, sort_order, attribute_groups!inner(scope)')
          .eq('organization_id', orgId).eq('attribute_groups.scope', 'asset').neq('status', 'archived').order('sort_order').order('name'),
        supabase.from('users').select('id, full_name, email').eq('organization_id', orgId),
      ]);
      const byAsset = new Map<string, Asset['products']>();
      links.forEach((l) => {
        if (!l.products) return;
        byAsset.set(l.asset_id, [...(byAsset.get(l.asset_id) ?? []), { ...l.products, is_main: l.is_main }]);
      });
      const chByAsset = new Map<string, string[]>();
      (achs.data ?? []).forEach((c) => chByAsset.set(c.asset_id, [...(chByAsset.get(c.asset_id) ?? []), c.channel_id]));
      setAssets(rows.map((a) => ({ ...a, products: byAsset.get(a.id) ?? [], channel_ids: chByAsset.get(a.id) ?? [] })));
      setChannels(chs.data ?? []);
      setMetaAttributes((attrs.data ?? []).map(({ attribute_groups: _g, ...a }) => ({
        ...a, labels: toLabels(a.labels), options: (Array.isArray(a.options) ? a.options : []) as AttributeOption[], channel_ids: [],
      })));
      setNames(new Map((team.data ?? []).map((u) => [u.id, u.full_name || u.email])));
      setError(null);
    } catch (e) {
      setError(friendly(e as { message: string }));
    } finally {
      setLoading(false);
    }
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sube archivos (3 a la vez) y, opcionalmente, los vincula a productos y canales. */
  async function upload(files: File[], opts: { productIds?: string[]; channelIds?: string[] }, onEach?: (r: UploadResult) => void) {
    const results = await uploadAssets(supabase, orgId, user.id, files, opts, onEach);
    await load();
    return results;
  }

  /** Guarda datos, metadatos, canales y productos vinculados. Devuelve null o el error. */
  async function updateAsset(asset: Asset, patch: AssetPatch): Promise<string | null> {
    const row: { file_name?: string; alt_text?: string | null; metadata?: NonNullable<Json> } = {};
    if (patch.file_name !== undefined) row.file_name = patch.file_name;
    if (patch.alt_text !== undefined) row.alt_text = patch.alt_text;
    if (patch.metadata !== undefined) row.metadata = patch.metadata as NonNullable<Json>;
    if (Object.keys(row).length) {
      const { error } = await supabase.from('assets').update(row).eq('id', asset.id);
      if (error) return friendly(error);
    }
    if (patch.channel_ids) {
      const add = patch.channel_ids.filter((c) => !asset.channel_ids.includes(c));
      const del = asset.channel_ids.filter((c) => !patch.channel_ids!.includes(c));
      if (del.length) {
        const { error } = await supabase.from('asset_channels').delete().eq('asset_id', asset.id).in('channel_id', del);
        if (error) return friendly(error);
      }
      if (add.length) {
        const { error } = await supabase.from('asset_channels').insert(add.map((channel_id) => ({ asset_id: asset.id, channel_id, organization_id: orgId })));
        if (error) return friendly(error);
      }
    }
    if (patch.product_ids) {
      const current = asset.products.map((p) => p.id);
      const add = patch.product_ids.filter((p) => !current.includes(p));
      const del = current.filter((p) => !patch.product_ids!.includes(p));
      if (del.length) {
        const { error } = await supabase.from('product_assets').delete().eq('asset_id', asset.id).in('product_id', del);
        if (error) return friendly(error);
      }
      if (add.length) {
        const { error } = await supabase.from('product_assets').insert(add.map((product_id) => ({ product_id, asset_id: asset.id, organization_id: orgId })));
        if (error) return friendly(error);
      }
    }
    await load();
    return null;
  }

  /** Vincula varios activos a un producto (acción masiva). */
  async function linkToProduct(assetIds: string[], productId: string): Promise<string | null> {
    const rows = assetIds
      .filter((id) => !assets.find((a) => a.id === id)?.products.some((p) => p.id === productId))
      .map((asset_id) => ({ asset_id, product_id: productId, organization_id: orgId }));
    if (rows.length) {
      const { error } = await supabase.from('product_assets').insert(rows);
      if (error) return friendly(error);
    }
    await load();
    return null;
  }

  /** Sustituye el archivo manteniendo el activo (vínculos, metadatos e historial). */
  async function replaceFile(asset: Asset, file: File): Promise<string | null> {
    if (file.size > MAX_UPLOAD_BYTES) return 'El archivo supera el máximo de 500 MB.';
    const path = storagePath(orgId, asset.id, `${Date.now()}-${file.name}`);
    const type = assetTypeOf(file.name, file.type);
    const dims = type === 'image' ? await imageSize(file) : null;
    const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (up.error) return friendly(up.error);
    const { error } = await supabase.from('assets').update({
      file_path: path, file_type: type, mime_type: file.type || null, size_bytes: file.size,
      width: dims?.width ?? null, height: dims?.height ?? null,
    }).eq('id', asset.id);
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      return friendly(error);
    }
    await supabase.storage.from(BUCKET).remove([asset.file_path]);
    await load();
    return null;
  }

  /** Elimina activos: primero el registro (y sus vínculos) y después el archivo. */
  async function deleteAssets(ids: string[]): Promise<string | null> {
    const paths = assets.filter((a) => ids.includes(a.id)).map((a) => a.file_path);
    const { error } = await supabase.from('assets').delete().in('id', ids);
    if (error) return friendly(error);
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    await load();
    return null;
  }

  /** Busca productos por SKU o nombre (para vincular). */
  const searchProducts = useCallback(async (q: string): Promise<ProductRef[]> => {
    const t = searchTerm(q);
    let query = supabase.from('products').select('id, sku, name').eq('organization_id', orgId).order('sku').limit(20);
    if (t) query = query.or(`sku.ilike.%${t}%,name.ilike.%${t}%`);
    const { data } = await query;
    return data ?? [];
  }, [supabase, orgId]);

  return {
    assets, channels, metaAttributes, loading, error, reload: load,
    userName: (id: string | null) => (id ? names.get(id) ?? null : null),
    upload, updateAsset, linkToProduct, replaceFile, deleteAssets, searchProducts,
  };
}
