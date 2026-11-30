'use client';

import { useEffect, useState } from 'react';
import type { Json } from '@/lib/types/database';
import type { Attribute } from '@/lib/attributes';
import { ASSET_TYPES, type AssetType } from '@/lib/dam';
import { inputToValue, valueToInput } from '@/lib/products';
import type { ProductRef } from '@/hooks/useDam';

/** Miniatura de un activo: imagen real si hay URL firmada, si no el icono del tipo. */
export function AssetThumb({ type, url, name, size, fill }: { type: AssetType; url: string | null; name: string; size?: number; fill?: boolean }) {
  const cfg = ASSET_TYPES[type] ?? ASSET_TYPES.doc;
  if (type === 'image' && url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} loading="lazy" className={fill ? 'dam-thumb-real' : undefined}
      style={fill ? undefined : { width: size, height: size, objectFit: 'cover', borderRadius: 6, display: 'block' }} />;
  }
  if (fill) return <div className="dam-thumb" style={{ background: cfg.color, fontSize: 40 }}>{cfg.icon}</div>;
  return (
    <div style={{ width: size, height: size, borderRadius: 6, background: cfg.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round((size ?? 36) * 0.45), flexShrink: 0 }}>
      {cfg.icon}
    </div>
  );
}

/** Selector de productos con búsqueda por SKU o nombre. */
export function ProductPicker({
  selected, onChange, search, disabled,
}: {
  selected: ProductRef[];
  onChange: (list: ProductRef[]) => void;
  search: (q: string) => Promise<ProductRef[]>;
  disabled?: boolean;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ProductRef[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => setResults(await search(q)), 200);
    return () => clearTimeout(t);
  }, [q, open, search]);

  const ids = new Set(selected.map((p) => p.id));
  return (
    <div>
      {selected.length > 0 && (
        <div className="mf-channel-list" style={{ marginBottom: 8 }}>
          {selected.map((p) => (
            <span key={p.id} className="mf-channel-chip selected" title={p.name}>
              <code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 10 }}>{p.sku}</code> {p.name.slice(0, 28)}
              {!disabled && <button type="button" onClick={() => onChange(selected.filter((x) => x.id !== p.id))}
                style={{ marginLeft: 6, background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }} aria-label={`Quitar ${p.sku}`}>✕</button>}
            </span>
          ))}
        </div>
      )}
      {!disabled && (
        <div style={{ position: 'relative' }}>
          <input className="mf-input" placeholder="Buscar producto por SKU o nombre…" value={q}
            onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
            onChange={(e) => setQ(e.target.value)} />
          {open && results.length > 0 && (
            <div style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '100%', marginTop: 4, background: 'var(--bg-card)', border: '1px solid var(--border-active)', borderRadius: 8, maxHeight: 220, overflowY: 'auto', boxShadow: '0 8px 24px rgba(0,0,0,.4)' }}>
              {results.map((p) => (
                <div key={p.id} role="option" aria-selected={ids.has(p.id)}
                  onMouseDown={(e) => { e.preventDefault(); if (!ids.has(p.id)) onChange([...selected, p]); setQ(''); }}
                  style={{ padding: '8px 12px', fontSize: 12, cursor: ids.has(p.id) ? 'default' : 'pointer', opacity: ids.has(p.id) ? 0.5 : 1, borderBottom: '1px solid var(--border)' }}>
                  <code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 11, color: '#ec4899' }}>{p.sku}</code> · {p.name}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Campos de metadatos (atributos de grupos DAM). Mantiene el texto tal cual
 * se escribe y entrega el valor convertido en `onChange`.
 */
export function MetadataFields({
  attributes, values, onChange, disabled,
}: {
  attributes: Attribute[];
  values: Record<string, Json>;
  onChange: (values: Record<string, Json>) => void;
  disabled?: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  function set(a: Attribute, input: string | boolean | string[]) {
    if (typeof input === 'string') setDrafts((d) => ({ ...d, [a.code]: input }));
    const v = inputToValue(a, input);
    const next = { ...values };
    if (v === null) delete next[a.code];
    else next[a.code] = v;
    onChange(next);
  }

  if (!attributes.length) {
    return (
      <div className="mf-hint">
        No hay atributos de metadatos. Créalos en <strong>Atributos</strong> dentro de un grupo de activos (por ejemplo «Digitales/DAM»).
      </div>
    );
  }

  return (
    <div className="modal-grid-2">
      {attributes.map((a) => {
        const raw = valueToInput(a, values[a.code]);
        const input = typeof raw === 'string' && a.code in drafts ? drafts[a.code] : raw;
        const id = `dm-meta-${a.code}`;
        let control: React.ReactNode;
        if (a.type === 'boolean') {
          control = <label className="mf-checkbox"><input type="checkbox" id={id} disabled={disabled} checked={input === true} onChange={(e) => set(a, e.target.checked)} /> {a.name}</label>;
        } else if (a.type === 'select') {
          control = (
            <select className="mf-select" id={id} disabled={disabled} value={input as string} onChange={(e) => set(a, e.target.value)}>
              <option value="">— Selecciona —</option>
              {a.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          );
        } else if (a.type === 'multiselect') {
          const sel = input as string[];
          control = (
            <div className="mf-channel-list">
              {a.options.map((o) => (
                <span key={o.value} className={sel.includes(o.value) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                  onClick={() => !disabled && set(a, sel.includes(o.value) ? sel.filter((x) => x !== o.value) : [...sel, o.value])}>{o.label}</span>
              ))}
            </div>
          );
        } else if (a.type === 'text_multiline') {
          control = <textarea className="mf-textarea" id={id} disabled={disabled} style={{ minHeight: 60 }} value={input as string} onChange={(e) => set(a, e.target.value)} />;
        } else {
          const type = a.type === 'decimal' || a.type === 'integer' ? 'number' : a.type === 'date' ? 'date' : a.type === 'url' ? 'url' : 'text';
          control = <input className="mf-input" id={id} type={type} disabled={disabled} step={a.type === 'decimal' ? 'any' : undefined} value={input as string} onChange={(e) => set(a, e.target.value)} />;
        }
        return (
          <div className="mf-group" key={a.id} style={a.type === 'text_multiline' || a.type === 'multiselect' ? { gridColumn: '1 / -1' } : undefined}>
            {a.type !== 'boolean' && <label className="mf-label" htmlFor={id}>{a.name}{a.is_required ? ' *' : ''}</label>}
            {control}
          </div>
        );
      })}
    </div>
  );
}
