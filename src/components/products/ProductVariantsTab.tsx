'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { valueKey, type NewVariant, type VariantRow } from '@/hooks/useProductEditor';
import { attributeLabel, optionLabel, type Attribute } from '@/lib/attributes';
import { PRODUCT_STATUSES, completenessColor, displayValue, inputToValue } from '@/lib/products';
import type { Json } from '@/lib/types/database';
import { cn } from '@/lib/utils';

/** Atributos que pueden distinguir variantes (talla, color, contenido…). */
export const axisCandidates = (attrs: Attribute[]) =>
  attrs.filter((a) => ['select', 'text', 'integer', 'decimal'].includes(a.type));

const skuPart = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 12);

function variantValue(v: VariantRow, a: Attribute, locale: string): Json | undefined {
  return v.values[valueKey(a.id, '')] ?? v.values[valueKey(a.id, locale)];
}
function showValue(a: Attribute, value: Json | undefined, locale: string) {
  if (value === undefined || value === null) return '';
  if (a.type === 'select') {
    const o = a.options.find((x) => x.value === String(value));
    return o ? optionLabel(o, locale) : String(value);
  }
  return displayValue(value);
}

export function ProductVariantsTab({
  parent, attributes, defaultAxes, variants, locale, canWrite, dirty, onOpen, onCreate, onUnlink,
}: {
  parent: { sku: string; name: string };
  attributes: Attribute[];
  defaultAxes: string[];
  variants: VariantRow[];
  locale: string;
  canWrite: boolean;
  dirty: boolean;
  onOpen: (id: string) => void;
  onCreate: (rows: NewVariant[], axes: string[]) => Promise<string | null>;
  onUnlink: (id: string) => Promise<string | null>;
}) {
  const [adding, setAdding] = useState(false);
  const [unlinking, setUnlinking] = useState<VariantRow | null>(null);
  const candidates = useMemo(() => axisCandidates(attributes), [attributes]);

  // Columnas: los ejes por defecto y los atributos de nivel variante con algún valor
  const columns = useMemo(() => candidates.filter((a) =>
    defaultAxes.includes(a.id) || (a.level === 'sku' && variants.some((v) => variantValue(v, a, locale) !== undefined))), [candidates, defaultAxes, variants, locale]);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 500 }}>{variants.length} variante(s)</div>
          <div className="activity-time">Cada variante tiene su propio SKU y hereda del padre los datos que no sean de nivel «sku» mientras no les des un valor propio.</div>
        </div>
        {canWrite && (
          <button className="btn-primary" disabled={dirty} title={dirty ? 'Guarda antes los cambios de la ficha' : undefined} onClick={() => setAdding(true)}>
            + Añadir variantes
          </button>
        )}
      </div>
      {dirty && canWrite && <div className="mf-hint" style={{ marginBottom: 10 }}>Guarda los cambios de la ficha para poder añadir variantes.</div>}

      <div className="pdp-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>SKU</th><th>Nombre</th>
              {columns.map((a) => <th key={a.id}>{attributeLabel(a, locale)}</th>)}
              <th>Completitud</th><th>Estado</th><th />
            </tr>
          </thead>
          <tbody>
            {!variants.length ? (
              <tr><td colSpan={5 + columns.length} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                Aún no tiene variantes. Pulsa «+ Añadir variantes» y elige, por ejemplo, las tallas o los tamaños.
              </td></tr>
            ) : variants.map((v) => {
              const st = PRODUCT_STATUSES.find((s) => s.value === v.status);
              return (
                <tr key={v.id}>
                  <td style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 12 }}>{v.sku}</td>
                  <td>{v.name}</td>
                  {columns.map((a) => <td key={a.id}>{showValue(a, variantValue(v, a, locale), locale) || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>)}
                  <td style={{ color: completenessColor(v.completeness_score), fontSize: 12 }}>{Math.round(v.completeness_score)}%</td>
                  <td>{st && <span className={cn('tag', st.tag)}>{st.label}</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="mini-btn" onClick={() => onOpen(v.id)}>✎ Abrir</button>{' '}
                    {canWrite && <button className="mini-btn" title="Separar: pasa a ser un producto independiente" onClick={() => setUnlinking(v)}>⤫</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AddVariantsModal open={adding} parent={parent} candidates={candidates} defaultAxes={defaultAxes} variants={variants}
        locale={locale} onClose={() => setAdding(false)}
        onCreate={async (rows, axes) => {
          const err = await onCreate(rows, axes);
          if (!err) setAdding(false);
          return err;
        }} />

      <ConfirmDialog open={Boolean(unlinking)} title={`Separar ${unlinking?.sku}`} confirmLabel="Separar" danger={false}
        message="Dejará de ser variante de este producto y pasará a ser un producto simple. No se borra ningún dato, pero ya no heredará los valores del padre."
        onCancel={() => setUnlinking(null)}
        onConfirm={async () => {
          if (unlinking) await onUnlink(unlinking.id);
          setUnlinking(null);
        }} />
    </>
  );
}

type Combo = { key: string; include: boolean; sku: string; name: string; values: Record<string, Json>; exists: boolean };

function AddVariantsModal({ open, parent, candidates, defaultAxes, variants, locale, onClose, onCreate }: {
  open: boolean;
  parent: { sku: string; name: string };
  candidates: Attribute[];
  defaultAxes: string[];
  variants: VariantRow[];
  locale: string;
  onClose: () => void;
  onCreate: (rows: NewVariant[], axes: string[]) => Promise<string | null>;
}) {
  const [axes, setAxes] = useState<string[]>([]);
  const [picked, setPicked] = useState<Record<string, string[]>>({}); // select: valores de opción
  const [typed, setTyped] = useState<Record<string, string>>({});     // resto: texto separado por comas
  const [rows, setRows] = useState<Combo[]>([]);
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const def = defaultAxes.filter((id) => candidates.some((a) => a.id === id));
    setAxes(def.length ? def : candidates.filter((a) => a.level === 'sku' && a.type === 'select').slice(0, 1).map((a) => a.id));
    setPicked({}); setTyped({}); setRows([]); setStep(1); setError(null);
  }, [open, defaultAxes, candidates]);

  const axisAttrs = axes.map((id) => candidates.find((a) => a.id === id)!).filter(Boolean);

  function valuesFor(a: Attribute): { value: Json; label: string }[] {
    if (a.type === 'select') {
      return (picked[a.id] ?? []).map((v) => {
        const o = a.options.find((x) => x.value === v);
        return { value: v, label: o ? optionLabel(o, locale) : v };
      });
    }
    return (typed[a.id] ?? '').split(/[,;\n]/).map((t) => t.trim()).filter(Boolean)
      .map((t) => ({ value: inputToValue(a, t) as Json, label: t }));
  }

  function generate() {
    if (!axisAttrs.length) return setError('Elige al menos un atributo que distinga las variantes.');
    const lists = axisAttrs.map((a) => valuesFor(a).map((v) => ({ a, ...v })));
    const empty = axisAttrs.find((_, i) => !lists[i].length);
    if (empty) return setError(`Indica al menos un valor para «${attributeLabel(empty, locale)}».`);
    let combos: { a: Attribute; value: Json; label: string }[][] = [[]];
    for (const l of lists) combos = combos.flatMap((c) => l.map((x) => [...c, x]));
    if (combos.length > 500) return setError(`Salen ${combos.length} combinaciones: el máximo es 500 por vez.`);
    const sameAs = (c: typeof combos[number]) => variants.some((v) => c.every((x) => String(variantValue(v, x.a, locale) ?? '') === String(x.value)));
    setRows(combos.map((c) => {
      const exists = sameAs(c);
      return {
        key: c.map((x) => String(x.value)).join('|'), include: !exists, exists,
        sku: [parent.sku, ...c.map((x) => skuPart(x.label))].join('-'),
        name: `${parent.name} ${c.map((x) => x.label).join(' / ')}`,
        values: Object.fromEntries(c.map((x) => [x.a.code, x.value])),
      };
    }));
    setError(null);
    setStep(2);
  }

  async function submit() {
    const chosen = rows.filter((r) => r.include);
    if (!chosen.length) return setError('No hay variantes marcadas para crear.');
    const skus = chosen.map((r) => r.sku.trim());
    if (skus.some((s) => !s)) return setError('Todas las variantes necesitan SKU.');
    const dup = skus.find((s, i) => skus.indexOf(s) !== i);
    if (dup) return setError(`El SKU ${dup} está repetido.`);
    setBusy(true);
    const err = await onCreate(chosen.map((r) => ({ sku: r.sku.trim(), name: r.name.trim(), values: r.values })), axisAttrs.map((a) => a.code));
    setBusy(false);
    if (err) setError(err);
  }

  const setRow = (i: number, patch: Partial<Combo>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const count = rows.filter((r) => r.include).length;

  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={820} title={`Añadir variantes a ${parent.sku}`}
      subtitle={step === 1 ? 'Paso 1 de 2 · Qué distingue a las variantes' : 'Paso 2 de 2 · Revisa SKU y nombres'}
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          {step === 2 && <button className="btn-secondary" onClick={() => setStep(1)} disabled={busy}>← Atrás</button>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          {step === 1
            ? <button className="btn-primary" onClick={generate}>Siguiente →</button>
            : <button className="btn-primary" onClick={submit} disabled={busy || !count}>{busy ? 'Creando…' : `Crear ${count} variante(s)`}</button>}
        </>
      }>
      {step === 1 ? (
        <>
          <div className="modal-section-title" style={{ marginTop: 0 }}>Atributos que cambian entre variantes</div>
          {!candidates.length ? (
            <div className="activity-time">Este producto no tiene atributos de tipo lista, texto o número. Crea uno (p. ej. «Talla» o «Contenido ml») en Atributos.</div>
          ) : (
            <div className="mf-checkbox-grid">
              {candidates.map((a) => (
                <label key={a.id} className="mf-checkbox">
                  <input type="checkbox" checked={axes.includes(a.id)}
                    onChange={(e) => setAxes((x) => (e.target.checked ? [...x, a.id] : x.filter((id) => id !== a.id)))} />
                  {attributeLabel(a, locale)}{a.level === 'sku' && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}> · variante</span>}
                </label>
              ))}
            </div>
          )}
          {axisAttrs.map((a) => (
            <div key={a.id} className="mf-group" style={{ marginTop: 14 }}>
              <label className="mf-label">{attributeLabel(a, locale)}: valores</label>
              {a.type === 'select' ? (
                <div className="mf-channel-list">
                  {a.options.map((o) => {
                    const on = (picked[a.id] ?? []).includes(o.value);
                    return (
                      <span key={o.value} className={on ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                        onClick={() => setPicked((p) => ({ ...p, [a.id]: on ? (p[a.id] ?? []).filter((v) => v !== o.value) : [...(p[a.id] ?? []), o.value] }))}>
                        {optionLabel(o, locale)}
                      </span>
                    );
                  })}
                  {!a.options.length && <span className="mf-hint">Este atributo no tiene opciones: añádelas en Atributos.</span>}
                </div>
              ) : (
                <input className="mf-input" placeholder={a.type === 'integer' || a.type === 'decimal' ? 'Ej: 30, 50, 100' : 'Ej: S, M, L, XL'}
                  value={typed[a.id] ?? ''} onChange={(e) => setTyped((t) => ({ ...t, [a.id]: e.target.value }))} />
              )}
              {a.type !== 'select' && <span className="mf-hint">Separa los valores con comas.</span>}
            </div>
          ))}
          {defaultAxes.length === 0 && (
            <div className="activity-time" style={{ marginTop: 14, fontSize: 11 }}>
              Consejo: en Atributos → Familias puedes fijar los «ejes de variante» de cada familia para que aparezcan marcados aquí.
            </div>
          )}
        </>
      ) : (
        <>
          <div className="activity-time" style={{ marginBottom: 10 }}>
            Se crearán {count} variante(s) en borrador. Puedes cambiar SKU y nombre. Las combinaciones que ya existen aparecen desmarcadas.
          </div>
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            <table className="data-table">
              <thead><tr><th style={{ width: 30 }} />{axisAttrs.map((a) => <th key={a.id}>{attributeLabel(a, locale)}</th>)}<th>SKU</th><th>Nombre</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.key} style={{ opacity: r.include ? 1 : 0.5 }}>
                    <td><input type="checkbox" checked={r.include} onChange={(e) => setRow(i, { include: e.target.checked })} aria-label="Crear" /></td>
                    {axisAttrs.map((a) => <td key={a.id} style={{ fontSize: 12 }}>{showValue(a, r.values[a.code], locale)}</td>)}
                    <td><input className="mf-input" style={{ padding: '4px 8px', fontSize: 12 }} value={r.sku} onChange={(e) => setRow(i, { sku: e.target.value })} aria-label="SKU" />
                      {r.exists && <div className="mf-hint">Ya existe</div>}</td>
                    <td><input className="mf-input" style={{ padding: '4px 8px', fontSize: 12 }} value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} aria-label="Nombre" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
