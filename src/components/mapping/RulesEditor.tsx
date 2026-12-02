'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import { parseCsv } from '@/lib/csv';
import { FUNCTIONS, checkFormula } from '@/lib/formulas';
import { autoMatch, checkProfile, type Rule, type RuleMode, type TargetField, type TargetType } from '@/lib/mapping';
import { cn } from '@/lib/utils';

const MODES: { value: RuleMode; label: string; cls: string }[] = [
  { value: 'direct', label: 'Directo', cls: 'mode-direct' },
  { value: 'formula', label: 'Fórmula', cls: 'mode-formula' },
  { value: 'table', label: 'Tabla de valores', cls: 'mode-table' },
  { value: 'fixed', label: 'Valor fijo', cls: 'mode-direct' },
  { value: 'none', label: 'Sin regla', cls: '' },
];
const TYPES: { value: TargetType; label: string }[] = [
  { value: 'text', label: 'Texto' }, { value: 'number', label: 'Número' }, { value: 'integer', label: 'Entero' },
  { value: 'boolean', label: 'Sí/No' }, { value: 'url', label: 'URL' }, { value: 'enum', label: 'Lista de valores' }, { value: 'date', label: 'Fecha' },
];
const QUICK_FUNCTIONS = ['CONCAT', 'CONCAT_WS', 'IF_EMPTY', 'TRUNCATE', 'STRIP_HTML', 'UPPER', 'ROUND', 'FORMAT_PRICE', 'SWITCH', 'JOIN', 'SLUGIFY'];

export function RulesEditor({
  fields, rules, sourceFields, knownFields, canWrite, onSave,
}: {
  fields: TargetField[];
  rules: Record<string, Rule>;
  sourceFields: { code: string; label: string }[];
  knownFields: Set<string>;
  canWrite: boolean;
  onSave: (fields: TargetField[], rules: Record<string, Rule>) => Promise<string | null>;
}) {
  const toast = useToast();
  const [draftFields, setDraftFields] = useState<TargetField[]>(fields);
  const [draftRules, setDraftRules] = useState<Record<string, Rule>>(rules);
  const [open, setOpen] = useState<number | null>(null);
  const [modeFilter, setModeFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<ReturnType<typeof autoMatch> | null>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const formulaRef = useRef<HTMLTextAreaElement>(null);

  const dirty = JSON.stringify(draftFields) !== JSON.stringify(fields) || JSON.stringify(draftRules) !== JSON.stringify(rules);
  const problems = useMemo(() => checkProfile(draftFields, draftRules, knownFields), [draftFields, draftRules, knownFields]);
  const problemOf = (key: string) => problems.find((p) => p.field === key)?.message;

  const setField = (i: number, patch: Partial<TargetField>) => {
    const old = draftFields[i];
    setDraftFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
    if (patch.key !== undefined && patch.key !== old.key) {
      // Renombrar el campo conserva su regla
      setDraftRules((r) => { const { [old.key]: rule, ...rest } = r; return rule ? { ...rest, [patch.key!]: rule } : rest; });
    }
  };
  const setRule = (key: string, patch: Partial<Rule>) => setDraftRules((r) => ({ ...r, [key]: { ...r[key], ...patch, mode: patch.mode ?? r[key]?.mode ?? 'direct' } }));

  function addField() {
    let n = draftFields.length + 1;
    while (draftFields.some((f) => f.key === `campo_${n}`)) n++;
    setDraftFields((fs) => [...fs, { key: `campo_${n}`, type: 'text', required: false }]);
    setOpen(draftFields.length);
  }

  function removeField(i: number) {
    const key = draftFields[i].key;
    setDraftFields((fs) => fs.filter((_, j) => j !== i));
    setDraftRules((r) => { const { [key]: _x, ...rest } = r; return rest; });
    setOpen(null);
  }

  async function importColumns(file: File | undefined) {
    if (!file) return;
    const { headers } = parseCsv(await file.text());
    const fresh = headers.map((h) => h.trim()).filter((h) => h && !draftFields.some((f) => f.key === h));
    if (!fresh.length) return toast('Sin columnas nuevas', 'Todas las columnas del archivo ya existen como campos.', 'error');
    setDraftFields((fs) => [...fs, ...fresh.map((key) => ({ key, type: 'text' as TargetType, required: false }))]);
    toast('Columnas importadas', `${fresh.length} campo(s) añadidos. Revisa cuáles son obligatorios y ejecuta el reconocimiento automático.`);
  }

  function runAutoMatch() {
    const pending = draftFields.filter((f) => !draftRules[f.key] || draftRules[f.key].mode === 'none').map((f) => f.key);
    if (!pending.length) return toast('Todo tiene regla', 'No hay campos sin regla que emparejar.');
    setSuggestions(autoMatch(pending, sourceFields.map((s) => ({ code: s.code, name: s.label }))));
  }

  function acceptSuggestions(min: 'high' | 'medium' | 'low') {
    const rank = { high: 3, medium: 2, low: 1 } as const;
    const next = { ...draftRules };
    let n = 0;
    suggestions?.forEach((s) => {
      if (s.source && s.confidence && rank[s.confidence] >= rank[min]) { next[s.target] = { mode: 'direct', source: s.source }; n++; }
    });
    setDraftRules(next);
    setSuggestions(null);
    toast('Reglas creadas', `${n} emparejamiento(s) aplicados.`);
  }

  function insertFunction(key: string, name: string) {
    const fn = FUNCTIONS.find((f) => f.name === name)!;
    const cur = draftRules[key]?.formula ?? '';
    const el = formulaRef.current;
    const pos = el ? el.selectionStart : cur.length;
    // CONCAT_WS ya lleva el espacio como separador
    const snippet = fn.name === 'CONCAT_WS' ? 'CONCAT_WS(" ", )' : `${fn.name}()`;
    setRule(key, { mode: 'formula', formula: cur.slice(0, pos) + snippet + cur.slice(pos) });
    setTimeout(() => { el?.focus(); el?.setSelectionRange(pos + snippet.length - 1, pos + snippet.length - 1); }, 0);
  }

  async function save() {
    // Nombres de campo sin espacios sobrantes en los extremos (la regla se conserva)
    const fieldsOut = draftFields.map((f) => ({ ...f, key: f.key.trim() }));
    const keys = fieldsOut.map((f) => f.key);
    if (keys.some((k) => !k)) return toast('Falta el nombre de algún campo destino', 'Escribe un nombre para cada campo.', 'error');
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    if (dup) return toast('Campo destino repetido', `«${dup}» aparece más de una vez.`, 'error');
    const rulesOut = Object.fromEntries(Object.entries(draftRules).map(([k, r]) => [k.trim(), r]));
    setBusy(true);
    const err = await onSave(fieldsOut, rulesOut);
    setBusy(false);
    if (err) toast('No se ha podido guardar', err, 'error');
    else toast('Reglas guardadas', problems.length ? `${problems.length} aviso(s) de configuración pendientes.` : 'Configuración sin errores.');
  }

  const shown = draftFields.map((f, i) => ({ f, i })).filter(({ f }) => modeFilter === 'all' || (draftRules[f.key]?.mode ?? 'none') === modeFilter
    || (modeFilter === 'problems' && problemOf(f.key)));

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <select className="pdp-filter-select" value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} aria-label="Filtrar reglas">
          <option value="all">Todos los campos ({draftFields.length})</option>
          {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          <option value="problems">Con avisos ({problems.length})</option>
        </select>
        {canWrite && (
          <>
            <button className="mini-btn" onClick={runAutoMatch}>⚡ Reconocimiento automático</button>
            <button className="mini-btn" onClick={addField}>+ Campo destino</button>
            <button className="mini-btn" onClick={() => csvRef.current?.click()} title="Añade como campos las columnas de una plantilla del canal">⇪ Columnas desde CSV</button>
            <input ref={csvRef} type="file" accept=".csv,.txt" hidden onChange={(e) => { importColumns(e.target.files?.[0]); e.target.value = ''; }} />
          </>
        )}
        <Link href="/ayuda/formulas" target="_blank" className="mini-btn" style={{ marginLeft: 'auto' }}>ƒ Fórmulas disponibles ↗</Link>
        {canWrite && <button className="btn-primary" disabled={!dirty || busy} onClick={save}>{busy ? 'Guardando…' : dirty ? 'Guardar cambios' : 'Guardado'}</button>}
      </div>

      {!draftFields.length && (
        <div className="panel" style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ marginBottom: 8 }}>Esta configuración aún no tiene campos destino.</div>
          {canWrite && <div className="mf-hint">Añádelos con «+ Campo destino» o sube la plantilla CSV del canal con «Columnas desde CSV».</div>}
        </div>
      )}

      <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        {shown.map(({ f, i }) => {
          const rule = draftRules[f.key];
          const mode = MODES.find((m) => m.value === (rule?.mode ?? 'none'))!;
          const problem = problemOf(f.key);
          const isOpen = open === i;
          const summary = !rule || rule.mode === 'none' ? '—'
            : rule.mode === 'direct' ? (sourceFields.find((s) => s.code === rule.source)?.label ?? rule.source ?? '—')
              : rule.mode === 'formula' ? rule.formula
                : rule.mode === 'table' ? `${sourceFields.find((s) => s.code === rule.source)?.label ?? rule.source ?? '?'} · ${(rule.table ?? []).length} equivalencias`
                  : `«${rule.value ?? ''}»`;
          return (
            <div key={i} style={{ borderBottom: '1px solid var(--border)' }}>
              <div role="button" tabIndex={0} onClick={() => setOpen(isOpen ? null : i)} onKeyDown={(e) => e.key === 'Enter' && setOpen(isOpen ? null : i)}
                style={{ display: 'grid', gridTemplateColumns: '220px 120px 1fr 160px', gap: 10, alignItems: 'center', padding: '10px 14px', cursor: 'pointer', background: isOpen ? 'var(--bg-surface)' : undefined }}>
                <div>
                  <code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 12 }}>{f.key}</code>
                  {f.required && <span style={{ color: 'var(--danger)', marginLeft: 4 }} title="Obligatorio">*</span>}
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{TYPES.find((t) => t.value === f.type)?.label}{f.max_length ? ` · máx. ${f.max_length}` : ''}{f.allowed?.length ? ` · ${f.allowed.length} valores` : ''}</div>
                </div>
                <span><span className={cn('map-mode-badge', mode.cls)}>{mode.label}</span></span>
                <span style={{ fontSize: 12, fontFamily: rule?.mode === 'formula' ? 'var(--font-dm-mono)' : undefined, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={summary ?? ''}>{summary}</span>
                <span style={{ fontSize: 11, color: problem ? 'var(--warning)' : 'var(--success)' }}>{problem ? `⚠ ${problem}` : '✓ Correcto'}</span>
              </div>

              {isOpen && (
                <div style={{ padding: '4px 14px 16px', background: 'var(--bg-surface)' }}>
                  <div className="modal-grid-2" style={{ gridTemplateColumns: '1.2fr 1fr 110px 110px' }}>
                    <div className="mf-group"><label className="mf-label">Campo destino</label>
                      <input className="mf-input" value={f.key} disabled={!canWrite} onChange={(e) => setField(i, { key: e.target.value.replace(/^\s+/, '') })} /></div>
                    <div className="mf-group"><label className="mf-label">Tipo</label>
                      <select className="mf-select" value={f.type} disabled={!canWrite} onChange={(e) => setField(i, { type: e.target.value as TargetType })}>
                        {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select></div>
                    <div className="mf-group"><label className="mf-label">Máx. caracteres</label>
                      <input className="mf-input" inputMode="numeric" value={f.max_length ?? ''} disabled={!canWrite}
                        onChange={(e) => setField(i, { max_length: e.target.value ? Math.max(1, parseInt(e.target.value, 10) || 0) : null })} /></div>
                    <label className="mf-checkbox" style={{ alignSelf: 'end', paddingBottom: 8 }}>
                      <input type="checkbox" checked={f.required} disabled={!canWrite} onChange={(e) => setField(i, { required: e.target.checked })} /> Obligatorio
                    </label>
                  </div>
                  {f.type === 'enum' && (
                    <div className="mf-group" style={{ marginTop: 10 }}><label className="mf-label">Valores permitidos (separados por coma)</label>
                      <input className="mf-input" value={(f.allowed ?? []).join(', ')} disabled={!canWrite}
                        onChange={(e) => setField(i, { allowed: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></div>
                  )}
                  {f.help && <div className="mf-hint" style={{ marginTop: 6 }}>ℹ {f.help}</div>}

                  <div className="modal-section-title">Cómo se rellena</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
                    {MODES.map((m) => (
                      <button key={m.value} type="button" disabled={!canWrite} className={cn('pdp-lang-option', (rule?.mode ?? 'none') === m.value && 'active')}
                        style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setRule(f.key, { mode: m.value })}>{m.label}</button>
                    ))}
                  </div>

                  {(rule?.mode === 'direct' || rule?.mode === 'table' || rule?.mode === 'formula') && (
                    <div className="mf-group" style={{ marginBottom: 10 }}>
                      <label className="mf-label">{rule.mode === 'formula' ? 'Campo origen (opcional, disponible como «valor»)' : 'Campo origen del PIM'}</label>
                      <select className="mf-select" value={rule.source ?? ''} disabled={!canWrite} onChange={(e) => setRule(f.key, { source: e.target.value || undefined })}>
                        <option value="">— Elegir —</option>
                        {sourceFields.map((s) => <option key={s.code} value={s.code}>{s.label} · {s.code}</option>)}
                      </select>
                    </div>
                  )}

                  {rule?.mode === 'formula' && (
                    <div>
                      <textarea ref={formulaRef} className="map-formula-input mf-textarea" style={{ minHeight: 70, fontFamily: 'var(--font-dm-mono)' }} disabled={!canWrite}
                        placeholder='Ej: TRUNCATE(CONCAT(marca, " ", nombre), 150)' value={rule.formula ?? ''} onChange={(e) => setRule(f.key, { formula: e.target.value })} />
                      {canWrite && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                          {QUICK_FUNCTIONS.map((fn) => <span key={fn} className="map-fn-chip" role="button" tabIndex={0} title={FUNCTIONS.find((x) => x.name === fn)?.description} onClick={() => insertFunction(f.key, fn)}>{fn}</span>)}
                        </div>
                      )}
                      {(() => { const err = rule.formula ? checkFormula(rule.formula, new Set([...knownFields, 'valor'])) : null; return err ? <div className="ie-error-text" style={{ marginTop: 6 }}>{err}</div> : rule.formula ? <div className="mf-hint" style={{ marginTop: 6, color: 'var(--success)' }}>✓ Fórmula válida · pruébala en la pestaña «Probar»</div> : null; })()}
                    </div>
                  )}

                  {rule?.mode === 'table' && (
                    <div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {(rule.table ?? []).map((row, r) => (
                          <div key={r} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input className="mf-input" placeholder="Valor en el PIM" value={row.from} disabled={!canWrite}
                              onChange={(e) => setRule(f.key, { table: (rule.table ?? []).map((x, j) => (j === r ? { ...x, from: e.target.value } : x)) })} />
                            <span>→</span>
                            <input className="mf-input" placeholder="Valor en el destino" value={row.to} disabled={!canWrite}
                              onChange={(e) => setRule(f.key, { table: (rule.table ?? []).map((x, j) => (j === r ? { ...x, to: e.target.value } : x)) })} />
                            {canWrite && <button className="mini-btn" onClick={() => setRule(f.key, { table: (rule.table ?? []).filter((_, j) => j !== r) })}>✕</button>}
                          </div>
                        ))}
                      </div>
                      {canWrite && <button className="mini-btn" style={{ marginTop: 6 }} onClick={() => setRule(f.key, { table: [...(rule.table ?? []), { from: '', to: '' }] })}>+ Equivalencia</button>}
                      <div className="mf-group" style={{ marginTop: 10, maxWidth: 360 }}><label className="mf-label">Si un valor no está en la tabla</label>
                        <select className="mf-select" value={rule.unmatched ?? 'keep'} disabled={!canWrite} onChange={(e) => setRule(f.key, { unmatched: e.target.value as 'keep' | 'empty' })}>
                          <option value="keep">Mantener el valor original</option>
                          <option value="empty">Dejarlo vacío</option>
                        </select></div>
                    </div>
                  )}

                  {rule?.mode === 'fixed' && (
                    <div className="mf-group"><label className="mf-label">Valor fijo</label>
                      {f.type === 'enum' && f.allowed?.length ? (
                        <select className="mf-select" value={rule.value ?? ''} disabled={!canWrite} onChange={(e) => setRule(f.key, { value: e.target.value })}>
                          <option value="">— Elegir —</option>
                          {f.allowed.map((a) => <option key={a} value={a}>{a}</option>)}
                        </select>
                      ) : <input className="mf-input" value={rule.value ?? ''} disabled={!canWrite} onChange={(e) => setRule(f.key, { value: e.target.value })} />}
                    </div>
                  )}

                  {rule && rule.mode !== 'none' && rule.mode !== 'fixed' && (
                    <div className="mf-group" style={{ marginTop: 10, maxWidth: 360 }}><label className="mf-label">Valor si queda vacío (opcional)</label>
                      <input className="mf-input" value={rule.fallback ?? ''} disabled={!canWrite} onChange={(e) => setRule(f.key, { fallback: e.target.value || undefined })} /></div>
                  )}

                  {canWrite && <button className="mini-btn" style={{ marginTop: 12, color: 'var(--danger)' }} onClick={() => removeField(i)}>Quitar este campo</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={Boolean(suggestions)} onClose={() => setSuggestions(null)} width={640} title="Reconocimiento automático"
        subtitle="Emparejamientos propuestos para los campos sin regla"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setSuggestions(null)}>Cancelar</button>
            <button className="btn-secondary" onClick={() => acceptSuggestions('low')}>Aceptar todas</button>
            <button className="btn-primary" onClick={() => acceptSuggestions('medium')}>✓ Aceptar alta y media</button>
          </>
        }>
        {suggestions?.map((s) => (
          <div key={s.target} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
            <code style={{ width: 200, fontFamily: 'var(--font-dm-mono)' }}>{s.target}</code>
            <span>←</span>
            <span style={{ flex: 1 }}>{s.source ? sourceFields.find((x) => x.code === s.source)?.label ?? s.source : <span style={{ color: 'var(--text-muted)' }}>Sin coincidencia</span>}</span>
            {s.confidence && <span className={cn('map-test-badge', `conf-${s.confidence === 'medium' ? 'med' : s.confidence}`)}>{s.confidence === 'high' ? 'Alta' : s.confidence === 'medium' ? 'Media' : 'Baja'}</span>}
          </div>
        ))}
      </Modal>
    </div>
  );
}
