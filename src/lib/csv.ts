/**
 * Lector y escritor de CSV sin dependencias.
 * Admite separador ";" o "," (se detecta en la cabecera), comillas dobles,
 * saltos de línea dentro de comillas, BOM de Excel y líneas de comentario "#".
 */
export type CsvTable = { headers: string[]; rows: string[][]; delimiter: ';' | ',' };

export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter: ';' | ',' = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';

  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      record.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      record.push(field); field = '';
      records.push(record); record = [];
    } else field += ch;
  }
  if (field !== '' || record.length) { record.push(field); records.push(record); }

  const useful = records.filter((r) => r.some((c) => c.trim() !== '') && !r[0]?.trim().startsWith('#'));
  const [headers = [], ...rows] = useful;
  return { headers: headers.map((h) => h.trim().toLowerCase()), rows: rows.map((r) => r.map((c) => c.trim())), delimiter };
}

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][], delimiter = ';') {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    return s.includes(delimiter) || s.includes('"') || /[\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(esc).join(delimiter)).join('\n');
}

/** Descarga un CSV con BOM para que Excel respete tildes y eñes. */
export function downloadCsv(filename: string, content: string) {
  const blob = new Blob(['﻿' + content], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
