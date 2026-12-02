/**
 * Motor de fórmulas de Mapping (sin dependencias, sin eval).
 *
 * Sintaxis:
 *   - Campos: códigos de atributo (`descripcion_corta`), `sku`, `nombre`, `categoria`,
 *     `categoria_codigo`, `estado`, `valor` (el campo origen de la regla) y traducciones
 *     con @IDIOMA (`descripcion_corta@EN`).
 *   - Textos entre comillas simples o dobles: "texto", 'texto'.
 *   - Números: 12, 3.5
 *   - Operadores: + - * / (números), & (une textos), = != <> > < >= <= (comparar).
 *   - Funciones: NOMBRE(arg1, arg2, …) — ver FUNCTIONS.
 *
 * El catálogo FUNCTIONS es la única fuente: lo usa el evaluador y la documentación.
 */

export type Value = string | number | boolean | null | Value[];
export type FormulaContext = Record<string, Value>;

export type FunctionDoc = {
  name: string;
  category: 'Texto' | 'Lógica' | 'Números' | 'Fechas' | 'Listas';
  signature: string;
  description: string;
  example: string;
  result: string;
  minArgs: number;
  maxArgs: number; // Infinity = variable
  fn: (args: Value[]) => Value;
};

// ─── Conversión de valores ──────────────────────────────────────────
export function toText(v: Value): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(toText).filter(Boolean).join(', ');
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(10)));
  return v;
}

export function toNum(v: Value): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = toText(v).trim().replace(/\s|€|\$/g, '');
  if (!s) return null;
  const norm = s.includes(',') && s.includes('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.');
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

export function isEmpty(v: Value) {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

const truthy = (v: Value) => !isEmpty(v) && v !== false && v !== 0 && toText(v).toLowerCase() !== 'false';
const n0 = (v: Value) => toNum(v) ?? 0;
const int = (v: Value, def = 0) => Math.trunc(toNum(v) ?? def);
const list = (v: Value): Value[] => (Array.isArray(v) ? v : isEmpty(v) ? [] : [v]);

function formatDate(v: Value, pattern: string) {
  const s = toText(v);
  const d = s ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00` : s) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return pattern
    .replace(/YYYY|AAAA/g, String(d.getFullYear()))
    .replace(/MM/g, p(d.getMonth() + 1))
    .replace(/DD/g, p(d.getDate()));
}

// ─── Catálogo de funciones ──────────────────────────────────────────
export const FUNCTIONS: FunctionDoc[] = [
  // Texto
  { name: 'CONCAT', category: 'Texto', signature: 'CONCAT(valor1, valor2, …)', description: 'Une varios valores en un solo texto.', example: 'CONCAT(marca, " ", nombre)', result: 'Lumify Camiseta básica', minArgs: 1, maxArgs: Infinity, fn: (a) => a.map(toText).join('') },
  { name: 'CONCAT_WS', category: 'Texto', signature: 'CONCAT_WS(separador, valor1, valor2, …)', description: 'Une varios valores con un separador (p. ej. un espacio) y omite los vacíos, para que no queden separadores dobles.', example: 'CONCAT_WS(" ", marca, "", nombre)', result: 'Lumify Camiseta básica', minArgs: 2, maxArgs: Infinity, fn: ([sep, ...a]) => a.map(toText).filter((x) => x.trim() !== '').join(toText(sep)) },
  { name: 'UPPER', category: 'Texto', signature: 'UPPER(texto)', description: 'Convierte a mayúsculas.', example: 'UPPER("azul marino")', result: 'AZUL MARINO', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a).toUpperCase() },
  { name: 'LOWER', category: 'Texto', signature: 'LOWER(texto)', description: 'Convierte a minúsculas.', example: 'LOWER("XL")', result: 'xl', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a).toLowerCase() },
  { name: 'CAPITALIZE', category: 'Texto', signature: 'CAPITALIZE(texto)', description: 'Primera letra en mayúscula y el resto en minúscula.', example: 'CAPITALIZE("CAMISETA BÁSICA")', result: 'Camiseta básica', minArgs: 1, maxArgs: 1, fn: ([a]) => { const s = toText(a).toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); } },
  { name: 'TRIM', category: 'Texto', signature: 'TRIM(texto)', description: 'Quita espacios al principio y al final, y los dobles.', example: 'TRIM("  hola   mundo ")', result: 'hola mundo', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a).trim().replace(/\s{2,}/g, ' ') },
  { name: 'REPLACE', category: 'Texto', signature: 'REPLACE(texto, buscar, reemplazo)', description: 'Sustituye todas las apariciones de un texto por otro.', example: 'REPLACE("100% algodón", "%", " por ciento")', result: '100 por ciento algodón', minArgs: 3, maxArgs: 3, fn: ([a, b, c]) => toText(a).split(toText(b)).join(toText(c)) },
  { name: 'TRUNCATE', category: 'Texto', signature: 'TRUNCATE(texto, longitud, sufijo?)', description: 'Corta el texto a una longitud máxima sin partir palabras; añade el sufijo si se corta.', example: 'TRUNCATE(descripcion_larga, 20, "…")', result: 'Camiseta de algodón…', minArgs: 2, maxArgs: 3, fn: ([a, n, suf]) => {
    const s = toText(a); const max = int(n); const sx = toText(suf ?? '');
    if (s.length <= max) return s;
    const cut = s.slice(0, Math.max(0, max - sx.length));
    const sp = cut.lastIndexOf(' ');
    return (sp > max * 0.6 ? cut.slice(0, sp) : cut).trimEnd() + sx;
  } },
  { name: 'LEFT', category: 'Texto', signature: 'LEFT(texto, n)', description: 'Los primeros n caracteres.', example: 'LEFT(sku, 3)', result: 'PRD', minArgs: 2, maxArgs: 2, fn: ([a, n]) => toText(a).slice(0, int(n)) },
  { name: 'RIGHT', category: 'Texto', signature: 'RIGHT(texto, n)', description: 'Los últimos n caracteres.', example: 'RIGHT(sku, 4)', result: '0812', minArgs: 2, maxArgs: 2, fn: ([a, n]) => (int(n) > 0 ? toText(a).slice(-int(n)) : '') },
  { name: 'SUBSTRING', category: 'Texto', signature: 'SUBSTRING(texto, inicio, longitud?)', description: 'Parte del texto desde la posición inicio (la primera es 1).', example: 'SUBSTRING("ABCDEF", 2, 3)', result: 'BCD', minArgs: 2, maxArgs: 3, fn: ([a, s, l]) => { const t = toText(a); const st = Math.max(0, int(s, 1) - 1); return l === undefined ? t.slice(st) : t.slice(st, st + int(l)); } },
  { name: 'LEN', category: 'Texto', signature: 'LEN(texto)', description: 'Número de caracteres.', example: 'LEN(nombre)', result: '15', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a).length },
  { name: 'STRIP_HTML', category: 'Texto', signature: 'STRIP_HTML(texto)', description: 'Quita las etiquetas HTML y deja solo el texto.', example: 'STRIP_HTML("<p>Hola <b>mundo</b></p>")', result: 'Hola mundo', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s{2,}/g, ' ').trim() },
  { name: 'SLUGIFY', category: 'Texto', signature: 'SLUGIFY(texto)', description: 'Texto apto para URL: minúsculas, sin tildes y con guiones.', example: 'SLUGIFY("Camiseta Básica Azul")', result: 'camiseta-basica-azul', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') },
  { name: 'PAD_LEFT', category: 'Texto', signature: 'PAD_LEFT(texto, longitud, relleno)', description: 'Rellena por la izquierda hasta la longitud indicada.', example: 'PAD_LEFT("812", 6, "0")', result: '000812', minArgs: 3, maxArgs: 3, fn: ([a, n, c]) => toText(a).padStart(int(n), toText(c) || ' ') },
  { name: 'CONTAINS', category: 'Texto', signature: 'CONTAINS(texto, buscar)', description: 'Verdadero si el texto contiene lo buscado (sin distinguir mayúsculas).', example: 'CONTAINS(descripcion_larga, "algodón")', result: 'true', minArgs: 2, maxArgs: 2, fn: ([a, b]) => toText(a).toLowerCase().includes(toText(b).toLowerCase()) },
  { name: 'STARTS_WITH', category: 'Texto', signature: 'STARTS_WITH(texto, inicio)', description: 'Verdadero si el texto empieza así.', example: 'STARTS_WITH(sku, "PRD")', result: 'true', minArgs: 2, maxArgs: 2, fn: ([a, b]) => toText(a).toLowerCase().startsWith(toText(b).toLowerCase()) },
  { name: 'ENDS_WITH', category: 'Texto', signature: 'ENDS_WITH(texto, final)', description: 'Verdadero si el texto termina así.', example: 'ENDS_WITH(sku, "-XL")', result: 'false', minArgs: 2, maxArgs: 2, fn: ([a, b]) => toText(a).toLowerCase().endsWith(toText(b).toLowerCase()) },
  { name: 'TO_STRING', category: 'Texto', signature: 'TO_STRING(valor)', description: 'Convierte cualquier valor a texto.', example: 'TO_STRING(19.9)', result: '19.9', minArgs: 1, maxArgs: 1, fn: ([a]) => toText(a) },
  // Lógica
  { name: 'IF', category: 'Lógica', signature: 'IF(condición, si_verdadero, si_falso?)', description: 'Devuelve un valor u otro según la condición.', example: 'IF(precio > 100, "Premium", "Estándar")', result: 'Estándar', minArgs: 2, maxArgs: 3, fn: ([c, a, b]) => (truthy(c) ? a : b ?? null) },
  { name: 'IF_EMPTY', category: 'Lógica', signature: 'IF_EMPTY(valor, alternativa)', description: 'Si el valor está vacío, usa la alternativa.', example: 'IF_EMPTY(descripcion_corta, nombre)', result: 'Camiseta blanca', minArgs: 2, maxArgs: 2, fn: ([a, b]) => (isEmpty(a) ? b : a) },
  { name: 'DEFAULT', category: 'Lógica', signature: 'DEFAULT(valor, por_defecto)', description: 'Igual que IF_EMPTY.', example: 'DEFAULT(marca, "Lumify")', result: 'Lumify', minArgs: 2, maxArgs: 2, fn: ([a, b]) => (isEmpty(a) ? b : a) },
  { name: 'COALESCE', category: 'Lógica', signature: 'COALESCE(valor1, valor2, …)', description: 'El primer valor que no esté vacío.', example: 'COALESCE(descripcion_corta@EN, descripcion_corta)', result: 'White tee', minArgs: 1, maxArgs: Infinity, fn: (a) => a.find((v) => !isEmpty(v)) ?? null },
  { name: 'SWITCH', category: 'Lógica', signature: 'SWITCH(valor, caso1, resultado1, …, por_defecto?)', description: 'Compara el valor con cada caso y devuelve su resultado.', example: 'SWITCH(talla, "S", "Small", "M", "Medium", "Otra")', result: 'Medium', minArgs: 3, maxArgs: Infinity, fn: ([v, ...rest]) => {
    const t = toText(v).toLowerCase();
    for (let i = 0; i + 1 < rest.length; i += 2) if (toText(rest[i]).toLowerCase() === t) return rest[i + 1];
    return rest.length % 2 === 1 ? rest[rest.length - 1] : v;
  } },
  { name: 'AND', category: 'Lógica', signature: 'AND(cond1, cond2, …)', description: 'Verdadero si todas las condiciones lo son.', example: 'AND(precio > 0, LEN(nombre) > 3)', result: 'true', minArgs: 1, maxArgs: Infinity, fn: (a) => a.every(truthy) },
  { name: 'OR', category: 'Lógica', signature: 'OR(cond1, cond2, …)', description: 'Verdadero si alguna condición lo es.', example: 'OR(estado = "published", estado = "draft")', result: 'true', minArgs: 1, maxArgs: Infinity, fn: (a) => a.some(truthy) },
  { name: 'NOT', category: 'Lógica', signature: 'NOT(condición)', description: 'Invierte la condición.', example: 'NOT(IS_EMPTY(marca))', result: 'true', minArgs: 1, maxArgs: 1, fn: ([a]) => !truthy(a) },
  { name: 'IS_EMPTY', category: 'Lógica', signature: 'IS_EMPTY(valor)', description: 'Verdadero si el valor está vacío.', example: 'IS_EMPTY(ean)', result: 'false', minArgs: 1, maxArgs: 1, fn: ([a]) => isEmpty(a) },
  // Números
  { name: 'ROUND', category: 'Números', signature: 'ROUND(número, decimales?)', description: 'Redondea (por defecto a 0 decimales).', example: 'ROUND(19.987, 2)', result: '19.99', minArgs: 1, maxArgs: 2, fn: ([a, d]) => { const x = toNum(a); if (x === null) return null; const f = 10 ** int(d); return Math.round(x * f) / f; } },
  { name: 'CEIL', category: 'Números', signature: 'CEIL(número)', description: 'Redondea hacia arriba.', example: 'CEIL(4.2)', result: '5', minArgs: 1, maxArgs: 1, fn: ([a]) => (toNum(a) === null ? null : Math.ceil(n0(a))) },
  { name: 'FLOOR', category: 'Números', signature: 'FLOOR(número)', description: 'Redondea hacia abajo.', example: 'FLOOR(4.8)', result: '4', minArgs: 1, maxArgs: 1, fn: ([a]) => (toNum(a) === null ? null : Math.floor(n0(a))) },
  { name: 'ABS', category: 'Números', signature: 'ABS(número)', description: 'Valor absoluto.', example: 'ABS(-3)', result: '3', minArgs: 1, maxArgs: 1, fn: ([a]) => (toNum(a) === null ? null : Math.abs(n0(a))) },
  { name: 'MIN', category: 'Números', signature: 'MIN(n1, n2, …)', description: 'El menor de los números.', example: 'MIN(precio, 99)', result: '19.9', minArgs: 1, maxArgs: Infinity, fn: (a) => { const ns = a.map(toNum).filter((x): x is number => x !== null); return ns.length ? Math.min(...ns) : null; } },
  { name: 'MAX', category: 'Números', signature: 'MAX(n1, n2, …)', description: 'El mayor de los números.', example: 'MAX(stock, 0)', result: '12', minArgs: 1, maxArgs: Infinity, fn: (a) => { const ns = a.map(toNum).filter((x): x is number => x !== null); return ns.length ? Math.max(...ns) : null; } },
  { name: 'ADD', category: 'Números', signature: 'ADD(a, b)', description: 'Suma (equivale a a + b).', example: 'ADD(precio, 5)', result: '24.9', minArgs: 2, maxArgs: 2, fn: ([a, b]) => n0(a) + n0(b) },
  { name: 'SUBTRACT', category: 'Números', signature: 'SUBTRACT(a, b)', description: 'Resta (equivale a a - b).', example: 'SUBTRACT(precio, 2)', result: '17.9', minArgs: 2, maxArgs: 2, fn: ([a, b]) => n0(a) - n0(b) },
  { name: 'MULTIPLY', category: 'Números', signature: 'MULTIPLY(a, b)', description: 'Multiplica (equivale a a * b). Útil para conversiones: kg → g.', example: 'MULTIPLY(peso_kg, 1000)', result: '250', minArgs: 2, maxArgs: 2, fn: ([a, b]) => n0(a) * n0(b) },
  { name: 'DIVIDE', category: 'Números', signature: 'DIVIDE(a, b)', description: 'Divide (equivale a a / b). Dividir entre 0 da vacío.', example: 'ROUND(DIVIDE(precio, 1.21), 2)', result: '16.45', minArgs: 2, maxArgs: 2, fn: ([a, b]) => (n0(b) === 0 ? null : n0(a) / n0(b)) },
  { name: 'TO_NUMBER', category: 'Números', signature: 'TO_NUMBER(texto)', description: 'Convierte un texto a número (acepta coma decimal y €).', example: 'TO_NUMBER("19,90 €")', result: '19.9', minArgs: 1, maxArgs: 1, fn: ([a]) => toNum(a) },
  { name: 'FORMAT_PRICE', category: 'Números', signature: 'FORMAT_PRICE(número, moneda?)', description: 'Precio con 2 decimales y punto decimal; con moneda la añade al final (formato Google/Meta).', example: 'FORMAT_PRICE(19.9, "EUR")', result: '19.90 EUR', minArgs: 1, maxArgs: 2, fn: ([a, c]) => { const x = toNum(a); if (x === null) return null; return c === undefined ? x.toFixed(2) : `${x.toFixed(2)} ${toText(c)}`; } },
  // Fechas
  { name: 'NOW', category: 'Fechas', signature: 'NOW()', description: 'Fecha de hoy (AAAA-MM-DD).', example: 'NOW()', result: '2026-12-01', minArgs: 0, maxArgs: 0, fn: () => formatDate(null, 'YYYY-MM-DD') },
  { name: 'DATE_FORMAT', category: 'Fechas', signature: 'DATE_FORMAT(fecha, formato)', description: 'Da formato a una fecha. Usa DD, MM y AAAA (o YYYY).', example: 'DATE_FORMAT("2026-12-01", "DD/MM/AAAA")', result: '01/12/2026', minArgs: 2, maxArgs: 2, fn: ([a, f]) => formatDate(a, toText(f)) },
  // Listas
  { name: 'SPLIT', category: 'Listas', signature: 'SPLIT(texto, separador, posición?)', description: 'Divide un texto. Con posición (la primera es 1) devuelve solo esa parte.', example: 'SPLIT("rojo|azul|verde", "|", 2)', result: 'azul', minArgs: 2, maxArgs: 3, fn: ([a, s, i]) => { const parts = toText(a).split(toText(s)).map((x) => x.trim()); return i === undefined ? parts : parts[int(i) - 1] ?? null; } },
  { name: 'JOIN', category: 'Listas', signature: 'JOIN(lista, separador)', description: 'Une los elementos de una lista (p. ej. un multiselect) con un separador.', example: 'JOIN(tallas, ", ")', result: 'S, M, L', minArgs: 2, maxArgs: 2, fn: ([a, s]) => list(a).map(toText).filter(Boolean).join(toText(s)) },
  { name: 'FIRST', category: 'Listas', signature: 'FIRST(lista)', description: 'El primer elemento de una lista.', example: 'FIRST(tallas)', result: 'S', minArgs: 1, maxArgs: 1, fn: ([a]) => list(a)[0] ?? null },
  { name: 'COUNT', category: 'Listas', signature: 'COUNT(lista)', description: 'Número de elementos de una lista.', example: 'COUNT(tallas)', result: '3', minArgs: 1, maxArgs: 1, fn: ([a]) => list(a).length },
];

const FN = new Map(FUNCTIONS.map((f) => [f.name, f]));

// ─── Analizador ─────────────────────────────────────────────────────
type Tok = { t: 'num' | 'str' | 'id' | 'op' | '(' | ')' | ','; v: string; pos: number };
export type Node =
  | { k: 'lit'; v: Value }
  | { k: 'ref'; name: string }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'bin'; op: string; l: Node; r: Node }
  | { k: 'neg'; e: Node };

export class FormulaError extends Error {}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; } else s += src[j++];
      }
      if (j >= src.length) throw new FormulaError(`Falta cerrar las comillas (posición ${i + 1})`);
      out.push({ t: 'str', v: s, pos: i }); i = j + 1; continue;
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] ?? ''))) {
      const m = src.slice(i).match(/^\d*\.?\d+/)!;
      out.push({ t: 'num', v: m[0], pos: i }); i += m[0].length; continue;
    }
    if (/[A-Za-z_À-ÿ]/.test(c)) {
      const m = src.slice(i).match(/^[A-Za-z_À-ÿ][\wÀ-ÿ]*(@[A-Za-z]{2})?/)!;
      out.push({ t: 'id', v: m[0], pos: i }); i += m[0].length; continue;
    }
    const two = src.slice(i, i + 2);
    if (['>=', '<=', '!=', '<>'].includes(two)) { out.push({ t: 'op', v: two, pos: i }); i += 2; continue; }
    if ('+-*/&=<>'.includes(c)) { out.push({ t: 'op', v: c, pos: i }); i++; continue; }
    if (c === '(' || c === ')' || c === ',') { out.push({ t: c, v: c, pos: i }); i++; continue; }
    throw new FormulaError(`Carácter no válido «${c}» (posición ${i + 1})`);
  }
  return out;
}

const PREC: Record<string, number> = { '=': 1, '!=': 1, '<>': 1, '>': 1, '<': 1, '>=': 1, '<=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4 };

export function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const expect = (t: Tok['t']) => {
    const tok = toks[p];
    if (!tok || tok.t !== t) throw new FormulaError(tok ? `Se esperaba «${t}» y hay «${tok.v}» (posición ${tok.pos + 1})` : `La fórmula está incompleta: falta «${t}»`);
    p++; return tok;
  };
  function primary(): Node {
    const tok = toks[p++];
    if (!tok) throw new FormulaError('La fórmula está incompleta');
    if (tok.t === 'num') return { k: 'lit', v: Number(tok.v) };
    if (tok.t === 'str') return { k: 'lit', v: tok.v };
    if (tok.t === 'op' && tok.v === '-') return { k: 'neg', e: primary() };
    if (tok.t === '(') { const e = expr(0); expect(')'); return e; }
    if (tok.t === 'id') {
      if (peek()?.t === '(') {
        const name = tok.v.toUpperCase();
        const def = FN.get(name);
        if (!def) throw new FormulaError(`La función ${tok.v} no existe`);
        p++;
        const args: Node[] = [];
        if (peek()?.t !== ')') {
          args.push(expr(0));
          while (peek()?.t === ',') { p++; args.push(expr(0)); }
        }
        expect(')');
        if (args.length < def.minArgs || args.length > def.maxArgs) {
          throw new FormulaError(`${name} necesita ${def.minArgs === def.maxArgs ? def.minArgs : `${def.minArgs}${def.maxArgs === Infinity ? ' o más' : `-${def.maxArgs}`}`} argumento(s): ${def.signature}`);
        }
        return { k: 'call', name, args };
      }
      const lower = tok.v.toLowerCase();
      if (lower === 'true' || lower === 'verdadero') return { k: 'lit', v: true };
      if (lower === 'false' || lower === 'falso') return { k: 'lit', v: false };
      return { k: 'ref', name: tok.v };
    }
    throw new FormulaError(`«${tok.v}» inesperado (posición ${tok.pos + 1})`);
  }
  function expr(minPrec: number): Node {
    let left = primary();
    for (;;) {
      const tok = peek();
      if (!tok || tok.t !== 'op' || PREC[tok.v] === undefined || PREC[tok.v] <= minPrec - 1 || PREC[tok.v] < minPrec) break;
      p++;
      const right = expr(PREC[tok.v] + 1);
      left = { k: 'bin', op: tok.v, l: left, r: right };
    }
    return left;
  }
  const node = expr(0);
  if (p < toks.length) throw new FormulaError(`Sobra «${toks[p].v}» (posición ${toks[p].pos + 1})`);
  return node;
}

/** Campos a los que hace referencia una fórmula (para avisar de campos inexistentes). */
export function references(node: Node, out = new Set<string>()): Set<string> {
  if (node.k === 'ref') out.add(node.name);
  else if (node.k === 'call') node.args.forEach((a) => references(a, out));
  else if (node.k === 'bin') { references(node.l, out); references(node.r, out); }
  else if (node.k === 'neg') references(node.e, out);
  return out;
}

function compare(op: string, a: Value, b: Value): boolean {
  const na = toNum(a); const nb = toNum(b);
  const numeric = na !== null && nb !== null && typeof a !== 'boolean' && typeof b !== 'boolean';
  const x = numeric ? na! : toText(a).toLowerCase();
  const y = numeric ? nb! : toText(b).toLowerCase();
  switch (op) {
    case '=': return x === y;
    case '!=': case '<>': return x !== y;
    case '>': return x > y;
    case '<': return x < y;
    case '>=': return x >= y;
    default: return x <= y;
  }
}

export function evaluate(node: Node, ctx: FormulaContext): Value {
  switch (node.k) {
    case 'lit': return node.v;
    case 'ref': return ctx[node.name] ?? ctx[node.name.toLowerCase()] ?? null;
    case 'neg': { const v = toNum(evaluate(node.e, ctx)); return v === null ? null : -v; }
    case 'call': return FN.get(node.name)!.fn(node.args.map((a) => evaluate(a, ctx)));
    case 'bin': {
      const a = evaluate(node.l, ctx); const b = evaluate(node.r, ctx);
      if (node.op === '&') return toText(a) + toText(b);
      if (['+', '-', '*', '/'].includes(node.op)) {
        const x = toNum(a); const y = toNum(b);
        if (node.op === '+' && (x === null || y === null)) return toText(a) + toText(b); // texto + texto = unir
        if (x === null || y === null) return null;
        if (node.op === '+') return x + y;
        if (node.op === '-') return x - y;
        if (node.op === '*') return x * y;
        return y === 0 ? null : x / y;
      }
      return compare(node.op, a, b);
    }
  }
}

/** Analiza y evalúa; devuelve el valor o el error legible. */
export function runFormula(src: string, ctx: FormulaContext): { value: Value; error?: undefined } | { value: null; error: string } {
  try {
    return { value: evaluate(parse(src), ctx) };
  } catch (e) {
    return { value: null, error: e instanceof FormulaError ? e.message : 'Error en la fórmula' };
  }
}

/** Valida la sintaxis y los campos usados. */
export function checkFormula(src: string, knownFields: Set<string>): string | null {
  if (!src.trim()) return 'La fórmula está vacía';
  try {
    const node = parse(src);
    const unknown = Array.from(references(node)).filter((r) => !knownFields.has(r) && !knownFields.has(r.toLowerCase()));
    return unknown.length ? `Campo(s) desconocido(s): ${unknown.join(', ')}` : null;
  } catch (e) {
    return e instanceof FormulaError ? e.message : 'Error en la fórmula';
  }
}
