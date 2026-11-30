'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Channel, ChannelInput } from '@/lib/channels';

export type ChannelStats = { published: number; unpublished: number; errors: number; attributes: number };
export type PublishResult = { id: string; sku: string; ok: boolean; message?: string };

const SELECT = 'id, name, type, connector, endpoint_url, description, locales, status, last_sync_at, api_key_hint, feed_enabled, feed_token_hint, feed_format, only_published, created_at';

export function friendlyChannelError(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe un canal con ese nombre.';
  if (e.code === '42501') return 'No tienes permiso para realizar esta acción.';
  return e.message;
}

/** Canales de la organización + métricas. */
export function useChannels() {
  const supabase = useMemo(() => createClient(), []);
  const orgId = useCurrentUser().organization.id;
  const [channels, setChannels] = useState<Channel[]>([]);
  const [stats, setStats] = useState<Record<string, ChannelStats>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [chs, st] = await Promise.all([
      supabase.from('channels').select(SELECT).eq('organization_id', orgId).order('name'),
      supabase.rpc('channel_stats'),
    ]);
    if (chs.error) setError(friendlyChannelError(chs.error));
    else {
      setChannels((chs.data ?? []) as Channel[]);
      setError(null);
    }
    setStats(Object.fromEntries((st.data ?? []).map((s) => [s.channel_id, {
      published: Number(s.published), unpublished: Number(s.unpublished), errors: Number(s.errors), attributes: Number(s.attributes),
    }])));
    setLoading(false);
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Crea o actualiza; si llegan credenciales se guardan en Vault. Devuelve el id o el error. */
  async function saveChannel(input: ChannelInput, id: string | null, credentials?: { apiKey: string; apiSecret: string }) {
    const row = {
      ...input,
      connector: input.connector?.trim() || null,
      endpoint_url: input.endpoint_url?.trim() || null,
      description: input.description?.trim() || null,
    };
    const res = id
      ? await supabase.from('channels').update(row).eq('id', id).select('id').single()
      : await supabase.from('channels').insert({ ...row, organization_id: orgId }).select('id').single();
    if (res.error) return { error: friendlyChannelError(res.error) };
    const channelId = res.data.id;
    if (credentials?.apiKey.trim()) {
      const { error } = await supabase.rpc('set_channel_credentials', {
        p_channel: channelId, p_api_key: credentials.apiKey, p_api_secret: credentials.apiSecret || undefined,
      });
      if (error) {
        await load();
        return { error: `Canal guardado, pero no las credenciales: ${friendlyChannelError(error)}` };
      }
    }
    await load();
    return { id: channelId, error: null };
  }

  async function clearCredentials(id: string) {
    const { error } = await supabase.rpc('clear_channel_credentials', { p_channel: id });
    await load();
    return error ? friendlyChannelError(error) : null;
  }

  /** Genera un token nuevo para el feed (el anterior deja de funcionar). Solo se muestra una vez. */
  async function rotateFeedToken(id: string) {
    const { data, error } = await supabase.rpc('rotate_feed_token', { p_channel: id });
    await load();
    return error ? { error: friendlyChannelError(error) } : { token: data as string, error: null };
  }

  async function deleteChannel(id: string) {
    const { error } = await supabase.from('channels').delete().eq('id', id);
    if (error) return friendlyChannelError(error);
    await load();
    return null;
  }

  /** Publica o despublica productos en un canal (en lotes de 500). */
  async function publish(channelId: string, productIds: string[], publish: boolean): Promise<PublishResult[]> {
    const out: PublishResult[] = [];
    for (let i = 0; i < productIds.length; i += 500) {
      const { data, error } = await supabase.rpc('publish_products', { p_channel: channelId, p_products: productIds.slice(i, i + 500), p_publish: publish });
      if (error) productIds.slice(i, i + 500).forEach((id) => out.push({ id, sku: '', ok: false, message: friendlyChannelError(error) }));
      else out.push(...((data ?? []) as unknown as PublishResult[]));
    }
    await load();
    return out;
  }

  /** Productos publicados en un canal (para el detalle). */
  async function channelProducts(channelId: string) {
    const { data } = await supabase.from('product_channel_publish')
      .select('status, published_at, error_message, updated_at, products(id, sku, name, status)')
      .eq('channel_id', channelId).order('updated_at', { ascending: false }).limit(500);
    return (data ?? []).flatMap((r) => (r.products ? [{ ...r.products, publish_status: r.status, published_at: r.published_at, error_message: r.error_message, updated_at: r.updated_at }] : []));
  }

  return { channels, stats, loading, error, reload: load, saveChannel, clearCredentials, rotateFeedToken, deleteChannel, publish, channelProducts };
}
