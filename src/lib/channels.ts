/** Utilidades puras del módulo de Canales. */
import type { Database, Json } from '@/lib/types/database';
import { toCsv } from '@/lib/csv';

export type ChannelType = Database['public']['Enums']['channel_type'];
export type ChannelStatus = Database['public']['Enums']['channel_status'];

export type Channel = {
  id: string; name: string; type: ChannelType; connector: string | null; endpoint_url: string | null;
  description: string | null; locales: string[]; status: ChannelStatus; last_sync_at: string | null;
  api_key_hint: string | null; feed_enabled: boolean; feed_token_hint: string | null;
  feed_format: 'json' | 'csv'; only_published: boolean; created_at: string;
};

export type ChannelInput = Pick<Channel, 'name' | 'type' | 'connector' | 'endpoint_url' | 'description' | 'locales' | 'status' | 'feed_enabled' | 'feed_format' | 'only_published'>;

export const CHANNEL_TYPES: { value: ChannelType; label: string; icon: string }[] = [
  { value: 'ecommerce', label: 'E-commerce', icon: '🛒' },
  { value: 'marketplace', label: 'Marketplace', icon: '🏬' },
  { value: 'erp', label: 'ERP', icon: '🏭' },
  { value: 'b2b', label: 'B2B', icon: '🤝' },
  { value: 'print', label: 'Print / Catálogo', icon: '🖨' },
  { value: 'app', label: 'App', icon: '📱' },
  { value: 'social', label: 'Social', icon: '💬' },
  { value: 'gdsn', label: 'GDSN', icon: '🌐' },
  { value: 'other', label: 'Otro', icon: '⊕' },
];

export const CHANNEL_STATUSES: { value: ChannelStatus; label: string; tag: string }[] = [
  { value: 'connected', label: 'Conectado', tag: 'tag-green' },
  { value: 'pending', label: 'Sync pendiente', tag: 'tag-amber' },
  { value: 'error', label: 'Error', tag: 'tag-red' },
  { value: 'disabled', label: 'Desactivado', tag: 'tag-gray' },
];

/** Sugerencias de conector (texto libre). */
export const CONNECTORS = ['Shopify', 'WooCommerce', 'PrestaShop', 'Magento / Adobe Commerce', 'Salesforce Commerce', 'Amazon SP-API', 'Miravia', 'El Corte Inglés', 'Zalando', 'SAP S/4HANA', 'Microsoft Dynamics', 'Odoo', '1WorldSync', 'InDesign', 'Feed propio'];

export function isValidEndpoint(url: string) {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function feedUrl(origin: string, channelId: string, format: 'json' | 'csv' = 'json') {
  return `${origin}/api/feeds/${channelId}${format === 'csv' ? '?format=csv' : ''}`;
}

type FeedProduct = {
  sku: string; name: string; status: string; category: { code: string; name: string } | null;
  published_at: string | null; attributes: Record<string, Json>; assets: { name: string; main: boolean }[];
};
export type Feed = { channel: { locales: string[] }; products: FeedProduct[] };

function cell(v: Json | undefined): string {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map(String).join('|');
  if (typeof v === 'boolean') return v ? 'si' : 'no';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Convierte el feed JSON a CSV plano: atributos traducibles en columnas código@IDIOMA. */
export function feedToCsv(feed: Feed): string {
  const plain = new Set<string>();
  const localized = new Map<string, Set<string>>();
  for (const p of feed.products) {
    for (const [code, v] of Object.entries(p.attributes)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const set = localized.get(code) ?? new Set<string>();
        Object.keys(v).forEach((l) => set.add(l));
        localized.set(code, set);
      } else plain.add(code);
    }
  }
  const order = feed.channel.locales;
  const cols: { header: string; get: (p: FeedProduct) => string }[] = [
    { header: 'sku', get: (p) => p.sku },
    { header: 'nombre', get: (p) => p.name },
    { header: 'estado', get: (p) => p.status },
    { header: 'categoria_codigo', get: (p) => p.category?.code ?? '' },
    { header: 'categoria_nombre', get: (p) => p.category?.name ?? '' },
    { header: 'publicado', get: (p) => p.published_at ?? '' },
  ];
  const codes = Array.from(new Set([...plain, ...localized.keys()])).sort();
  for (const code of codes) {
    if (plain.has(code)) cols.push({ header: code, get: (p) => cell(p.attributes[code]) });
    const locs = Array.from(localized.get(code) ?? []).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    for (const l of locs) {
      cols.push({ header: `${code}@${l}`, get: (p) => {
        const v = p.attributes[code];
        return v && typeof v === 'object' && !Array.isArray(v) ? cell((v as Record<string, Json>)[l]) : '';
      } });
    }
  }
  cols.push({ header: 'imagen_principal', get: (p) => p.assets.find((a) => a.main)?.name ?? '' });
  cols.push({ header: 'activos', get: (p) => p.assets.map((a) => a.name).join('|') });
  return toCsv(cols.map((c) => c.header), feed.products.map((p) => cols.map((c) => c.get(p))));
}
