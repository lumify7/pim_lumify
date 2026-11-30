'use client';

import { useRef, useState } from 'react';
import { useToast } from '@/hooks/useToast';
import type { ImportResult, IoLog } from '@/hooks/useImportExport';
import type { Attribute } from '@/lib/attributes';
import type { Category } from '@/lib/categories';
import { downloadCsv, parseCsv, toCsv } from '@/lib/csv';
import { formatNumber } from '@/lib/format';
import { validateImport, type ParseResult, type ParsedRow } from '@/lib/importExport';
import { cn } from '@/lib/utils';
import type { Json } from '@/lib/types/database';

const MAX_BYTES = 10 * 1024 * 1024;
const PREVIEW_LIMIT = 300;
const BASE_COLS = ['sku', 'nombre', 'categoria_codigo', 'estado'];

type Filter = 'all' | 'new' | 'update' | 'error';

export function ImportPanel({
  attributes, categories, locales, canImport, fetchSkus, importRows, logOperation, onImported,
}: {
  attributes: Attribute[];
  categories: Category[];
  locales: string[];
  canImport: boolean;
  fetchSkus: () => Promise<Set<string>>;
  importRows: (rows: ParsedRow['payload'][], fileName: string, onProgress: (n: number) => void) => Promise<ImportResult[]>;
  logOperation: (e: { type: IoLog['type']; file_name: string; status: IoLog['status']; rows_processed: number; rows_ok: number; rows_error: number; errors?: Json }) => Promise<void>;
  onImported: () => void;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [reading, setReading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [outcome, setOutcome] = useState<{ results: ImportResult[]; blocked: ParsedRow[] } | null>(null);

  function clear() {
    setFile(null);
    setParsed(null);
    setOutcome(null);
    setFilter('all');
    if (inputRef.current) inputRef.current.value = '';
  }

  async function load(f: File | undefined) {
    if (!f) return;
    if (!/\.(csv|txt)$/i.test(f.name)) return toast('Formato no válido', 'Sube un archivo .csv.', 'error');
    if (f.size > MAX_BYTES) return toast('Archivo demasiado grande', 'El máximo es 10 MB. Divide el archivo en varias partes.', 'error');
    setFile(f);
    setOutcome(null);
    setReading(true);
    try {
      const [text, skus] = await Promise.all([f.text(), fetchSkus()]);
      setParsed(validateImport(parseCsv(text), {
        attributes, categoryCodes: new Set(categories.map((c) => c.code)), existingSkus: skus, locales,
      }));
    } catch (e) {
      toast('No se ha podido leer el archivo', (e as Error).message, 'error');
      clear();
    } finally {
      setReading(false);
    }
  }

  async function confirm() {
    if (!parsed || !file) return;
    const ok = parsed.rows.filter((r) => r.status !== 'error');
    const blocked = parsed.rows.filter((r) => r.status === 'error');
    setProgress({ done: 0, total: ok.length });
    const results = await importRows(ok.map((r) => r.payload), file.name, (done) => setProgress({ done, total: ok.length }));
    setProgress(null);

    const created = results.filter((r) => r.result === 'created').length;
    const updated = results.filter((r) => r.result === 'updated').length;
    const failed = results.filter((r) => r.result === 'error');
    const errors = [
      ...blocked.map((r) => ({ line: r.line, sku: r.payload.sku, message: r.errors.join(' · ') })),
      ...failed.map((r) => ({ line: r.line, sku: r.sku, message: r.message ?? 'Error' })),
    ].sort((a, b) => a.line - b.line);
    const okCount = created + updated;
    await logOperation({
      type: 'import', file_name: file.name,
      status: errors.length ? (okCount ? 'completed_with_errors' : 'failed') : 'completed',
      rows_processed: parsed.rows.length, rows_ok: okCount, rows_error: errors.length,
      errors: errors.slice(0, 200),
    });
    setOutcome({ results, blocked });
    setParsed(null);
    onImported();
    toast(okCount ? 'Importación completada' : 'Importación sin cambios',
      `${created} creado(s), ${updated} actualizado(s).${errors.length ? ` ${errors.length} fila(s) con error.` : ''}`,
      okCount ? 'info' : 'error');
  }

  function downloadReport() {
    if (!outcome || !file) return;
    const rows = [
      ...outcome.blocked.map((r) => [r.line, r.payload.sku, 'bloqueada', r.errors.join(' · ')]),
      ...outcome.results.map((r) => [r.line, r.sku, r.result === 'created' ? 'creado' : r.result === 'updated' ? 'actualizado' : 'error', r.message ?? '']),
    ].sort((a, b) => Number(a[0]) - Number(b[0]));
    downloadCsv(`informe-${file.name.replace(/\.(csv|txt)$/i, '')}.csv`, toCsv(['fila', 'sku', 'resultado', 'detalle'], rows));
  }

  const counts = parsed ? {
    new: parsed.rows.filter((r) => r.status === 'new').length,
    update: parsed.rows.filter((r) => r.status === 'update').length,
    error: parsed.rows.filter((r) => r.status === 'error').length,
  } : { new: 0, update: 0, error: 0 };
  const importable = counts.new + counts.update;
  const extraCols = parsed ? parsed.columns.filter((c) => !BASE_COLS.includes(c) && c !== 'categoria_nombre' && !parsed.ignoredColumns.includes(c)).slice(0, 4) : [];
  const visible = parsed ? parsed.rows.filter((r) => filter === 'all' || r.status === filter) : [];

  return (
    <div>
      {!file ? (
        <div className={cn('ie-drop-zone', dragOver && 'drag-over')} role="button" tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); load(e.dataTransfer.files[0]); }}>
          <div className="ie-drop-zone-icon">⇅</div>
          <div className="ie-drop-zone-text">Arrastra tu CSV aquí o haz clic para seleccionar</div>
          <div className="ie-drop-zone-sub">CSV exportado con la plantilla del módulo · separador ; o , · máx. 10 MB</div>
        </div>
      ) : (
        <div className="ie-file-loaded" style={{ display: 'flex' }}>
          <span style={{ fontSize: 20 }}>📄</span>
          <span className="ie-file-loaded-name">
            {file.name} ({file.size > 1024 ? `${formatNumber(Math.round(file.size / 1024))} KB` : `${file.size} B`})
          </span>
          {!progress && <button className="ie-file-remove" onClick={clear} aria-label="Quitar archivo">✕</button>}
        </div>
      )}
      <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" style={{ display: 'none' }} onChange={(e) => load(e.target.files?.[0])} />

      {reading && <div className="activity-time" style={{ padding: '12px 0' }}>Leyendo y validando el archivo…</div>}

      {parsed?.fatal && (
        <div className="mf-error" style={{ padding: '12px 0' }}>{parsed.fatal}</div>
      )}

      {parsed && !parsed.fatal && (
        <div>
          {parsed.ignoredColumns.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--warning)', padding: '8px 12px', background: 'rgba(245,158,11,.08)', borderRadius: 8, marginBottom: 14 }}>
              ⚠ Columnas que se ignorarán (no son atributos activos o idiomas configurados): {parsed.ignoredColumns.join(', ')}
            </div>
          )}
          <div className="ie-summary">
            {([
              ['new', 'var(--success)', 'listas para importar'],
              ['update', 'var(--warning)', 'actualizarán producto existente'],
              ['error', 'var(--danger)', 'bloqueadas por errores'],
            ] as const).map(([k, color, label]) => (
              <button key={k} className="ie-summary-chip" type="button"
                style={{ cursor: 'pointer', outline: filter === k ? `1px solid ${color}` : undefined, fontFamily: 'inherit', color: 'inherit' }}
                onClick={() => setFilter(filter === k ? 'all' : k)}>
                <div className="ie-summary-dot" style={{ background: color }} /> <strong>{formatNumber(counts[k])}</strong>&nbsp;{label}
              </button>
            ))}
          </div>

          <div className="ie-preview-wrap">
            <table className="ie-preview-table">
              <thead>
                <tr>
                  <th />
                  <th>Fila</th>
                  {BASE_COLS.map((c) => <th key={c}>{c}</th>)}
                  {extraCols.map((c) => <th key={c}>{c}</th>)}
                  <th>Estado</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, PREVIEW_LIMIT).map((r) => (
                  <tr key={r.line} className={r.status === 'new' ? 'ie-row-ok' : r.status === 'update' ? 'ie-row-update' : 'ie-row-error'}>
                    <td className="ie-row-status">{r.status === 'new' ? '🟢' : r.status === 'update' ? '🟡' : '🔴'}</td>
                    <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.line}</td>
                    {[...BASE_COLS, ...extraCols].map((c) => (
                      <td key={c} style={{ fontSize: 11, fontFamily: 'var(--font-dm-mono)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.cells[c]}>
                        {r.cells[c] || '—'}
                      </td>
                    ))}
                    <td>
                      {r.status === 'new' ? <span className="tag tag-green">Nueva</span>
                        : r.status === 'update' ? <span className="tag tag-amber">Actualizar</span>
                          : <span className="tag tag-red">Bloqueada</span>}
                    </td>
                    <td style={{ whiteSpace: 'normal', minWidth: 260 }}>
                      {r.errors.map((e) => <div key={e} className="ie-error-text">{e}</div>)}
                      {r.warnings.map((w) => <div key={w} style={{ fontSize: 11, color: 'var(--warning)' }}>{w}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length > PREVIEW_LIMIT && (
            <div className="activity-time" style={{ marginTop: -12, marginBottom: 16 }}>
              Mostrando {PREVIEW_LIMIT} de {formatNumber(visible.length)} filas. Se importarán todas las válidas.
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="btn-primary" onClick={confirm} disabled={!importable || !canImport || Boolean(progress)}>
              {progress ? `Importando ${formatNumber(progress.done)} / ${formatNumber(progress.total)}…` : `✓ Confirmar importación (${formatNumber(importable)})`}
            </button>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {!canImport ? 'Tu rol no permite importar productos.'
                : counts.error ? `${counts.error} fila(s) bloqueada(s) no se importarán.` : 'Todas las filas son válidas.'}
            </span>
          </div>
          {progress && (
            <div style={{ height: 4, background: 'var(--border)', borderRadius: 2, marginTop: 12 }}>
              <div style={{ height: '100%', borderRadius: 2, background: 'var(--success)', width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`, transition: 'width .3s' }} />
            </div>
          )}
        </div>
      )}

      {outcome && (() => {
        const created = outcome.results.filter((r) => r.result === 'created').length;
        const updated = outcome.results.filter((r) => r.result === 'updated').length;
        const failed = outcome.results.filter((r) => r.result === 'error').length + outcome.blocked.length;
        const notes = outcome.results.filter((r) => r.result !== 'error' && r.message);
        return (
          <div className="panel" style={{ marginTop: 16 }}>
            <div className="panel-title">Resultado de la importación</div>
            <div className="ie-summary" style={{ marginBottom: 12 }}>
              <div className="ie-summary-chip"><div className="ie-summary-dot" style={{ background: 'var(--success)' }} /> <strong>{created}</strong>&nbsp;creados</div>
              <div className="ie-summary-chip"><div className="ie-summary-dot" style={{ background: 'var(--warning)' }} /> <strong>{updated}</strong>&nbsp;actualizados</div>
              <div className="ie-summary-chip"><div className="ie-summary-dot" style={{ background: 'var(--danger)' }} /> <strong>{failed}</strong>&nbsp;con error</div>
            </div>
            {notes.length > 0 && (
              <div style={{ fontSize: 12, color: 'var(--warning)', marginBottom: 10 }}>
                ⚠ {notes.length} producto(s) guardados pero sin publicar porque no cumplen compliance (revísalos en la página Compliance).
              </div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn-secondary" onClick={downloadReport}>↓ Descargar informe CSV</button>
              <button className="btn-secondary" onClick={clear}>Importar otro archivo</button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
