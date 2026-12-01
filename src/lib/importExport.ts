/**
 * Import / Export por perfiles (lógica pura, sin React ni Supabase).
 *
 * Un perfil define, para una entidad (productos, categorías, atributos u
 * opciones de atributo), qué columnas lleva el archivo, en qué idiomas y con
 * qué alcance. Al importar, el archivo se valida contra el perfil: columnas
 * que no pertenecen al perfil hacen que se rechace.
 *
 * Cabeceras: solo códigos. Las traducciones usan sufijo "@IDIOMA"
 * (descripcion@EN). Las líneas que empiezan por "#" se ignoran.
 */
import type { Json } from '@/lib/types/database';
import type { Attribute, AttributeGroup, AttributeOption, AttributeType } from '@/lib/attributes';
import type { Category, CategoryTree } from '@/lib/categories';

// ─── Tipos ──────────────────────────────────────────────────────────
export type IoEntity = 'products' | 'categories' | 'attributes' | 'attribute_options' | 'assets';
export type IoMode = 'upsert' | 'create' | 'update';
export type IoUsage = 'both' | 'export' | 'import';

export type ProfileConfig = {
  fields?: string[];           // columnas base elegidas (además de las fijas)
  attribute_codes?: string[];  // productos: atributos; opciones: atributos incluidos (vacío = todos)
  locales?: string[];          // idiomas de traducción adicionales
  tree_id?: string | null;     // categorías y productos: árbol
  category_id?: string | null; // productos: categoría (incluye subcategorías)
  group_ids?: string[];        // atributos: grupos incluidos (vacío = todos)
};

export type IoProfile = {
  id: string; name: string; description: string | null; entity: IoEntity; usage: IoUsage; mode: IoMode;
  config: ProfileConfig; updated_at: string;
};

export type FieldKind = 'text' | 'bool' | 'enum' | 'list';
export type FieldDef = {
  key: string;            // cabecera
  label: string;
  payload: string;        // clave en la fila enviada a la base de datos
  kind: FieldKind;
  values?: Record<string, string>; // enum: texto aceptado → valor
  locked?: boolean;       // siempre incluida (clave)
  requiredNew?: boolean;  // obligatoria al crear
  localized?: boolean;    // admite columnas @IDIOMA (van a `labels`)
  readOnly?: boolean;     // solo se exporta; al importar se ignora
};

const BOOL_TRUE = ['si', 'sí', 'yes', 'true', '1', 's', 'y', 'x'];
const BOOL_FALSE = ['no', 'false', '0', 'n'];
const LIFECYCLE = { draft: 'draft', borrador: 'draft', active: 'active', activo: 'active', archived: 'archived', archivado: 'archived' };
const PRODUCT_STATUS = { draft: 'draft', borrador: 'draft', incomplete: 'incomplete', incompleto: 'incomplete', published: 'published', publicado: 'published' };
const ATTR_TYPES: AttributeType[] = ['text', 'text_multiline', 'decimal', 'integer', 'boolean', 'select', 'multiselect', 'date', 'url', 'image'];
const KIND_LABEL: Record<string, string> = { simple: 'simple', parent: 'padre', variant: 'variante' };
const LEVELS = { product: 'product', producto: 'product', sku: 'sku', inheritable: 'inheritable', heredable: 'inheritable' };

export const ENTITIES: Record<IoEntity, { label: string; icon: string; description: string; fields: FieldDef[] }> = {
  products: {
    label: 'Productos', icon: '◉', description: 'Fichas de producto con los atributos que elijas',
    fields: [
      { key: 'sku', label: 'SKU', payload: 'sku', kind: 'text', locked: true },
      { key: 'nombre', label: 'Nombre', payload: 'name', kind: 'text', requiredNew: true },
      { key: 'categoria_codigo', label: 'Código de categoría', payload: 'category_code', kind: 'text', requiredNew: true },
      { key: 'estado', label: 'Estado', payload: 'status', kind: 'enum', values: PRODUCT_STATUS },
      { key: 'sku_padre', label: 'SKU del padre (si es variante)', payload: 'parent_sku', kind: 'text' },
      { key: 'familia_codigo', label: 'Código de familia', payload: 'family_code', kind: 'text' },
      { key: 'tipo', label: 'Tipo: simple / padre / variante (solo lectura)', payload: 'kind', kind: 'text', readOnly: true },
    ],
  },
  categories: {
    label: 'Categorías', icon: '◫', description: 'Árboles y jerarquía de categorías',
    fields: [
      { key: 'codigo', label: 'Código', payload: 'code', kind: 'text', locked: true },
      { key: 'nombre', label: 'Nombre', payload: 'name', kind: 'text', requiredNew: true },
      { key: 'codigo_padre', label: 'Código del padre', payload: 'parent_code', kind: 'text' },
      { key: 'arbol', label: 'Árbol', payload: 'tree', kind: 'text' },
      { key: 'descripcion', label: 'Descripción', payload: 'description', kind: 'text' },
      { key: 'estado', label: 'Estado', payload: 'status', kind: 'enum', values: LIFECYCLE },
    ],
  },
  attributes: {
    label: 'Atributos', icon: '◈', description: 'Definición de atributos y sus propiedades',
    fields: [
      { key: 'codigo', label: 'Código', payload: 'code', kind: 'text', locked: true },
      { key: 'nombre', label: 'Nombre', payload: 'name', kind: 'text', requiredNew: true, localized: true },
      { key: 'tipo', label: 'Tipo de dato', payload: 'type', kind: 'enum', values: Object.fromEntries(ATTR_TYPES.map((t) => [t, t])) },
      { key: 'grupo', label: 'Grupo', payload: 'group', kind: 'text' },
      { key: 'nivel', label: 'Nivel', payload: 'level', kind: 'enum', values: LEVELS },
      { key: 'estado', label: 'Estado', payload: 'status', kind: 'enum', values: LIFECYCLE },
      { key: 'descripcion', label: 'Descripción', payload: 'description', kind: 'text' },
      { key: 'obligatorio', label: 'Obligatorio', payload: 'is_required', kind: 'bool' },
      { key: 'filtrable', label: 'Filtrable', payload: 'is_filterable', kind: 'bool' },
      { key: 'visible_pdp', label: 'Visible en PDP', payload: 'is_pdp_visible', kind: 'bool' },
      { key: 'exportable', label: 'Exportable', payload: 'is_exportable', kind: 'bool' },
      { key: 'traducible', label: 'Traducible', payload: 'is_localizable', kind: 'bool' },
    ],
  },
  attribute_options: {
    label: 'Opciones de atributo', icon: '☰', description: 'Valores de los atributos select y multiselect',
    fields: [
      { key: 'atributo', label: 'Código del atributo', payload: 'attribute_code', kind: 'text', locked: true },
      { key: 'valor', label: 'Valor interno', payload: 'value', kind: 'text', locked: true },
      { key: 'etiqueta', label: 'Etiqueta', payload: 'label', kind: 'text', localized: true },
    ],
  },
  assets: {
    label: 'Activos DAM', icon: '⊡', description: 'Metadatos, productos y canales de los activos',
    fields: [
      { key: 'id', label: 'ID del activo', payload: 'id', kind: 'text', locked: true },
      { key: 'nombre', label: 'Nombre', payload: 'file_name', kind: 'text' },
      { key: 'tipo', label: 'Tipo (solo lectura)', payload: 'file_type', kind: 'text', readOnly: true },
      { key: 'alt_text', label: 'Texto alternativo', payload: 'alt_text', kind: 'text' },
      { key: 'productos', label: 'SKUs vinculados', payload: 'products', kind: 'list' },
      { key: 'canales', label: 'Canales', payload: 'channels', kind: 'list' },
    ],
  },
};

export const MODES: { value: IoMode; label: string }[] = [
  { value: 'upsert', label: 'Crear y actualizar' },
  { value: 'create', label: 'Solo crear nuevos' },
  { value: 'update', label: 'Solo actualizar existentes' },
];
export const USAGES: { value: IoUsage; label: string }[] = [
  { value: 'both', label: 'Exportar e importar' },
  { value: 'export', label: 'Solo exportar' },
  { value: 'import', label: 'Solo importar' },
];

export type Column = {
  header: string;
  field?: FieldDef;           // columna base
  attribute?: Attribute;      // columna de atributo (productos)
  locale?: string;            // traducción (@IDIOMA) o idioma del valor traducible
  requiredNew: boolean;
};

export type ProfileContext = {
  attributes: Attribute[];
  groups: AttributeGroup[];
  categories: Category[];
  trees: CategoryTree[];
  primary: string;
  locales: string[];          // configurados (el primero es el principal)
};

/** Idiomas de traducción del perfil que siguen configurados en la empresa. */
export function profileLocales(p: Pick<IoProfile, 'config'>, ctx: Pick<ProfileContext, 'locales' | 'primary'>) {
  return (p.config.locales ?? []).filter((l) => l !== ctx.primary && ctx.locales.includes(l));
}

/** Atributos de un perfil de productos (en el orden guardado, ignorando los borrados o archivados). */
export function profileAttributes(p: Pick<IoProfile, 'config'>, attributes: Attribute[]) {
  const byCode = new Map(attributes.map((a) => [a.code, a]));
  return (p.config.attribute_codes ?? []).map((c) => byCode.get(c)).filter((a): a is Attribute => Boolean(a && a.status !== 'archived'));
}

/** Columnas del archivo para un perfil. */
export function profileColumns(p: Pick<IoProfile, 'entity' | 'config'>, ctx: ProfileContext): Column[] {
  const spec = ENTITIES[p.entity];
  const chosen = new Set(p.config.fields ?? spec.fields.map((f) => f.key));
  const extra = profileLocales(p, ctx);
  const cols: Column[] = [];
  for (const f of spec.fields) {
    if (!f.locked && !chosen.has(f.key)) continue;
    cols.push({ header: f.key, field: f, requiredNew: Boolean(f.requiredNew) });
    if (f.localized) extra.forEach((l) => cols.push({ header: `${f.key}@${l}`, field: f, locale: l, requiredNew: false }));
  }
  if (p.entity === 'assets') {
    for (const a of profileAttributes(p, ctx.attributes)) cols.push({ header: a.code, attribute: a, requiredNew: false });
  }
  if (p.entity === 'products') {
    for (const a of profileAttributes(p, ctx.attributes)) {
      cols.push({ header: a.code, attribute: a, locale: a.is_localizable ? ctx.primary : undefined, requiredNew: false });
      if (a.is_localizable) extra.forEach((l) => cols.push({ header: `${a.code}@${l}`, attribute: a, locale: l, requiredNew: false }));
    }
  }
  return cols;
}

/** Comentarios de la plantilla vacía: instrucciones y valores válidos (fuera de la cabecera). */
export function templateComments(p: IoProfile, ctx: ProfileContext): string[] {
  const cols = profileColumns(p, ctx);
  const req = cols.filter((c) => c.requiredNew).map((c) => c.header);
  const key = cols.filter((c) => c.field?.locked).map((c) => c.header).join(' + ');
  const lines = [
    `# Perfil: ${p.name} · ${ENTITIES[p.entity].label} · ${MODES.find((m) => m.value === p.mode)?.label}`,
    `# Clave: ${key}.${req.length ? ` Obligatorio para registros nuevos: ${req.join(', ')}.` : ''} Las celdas vacías no modifican nada.`,
    '# Sí/no: si o no. Varios valores: separados por |. Decimales con coma o punto. Fechas AAAA-MM-DD. Las líneas con # se ignoran.',
  ];
  const withOptions = cols.filter((c) => c.attribute && c.attribute.options.length && !c.header.includes('@'));
  if (withOptions.length) {
    lines.push('# Los valores válidos de los atributos de opciones se pueden exportar con un perfil de "Opciones de atributo".');
  }
  return lines;
}

// ─── Conversión de celdas ───────────────────────────────────────────
function matchOption(options: AttributeOption[], raw: string): string | null {
  const s = raw.trim();
  const lower = s.toLowerCase();
  const byValue = options.find((o) => o.value === s) ?? options.find((o) => o.value.toLowerCase() === lower);
  if (byValue) return byValue.value;
  const byLabel = options.find((o) => o.label.toLowerCase() === lower
    || Object.values(o.labels ?? {}).some((l) => l.toLowerCase() === lower));
  return byLabel ? byLabel.value : null;
}

export function parseNumber(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, '').replace(/€$/, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseBool(raw: string): boolean | null {
  const l = raw.trim().toLowerCase();
  if (BOOL_TRUE.includes(l)) return true;
  if (BOOL_FALSE.includes(l)) return false;
  return null;
}

/** Celda → valor jsonb del atributo (productos). */
export function convertCell(a: Pick<Attribute, 'code' | 'type' | 'options'>, raw: string): { value: Json } | { error: string } {
  const s = raw.trim();
  switch (a.type) {
    case 'integer': {
      const n = parseNumber(s);
      return n !== null && Number.isInteger(n) ? { value: n } : { error: `"${a.code}": "${s}" no es un número entero` };
    }
    case 'decimal': {
      const n = parseNumber(s);
      return n !== null ? { value: n } : { error: `"${a.code}": "${s}" no es un número` };
    }
    case 'boolean': {
      const b = parseBool(s);
      return b !== null ? { value: b } : { error: `"${a.code}": usa "si" o "no" (no "${s}")` };
    }
    case 'date': {
      const d = parseDate(s);
      return d ? { value: d } : { error: `"${a.code}": fecha "${s}" no válida (usa AAAA-MM-DD)` };
    }
    case 'url':
      return /^https?:\/\/\S+$/i.test(s) ? { value: s } : { error: `"${a.code}": "${s}" no es una URL (debe empezar por http)` };
    case 'select': {
      if (!a.options.length) return { value: s };
      const v = matchOption(a.options, s);
      return v ? { value: v } : { error: `"${a.code}": "${s}" no es una opción válida` };
    }
    case 'multiselect': {
      const parts = s.split('|').map((p) => p.trim()).filter(Boolean);
      if (!a.options.length) return { value: parts };
      const out: string[] = [];
      for (const p of parts) {
        const v = matchOption(a.options, p);
        if (!v) return { error: `"${a.code}": "${p}" no es una opción válida` };
        if (!out.includes(v)) out.push(v);
      }
      return { value: out };
    }
    default:
      return { value: s };
  }
}

/** Valor jsonb → texto de celda (reimportable). */
export function formatCell(a: Pick<Attribute, 'type'>, value: Json | undefined): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.map(String).join('|');
  if (typeof value === 'boolean') return value ? 'si' : 'no';
  if (typeof value === 'number' && a.type === 'decimal') return String(value).replace('.', ',');
  return String(value);
}

/** "Color [REQUERIDO] (a|b)" → "color"; "descripcion@en" → "descripcion@EN" */
export function cleanHeader(raw: string) {
  const base = raw.replace(/\s*\[requerido\]/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  const at = base.indexOf('@');
  return at === -1 ? base : `${base.slice(0, at)}@${base.slice(at + 1).toUpperCase()}`;
}

// ─── Exportación ────────────────────────────────────────────────────
export type ExportAsset = {
  id: string; file_name: string; file_type: string; alt_text: string | null;
  metadata: Record<string, Json>; skus: string[]; channels: string[];
};

export type ExportProduct = {
  id: string; sku: string; name: string; status: string; category_id: string | null;
  kind: string; parent_sku: string | null; family_code: string | null;
  values: Record<string, Json>; // `${attributeId}|${locale}`
};

/** Categorías incluidas en el alcance de un perfil (vacío = sin límite). */
export function scopeCategoryIds(p: Pick<IoProfile, 'entity' | 'config'>, categories: Category[]): Set<string> | null {
  if (p.config.category_id) {
    const out = new Set([p.config.category_id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of categories) if (c.parent_id && out.has(c.parent_id) && !out.has(c.id)) { out.add(c.id); grew = true; }
    }
    return out;
  }
  if (p.config.tree_id) return new Set(categories.filter((c) => c.tree_id === p.config.tree_id).map((c) => c.id));
  return null;
}

function orderedCategories(categories: Category[]) {
  const children = new Map<string | null, Category[]>();
  categories.forEach((c) => children.set(c.parent_id, [...(children.get(c.parent_id) ?? []), c]));
  const ids = new Set(categories.map((c) => c.id));
  const out: Category[] = [];
  const walk = (parent: string | null) => (children.get(parent) ?? [])
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .forEach((c) => { out.push(c); walk(c.id); });
  walk(null);
  categories.filter((c) => c.parent_id && !ids.has(c.parent_id)).forEach((c) => { if (!out.includes(c)) { out.push(c); walk(c.id); } });
  return out;
}

/** Filas de datos para exportar con un perfil. */
export function exportRows(p: IoProfile, ctx: ProfileContext, data: { products?: ExportProduct[]; assets?: ExportAsset[] } = {}): string[][] {
  const products = data.products ?? [];
  const cols = profileColumns(p, ctx);
  const catById = new Map(ctx.categories.map((c) => [c.id, c]));
  const treeName = (id: string) => ctx.trees.find((t) => t.id === id)?.name ?? '';
  const groupName = (id: string | null) => ctx.groups.find((g) => g.id === id)?.name ?? '';
  const yes = (b: boolean) => (b ? 'si' : 'no');

  if (p.entity === 'products') {
    return products.map((prod) => cols.map((c) => {
      if (c.attribute) return formatCell(c.attribute, prod.values[`${c.attribute.id}|${c.attribute.is_localizable ? c.locale : ''}`]);
      switch (c.field!.key) {
        case 'sku': return prod.sku;
        case 'nombre': return prod.name;
        case 'categoria_codigo': return catById.get(prod.category_id ?? '')?.code ?? '';
        case 'estado': return prod.status;
        case 'sku_padre': return prod.parent_sku ?? '';
        case 'familia_codigo': return prod.family_code ?? '';
        case 'tipo': return KIND_LABEL[prod.kind] ?? prod.kind;
        default: return '';
      }
    }));
  }
  if (p.entity === 'assets') {
    return (data.assets ?? []).map((a) => cols.map((c) => {
      if (c.attribute) return formatCell(c.attribute, a.metadata[c.attribute.code]);
      switch (c.field!.key) {
        case 'id': return a.id;
        case 'nombre': return a.file_name;
        case 'tipo': return a.file_type;
        case 'alt_text': return a.alt_text ?? '';
        case 'productos': return a.skus.join('|');
        case 'canales': return a.channels.join('|');
        default: return '';
      }
    }));
  }
  if (p.entity === 'categories') {
    const scope = scopeCategoryIds(p, ctx.categories);
    return orderedCategories(ctx.categories.filter((c) => !scope || scope.has(c.id))).map((cat) => cols.map((c) => {
      switch (c.field!.key) {
        case 'codigo': return cat.code;
        case 'nombre': return cat.name;
        case 'codigo_padre': return catById.get(cat.parent_id ?? '')?.code ?? '';
        case 'arbol': return treeName(cat.tree_id);
        case 'descripcion': return cat.description ?? '';
        case 'estado': return cat.status;
        default: return '';
      }
    }));
  }
  if (p.entity === 'attributes') {
    const groups = p.config.group_ids?.length ? new Set(p.config.group_ids) : null;
    return ctx.attributes.filter((a) => !groups || groups.has(a.group_id ?? '')).map((a) => cols.map((c) => {
      if (c.locale) return a.labels[c.locale] ?? '';
      switch (c.field!.key) {
        case 'codigo': return a.code;
        case 'nombre': return a.name;
        case 'tipo': return a.type;
        case 'grupo': return groupName(a.group_id);
        case 'nivel': return a.level;
        case 'estado': return a.status;
        case 'descripcion': return a.description ?? '';
        case 'obligatorio': return yes(a.is_required);
        case 'filtrable': return yes(a.is_filterable);
        case 'visible_pdp': return yes(a.is_pdp_visible);
        case 'exportable': return yes(a.is_exportable);
        case 'traducible': return yes(a.is_localizable);
        default: return '';
      }
    }));
  }
  // attribute_options
  const scope = p.config.attribute_codes?.length ? new Set(p.config.attribute_codes) : null;
  return ctx.attributes
    .filter((a) => (a.type === 'select' || a.type === 'multiselect') && (!scope || scope.has(a.code)))
    .flatMap((a) => a.options.map((o) => cols.map((c) => {
      if (c.locale) return o.labels?.[c.locale] ?? '';
      return c.field!.key === 'atributo' ? a.code : c.field!.key === 'valor' ? o.value : o.label;
    })));
}

// ─── Validación de un archivo contra un perfil ─────────────────────
export type RowStatus = 'new' | 'update' | 'error';
export type ImportPayload = { line: number } & Record<string, Json>;
export type ParsedRow = {
  line: number;
  key: string;
  cells: Record<string, string>;
  status: RowStatus;
  errors: string[];
  warnings: string[];
  payload: ImportPayload;
};
export type ParseResult = { rows: ParsedRow[]; columns: string[]; fatal: string | null };

/** Clave de un registro (para saber si existe). */
export function rowKey(entity: IoEntity, payload: Record<string, Json>) {
  if (entity === 'attribute_options') return `${payload.attribute_code ?? ''}:${payload.value ?? ''}`;
  if (entity === 'assets') return String(payload.id ?? '');
  return String((entity === 'products' ? payload.sku : payload.code) ?? '');
}

export function validateImport(
  p: IoProfile,
  table: { headers: string[]; rows: string[][] },
  ctx: ProfileContext & { existingKeys: Set<string> },
): ParseResult {
  const columns = table.headers.map(cleanHeader);
  const allowed = new Map(profileColumns(p, ctx).map((c) => [c.header, c]));
  const unknown = columns.filter((c) => c && !allowed.has(c));
  if (unknown.length) {
    return { rows: [], columns, fatal: `El archivo tiene columnas que no pertenecen al perfil "${p.name}": ${unknown.join(', ')}. Descarga la plantilla del perfil o edítalo.` };
  }
  const missingKeys = Array.from(allowed.values()).filter((c) => c.field?.locked && !columns.includes(c.header)).map((c) => c.header);
  if (missingKeys.length) return { rows: [], columns, fatal: `Falta la columna obligatoria: ${missingKeys.join(', ')}.` };
  const dup = columns.filter((c, i) => c && columns.indexOf(c) !== i);
  if (dup.length) return { rows: [], columns, fatal: `Columnas repetidas: ${Array.from(new Set(dup)).join(', ')}.` };

  const defs = columns.map((c) => allowed.get(c));
  const scope = p.entity === 'products' ? scopeCategoryIds(p, ctx.categories) : null;
  const codeToCat = new Map(ctx.categories.map((c) => [c.code, c]));
  const attrByCode = new Map(ctx.attributes.map((a) => [a.code, a]));
  const optionScope = p.entity === 'attribute_options' && p.config.attribute_codes?.length ? new Set(p.config.attribute_codes) : null;
  const fileCategoryCodes = new Set<string>();
  const seen = new Map<string, number>();

  const rows: ParsedRow[] = table.rows.map((cellsArr, i) => {
    const line = i + 2;
    const cells: Record<string, string> = {};
    const errors: string[] = [];
    const warnings: string[] = [];
    const payload: ImportPayload = { line };
    const values: Json[] = [];
    const labels: Record<string, string> = {};
    const metadata: Record<string, Json> = {};

    columns.forEach((c, ci) => (cells[c] = (cellsArr[ci] ?? '').trim()));
    defs.forEach((col, ci) => {
      const raw = (cellsArr[ci] ?? '').trim();
      if (!col || !raw) return;
      if (col.attribute) {
        const r = convertCell(col.attribute, raw);
        if ('error' in r) errors.push(r.error);
        else if (p.entity === 'assets') metadata[col.attribute.code] = r.value;
        else values.push({ code: col.attribute.code, ...(col.attribute.is_localizable ? { locale: col.locale! } : {}), value: r.value });
        return;
      }
      const f = col.field!;
      if (f.readOnly) return;
      if (col.locale) { labels[col.locale] = raw; return; }
      if (f.kind === 'list') { payload[f.payload] = raw.split('|').map((x) => x.trim()).filter(Boolean); return; }
      if (f.kind === 'bool') {
        const b = parseBool(raw);
        if (b === null) errors.push(`"${f.key}": usa "si" o "no" (no "${raw}")`);
        else payload[f.payload] = b;
      } else if (f.kind === 'enum') {
        const v = f.values![raw.toLowerCase()];
        if (!v) errors.push(`"${f.key}": "${raw}" no es válido (${Array.from(new Set(Object.values(f.values!))).join(', ')})`);
        else payload[f.payload] = v;
      } else payload[f.payload] = raw;
    });
    if (p.entity === 'products') payload.values = values;
    if (Object.keys(labels).length) payload.labels = labels;
    if (Object.keys(metadata).length) payload.metadata = metadata;

    const key = rowKey(p.entity, payload);
    const exists = ctx.existingKeys.has(key);
    const keyLabel = p.entity === 'products' ? 'sku' : p.entity === 'attribute_options' ? 'atributo y valor' : p.entity === 'assets' ? 'id' : 'codigo';
    if (!key || key === ':' || key.startsWith(':') || key.endsWith(':')) errors.push(`"${keyLabel}" es obligatorio`);
    else if (seen.has(key)) errors.push(`Repetido en el archivo (también en la fila ${seen.get(key)})`);
    else seen.set(key, line);

    if (exists && p.mode === 'create') errors.push('Ya existe y el perfil solo permite crear');
    if (!exists && p.mode === 'update') errors.push('No existe y el perfil solo permite actualizar');
    if (!exists && p.mode !== 'update') {
      for (const f of ENTITIES[p.entity].fields) {
        if (!f.requiredNew || payload[f.payload]) continue;
        if (f.key === 'categoria_codigo' && payload.parent_sku) continue; // la variante toma la categoría del padre
        errors.push(allowed.has(f.key)
          ? `"${f.key}" es obligatorio para registros nuevos`
          : `Es un registro nuevo y el perfil no incluye la columna "${f.key}"`);
      }
    }

    // Reglas propias de cada entidad
    if (p.entity === 'products') {
      const code = payload.category_code as string | undefined;
      const cat = code ? codeToCat.get(code) : undefined;
      if (code && !cat) errors.push(`La categoría "${code}" no existe`);
      else if (cat && scope && !scope.has(cat.id)) errors.push(`La categoría "${code}" está fuera del alcance del perfil`);
      if (payload.status === 'published') warnings.push('Solo se publicará si cumple compliance');
      const parent = payload.parent_sku as string | undefined;
      if (parent) {
        if (parent === payload.sku) errors.push('Un producto no puede ser su propio padre');
        else if (!ctx.existingKeys.has(parent) && !table.rows.some((r) => cleanCell(r, columns, 'sku') === parent)) errors.push(`El producto padre "${parent}" no existe`);
        else warnings.push(`Variante de ${parent}`);
      }
    }
    if (p.entity === 'categories') {
      const code = payload.code as string | undefined;
      const parent = payload.parent_code as string | undefined;
      if (code) fileCategoryCodes.add(code);
      if (parent && parent === code) errors.push('Una categoría no puede ser su propio padre');
      else if (parent && !codeToCat.has(parent) && !fileCategoryCodes.has(parent) && !table.rows.some((r) => cleanCell(r, columns, 'codigo') === parent)) {
        errors.push(`La categoría padre "${parent}" no existe`);
      }
      if (!exists && !parent && !payload.tree) {
        const scopeTree = ctx.trees.find((t) => t.id === p.config.tree_id);
        if (scopeTree) payload.tree = scopeTree.name;
        else errors.push('Indica "arbol" o "codigo_padre" para categorías nuevas');
      }
    }
    if (p.entity === 'attributes') {
      const code = payload.code as string | undefined;
      if (code && !/^[a-z0-9_]+$/.test(code)) errors.push('"codigo": solo minúsculas, números y _');
      const current = code ? attrByCode.get(code) : undefined;
      if (current && payload.type && payload.type !== current.type) errors.push(`No se puede cambiar el tipo (${current.type} → ${payload.type})`);
    }
    if (p.entity === 'attribute_options') {
      const code = payload.attribute_code as string | undefined;
      const attr = code ? attrByCode.get(code) : undefined;
      if (code && !attr) errors.push(`El atributo "${code}" no existe`);
      else if (attr && attr.type !== 'select' && attr.type !== 'multiselect') errors.push(`"${code}" no es de tipo select/multiselect`);
      else if (attr && optionScope && !optionScope.has(attr.code)) errors.push(`El atributo "${code}" está fuera del alcance del perfil`);
    }

    return { line, key, cells, status: errors.length ? 'error' : exists ? 'update' : 'new', errors, warnings, payload };
  });

  // Productos: los padres se envían antes que sus variantes
  if (p.entity === 'products') rows.sort((a, b) => Number(Boolean(a.payload.parent_sku)) - Number(Boolean(b.payload.parent_sku)) || a.line - b.line);
  // Categorías: los padres se envían antes que los hijos
  if (p.entity === 'categories') rows.sort((a, b) => depthIn(a, rows) - depthIn(b, rows) || a.line - b.line);

  return { rows, columns, fatal: rows.length ? null : 'El archivo no contiene filas de datos.' };
}

function cleanCell(row: string[], columns: string[], header: string) {
  const i = columns.indexOf(header);
  return i === -1 ? '' : (row[i] ?? '').trim();
}

function depthIn(row: ParsedRow, rows: ParsedRow[]) {
  let depth = 0;
  let parent = row.payload.parent_code as string | undefined;
  const byCode = new Map(rows.map((r) => [r.payload.code as string, r]));
  while (parent && byCode.has(parent) && depth < 50) {
    depth++;
    parent = byCode.get(parent)!.payload.parent_code as string | undefined;
  }
  return depth;
}

/** Resumen corto de un perfil para las tarjetas. */
export function profileSummary(p: IoProfile, ctx: ProfileContext) {
  const parts: string[] = [];
  const cols = profileColumns(p, ctx);
  parts.push(`${cols.length} columnas`);
  if (p.entity === 'products') {
    parts.push(`${profileAttributes(p, ctx.attributes).length} atributos`);
    const cat = ctx.categories.find((c) => c.id === p.config.category_id);
    const tree = ctx.trees.find((t) => t.id === p.config.tree_id);
    parts.push(cat ? `Categoría ${cat.name}` : tree ? `Árbol ${tree.name}` : 'Todo el catálogo');
  }
  if (p.entity === 'categories') {
    const tree = ctx.trees.find((t) => t.id === p.config.tree_id);
    parts.push(tree ? `Árbol ${tree.name}` : 'Todos los árboles');
  }
  if (p.entity === 'attributes' && p.config.group_ids?.length) parts.push(`${p.config.group_ids.length} grupo(s)`);
  if (p.entity === 'assets') parts.push(`${profileAttributes(p, ctx.attributes).length} metadatos`);
  if (p.entity === 'attribute_options') parts.push(p.config.attribute_codes?.length ? `${p.config.attribute_codes.length} atributo(s)` : 'Todos los atributos de opciones');
  const locs = profileLocales(p, ctx);
  parts.push([ctx.primary, ...locs].join(', '));
  return parts.join(' · ');
}

/** Perfiles básicos sugeridos (todas las columnas). */
export function defaultProfiles(ctx: ProfileContext): Omit<IoProfile, 'id' | 'updated_at'>[] {
  const extra = ctx.locales.filter((l) => l !== ctx.primary);
  return [
    { name: 'Productos · ficha completa', description: 'Todos los atributos activos', entity: 'products', usage: 'both', mode: 'upsert',
      config: { attribute_codes: ctx.attributes.filter((a) => a.status === 'active' && !ctx.groups.some((g) => g.id === a.group_id && g.scope === 'asset')).map((a) => a.code), locales: extra } },
    { name: 'Categorías', description: 'Árboles y jerarquía completa', entity: 'categories', usage: 'both', mode: 'upsert', config: {} },
    { name: 'Atributos', description: 'Definición de todos los atributos', entity: 'attributes', usage: 'both', mode: 'upsert', config: { locales: extra } },
    { name: 'Opciones de atributo', description: 'Valores de los atributos de opciones', entity: 'attribute_options', usage: 'both', mode: 'upsert', config: { locales: extra } },
    { name: 'Activos DAM · metadatos', description: 'Metadatos, productos y canales de los activos', entity: 'assets', usage: 'both', mode: 'update',
      config: { attribute_codes: ctx.attributes.filter((a) => a.status !== 'archived' && ctx.groups.some((g) => g.id === a.group_id && g.scope === 'asset')).map((a) => a.code) } },
  ];
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function slug(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
