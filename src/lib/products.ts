import type { Database, Json } from '@/lib/types/database';
import type { Attribute } from '@/lib/attributes';

export type ProductStatus = Database['public']['Enums']['product_status'];

export type ProductRow = {
  id: string;
  sku: string;
  name: string;
  status: ProductStatus;
  category_id: string | null;
  category_name: string | null;
  completeness: number;
  quality: number;
  compliance: number;
  publishable: boolean;
  short_description: string | null;
  locales: string[];
  channel_ids: string[];
  filter_values: Record<string, Json>;
  updated_at: string;
  kind: 'simple' | 'parent' | 'variant';
  parent_id: string | null;
  variant_count: number;
};

export type ComplianceIssue = {
  regulation: string;
  regulation_name: string;
  severity: 'error' | 'warning';
  message: string;
  field?: string;
  terms?: string[];
};

export const PRODUCT_STATUSES: { value: ProductStatus; label: string; tag: string; color: string }[] = [
  { value: 'published', label: 'Publicado', tag: 'tag-green', color: 'var(--success)' },
  { value: 'draft', label: 'Borrador', tag: 'tag-amber', color: 'var(--warning)' },
  { value: 'incomplete', label: 'Incompleto', tag: 'tag-red', color: 'var(--danger)' },
];

export const completenessColor = (v: number) => (v >= 90 ? 'var(--success)' : v >= 60 ? 'var(--warning)' : 'var(--danger)');
export const scoreColor = (v: number) => (v >= 80 ? 'var(--success)' : v >= 50 ? 'var(--warning)' : 'var(--danger)');

export function normalize(s: string) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Divide lo pegado en el buscador: "SKU1, SKU2\nSKU3" → ["SKU1","SKU2","SKU3"] */
export function splitTerms(raw: string) {
  return raw.split(/[,;\n\t]/).map((t) => t.trim()).filter(Boolean);
}

/** Valor jsonb → texto para un input */
export function valueToInput(attr: Pick<Attribute, 'type'>, value: Json | undefined): string | boolean | string[] {
  if (value === undefined || value === null) return attr.type === 'boolean' ? false : attr.type === 'multiselect' ? [] : '';
  if (attr.type === 'boolean') return value === true || value === 'true';
  if (attr.type === 'multiselect') return Array.isArray(value) ? value.map(String) : [String(value)];
  return String(value);
}

/** Texto del input → jsonb (null = vacío) */
export function inputToValue(attr: Pick<Attribute, 'type'>, input: string | boolean | string[]): Json | null {
  if (attr.type === 'boolean') return input === true ? true : null;
  if (attr.type === 'multiselect') return Array.isArray(input) && input.length ? input : null;
  const s = String(input ?? '').trim();
  if (!s) return null;
  if (attr.type === 'integer') return Number.isFinite(parseInt(s, 10)) ? parseInt(s, 10) : s;
  if (attr.type === 'decimal') {
    const n = parseFloat(s.replace(',', '.'));
    return Number.isFinite(n) ? n : s;
  }
  return s;
}

export function displayValue(value: Json | undefined): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return String(value);
}
