/**
 * Lógica pura de Import / Export de productos (sin React ni Supabase),
 * para poder probarla de forma aislada.
 *
 * Formato de columnas:
 *   sku, nombre, categoria_codigo, categoria_nombre (informativa), estado,
 *   <codigo_atributo>            → valor (idioma principal si es traducible)
 *   <codigo_atributo>@EN         → traducción en EN (solo atributos traducibles)
 * En la plantilla las cabeceras llevan " [REQUERIDO]" y "(opc1|opc2)" como
 * ayuda; al importar se ignoran.
 */
import type { Json } from '@/lib/types/database';
import type { Attribute, AttributeOption } from '@/lib/attributes';

export type TemplateColumn = {
  key: string;            // cabecera limpia: "sku", "color", "descripcion@EN"
  header: string;         // cabecera de la plantilla (con ayudas)
  required: boolean;
  attribute?: Attribute;
  locale?: string;        // solo atributos traducibles
};

export type ImportAttribute = Pick<Attribute, 'id' | 'code' | 'name' | 'type' | 'options' | 'is_localizable' | 'is_required' | 'status'>;

export const FIXED_COLUMNS = ['sku', 'nombre', 'categoria_codigo', 'categoria_nombre', 'estado'] as const;
const FIXED_ALIASES: Record<string, (typeof FIXED_COLUMNS)[number]> = {
  sku: 'sku', nombre: 'nombre', name: 'nombre',
  categoria_codigo: 'categoria_codigo', category_code: 'categoria_codigo', categoria: 'categoria_codigo',
  categoria_nombre: 'categoria_nombre', category_name: 'categoria_nombre',
  estado: 'estado', status: 'estado',
};

export const STATUS_ALIASES: Record<string, 'draft' | 'incomplete' | 'published'> = {
  draft: 'draft', borrador: 'draft',
  incomplete: 'incomplete', incompleto: 'incomplete',
  published: 'published', publicado: 'published',
};

const MAX_HINT_OPTIONS = 12;

/** Columnas de la plantilla para los atributos elegidos y los idiomas de traducción. */
export function buildTemplateColumns(attributes: Attribute[], locales: string[], primary: string): TemplateColumn[] {
  const fixed: TemplateColumn[] = [
    { key: 'sku', header: 'sku [REQUERIDO]', required: true },
    { key: 'nombre', header: 'nombre [REQUERIDO]', required: true },
    { key: 'categoria_codigo', header: 'categoria_codigo [REQUERIDO]', required: true },
    { key: 'categoria_nombre', header: 'categoria_nombre', required: false },
    { key: 'estado', header: 'estado (draft|incomplete|published)', required: false },
  ];
  const cols: TemplateColumn[] = [];
  for (const a of attributes) {
    const opts = a.options.map((o) => o.value);
    const hint = opts.length
      ? ` (${opts.slice(0, MAX_HINT_OPTIONS).join('|')}${opts.length > MAX_HINT_OPTIONS ? '|…' : ''})`
      : a.type === 'boolean' ? ' (si|no)' : a.type === 'date' ? ' (AAAA-MM-DD)' : '';
    cols.push({ key: a.code, header: `${a.code}${a.is_required ? ' [REQUERIDO]' : ''}${hint}`, required: a.is_required, attribute: a, locale: a.is_localizable ? primary : undefined });
    if (a.is_localizable) {
      for (const l of locales.filter((x) => x !== primary)) {
        cols.push({ key: `${a.code}@${l}`, header: `${a.code}@${l}`, required: false, attribute: a, locale: l });
      }
    }
  }
  return [...fixed, ...cols];
}

/** Línea de instrucciones (comentario "#", se ignora al importar). */
export function templateInstructions(primary: string) {
  return '# INSTRUCCIONES: rellena una fila por producto. sku y nombre son obligatorios (nombre solo para productos nuevos). '
    + `Las celdas vacías no modifican nada. Varios valores: separa con |. Sí/no: si o no. Decimales con coma o punto. `
    + `Las columnas sin @ de los campos traducibles se guardan en ${primary}. Las líneas que empiezan por # se ignoran.`;
}

/** "color [REQUERIDO] (a|b)" → "color"; "descripcion@en" → "descripcion@EN" */
export function cleanHeader(raw: string) {
  const base = raw.replace(/\s*\[requerido\]/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  const at = base.indexOf('@');
  return at === -1 ? base : `${base.slice(0, at)}@${base.slice(at + 1).toUpperCase()}`;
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
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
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

/** Convierte una celda al valor jsonb del atributo, o devuelve un error legible. */
export function convertCell(a: ImportAttribute, raw: string): { value: Json } | { error: string } {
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
      const l = s.toLowerCase();
      if (['si', 'sí', 'yes', 'true', '1', 's', 'y', 'x'].includes(l)) return { value: true };
      if (['no', 'false', '0', 'n'].includes(l)) return { value: false };
      return { error: `"${a.code}": usa "si" o "no" (no "${s}")` };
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
      return v ? { value: v } : { error: `"${a.code}": "${s}" no es una opción válida (${a.options.slice(0, 8).map((o) => o.value).join(', ')}${a.options.length > 8 ? '…' : ''})` };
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

/** Valor jsonb → texto de celda para exportar (formato que luego se puede reimportar). */
export function formatCell(a: Pick<Attribute, 'type'>, value: Json | undefined): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.map(String).join('|');
  if (typeof value === 'boolean') return value ? 'si' : 'no';
  if (typeof value === 'number' && a.type === 'decimal') return String(value).replace('.', ',');
  return String(value);
}

// ─── Validación del CSV a importar ──────────────────────────────────
export type RowStatus = 'new' | 'update' | 'error';
export type ImportPayloadRow = {
  line: number; sku: string; name?: string; category_code?: string; status?: string;
  values: { code: string; locale?: string; value: Json }[];
};
export type ParsedRow = {
  line: number;
  cells: Record<string, string>;
  status: RowStatus;
  errors: string[];
  warnings: string[];
  payload: ImportPayloadRow;
};
export type ParseResult = {
  rows: ParsedRow[];
  columns: string[];
  ignoredColumns: string[];  // cabeceras que no corresponden a nada
  fatal: string | null;      // error que impide importar el archivo
};

export function validateImport(
  table: { headers: string[]; rows: string[][] },
  ctx: {
    attributes: ImportAttribute[];
    categoryCodes: Set<string>;
    existingSkus: Set<string>;
    locales: string[];
  },
): ParseResult {
  const columns = table.headers.map(cleanHeader);
  const attrByCode = new Map(ctx.attributes.map((a) => [a.code, a]));
  const ignoredColumns: string[] = [];
  type ColDef = { kind: 'fixed'; name: (typeof FIXED_COLUMNS)[number] } | { kind: 'attr'; attr: ImportAttribute; locale?: string } | { kind: 'ignore' };
  const defs: ColDef[] = columns.map((c) => {
    if (FIXED_ALIASES[c]) return { kind: 'fixed', name: FIXED_ALIASES[c] };
    const [code, locale] = c.split('@');
    const attr = attrByCode.get(code);
    if (!attr || attr.status === 'archived') { ignoredColumns.push(c); return { kind: 'ignore' }; }
    if (locale) {
      if (!attr.is_localizable || !ctx.locales.includes(locale)) { ignoredColumns.push(c); return { kind: 'ignore' }; }
      return { kind: 'attr', attr, locale };
    }
    return { kind: 'attr', attr };
  });

  if (!defs.some((d) => d.kind === 'fixed' && d.name === 'sku')) {
    return { rows: [], columns, ignoredColumns, fatal: 'El archivo no tiene la columna "sku". Usa la plantilla descargada desde este módulo.' };
  }
  const dupColumns = columns.filter((c, i) => columns.indexOf(c) !== i && defs[i].kind !== 'ignore');
  if (dupColumns.length) {
    return { rows: [], columns, ignoredColumns, fatal: `Columnas repetidas: ${Array.from(new Set(dupColumns)).join(', ')}` };
  }

  const seen = new Map<string, number>();
  const rows: ParsedRow[] = table.rows.map((cellsArr, i) => {
    const line = i + 2; // +1 cabecera, +1 base 1 (sin contar comentarios)
    const cells: Record<string, string> = {};
    columns.forEach((c, ci) => (cells[c] = (cellsArr[ci] ?? '').trim()));
    const errors: string[] = [];
    const warnings: string[] = [];
    const payload: ImportPayloadRow = { line, sku: '', values: [] };

    defs.forEach((d, ci) => {
      const raw = (cellsArr[ci] ?? '').trim();
      if (d.kind === 'fixed') {
        if (d.name === 'sku') payload.sku = raw;
        else if (d.name === 'nombre' && raw) payload.name = raw;
        else if (d.name === 'categoria_codigo' && raw) payload.category_code = raw;
        else if (d.name === 'estado' && raw) {
          const st = STATUS_ALIASES[raw.toLowerCase()];
          if (st) payload.status = st;
          else errors.push(`"estado": "${raw}" no es válido (draft, incomplete o published)`);
        }
        return;
      }
      if (d.kind !== 'attr' || !raw) return;
      const r = convertCell(d.attr, raw);
      if ('error' in r) errors.push(r.error);
      else payload.values.push({ code: d.attr.code, ...(d.locale ? { locale: d.locale } : {}), value: r.value });
    });

    const exists = payload.sku ? ctx.existingSkus.has(payload.sku) : false;
    if (!payload.sku) errors.push('"sku" es obligatorio');
    else if (seen.has(payload.sku)) errors.push(`SKU repetido en el archivo (también en la línea ${seen.get(payload.sku)})`);
    else seen.set(payload.sku, line);
    if (!exists) {
      if (!payload.name) errors.push('"nombre" es obligatorio para productos nuevos');
      if (!payload.category_code) errors.push('"categoria_codigo" es obligatorio para productos nuevos');
    }
    if (payload.category_code && !ctx.categoryCodes.has(payload.category_code)) {
      errors.push(`La categoría "${payload.category_code}" no existe`);
    }
    if (!exists) {
      const filled = new Set(payload.values.map((v) => v.code));
      const missing = ctx.attributes.filter((a) => a.is_required && a.status === 'active' && !filled.has(a.code));
      if (missing.length) warnings.push(`Se creará incompleto: faltan ${missing.map((a) => a.code).join(', ')}`);
    }
    if (payload.status === 'published') warnings.push('Solo se publicará si cumple compliance');

    return { line, cells, status: errors.length ? 'error' : exists ? 'update' : 'new', errors, warnings, payload };
  });

  return { rows, columns, ignoredColumns, fatal: rows.length ? null : 'El archivo no contiene filas de datos.' };
}

/** Divide en lotes para no superar el máximo por llamada. */
export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function slug(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
