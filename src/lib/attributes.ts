import type { Database } from '@/lib/types/database';

export type AttributeType = Database['public']['Enums']['attribute_type'];
export type AttributeLevel = Database['public']['Enums']['attribute_level'];
export type LifecycleStatus = Database['public']['Enums']['lifecycle_status'];

/** `label` = etiqueta en el idioma principal; `labels` = traducciones por idioma. */
export type AttributeOption = { value: string; label: string; labels?: Record<string, string> };
export type Labels = Record<string, string>;

export type Attribute = {
  id: string;
  code: string;
  name: string;
  /** Traducciones del nombre: { EN: 'Colour' }. `name` es el idioma principal. */
  labels: Labels;
  description: string | null;
  type: AttributeType;
  level: AttributeLevel;
  status: LifecycleStatus;
  group_id: string | null;
  is_required: boolean;
  is_filterable: boolean;
  is_pdp_visible: boolean;
  is_exportable: boolean;
  is_localizable: boolean;
  all_channels: boolean;
  options: AttributeOption[];
  regulation: string | null;
  sort_order: number;
  channel_ids: string[];
};

/** scope 'asset' = grupo de metadatos de activos DAM (no aparece en la ficha de producto). */
export type AttributeGroup = { id: string; name: string; sort_order: number; scope?: string };
export type ChannelRef = { id: string; name: string };

export type AttributeInput = Omit<Attribute, 'id' | 'sort_order' | 'regulation'>;

export const ATTRIBUTE_TYPES: { value: AttributeType; label: string }[] = [
  { value: 'text', label: 'text' },
  { value: 'text_multiline', label: 'text_multiline' },
  { value: 'decimal', label: 'decimal' },
  { value: 'integer', label: 'integer' },
  { value: 'boolean', label: 'boolean' },
  { value: 'select', label: 'select' },
  { value: 'multiselect', label: 'multiselect' },
  { value: 'date', label: 'date' },
  { value: 'url', label: 'url' },
  { value: 'image', label: 'image' },
];

export const LEVELS: AttributeLevel[] = ['product', 'sku', 'inheritable'];
export const STATUSES: { value: LifecycleStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Activo' },
  { value: 'archived', label: 'Archivado' },
];

export const CODE_PATTERN = /^[a-z0-9_]+$/;

/** "Color primario" → "color_primario" */
export function slugifyCode(name: string) {
  return name
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function normalizeTerm(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Nombre del atributo en un idioma (cae al idioma principal si no hay traducción). */
export function attributeLabel(a: Pick<Attribute, 'name' | 'labels'>, locale: string) {
  return a.labels?.[locale]?.trim() || a.name;
}

/** Etiqueta de una opción en un idioma (cae a la etiqueta principal). */
export function optionLabel(o: AttributeOption, locale: string) {
  return o.labels?.[locale]?.trim() || o.label || o.value;
}

/** Normaliza el jsonb `labels` que llega de la base de datos. */
export function toLabels(raw: unknown): Labels {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([, v]) => typeof v === 'string' && v.trim()) as [string, string][]);
}

export function hasOptions(type: AttributeType) {
  return type === 'select' || type === 'multiselect';
}

/** Exporta la lista filtrada en CSV (mismo formato que la maqueta, separador ;). */
export function exportAttributesCsv(list: Attribute[], groups: AttributeGroup[], channels: ChannelRef[]) {
  const groupName = (id: string | null) => groups.find((g) => g.id === id)?.name ?? '';
  const chName = (id: string) => channels.find((c) => c.id === id)?.name ?? '';
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = ['code', 'name', 'description', 'type', 'group', 'level', 'state', 'required', 'filterable',
    'visiblePDP', 'exportable', 'localizable', 'allChannels', 'channels', 'options'];
  const lines = list.map((a) => [
    a.code, a.name, a.description ?? '', a.type, groupName(a.group_id), a.level, a.status,
    a.is_required ? '1' : '0', a.is_filterable ? '1' : '0', a.is_pdp_visible ? '1' : '0',
    a.is_exportable ? '1' : '0', a.is_localizable ? '1' : '0', a.all_channels ? '1' : '0',
    a.channel_ids.map(chName).join('|'), a.options.map((o) => o.value).join('|'),
  ].map((v) => esc(String(v))).join(';'));
  const blob = new Blob(['﻿' + [header.join(';'), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'atributos-filtrados.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
