/**
 * Mapping y readiness (lógica pura).
 * Un perfil de mapping define los campos que pide un destino (canal o
 * configuración libre), cómo se rellenan desde el PIM y qué se exige.
 */
import { checkFormula, isEmpty, runFormula, toNum, toText, type FormulaContext, type Value } from './formulas';

export type TargetType = 'text' | 'number' | 'integer' | 'boolean' | 'url' | 'enum' | 'date';

export type TargetField = {
  key: string;            // nombre del campo en el destino
  label?: string;
  type: TargetType;
  required: boolean;
  max_length?: number | null;
  allowed?: string[];     // valores permitidos (enum)
  help?: string;
};

export type RuleMode = 'direct' | 'formula' | 'table' | 'fixed' | 'none';
export type Rule = {
  mode: RuleMode;
  source?: string;                    // campo del PIM (direct / table)
  formula?: string;                   // fórmula
  table?: { from: string; to: string }[]; // equivalencias
  unmatched?: 'keep' | 'empty';       // tabla: qué hacer si no hay equivalencia
  value?: string;                     // valor fijo
  fallback?: string;                  // si el resultado queda vacío
};

export type TemplateId = 'shopify' | 'woocommerce' | 'prestashop' | 'google' | 'meta' | 'amazon' | 'custom';

const F = (key: string, type: TargetType, required: boolean, extra: Partial<TargetField> = {}): TargetField => ({ key, type, required, ...extra });

/** Plantillas de canal con los campos más habituales de cada destino. */
export const TEMPLATES: Record<TemplateId, { label: string; icon: string; description: string; fields: TargetField[] }> = {
  shopify: {
    label: 'Shopify', icon: '🛍', description: 'Ficha de producto de Shopify (importación CSV / API)',
    fields: [
      F('handle', 'text', true, { max_length: 255, help: 'URL del producto (slug)' }),
      F('title', 'text', true, { max_length: 255 }),
      F('body_html', 'text', false, { help: 'Descripción (admite HTML)' }),
      F('vendor', 'text', false, { max_length: 255 }),
      F('product_type', 'text', false, { max_length: 255 }),
      F('tags', 'text', false),
      F('variant_sku', 'text', true, { max_length: 255 }),
      F('variant_price', 'number', true),
      F('variant_compare_at_price', 'number', false),
      F('variant_barcode', 'text', false, { max_length: 255 }),
      F('status', 'enum', true, { allowed: ['active', 'draft', 'archived'] }),
    ],
  },
  woocommerce: {
    label: 'WooCommerce', icon: '🟣', description: 'Producto simple de WooCommerce',
    fields: [
      F('sku', 'text', true), F('name', 'text', true),
      F('regular_price', 'number', true), F('sale_price', 'number', false),
      F('short_description', 'text', false), F('description', 'text', false),
      F('categories', 'text', false, { help: 'Categorías separadas por coma' }),
      F('status', 'enum', true, { allowed: ['publish', 'draft', 'private'] }),
      F('global_unique_id', 'text', false, { help: 'GTIN / EAN' }),
    ],
  },
  prestashop: {
    label: 'PrestaShop', icon: '🐧', description: 'Producto de PrestaShop',
    fields: [
      F('reference', 'text', true, { max_length: 64 }), F('name', 'text', true, { max_length: 128 }),
      F('price', 'number', true, { help: 'Sin impuestos' }), F('ean13', 'text', false, { max_length: 13 }),
      F('description_short', 'text', false, { max_length: 800 }), F('description', 'text', false),
      F('active', 'boolean', true),
    ],
  },
  google: {
    label: 'Google Merchant Center', icon: '🔎', description: 'Feed de productos de Google Shopping',
    fields: [
      F('id', 'text', true, { max_length: 50 }), F('title', 'text', true, { max_length: 150 }),
      F('description', 'text', true, { max_length: 5000 }), F('link', 'url', true), F('image_link', 'url', true),
      F('availability', 'enum', true, { allowed: ['in_stock', 'out_of_stock', 'preorder', 'backorder'] }),
      F('price', 'text', true, { help: 'Formato «19.90 EUR» → usa FORMAT_PRICE(precio, "EUR")' }),
      F('brand', 'text', true, { max_length: 70 }), F('gtin', 'text', false, { max_length: 50 }),
      F('condition', 'enum', true, { allowed: ['new', 'refurbished', 'used'] }),
      F('google_product_category', 'text', false), F('color', 'text', false, { max_length: 100 }), F('size', 'text', false, { max_length: 100 }),
      F('item_group_id', 'text', false, { max_length: 50, help: 'Agrupa las variantes: usa sku_padre' }),
    ],
  },
  meta: {
    label: 'Meta (Facebook / Instagram)', icon: '💬', description: 'Catálogo de Meta Commerce',
    fields: [
      F('id', 'text', true, { max_length: 100 }), F('title', 'text', true, { max_length: 200 }),
      F('description', 'text', true, { max_length: 9999 }),
      F('availability', 'enum', true, { allowed: ['in stock', 'out of stock', 'available for order', 'discontinued'] }),
      F('condition', 'enum', true, { allowed: ['new', 'refurbished', 'used'] }),
      F('price', 'text', true, { help: 'Formato «19.90 EUR»' }), F('link', 'url', true), F('image_link', 'url', true),
      F('brand', 'text', true, { max_length: 100 }),
      F('item_group_id', 'text', false, { max_length: 100, help: 'Agrupa las variantes: usa sku_padre' }),
    ],
  },
  amazon: {
    label: 'Amazon (campos básicos)', icon: '📦', description: 'Plantilla de inventario de Amazon (campos comunes)',
    fields: [
      F('item_sku', 'text', true, { max_length: 40 }), F('item_name', 'text', true, { max_length: 200 }),
      F('brand_name', 'text', true, { max_length: 50 }), F('product_description', 'text', true, { max_length: 2000 }),
      F('bullet_point1', 'text', true, { max_length: 500 }), F('bullet_point2', 'text', false, { max_length: 500 }),
      F('bullet_point3', 'text', false, { max_length: 500 }),
      F('external_product_id', 'text', true, { help: 'EAN / UPC' }),
      F('external_product_id_type', 'enum', true, { allowed: ['EAN', 'UPC', 'GTIN'] }),
      F('standard_price', 'number', true), F('country_of_origin', 'text', false),
      F('parent_child', 'enum', false, { allowed: ['parent', 'child'], help: 'Variantes: IF(tipo = "variante", "child", "")' }),
      F('parent_sku', 'text', false, { max_length: 40, help: 'Usa sku_padre' }),
      F('variation_theme', 'text', false, { help: 'Ej: Size, Color, SizeColor' }),
    ],
  },
  custom: { label: 'Configuración libre', icon: '⚙', description: 'Define tú los campos y requisitos', fields: [] },
};

// ─── Contexto de un producto ────────────────────────────────────────
export type MappingProduct = {
  id: string; sku: string; name: string; status: string;
  /** simple | parent | variant; parent_sku: SKU del padre en las variantes */
  kind: string; parent_sku: string | null;
  category: string | null; category_code: string | null;
  /** atributo → valor; traducciones como codigo@IDIOMA */
  values: Record<string, Value>;
};

export const BASE_FIELDS = ['sku', 'nombre', 'categoria', 'categoria_codigo', 'estado', 'sku_padre', 'tipo'];
const KIND_ES: Record<string, string> = { simple: 'simple', parent: 'padre', variant: 'variante' };

export function productContext(p: MappingProduct): FormulaContext {
  return {
    ...p.values, sku: p.sku, nombre: p.name, categoria: p.category, categoria_codigo: p.category_code, estado: p.status,
    sku_padre: p.parent_sku ?? '', tipo: KIND_ES[p.kind] ?? p.kind,
  };
}

// ─── Aplicar una regla ──────────────────────────────────────────────
export function applyRule(rule: Rule | undefined, ctx: FormulaContext): { value: Value; error?: string } {
  if (!rule || rule.mode === 'none') return { value: null };
  let value: Value = null;
  if (rule.mode === 'direct') value = rule.source ? ctx[rule.source] ?? null : null;
  else if (rule.mode === 'fixed') value = rule.value ?? '';
  else if (rule.mode === 'formula') {
    const r = runFormula(rule.formula ?? '', { ...ctx, valor: rule.source ? ctx[rule.source] ?? null : null });
    if (r.error) return { value: null, error: r.error };
    value = r.value;
  } else if (rule.mode === 'table') {
    const src = rule.source ? ctx[rule.source] ?? null : null;
    // En listas, la equivalencia vale tanto con la etiqueta como con el código interno
    const codes = rule.source ? ctx[`${rule.source.split('@')[0]}_codigo`] ?? null : null;
    const map = new Map((rule.table ?? []).map((t) => [t.from.trim().toLowerCase(), t.to]));
    const one = (v: Value, code: Value) => {
      const hit = map.get(toText(v).trim().toLowerCase()) ?? (isEmpty(code) ? undefined : map.get(toText(code).trim().toLowerCase()));
      return hit !== undefined ? hit : rule.unmatched === 'empty' ? null : v;
    };
    value = Array.isArray(src)
      ? src.map((x, i) => one(x, Array.isArray(codes) ? codes[i] : null)).filter((x) => !isEmpty(x))
      : isEmpty(src) ? null : one(src, Array.isArray(codes) ? null : codes);
  }
  if (isEmpty(value) && rule.fallback) value = rule.fallback;
  return { value };
}

// ─── Validar contra el campo destino ────────────────────────────────
export function validateValue(field: TargetField, value: Value): string | null {
  if (isEmpty(value)) return field.required ? 'Obligatorio y está vacío' : null;
  const text = Array.isArray(value) ? value.map(toText).join(', ') : toText(value);
  switch (field.type) {
    case 'number': if (toNum(value) === null) return `«${text}» no es un número`; break;
    case 'integer': { const n = toNum(value); if (n === null || !Number.isInteger(n)) return `«${text}» no es un número entero`; break; }
    case 'boolean': if (!['true', 'false', '1', '0', 'si', 'sí', 'no', 'yes'].includes(text.toLowerCase())) return `«${text}» no es sí/no`; break;
    case 'url': if (!/^https?:\/\/\S+$/i.test(text)) return `«${text.slice(0, 40)}» no es una URL`; break;
    case 'date': if (Number.isNaN(new Date(text).getTime())) return `«${text}» no es una fecha`; break;
    case 'enum': {
      const allowed = (field.allowed ?? []).map((a) => a.toLowerCase());
      const vals = Array.isArray(value) ? value.map(toText) : [text];
      const bad = vals.filter((v) => allowed.length && !allowed.includes(v.toLowerCase()));
      if (bad.length) return `«${bad[0]}» no es un valor permitido (${(field.allowed ?? []).slice(0, 6).join(', ')}${(field.allowed ?? []).length > 6 ? '…' : ''})`;
    }
  }
  if (field.max_length && text.length > field.max_length) return `Demasiado largo: ${text.length} de ${field.max_length} caracteres`;
  return null;
}

export type FieldResult = { key: string; value: Value; issue: string | null };
export type ProductReadiness = { product_id: string; ready: boolean; fields: FieldResult[]; issues: { field: string; message: string }[] };

/** Calcula el resultado transformado y la readiness de un producto. */
export function evaluateProduct(fields: TargetField[], rules: Record<string, Rule>, product: MappingProduct): ProductReadiness {
  const ctx = productContext(product);
  const results: FieldResult[] = fields.map((f) => {
    const r = applyRule(rules[f.key], ctx);
    return { key: f.key, value: r.value, issue: r.error ? `Error en la fórmula: ${r.error}` : validateValue(f, r.value) };
  });
  const issues = results.filter((r) => r.issue).map((r) => ({ field: r.key, message: r.issue! }));
  return { product_id: product.id, ready: issues.length === 0, fields: results, issues };
}

/** Resumen de readiness de un conjunto de productos. */
export function summarize(fields: TargetField[], results: ProductReadiness[]) {
  const byField = new Map<string, number>();
  results.forEach((r) => r.issues.forEach((i) => byField.set(i.field, (byField.get(i.field) ?? 0) + 1)));
  const ready = results.filter((r) => r.ready).length;
  return {
    total: results.length,
    ready,
    pct: results.length ? Math.round((ready / results.length) * 100) : 0,
    topIssues: fields.map((f) => ({ field: f.key, count: byField.get(f.key) ?? 0 })).filter((x) => x.count).sort((a, b) => b.count - a.count),
  };
}

/** Problemas de configuración de un perfil (antes de calcular). */
export function checkProfile(fields: TargetField[], rules: Record<string, Rule>, knownFields: Set<string>) {
  const problems: { field: string; message: string }[] = [];
  const keys = new Set<string>();
  for (const f of fields) {
    if (!f.key.trim()) problems.push({ field: '(sin nombre)', message: 'Hay un campo destino sin nombre' });
    if (keys.has(f.key)) problems.push({ field: f.key, message: 'Campo destino repetido' });
    keys.add(f.key);
    const r = rules[f.key];
    if (!r || r.mode === 'none') { if (f.required) problems.push({ field: f.key, message: 'Obligatorio y sin regla' }); continue; }
    if ((r.mode === 'direct' || r.mode === 'table') && (!r.source || !knownFields.has(r.source))) problems.push({ field: f.key, message: 'Elige el campo origen' });
    if (r.mode === 'formula') {
      const err = checkFormula(r.formula ?? '', new Set([...knownFields, 'valor']));
      if (err) problems.push({ field: f.key, message: err });
    }
    if (r.mode === 'table' && !(r.table ?? []).length) problems.push({ field: f.key, message: 'La tabla de equivalencias está vacía' });
  }
  return problems;
}

// ─── Reconocimiento automático ──────────────────────────────────────
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Sinónimos frecuentes destino → posibles campos del PIM. */
const SYNONYMS: Record<string, string[]> = {
  title: ['nombre', 'name', 'titulo'], name: ['nombre', 'name'], item_name: ['nombre'], handle: ['sku'],
  id: ['sku'], sku: ['sku'], item_sku: ['sku'], reference: ['sku'], variant_sku: ['sku'],
  description: ['descripcion_larga', 'descripcion'], body_html: ['descripcion_larga', 'descripcion'], product_description: ['descripcion_larga'],
  short_description: ['descripcion_corta'], description_short: ['descripcion_corta'], bullet_point1: ['descripcion_corta'],
  price: ['precio', 'pvp', 'precio_venta'], regular_price: ['precio', 'pvp'], variant_price: ['precio', 'pvp'], standard_price: ['precio', 'pvp'],
  brand: ['marca', 'brand'], vendor: ['marca'], brand_name: ['marca'],
  gtin: ['ean', 'ean13', 'gtin'], ean13: ['ean', 'ean13'], variant_barcode: ['ean', 'ean13'], external_product_id: ['ean', 'ean13', 'gtin'], global_unique_id: ['ean', 'gtin'],
  item_group_id: ['sku_padre'], parent_sku: ['sku_padre'],
  product_type: ['categoria'], categories: ['categoria'], google_product_category: ['categoria'],
  color: ['color', 'color_primario'], size: ['talla'], country_of_origin: ['pais_fabricacion'],
};

/** Propone una regla «directa» para cada campo destino con su nivel de confianza. */
export function autoMatch(targets: string[], sources: { code: string; name: string }[]) {
  return targets.map((t) => {
    const nt = norm(t);
    const exact = sources.find((s) => norm(s.code) === nt || norm(s.name) === nt);
    if (exact) return { target: t, source: exact.code, confidence: 'high' as const };
    const syn = (SYNONYMS[t.toLowerCase()] ?? []).map((c) => sources.find((s) => s.code === c)).find(Boolean);
    if (syn) return { target: t, source: syn.code, confidence: 'medium' as const };
    const partial = sources.find((s) => nt.length > 3 && (norm(s.code).includes(nt) || nt.includes(norm(s.code))));
    if (partial) return { target: t, source: partial.code, confidence: 'low' as const };
    return { target: t, source: null, confidence: null };
  });
}
