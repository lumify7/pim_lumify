/**
 * Conectores de tienda: Shopify (Admin GraphQL), WooCommerce (REST v3) y
 * PrestaShop (Webservice). Sin dependencias: reciben `fetch` inyectado para
 * poder probarlos sin red.
 */

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export type ChannelSettings = {
  locale?: string;
  description_attr?: string;
  short_description_attr?: string;
  price_attr?: string;
  compare_price_attr?: string;
  brand_attr?: string;
  barcode_attr?: string;
  presta_lang_id?: string | number;
  presta_category_id?: string | number;
};

export type Credentials = { api_key?: string; api_secret?: string | null };

export type SyncVariant = {
  product_id: string;
  sku: string;
  name: string;
  product_status: string;
  values: Record<string, Json>;           // con lo heredado del padre
  options: { name: string; value: string }[];
  images: { url: string; alt: string | null }[];
};

export type SyncItem = {
  /** simple | parent | variant. Un padre lleva sus variantes publicables. */
  kind?: string;
  axes?: string[];
  variants?: SyncVariant[];
  product_id: string;
  sku: string;
  name: string;
  product_status: string;   // estado en el PIM
  publish_status: string;   // estado en el canal
  external_id: string | null;
  category: string | null;
  values: Record<string, Json>;
  images: { url: string; alt: string | null }[];
};

export type ConnectorContext = {
  kind: 'shopify' | 'woocommerce' | 'prestashop';
  endpoint: string;
  creds: Credentials;
  settings: ChannelSettings;
  onlyPublished: boolean;
  fetch: typeof fetch;
};

export type SyncOutcome = { external_id: string; external_url: string | null };

export const SHOPIFY_API_VERSION = '2025-01';
export const DEFAULTS: Required<Pick<ChannelSettings, 'description_attr' | 'short_description_attr'>> = {
  description_attr: 'descripcion_larga',
  short_description_attr: 'descripcion_corta',
};

// ─── Utilidades ─────────────────────────────────────────────────────
export function text(v: Json | undefined): string {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map((x) => text(x)).filter(Boolean).join(', ');
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') return '';
  return String(v);
}

export function num(v: Json | undefined): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Texto plano → HTML sencillo (párrafos y saltos de línea). */
export function toHtml(s: string) {
  if (!s.trim()) return '';
  return s.trim().split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
}

export function slugify(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'producto';
}

/** Campos comunes ya mapeados según la configuración del canal. */
export function mapItem(item: SyncItem, s: ChannelSettings, onlyPublished: boolean) {
  const v = item.values;
  const price = s.price_attr ? num(v[s.price_attr]) : null;
  const compare = s.compare_price_attr ? num(v[s.compare_price_attr]) : null;
  return {
    title: item.name,
    description: text(v[s.description_attr || DEFAULTS.description_attr]),
    shortDescription: text(v[s.short_description_attr || DEFAULTS.short_description_attr]),
    price,
    compareAt: compare !== null && price !== null && compare > price ? compare : null,
    brand: s.brand_attr ? text(v[s.brand_attr]) : '',
    barcode: s.barcode_attr ? text(v[s.barcode_attr]) : '',
    category: item.category ?? '',
    active: item.publish_status !== 'unpublished' && (!onlyPublished || item.product_status === 'published'),
  };
}

/** ¿Se sincroniza como producto con variantes? */
export const isParent = (item: SyncItem) => item.kind === 'parent';

/**
 * Opciones normalizadas: todas las variantes con los mismos nombres de opción
 * y combinaciones únicas (si no hay ejes, una opción «Variante» con su nombre).
 */
export function variantOptions(item: SyncItem) {
  const variants = item.variants ?? [];
  let names = (item.axes ?? []).filter(Boolean);
  if (!names.length) names = ['Variante'];
  const rows = variants.map((v) => ({
    v,
    values: names.map((n) => (names[0] === 'Variante' && !(item.axes ?? []).length
      ? v.name || v.sku
      : v.options.find((o) => o.name === n)?.value || v.sku)),
  }));
  // Combinaciones repetidas: se distinguen añadiendo el SKU al último valor
  const seen = new Set<string>();
  for (const r of rows) {
    const k = r.values.join('\u0000');
    if (seen.has(k)) r.values[r.values.length - 1] = `${r.values[r.values.length - 1]} (${r.v.sku})`;
    seen.add(r.values.join('\u0000'));
  }
  const options = names.map((name, i) => ({ name, values: [...new Set(rows.map((r) => r.values[i]))] }));
  return { names, options, rows };
}

function noVariants(): never {
  throw new Error('Ninguna variante cumple los requisitos para publicarse (compliance, estado o readiness).');
}

async function readJson(res: Response) {
  const body = await res.text();
  try {
    return body ? JSON.parse(body) : null;
  } catch {
    return { raw: body.slice(0, 300) };
  }
}

function httpError(platform: string, res: Response, body: unknown): Error {
  const msg = typeof body === 'object' && body
    ? (body as { message?: string; errors?: unknown }).message ?? JSON.stringify((body as { errors?: unknown }).errors ?? body).slice(0, 300)
    : String(body ?? '');
  const hint = res.status === 401 || res.status === 403 ? ' (revisa las credenciales y los permisos de la API)' : res.status === 404 ? ' (revisa la URL)' : '';
  return new Error(`${platform} respondió ${res.status}${hint}: ${msg}`);
}

// ─── Shopify (Admin GraphQL) ────────────────────────────────────────
export function shopifyDomain(endpoint: string) {
  const host = endpoint.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(host)) {
    throw new Error('Para Shopify usa el dominio de administración «tutienda.myshopify.com» (no el dominio propio).');
  }
  return host;
}

async function shopifyGql(ctx: ConnectorContext, query: string, variables: Record<string, unknown> = {}) {
  if (!ctx.creds.api_key) throw new Error('Falta el Admin API access token de Shopify.');
  const res = await ctx.fetch(`https://${shopifyDomain(ctx.endpoint)}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': ctx.creds.api_key },
    body: JSON.stringify({ query, variables }),
  });
  const body = await readJson(res);
  if (!res.ok) throw httpError('Shopify', res, body);
  if (body?.errors?.length) throw new Error(`Shopify: ${body.errors.map((e: { message: string }) => e.message).join('; ')}`);
  return body.data;
}

function userErrors(op: string, errs: { field?: string[]; message: string }[] | undefined) {
  if (errs?.length) throw new Error(`Shopify (${op}): ${errs.map((e) => `${e.field?.join('.') ?? ''} ${e.message}`.trim()).join('; ')}`);
}

const shopifyNumericId = (gid: string) => gid.split('/').pop() ?? gid;

export const shopify = {
  async test(ctx: ConnectorContext) {
    const data = await shopifyGql(ctx, 'query { shop { name myshopifyDomain } }');
    return `Conectado a ${data.shop.name}`;
  },

  async findBySku(ctx: ConnectorContext, sku: string): Promise<string | null> {
    const data = await shopifyGql(ctx, 'query($q: String!) { productVariants(first: 1, query: $q) { nodes { product { id } } } }',
      { q: `sku:"${sku.replace(/"/g, '\\"')}"` });
    return data.productVariants.nodes[0]?.product.id ?? null;
  },

  async upsert(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome> {
    const m = mapItem(item, ctx.settings, ctx.onlyPublished);
    const product: Record<string, unknown> = {
      title: m.title,
      descriptionHtml: toHtml(m.description || m.shortDescription),
      status: m.active ? 'ACTIVE' : 'DRAFT',
      ...(m.brand ? { vendor: m.brand } : {}),
      ...(m.category ? { productType: m.category } : {}),
    };
    let id = item.external_id || await shopify.findBySku(ctx, item.sku);
    let variantId: string | undefined;
    if (!id) {
      const media = item.images.map((i) => ({ originalSource: i.url, mediaContentType: 'IMAGE', alt: i.alt ?? m.title }));
      const data = await shopifyGql(ctx, `mutation($product: ProductCreateInput!, $media: [CreateMediaInput!]) {
        productCreate(product: $product, media: $media) { product { id variants(first: 1) { nodes { id } } } userErrors { field message } } }`,
      { product, media });
      userErrors('crear', data.productCreate.userErrors);
      id = data.productCreate.product.id;
      variantId = data.productCreate.product.variants.nodes[0]?.id;
    } else {
      const data = await shopifyGql(ctx, `mutation($product: ProductUpdateInput!) {
        productUpdate(product: $product) { product { id variants(first: 1) { nodes { id } } } userErrors { field message } } }`,
      { product: { id, ...product } });
      userErrors('actualizar', data.productUpdate.userErrors);
      variantId = data.productUpdate.product.variants.nodes[0]?.id;
    }
    if (variantId) {
      const variant: Record<string, unknown> = { id: variantId, inventoryItem: { sku: item.sku } };
      if (m.price !== null) variant.price = m.price.toFixed(2);
      if (m.compareAt !== null) variant.compareAtPrice = m.compareAt.toFixed(2);
      if (m.barcode) variant.barcode = m.barcode;
      const data = await shopifyGql(ctx, `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
        productVariantsBulkUpdate(productId: $productId, variants: $variants) { userErrors { field message } } }`,
      { productId: id, variants: [variant] });
      userErrors('variante', data.productVariantsBulkUpdate.userErrors);
    }
    return { external_id: id!, external_url: `https://${shopifyDomain(ctx.endpoint)}/admin/products/${shopifyNumericId(id!)}` };
  },

  /** Producto con variantes: productSet sustituye opciones y variantes de una vez. */
  async upsertParent(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome> {
    if (!item.variants?.length) noVariants();
    const m = mapItem(item, ctx.settings, ctx.onlyPublished);
    const { names, options, rows } = variantOptions(item);
    let id = item.external_id;
    for (const v of item.variants) {
      if (id) break;
      id = await shopify.findBySku(ctx, v.sku);
    }
    // Conservar los ids de las variantes que ya existen (por SKU)
    const existing = new Map<string, string>();
    if (id) {
      const data = await shopifyGql(ctx, 'query($id: ID!) { product(id: $id) { variants(first: 250) { nodes { id sku } } } }', { id });
      for (const n of data.product?.variants?.nodes ?? []) if (n.sku) existing.set(n.sku, n.id);
      if (!data.product) id = null;
    }
    const variants = rows.map(({ v, values }) => {
      const vm = mapItem({ ...item, values: v.values, name: v.name }, ctx.settings, ctx.onlyPublished);
      return {
        ...(existing.has(v.sku) ? { id: existing.get(v.sku) } : {}),
        optionValues: names.map((n, i) => ({ optionName: n, name: values[i] })),
        inventoryItem: { sku: v.sku },
        ...(vm.price !== null ? { price: vm.price.toFixed(2) } : {}),
        ...(vm.compareAt !== null ? { compareAtPrice: vm.compareAt.toFixed(2) } : {}),
        ...(vm.barcode ? { barcode: vm.barcode } : {}),
      };
    });
    const input: Record<string, unknown> = {
      ...(id ? { id } : {}),
      title: m.title,
      descriptionHtml: toHtml(m.description || m.shortDescription),
      status: m.active ? 'ACTIVE' : 'DRAFT',
      ...(m.brand ? { vendor: m.brand } : {}),
      ...(m.category ? { productType: m.category } : {}),
      productOptions: options.map((o) => ({ name: o.name, values: o.values.map((name) => ({ name })) })),
      variants,
    };
    const data = await shopifyGql(ctx, `mutation($input: ProductSetInput!) {
      productSet(synchronous: true, input: $input) { product { id } userErrors { field message } } }`, { input });
    userErrors('variantes', data.productSet.userErrors);
    const productId: string = data.productSet.product.id;
    if (!id) {
      const media = [...item.images, ...item.variants.flatMap((v) => v.images)]
        .filter((im, i, arr) => arr.findIndex((x) => x.url === im.url) === i)
        .map((i) => ({ originalSource: i.url, mediaContentType: 'IMAGE', alt: i.alt ?? m.title }));
      if (media.length) {
        const res = await shopifyGql(ctx, `mutation($product: ProductUpdateInput!, $media: [CreateMediaInput!]) {
          productUpdate(product: $product, media: $media) { userErrors { field message } } }`, { product: { id: productId }, media });
        userErrors('imágenes', res.productUpdate.userErrors);
      }
    }
    return { external_id: productId, external_url: `https://${shopifyDomain(ctx.endpoint)}/admin/products/${shopifyNumericId(productId)}` };
  },

  async unpublish(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome | null> {
    if (!item.external_id) return null;
    const data = await shopifyGql(ctx, `mutation($product: ProductUpdateInput!) {
      productUpdate(product: $product) { product { id } userErrors { field message } } }`,
    { product: { id: item.external_id, status: 'DRAFT' } });
    userErrors('despublicar', data.productUpdate.userErrors);
    return { external_id: item.external_id, external_url: null };
  },
};

// ─── WooCommerce (REST v3) ──────────────────────────────────────────
function wooBase(endpoint: string) {
  const u = new URL(endpoint.trim());
  if (u.protocol !== 'https:') throw new Error('WooCommerce requiere HTTPS para enviar las claves de forma segura.');
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}/wp-json/wc/v3`;
}

async function wooFetch(ctx: ConnectorContext, path: string, init: RequestInit = {}) {
  const { api_key, api_secret } = ctx.creds;
  if (!api_key || !api_secret) throw new Error('Faltan la consumer key y la consumer secret de WooCommerce.');
  const res = await ctx.fetch(`${wooBase(ctx.endpoint)}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${btoa(`${api_key}:${api_secret}`)}`, ...(init.headers ?? {}) },
  });
  const body = await readJson(res);
  if (!res.ok) throw httpError('WooCommerce', res, body);
  return body;
}

export const woocommerce = {
  async test(ctx: ConnectorContext) {
    await wooFetch(ctx, '/products?per_page=1');
    return 'Conectado a WooCommerce';
  },

  async findBySku(ctx: ConnectorContext, sku: string): Promise<string | null> {
    const list = await wooFetch(ctx, `/products?sku=${encodeURIComponent(sku)}`);
    return Array.isArray(list) && list[0] ? String(list[0].id) : null;
  },

  async upsert(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome> {
    const m = mapItem(item, ctx.settings, ctx.onlyPublished);
    const body: Record<string, unknown> = {
      name: m.title,
      sku: item.sku,
      status: m.active ? 'publish' : 'draft',
      description: toHtml(m.description),
      short_description: toHtml(m.shortDescription),
    };
    if (m.price !== null) {
      if (m.compareAt !== null) {
        body.regular_price = m.compareAt.toFixed(2);
        body.sale_price = m.price.toFixed(2);
      } else {
        body.regular_price = m.price.toFixed(2);
        body.sale_price = '';
      }
    }
    if (m.barcode) body.global_unique_id = m.barcode;
    const id = item.external_id || await woocommerce.findBySku(ctx, item.sku);
    let res;
    if (!id) {
      body.images = item.images.map((i) => ({ src: i.url, alt: i.alt ?? m.title }));
      res = await wooFetch(ctx, '/products', { method: 'POST', body: JSON.stringify(body) });
    } else {
      res = await wooFetch(ctx, `/products/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) });
    }
    return { external_id: String(res.id), external_url: res.permalink ?? null };
  },

  /** Producto variable con sus variaciones (se crean, actualizan y eliminan por SKU). */
  async upsertParent(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome> {
    if (!item.variants?.length) noVariants();
    const m = mapItem(item, ctx.settings, ctx.onlyPublished);
    const { names, options, rows } = variantOptions(item);
    const body: Record<string, unknown> = {
      name: m.title,
      type: 'variable',
      sku: item.sku,
      status: m.active ? 'publish' : 'draft',
      description: toHtml(m.description),
      short_description: toHtml(m.shortDescription),
      attributes: options.map((o, i) => ({ name: o.name, position: i, visible: true, variation: true, options: o.values })),
    };
    const id = item.external_id || await woocommerce.findBySku(ctx, item.sku);
    let res;
    if (!id) {
      body.images = item.images.map((i) => ({ src: i.url, alt: i.alt ?? m.title }));
      res = await wooFetch(ctx, '/products', { method: 'POST', body: JSON.stringify(body) });
    } else {
      res = await wooFetch(ctx, `/products/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) });
    }
    const pid = String(res.id);
    const current: { id: number; sku: string }[] = [];
    for (let page = 1; page <= 10; page++) {
      const list = await wooFetch(ctx, `/products/${pid}/variations?per_page=100&page=${page}`);
      if (!Array.isArray(list) || !list.length) break;
      current.push(...list);
      if (list.length < 100) break;
    }
    const bySku = new Map(current.map((v) => [v.sku, v.id]));
    const create: Record<string, unknown>[] = [];
    const update: Record<string, unknown>[] = [];
    for (const { v, values } of rows) {
      const vm = mapItem({ ...item, values: v.values, name: v.name, product_status: v.product_status }, ctx.settings, ctx.onlyPublished);
      const vb: Record<string, unknown> = {
        sku: v.sku,
        status: vm.active ? 'publish' : 'private',
        attributes: names.map((n, i) => ({ name: n, option: values[i] })),
      };
      if (vm.price !== null) {
        vb.regular_price = (vm.compareAt ?? vm.price).toFixed(2);
        vb.sale_price = vm.compareAt !== null ? vm.price.toFixed(2) : '';
      }
      if (vm.barcode) vb.global_unique_id = vm.barcode;
      if (bySku.has(v.sku)) update.push({ id: bySku.get(v.sku), ...vb });
      else {
        if (v.images[0]) vb.image = { src: v.images[0].url, alt: v.images[0].alt ?? v.name };
        create.push(vb);
      }
    }
    const keep = new Set(rows.map((r) => r.v.sku));
    const del = current.filter((v) => !keep.has(v.sku)).map((v) => v.id);
    for (let i = 0; i < Math.max(create.length, update.length, del.length); i += 100) {
      await wooFetch(ctx, `/products/${pid}/variations/batch`, {
        method: 'POST',
        body: JSON.stringify({ create: create.slice(i, i + 100), update: update.slice(i, i + 100), delete: del.slice(i, i + 100) }),
      });
    }
    return { external_id: pid, external_url: res.permalink ?? null };
  },

  async unpublish(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome | null> {
    if (!item.external_id) return null;
    await wooFetch(ctx, `/products/${encodeURIComponent(item.external_id)}`, { method: 'PUT', body: JSON.stringify({ status: 'draft' }) });
    return { external_id: item.external_id, external_url: null };
  },
};

// ─── PrestaShop (Webservice) ────────────────────────────────────────
function prestaBase(endpoint: string) {
  const u = new URL(endpoint.trim());
  if (u.protocol !== 'https:') throw new Error('PrestaShop requiere HTTPS para enviar la clave de forma segura.');
  return `${u.origin}${u.pathname.replace(/\/+$/, '').replace(/\/api$/, '')}`;
}

async function prestaFetch(ctx: ConnectorContext, path: string, init: RequestInit = {}, asJson = true) {
  if (!ctx.creds.api_key) throw new Error('Falta la clave del Webservice de PrestaShop.');
  const res = await ctx.fetch(`${prestaBase(ctx.endpoint)}/api${path}`, {
    ...init,
    headers: { Authorization: `Basic ${btoa(`${ctx.creds.api_key}:`)}`, ...(init.headers ?? {}) },
  });
  const raw = await res.text();
  if (!res.ok) {
    const msg = raw.match(/<message><!\[CDATA\[([\s\S]*?)\]\]><\/message>/)?.[1] ?? raw.slice(0, 300);
    throw httpError('PrestaShop', res, { message: msg });
  }
  if (!asJson) return raw;
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

/** Sustituye el contenido de una etiqueta simple del XML de PrestaShop. */
export function xmlSet(xml: string, tag: string, value: string) {
  const re = new RegExp(`<${tag}(\\s[^>]*)?(/>|>[\\s\\S]*?</${tag}>)`);
  if (re.test(xml)) return xml.replace(re, (_m, attrs = '') => `<${tag}${attrs}>${cdata(value)}</${tag}>`);
  return xml.replace(/<\/product>/, `<${tag}>${cdata(value)}</${tag}></product>`);
}

/** Sustituye el valor de un idioma dentro de un campo multidioma. */
export function xmlSetLang(xml: string, tag: string, langId: string, value: string) {
  const field = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`);
  const m = xml.match(field);
  if (!m) return xml.replace(/<\/product>/, `<${tag}><language id="${langId}">${cdata(value)}</language></${tag}></product>`);
  const lang = new RegExp(`<language id="${langId}"([^>]*)(/>|>[\\s\\S]*?</language>)`);
  const inner = lang.test(m[1])
    ? m[1].replace(lang, (_x, attrs = '') => `<language id="${langId}"${attrs}>${cdata(value)}</language>`)
    : `${m[1]}<language id="${langId}">${cdata(value)}</language>`;
  return xml.replace(field, `<${tag}>${inner}</${tag}>`);
}

/** Quita campos de solo lectura que el Webservice rechaza en un PUT. */
export function xmlStripReadOnly(xml: string) {
  return ['manufacturer_name', 'quantity', 'position_in_category'].reduce(
    (x, tag) => x.replace(new RegExp(`<${tag}(\\s[^>]*)?(/>|>[\\s\\S]*?</${tag}>)`, 'g'), ''), xml);
}

export function prestaProductXml(item: SyncItem, ctx: ConnectorContext) {
  const m = mapItem(item, ctx.settings, ctx.onlyPublished);
  const lang = String(ctx.settings.presta_lang_id || 1);
  const cat = ctx.settings.presta_category_id ? String(ctx.settings.presta_category_id) : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<prestashop xmlns:xlink="http://www.w3.org/1999/xlink"><product>
<reference>${cdata(item.sku)}</reference>
<price>${(m.price ?? 0).toFixed(6)}</price>
<active>${m.active ? 1 : 0}</active>
<state>1</state>
<visibility>both</visibility>
<available_for_order>1</available_for_order>
<show_price>1</show_price>
${m.barcode ? `<ean13>${cdata(m.barcode)}</ean13>` : ''}
${cat ? `<id_category_default>${cat}</id_category_default>` : ''}
<name><language id="${lang}">${cdata(m.title)}</language></name>
<link_rewrite><language id="${lang}">${cdata(slugify(m.title))}</language></link_rewrite>
<description><language id="${lang}">${cdata(toHtml(m.description))}</language></description>
<description_short><language id="${lang}">${cdata(toHtml(m.shortDescription))}</language></description_short>
${cat ? `<associations><categories><category><id>${cat}</id></category></categories></associations>` : ''}
</product></prestashop>`;
}

export const prestashop = {
  async test(ctx: ConnectorContext) {
    await prestaFetch(ctx, '/?output_format=JSON');
    return 'Conectado al Webservice de PrestaShop';
  },

  async findBySku(ctx: ConnectorContext, sku: string): Promise<string | null> {
    const data = await prestaFetch(ctx, `/products?filter[reference]=[${encodeURIComponent(sku)}]&display=[id]&output_format=JSON`);
    const list = data?.products;
    return Array.isArray(list) && list[0] ? String(list[0].id) : null;
  },

  async upsert(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome> {
    const m = mapItem(item, ctx.settings, ctx.onlyPublished);
    const lang = String(ctx.settings.presta_lang_id || 1);
    const id = item.external_id || await prestashop.findBySku(ctx, item.sku);
    let productId = id;
    if (!id) {
      const created = await prestaFetch(ctx, '/products?output_format=JSON', {
        method: 'POST', headers: { 'Content-Type': 'application/xml' }, body: prestaProductXml(item, ctx),
      });
      productId = String(created?.product?.id ?? '');
      if (!productId) throw new Error('PrestaShop no devolvió el id del producto creado.');
    } else {
      let xml = String(await prestaFetch(ctx, `/products/${encodeURIComponent(id)}`, {}, false));
      xml = xmlStripReadOnly(xml);
      xml = xmlSet(xml, 'reference', item.sku);
      if (m.price !== null) xml = xmlSet(xml, 'price', m.price.toFixed(6));
      xml = xmlSet(xml, 'active', m.active ? '1' : '0');
      if (m.barcode) xml = xmlSet(xml, 'ean13', m.barcode);
      xml = xmlSetLang(xml, 'name', lang, m.title);
      xml = xmlSetLang(xml, 'description', lang, toHtml(m.description));
      xml = xmlSetLang(xml, 'description_short', lang, toHtml(m.shortDescription));
      await prestaFetch(ctx, `/products/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/xml' }, body: xml }, false);
    }
    return { external_id: productId!, external_url: `${prestaBase(ctx.endpoint)}/index.php?id_product=${productId}&controller=product` };
  },

  async unpublish(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome | null> {
    if (!item.external_id) return null;
    let xml = String(await prestaFetch(ctx, `/products/${encodeURIComponent(item.external_id)}`, {}, false));
    xml = xmlSet(xmlStripReadOnly(xml), 'active', '0');
    await prestaFetch(ctx, `/products/${encodeURIComponent(item.external_id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/xml' }, body: xml }, false);
    return { external_id: item.external_id, external_url: null };
  },
};

/** PrestaShop (beta): cada variante se envía como un producto independiente (referencia = SKU de la variante). */
function prestaVariantItems(item: SyncItem): SyncItem[] {
  return (item.variants ?? []).map((v) => ({
    ...item, kind: 'variant', variants: [], product_id: v.product_id, sku: v.sku, name: v.name, external_id: null,
    product_status: v.product_status, values: v.values, images: v.images.length ? v.images : item.images,
  }));
}
Object.assign(prestashop, {
  async upsertParent(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome> {
    if (!item.variants?.length) noVariants();
    let first: SyncOutcome | null = null;
    for (const vi of prestaVariantItems(item)) {
      const out = await prestashop.upsert(ctx, vi);
      first ??= out;
    }
    return first!;
  },
  async unpublishParent(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome | null> {
    let first: SyncOutcome | null = null;
    for (const vi of prestaVariantItems(item)) {
      const id = await prestashop.findBySku(ctx, vi.sku);
      if (!id) continue;
      const out = await prestashop.unpublish(ctx, { ...vi, external_id: id });
      first ??= out;
    }
    return first ?? (item.external_id ? { external_id: item.external_id, external_url: null } : null);
  },
});

type Connector = {
  test: (ctx: ConnectorContext) => Promise<string>;
  upsert: (ctx: ConnectorContext, item: SyncItem) => Promise<SyncOutcome>;
  upsertParent: (ctx: ConnectorContext, item: SyncItem) => Promise<SyncOutcome>;
  unpublish: (ctx: ConnectorContext, item: SyncItem) => Promise<SyncOutcome | null>;
  unpublishParent?: (ctx: ConnectorContext, item: SyncItem) => Promise<SyncOutcome | null>;
};
export const CONNECTORS = { shopify, woocommerce, prestashop } as unknown as Record<ConnectorContext['kind'], Connector>;

/** Sincroniza un producto: lo crea/actualiza o lo pasa a borrador si se despublicó. */
export async function syncItem(ctx: ConnectorContext, item: SyncItem): Promise<SyncOutcome | null> {
  const c = CONNECTORS[ctx.kind];
  if (item.publish_status === 'unpublished') {
    return isParent(item) && c.unpublishParent ? c.unpublishParent(ctx, item) : c.unpublish(ctx, item);
  }
  return isParent(item) ? c.upsertParent(ctx, item) : c.upsert(ctx, item);
}
