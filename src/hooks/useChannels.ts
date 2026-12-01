'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Channel, ChannelInput } from '@/lib/channels';
import type { Json } from '@/lib/types/database';

export type ChannelStats = { published: number; unpublished: number; errors: number; attributes: number; pending: number };
export type SyncSummary = { processed: number; ok: number; failed: number; remaining: number; results: { sku: string; ok: boolean; message?: string }[] };
export type PublishResult = { id: string; sku: string; ok: boolean; message?: string };

const SELECT = 'id, name, type, connector, endpoint_url, description, locales, status, last_sync_at, api_key_hint, feed_enabled, feed_token_hint, feed_format, only_published, created_at, connector_kind, settings';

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
    const [chs, st, pend] = await Promise.all([
      supabase.from('channels').select(SELECT).eq('organization_id', orgId).order('name'),
      supabase.rpc('channel_stats'),
      supabase.rpc('channel_sync_pending'),
    ]);
    const pending = new Map((pend.data ?? []).map((p) => [p.channel_id, Number(p.pending)]));
    if (chs.error) setError(friendlyChannelError(chs.error));
    else {
      setChannels((chs.data ?? []) as unknown as Channel[]);
      setError(null);
    }
    setStats(Object.fromEntries((st.data ?? []).map((s) => [s.channel_id, {
      published: Number(s.published), unpublished: Number(s.unpublished), errors: Number(s.errors), attributes: Number(s.attributes),
      pending: pending.get(s.channel_id) ?? 0,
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
      settings: input.settings as unknown as NonNullable<Json>,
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

  /** Llama a la Edge Function de sincronización (solo servidor accede a las credenciales). */
  async function invokeSync(channelId: string, action: 'test' | 'sync') {
    const { data, error } = await supabase.functions.invoke('channel-sync', { body: { channel_id: channelId, action } });
    if (error) {
      let msg = error.message;
      try {
        const body = await (error as { context?: Response }).context?.json();
        if (body?.error) msg = body.error;
      } catch { /* sin cuerpo */ }
      throw new Error(msg);
    }
    return data;
  }

  async function testConnection(channelId: string): Promise<{ ok: boolean; message: string }> {
    try {
      const res = await invokeSync(channelId, 'test');
      return { ok: Boolean(res?.ok), message: res?.message ?? '' };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    } finally {
      await load();
    }
  }

  /** Sincroniza todo lo pendiente en lotes; `onProgress` recibe el acumulado. */
  async function syncChannel(channelId: string, onProgress?: (s: SyncSummary) => void): Promise<SyncSummary & { error?: string }> {
    const total: SyncSummary = { processed: 0, ok: 0, failed: 0, remaining: 0, results: [] };
    try {
      for (let i = 0; i < 200; i++) {
        const res = await invokeSync(channelId, 'sync') as SyncSummary;
        total.processed += res.processed;
        total.ok += res.ok;
        total.failed += res.failed;
        total.remaining = res.remaining;
        total.results.push(...res.results);
        onProgress?.({ ...total });
        if (!res.processed || !res.remaining) break;
      }
      return total;
    } catch (e) {
      return { ...total, error: (e as Error).message };
    } finally {
      await load();
    }
  }

  /** Productos publicados en un canal (para el detalle). */
  async function channelProducts(channelId: string) {
    const { data } = await supabase.from('product_channel_publish')
      .select('status, published_at, error_message, updated_at, external_url, needs_sync, products(id, sku, name, status)')
      .eq('channel_id', channelId).order('updated_at', { ascending: false }).limit(500);
    return (data ?? []).flatMap((r) => (r.products ? [{ ...r.products, publish_status: r.status, published_at: r.published_at, error_message: r.error_message, updated_at: r.updated_at, external_url: r.external_url, needs_sync: r.needs_sync }] : []));
  }

  return { channels, stats, loading, error, reload: load, saveChannel, clearCredentials, rotateFeedToken, deleteChannel, publish, channelProducts, testConnection, syncChannel };
}
