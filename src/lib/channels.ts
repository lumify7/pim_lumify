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
  connector_kind: ConnectorKind; settings: ChannelSettings;
};

export type ChannelInput = Pick<Channel, 'name' | 'type' | 'connector' | 'endpoint_url' | 'description' | 'locales' | 'status' | 'feed_enabled' | 'feed_format' | 'only_published' | 'connector_kind' | 'settings'>;

export type ConnectorKind = 'none' | 'shopify' | 'woocommerce' | 'prestashop';

/** Mapeo de atributos del PIM a los campos de la tienda. */
export type ChannelSettings = {
  locale?: string;
  description_attr?: string;
  short_description_attr?: string;
  price_attr?: string;
  compare_price_attr?: string;
  brand_attr?: string;
  barcode_attr?: string;
  presta_lang_id?: string;
  presta_category_id?: string;
};

/** Conectores nativos: qué pide cada uno y cómo se obtiene. */
export const STORE_CONNECTORS: Record<Exclude<ConnectorKind, 'none'>, {
  label: string; icon: string; beta?: boolean; endpointLabel: string; endpointPlaceholder: string;
  keyLabel: string; secretLabel?: string; help: string; doc: string;
}> = {
  shopify: {
    label: 'Shopify', icon: '🛍', endpointLabel: 'Dominio de la tienda', endpointPlaceholder: 'tutienda.myshopify.com',
    keyLabel: 'Admin API access token (shpat_…)',
    help: 'En Shopify: Configuración → Apps y canales de venta → Desarrollar apps → Crear app. Activa los permisos write_products y read_products, instala la app y copia el «Admin API access token».',
    doc: 'https://help.shopify.com/es/manual/apps/app-types/custom-apps',
  },
  woocommerce: {
    label: 'WooCommerce', icon: '🟣', endpointLabel: 'URL de la tienda (https)', endpointPlaceholder: 'https://mitienda.com',
    keyLabel: 'Consumer key (ck_…)', secretLabel: 'Consumer secret (cs_…)',
    help: 'En WordPress: WooCommerce → Ajustes → Avanzado → API REST → Añadir clave, con permisos de Lectura/Escritura. Los enlaces permanentes deben estar activados.',
    doc: 'https://woocommerce.com/document/woocommerce-rest-api/',
  },
  prestashop: {
    label: 'PrestaShop', icon: '🐧', beta: true, endpointLabel: 'URL de la tienda (https)', endpointPlaceholder: 'https://mitienda.com',
    keyLabel: 'Clave del Webservice',
    help: 'En PrestaShop: Parámetros avanzados → Webservice → Activar y Añadir clave con permisos GET, POST y PUT sobre «products». El precio se envía sin impuestos.',
    doc: 'https://devdocs.prestashop-project.org/8/webservice/',
  },
};

/** Sugerencia de mapeo a partir de los códigos de atributo existentes. */
export function suggestSettings(codes: string[]): ChannelSettings {
  const find = (...cands: string[]) => cands.find((c) => codes.includes(c));
  return {
    description_attr: find('descripcion_larga', 'descripcion', 'description'),
    short_description_attr: find('descripcion_corta', 'short_description'),
    price_attr: find('precio', 'precio_venta', 'pvp', 'price', 'precio_referencia_30d'),
    brand_attr: find('marca', 'brand', 'fabricante'),
    barcode_attr: find('ean', 'ean13', 'gtin', 'codigo_barras', 'barcode'),
  };
}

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

/** Sugerencias de conector (texto libre, para canales sin integración directa). */
export const CONNECTORS = ['Magento / Adobe Commerce', 'Salesforce Commerce', 'SAP S/4HANA', 'Microsoft Dynamics', 'Odoo', '1WorldSync', 'InDesign', 'Feed propio'];

/**
 * Integraciones que se ofrecen según el tipo de canal.
 * - kind: conector nativo disponible (sincronización directa).
 * - soon: plataforma conocida sin conector todavía; el canal funciona con el feed.
 */
export type IntegrationOption =
  | { id: Exclude<ConnectorKind, 'none'>; kind: Exclude<ConnectorKind, 'none'> }
  | { id: string; soon: true; label: string; icon: string; note: string };

export const INTEGRATIONS_BY_TYPE: Partial<Record<ChannelType, IntegrationOption[]>> = {
  ecommerce: [{ id: 'shopify', kind: 'shopify' }, { id: 'woocommerce', kind: 'woocommerce' }, { id: 'prestashop', kind: 'prestashop' },
    { id: 'Magento / Adobe Commerce', soon: true, label: 'Adobe Commerce', icon: '🟧', note: 'Magento 2' }],
  marketplace: [
    { id: 'Amazon', soon: true, label: 'Amazon', icon: '📦', note: 'Seller Central · SP-API' },
    { id: 'Zalando', soon: true, label: 'Zalando', icon: '👟', note: 'Partner Program (zDirect)' },
    { id: 'Miravia', soon: true, label: 'Miravia', icon: '🛍', note: 'Marketplace de Alibaba en España' },
    { id: 'Mirakl', soon: true, label: 'Mirakl', icon: '🏬', note: 'El Corte Inglés, Carrefour, MediaMarkt, Leroy Merlin, Fnac, Decathlon…' },
  ],
  b2b: [{ id: 'shopify', kind: 'shopify' }, { id: 'woocommerce', kind: 'woocommerce' }, { id: 'prestashop', kind: 'prestashop' }],
  erp: [
    { id: 'SAP S/4HANA', soon: true, label: 'SAP S/4HANA', icon: '🏭', note: 'Vía feed o exportación' },
    { id: 'Microsoft Dynamics', soon: true, label: 'Dynamics 365', icon: '🏭', note: 'Vía feed o exportación' },
    { id: 'Odoo', soon: true, label: 'Odoo', icon: '🏭', note: 'Vía feed o exportación' },
  ],
  social: [
    { id: 'Meta Commerce', soon: true, label: 'Meta (Facebook / Instagram)', icon: '💬', note: 'Catálogo con el feed CSV' },
    { id: 'Google Merchant Center', soon: true, label: 'Google Merchant Center', icon: '🔎', note: 'Catálogo con el feed CSV' },
  ],
};

/** ¿El conector nativo es compatible con el tipo de canal? */
export function kindAllowedForType(kind: ConnectorKind, type: ChannelType) {
  return kind === 'none' || (INTEGRATIONS_BY_TYPE[type] ?? []).some((o) => 'kind' in o && o.kind === kind);
}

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
  sku: string; parent_sku?: string | null; name: string; status: string; category: { code: string; name: string } | null;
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
    { header: 'sku_padre', get: (p) => p.parent_sku ?? '' },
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
