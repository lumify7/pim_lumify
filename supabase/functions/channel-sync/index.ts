// Edge Function «channel-sync»: prueba la conexión y sincroniza productos con
// Shopify, WooCommerce o PrestaShop. Es el único sitio que lee las credenciales
// del canal (Vault), con el rol service_role.
//
// POST { channel_id: uuid, action: 'test' | 'sync' }  (Authorization: Bearer <JWT del usuario>)
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { CONNECTORS, syncItem, type ConnectorContext, type SyncItem } from './connectors.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const BATCH = 10;
const IMAGE_URL_TTL = 60 * 60 * 24 * 7; // 7 días para que la tienda descargue las imágenes

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  let input: { channel_id?: string; action?: string };
  try {
    input = await req.json();
  } catch {
    return json({ error: 'Petición no válida' }, 400);
  }
  const channelId = input.channel_id ?? '';
  const action = input.action === 'test' ? 'test' : 'sync';
  if (!/^[0-9a-f-]{36}$/i.test(channelId)) return json({ error: 'Canal no válido' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  // 1) El usuario debe poder editar canales de la empresa del canal (RLS con su JWT)
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: allowed, error: permError } = await asUser.rpc('can_sync_channel', { p_channel: channelId });
  if (permError || !allowed) return json({ error: 'No tienes permiso para sincronizar este canal' }, 403);

  // 2) Con service_role: credenciales y productos pendientes
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const [{ data: secret }, { data: payload, error: payloadError }] = await Promise.all([
    admin.rpc('channel_secret_for_sync', { p_channel: channelId }),
    admin.rpc('channel_sync_payload', { p_channel: channelId, p_limit: action === 'test' ? 1 : BATCH }),
  ]);
  if (payloadError || !payload) return json({ error: payloadError?.message ?? 'Canal no encontrado' }, 404);
  const ch = payload.channel as { kind: string; endpoint: string | null; settings: Record<string, unknown>; only_published: boolean };
  if (!(ch.kind in CONNECTORS)) return json({ error: 'Este canal no tiene un conector de tienda configurado' }, 400);
  if (!ch.endpoint) return json({ error: 'Falta la URL de la tienda en la configuración del canal' }, 400);

  const ctx: ConnectorContext = {
    kind: ch.kind as ConnectorContext['kind'],
    endpoint: ch.endpoint,
    creds: (secret ?? {}) as ConnectorContext['creds'],
    settings: (ch.settings ?? {}) as ConnectorContext['settings'],
    onlyPublished: ch.only_published,
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(25_000) }),
  };

  if (action === 'test') {
    try {
      const message = await CONNECTORS[ctx.kind].test(ctx);
      await admin.rpc('channel_connection_result', { p_channel: channelId, p_ok: true, p_synced: false });
      return json({ ok: true, message });
    } catch (e) {
      await admin.rpc('channel_connection_result', { p_channel: channelId, p_ok: false, p_synced: false });
      return json({ ok: false, message: (e as Error).message });
    }
  }

  // 3) Sincronizar el lote
  type RawImages = { images: { path: string; alt: string | null }[] };
  type RawVariant = Omit<NonNullable<SyncItem['variants']>[number], 'images'> & RawImages;
  const items = (payload.items ?? []) as (Omit<SyncItem, 'images' | 'variants'> & RawImages & { variants?: RawVariant[] })[];
  const paths = [...new Set(items.flatMap((i) => [...i.images, ...(i.variants ?? []).flatMap((v) => v.images)].map((im) => im.path)))];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await admin.storage.from('assets').createSignedUrls(paths, IMAGE_URL_TTL);
    (data ?? []).forEach((d) => d.path && d.signedUrl && signed.set(d.path, d.signedUrl));
  }

  const results: { sku: string; ok: boolean; message?: string }[] = [];
  for (const raw of items) {
    const sign = (list: RawImages['images']) => list.flatMap((im) => (signed.has(im.path) ? [{ url: signed.get(im.path)!, alt: im.alt }] : []));
    const item: SyncItem = { ...raw, images: sign(raw.images), variants: (raw.variants ?? []).map((v) => ({ ...v, images: sign(v.images) })) };
    try {
      const out = await syncItem(ctx, item);
      await admin.rpc('channel_sync_result', {
        p_channel: channelId, p_product: item.product_id, p_ok: true,
        p_external_id: out?.external_id ?? undefined, p_external_url: out?.external_url ?? undefined,
      });
      results.push({ sku: item.sku, ok: true });
    } catch (e) {
      const message = (e as Error).message;
      await admin.rpc('channel_sync_result', { p_channel: channelId, p_product: item.product_id, p_ok: false, p_message: message });
      results.push({ sku: item.sku, ok: false, message });
    }
  }
  const failed = results.filter((r) => !r.ok).length;
  if (results.length) {
    await admin.rpc('channel_connection_result', { p_channel: channelId, p_ok: failed < results.length, p_synced: true });
  }
  const remaining = Math.max(0, Number(payload.remaining ?? 0) - results.length);
  return json({ processed: results.length, ok: results.length - failed, failed, remaining, results });
});
