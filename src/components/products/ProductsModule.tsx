'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useProducts, type FilterableAttribute } from '@/hooks/useProducts';
import { useToast } from '@/hooks/useToast';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { usePermissions } from '@/hooks/usePermissions';
import { ScoreRing } from '@/components/products/ScoreRing';
import { ProductCreateModal } from '@/components/products/ProductCreateModal';
import { ProductEditor } from '@/components/products/ProductEditor';
import { LocaleSwitcher } from '@/components/products/LocaleSwitcher';
import { orgLocales } from '@/lib/locales';
import { optionLabel } from '@/lib/attributes';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import {
  PRODUCT_STATUSES, completenessColor, displayValue, normalize, splitTerms,
  type ProductRow, type ProductStatus,
} from '@/lib/products';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type AttrFilter = { value?: string; min?: string; max?: string };

function StatusTag({ status }: { status: ProductStatus }) {
  const s = PRODUCT_STATUSES.find((x) => x.value === status)!;
  return <span className={cn('tag', s.tag)}>{s.label}</span>;
}

export function ProductsModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const primary = orgLocales(useCurrentUser().organization.locales)[0];
  const [locale, setLocale] = useState(primary);
  const { products, categories, channels, filterable, loading, error, reload, createProduct, bulkStatus, deleteProducts, publishToChannel } = useProducts(locale);
  const canPublish = usePermissions().canWrite('canales');
  const [channelModal, setChannelModal] = useState(false);
  const [targetChannel, setTargetChannel] = useState('');

  const [search, setSearch] = useState('');
  const [chips, setChips] = useState<string[]>([]);
  const [status, setStatus] = useState<'all' | ProductStatus>('all');
  const [category, setCategory] = useState('all');
  const [activeChannels, setActiveChannels] = useState<Set<string>>(new Set());
  const [attrFilters, setAttrFilters] = useState<Record<string, AttrFilter>>({});
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const params = useSearchParams();

  // Enlace directo: /productos?abrir=<id> abre la ficha
  useEffect(() => {
    const id = params.get('abrir');
    if (id) setEditingId(id);
  }, [params]);

  // Cerrar el popover de filtros al hacer clic fuera
  useEffect(() => {
    if (!popoverOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) setPopoverOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [popoverOpen]);

  // Quitar de la selección productos que ya no existen
  useEffect(() => {
    setSelected((s) => new Set([...s].filter((id) => products.some((p) => p.id === id))));
  }, [products]);

  function handleSearchInput(value: string) {
    // Al pegar una lista (comas o saltos de línea) se convierte en chips
    if (/[,\n;\t]/.test(value)) {
      const terms = splitTerms(value);
      const last = /[,\n;\t]\s*$/.test(value) ? '' : terms.pop() ?? '';
      setChips((c) => [...new Set([...c, ...terms])]);
      setSearch(last);
    } else setSearch(value);
  }

  const filtered = useMemo(() => {
    const terms = [...chips, ...(search.trim() ? [search.trim()] : [])].map(normalize);
    return products.filter((p) => {
      if (status !== 'all' && p.status !== status) return false;
      if (category !== 'all' && (category === 'none' ? p.category_id !== null : p.category_id !== category)) return false;
      if (activeChannels.size && !p.channel_ids.some((c) => activeChannels.has(c))) return false;
      if (terms.length) {
        const sku = normalize(p.sku);
        const name = normalize(p.name);
        // Varios términos = OR (lista de SKUs); un SKU exacto o coincidencia parcial
        if (!terms.some((t) => sku === t || sku.includes(t) || name.includes(t))) return false;
      }
      for (const [code, f] of Object.entries(attrFilters)) {
        const raw = p.filter_values[code];
        const v = raw === undefined || raw === null ? '' : raw;
        if (f.value) {
          if (Array.isArray(v) ? !v.map(String).includes(f.value) : f.value === '__yes' ? v !== true : f.value === '__no' ? v === true : !normalize(String(v)).includes(normalize(f.value))) return false;
        }
        if (f.min && !(Number(v) >= Number(f.min))) return false;
        if (f.max && !(v !== '' && Number(v) <= Number(f.max))) return false;
      }
      return true;
    });
  }, [products, chips, search, status, category, activeChannels, attrFilters]);

  const kpis = useMemo(() => {
    const n = products.length || 1;
    return {
      total: products.length,
      published: products.filter((p) => p.status === 'published').length,
      incomplete: products.filter((p) => Number(p.completeness) < 80).length,
      completeness: products.length ? Math.round(products.reduce((a, p) => a + Number(p.completeness), 0) / n) + '%' : '—',
      quality: products.length ? Math.round(products.reduce((a, p) => a + p.quality, 0) / n) : '—',
      compliance: products.length ? Math.round(products.reduce((a, p) => a + p.compliance, 0) / n) : '—',
      nonPublishable: products.length ? products.filter((p) => !p.publishable).length : '—',
    };
  }, [products]);

  // Variantes agrupadas bajo su padre (si el padre está en la lista); se despliegan con ▸
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const display = useMemo(() => {
    const ids = new Set(filtered.map((p) => p.id));
    const out: { p: ProductRow; depth: number; childCount: number }[] = [];
    for (const p of filtered) {
      if (p.parent_id && ids.has(p.parent_id)) continue;
      const kids = p.kind === 'parent' ? filtered.filter((c) => c.parent_id === p.id) : [];
      out.push({ p, depth: 0, childCount: kids.length });
      if (expanded.has(p.id)) for (const c of kids) out.push({ p: c, depth: 1, childCount: 0 });
    }
    return out;
  }, [filtered, expanded]);
  const parentSku = (id: string | null) => products.find((x) => x.id === id)?.sku;
  const toggleExpanded = (id: string) => setExpanded((e) => {
    const n = new Set(e);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const allVisibleSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id));
  const toggleOne = (id: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const toggleAll = (on: boolean) => setSelected(on ? new Set(filtered.map((p) => p.id)) : new Set());
  const toggleChannel = (id: string) => setActiveChannels((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const activeFilterCount = Object.keys(attrFilters).length;

  function toggleAttrFilter(a: FilterableAttribute, on: boolean) {
    setAttrFilters((f) => {
      const copy = { ...f };
      if (on) copy[a.code] = {};
      else delete copy[a.code];
      return copy;
    });
  }

  async function handleCreate(input: { sku: string; name: string; category_id: string | null }) {
    const { id, error } = await createProduct(input);
    if (error) return error;
    setCreateOpen(false);
    toast('Producto creado', `${input.sku} se ha creado en borrador.`);
    if (id) setEditingId(id);
    return null;
  }

  async function handleBulkStatus(newStatus: ProductStatus) {
    const ids = [...selected];
    setBusy(true);
    const failed = await bulkStatus(ids, newStatus);
    setBusy(false);
    const ok = ids.length - failed.length;
    const label = PRODUCT_STATUSES.find((s) => s.value === newStatus)!.label;
    if (failed.length) {
      const skus = failed.slice(0, 3).map((f) => products.find((p) => p.id === f.id)?.sku).join(', ');
      toast(`${ok} producto(s) → ${label}`,
        `${failed.length} no se han podido cambiar${newStatus === 'published' ? ' porque no cumplen compliance' : ''}: ${skus}${failed.length > 3 ? '…' : ''}`,
        ok ? 'info' : 'error');
    } else toast('Estado actualizado', `${ok} producto(s) → ${label}`);
  }

  async function handleChannelPublish(on: boolean) {
    if (!targetChannel) return;
    const ids = [...selected];
    const name = channels.find((c) => c.id === targetChannel)?.name ?? '';
    setBusy(true);
    const failed = await publishToChannel(targetChannel, ids, on);
    setBusy(false);
    setChannelModal(false);
    const ok = ids.length - failed.length;
    if (failed.length) {
      const skus = failed.slice(0, 3).map((f) => products.find((p) => p.id === f.id)?.sku).join(', ');
      toast(`${ok} producto(s) ${on ? 'publicados' : 'despublicados'} en ${name}`,
        `${failed.length} no se han podido ${on ? 'publicar (no cumplen compliance o el canal está desactivado)' : 'despublicar'}: ${skus}${failed.length > 3 ? '…' : ''}`,
        ok ? 'info' : 'error');
    } else toast(on ? 'Publicados en canal' : 'Despublicados del canal', `${ok} producto(s) · ${name}`);
  }

  async function handleDelete() {
    if (!toDelete) return;
    setBusy(true);
    const err = await deleteProducts(toDelete);
    setBusy(false);
    if (err) toast('No se ha podido eliminar', err, 'error');
    else {
      toast('Productos eliminados', `${toDelete.length} producto(s) eliminados.`);
      setSelected(new Set());
    }
    setToDelete(null);
  }

  function exportRows(rows: ProductRow[]) {
    if (!rows.length) return toast('Sin datos', 'No hay productos para exportar.');
    const codes = filterable.map((a) => a.code);
    const content = toCsv(
      ['sku', 'nombre', 'categoria', 'estado', 'completitud', 'calidad', 'compliance', 'publicable', ...codes],
      rows.map((p) => [
        p.sku, p.name, p.category_name ?? '', p.status, Math.round(Number(p.completeness)), p.quality, p.compliance,
        p.publishable ? 'si' : 'no', ...codes.map((c) => displayValue(p.filter_values[c])),
      ]),
    );
    downloadCsv(`productos-${new Date().toISOString().slice(0, 10)}.csv`, content);
    toast('Exportación lista', `${rows.length} producto(s) exportados a CSV.`);
  }

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="◉" iconBg="rgba(59,130,246,0.12)" title="PDP / Búsqueda de Productos"
        subtitle={<>Catálogo centralizado · <span style={{ color: 'var(--info)', fontWeight: 500 }}>{locale}</span></>}
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <button className="btn-secondary" onClick={() => exportRows(filtered)}>↓ Exportar</button>
            {canWrite && <button className="btn-primary" onClick={() => setCreateOpen(true)}>+ Nuevo producto</button>}
          </>
        } />

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap', padding: '8px 14px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Locales:</span>
        <LocaleSwitcher value={locale} onChange={setLocale} />
        <div style={{ width: 1, height: 18, background: 'var(--border)' }} />
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Canales:</span>
        {channels.length ? (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {channels.map((c) => (
              <button key={c.id} className={cn('pdp-lang-option', activeChannels.has(c.id) && 'active')} onClick={() => toggleChannel(c.id)}
                style={activeChannels.has(c.id) ? { borderColor: 'rgba(16,185,129,.5)', color: 'var(--success)', background: 'rgba(16,185,129,.1)' } : undefined}>
                {c.name}
              </button>
            ))}
          </div>
        ) : <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Sin canales todavía</span>}
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>Editando en: <strong style={{ color: 'var(--info)' }}>{locale}</strong></span>
      </div>

      <div className="stats-row" style={{ flexWrap: 'wrap' }}>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(kpis.total)}</div><div className="stat-chip-lbl">Productos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(kpis.published)}</div><div className="stat-chip-lbl">Publicados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(kpis.incomplete)}</div><div className="stat-chip-lbl">Sin completar</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{kpis.completeness}</div><div className="stat-chip-lbl">Completitud media</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#f59e0b' }}>{kpis.quality}</div><div className="stat-chip-lbl">Score calidad</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#10b981' }}>{kpis.compliance}</div><div className="stat-chip-lbl">Compliance medio</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#ef4444' }}>{kpis.nonPublishable}</div><div className="stat-chip-lbl">No publicables</div></div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <textarea className="pdp-search-textarea" rows={1} value={search}
            placeholder="Buscar por nombre, SKU… Pega una lista separada por comas o saltos de línea"
            onChange={(e) => handleSearchInput(e.target.value)} aria-label="Buscar productos" />
          {chips.length > 0 && (
            <div className="pdp-chips-row">
              {chips.map((c) => (
                <span className="pdp-chip" key={c}>{c}<span className="pdp-chip-x" onClick={() => setChips((x) => x.filter((y) => y !== c))}>✕</span></span>
              ))}
              <span className="pdp-chip" style={{ cursor: 'pointer' }} onClick={() => setChips([])}>Limpiar ({chips.length})</span>
            </div>
          )}
        </div>
        <select className="pdp-filter-select" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Estado">
          <option value="all">Estado</option>
          {PRODUCT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select className="pdp-filter-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoría">
          <option value="all">Categoría</option>
          <option value="none">Sin categoría</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{'  '.repeat(c.level - 1)}{c.name}</option>)}
        </select>
        <span className="pdp-results-info">{filtered.length === products.length ? `${products.length} productos` : `${filtered.length} de ${products.length}`}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <div className="pdp-filter-btn-wrap" ref={popoverRef}>
          <button className={cn('pdp-filter-btn', activeFilterCount > 0 && 'has-filters')} onClick={() => setPopoverOpen((o) => !o)}>
            ⊕ Añadir filtro
            {activeFilterCount > 0 && <span style={{ background: 'var(--info)', color: '#fff', fontSize: 10, padding: '1px 6px', borderRadius: 999 }}>{activeFilterCount}</span>}
          </button>
          <div className={cn('pdp-filter-popover', popoverOpen && 'open')}>
            <div className="pdp-filter-popover-title">Atributos filtrables</div>
            {filterable.length === 0 ? (
              <div className="mf-hint">No hay atributos marcados como &quot;Filtrable&quot;. Actívalo en el módulo de Atributos.</div>
            ) : filterable.map((a) => (
              <label className="pdp-filter-popover-item" key={a.id}>
                <input type="checkbox" checked={a.code in attrFilters} onChange={(e) => toggleAttrFilter(a, e.target.checked)} />
                <span className="pdp-filter-popover-label">{a.name}</span>
                <span className="attr-tag" style={{ fontSize: 10 }}>{a.type}</span>
              </label>
            ))}
            {activeFilterCount > 0 && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <button className="mini-btn" style={{ fontSize: 11, width: '100%' }} onClick={() => setAttrFilters({})}>✕ Limpiar todos</button>
              </div>
            )}
          </div>
        </div>
        <div className="pdp-active-filters-row" style={{ marginBottom: 0, flex: 1 }}>
          {Object.entries(attrFilters).map(([code, f]) => {
            const a = filterable.find((x) => x.code === code);
            if (!a) return null;
            const set = (patch: AttrFilter) => setAttrFilters((all) => ({ ...all, [code]: { ...all[code], ...patch } }));
            return (
              <span className="pdp-active-filter-chip" key={code}>
                {a.name}:
                {a.type === 'decimal' || a.type === 'integer' ? (
                  <>
                    <input type="number" placeholder="mín" value={f.min ?? ''} onChange={(e) => set({ min: e.target.value })} style={{ width: 50 }} />
                    –
                    <input type="number" placeholder="máx" value={f.max ?? ''} onChange={(e) => set({ max: e.target.value })} style={{ width: 50 }} />
                  </>
                ) : a.type === 'boolean' ? (
                  <select value={f.value ?? ''} onChange={(e) => set({ value: e.target.value })}>
                    <option value="">Todos</option><option value="__yes">Sí</option><option value="__no">No</option>
                  </select>
                ) : a.options.length ? (
                  <select value={f.value ?? ''} onChange={(e) => set({ value: e.target.value })}>
                    <option value="">Todos</option>
                    {a.options.map((o) => <option key={o.value} value={o.value}>{optionLabel(o, locale)}</option>)}
                  </select>
                ) : (
                  <input placeholder="contiene…" value={f.value ?? ''} onChange={(e) => set({ value: e.target.value })} />
                )}
                <span className="pdp-active-filter-remove" onClick={() => toggleAttrFilter(a, false)}>✕</span>
              </span>
            );
          })}
        </div>
      </div>

      {error ? (
        <div className="table-empty-state" style={{ color: 'var(--danger)' }}>No se han podido cargar los productos: {error}</div>
      ) : (
        <div className="pdp-table-wrap">
          <div className="pdp-list-header">
            <div><input type="checkbox" className="pdp-row-checkbox" checked={allVisibleSelected} onChange={(e) => toggleAll(e.target.checked)} aria-label="Seleccionar todos" /></div>
            <div>SKU</div><div>Producto</div><div>Categoría</div>
            <div>Completitud</div><div>Calidad</div><div>Compliance</div><div>Estado</div>
          </div>
          {loading ? (
            <div className="pdp-empty">Cargando productos…</div>
          ) : filtered.length === 0 ? (
            <div className="pdp-empty">
              {products.length === 0 ? 'Aún no hay productos. Crea el primero con "+ Nuevo producto" o impórtalos desde Import / Export.' : 'No hay productos que coincidan.'}
            </div>
          ) : display.map(({ p, depth, childCount }) => {
            const c = Number(p.completeness);
            const col = completenessColor(c);
            return (
              <div className={cn('pdp-list-row', selected.has(p.id) && 'selected')} key={p.id}
                {...(depth > 0 ? { 'data-variant': '' } : {})}
                onDoubleClick={() => setEditingId(p.id)} style={{ cursor: 'default' }}>
                <div><input type="checkbox" className="pdp-row-checkbox" checked={selected.has(p.id)} onChange={(e) => toggleOne(p.id, e.target.checked)} aria-label={`Seleccionar ${p.sku}`} /></div>
                <div><span className="pdp-sku">{p.sku}</span></div>
                <div className="pdp-name">
                  {depth > 0 && <span style={{ color: 'var(--text-muted)', marginRight: 4 }}>↳</span>}
                  <a href="#" onClick={(e) => { e.preventDefault(); setEditingId(p.id); }} style={{ color: 'inherit', textDecoration: 'none' }}>{p.name}</a>
                  {p.kind === 'parent' && (
                    <button className="mini-btn" style={{ fontSize: 10, padding: '1px 7px', marginLeft: 6 }} onClick={() => toggleExpanded(p.id)}
                      disabled={!childCount} title={childCount ? undefined : 'Ninguna variante coincide con los filtros'}>
                      {expanded.has(p.id) ? '▾' : '▸'} {p.variant_count} variante{p.variant_count === 1 ? '' : 's'}
                    </button>
                  )}
                  {p.kind === 'variant' && depth === 0 && <span className="attr-tag" style={{ fontSize: 9, padding: '0 5px', marginLeft: 6 }}>variante de {parentSku(p.parent_id) ?? '—'}</span>}
                  {locale !== primary && !p.locales.includes(locale) && <span style={{ fontSize: 10, color: 'var(--warning)', marginLeft: 6 }}>⚠ sin traducir</span>}
                  {p.short_description && <small>{p.short_description}</small>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{p.category_name ?? '—'}</div>
                <div className="pdp-completeness">
                  <div className="pdp-bar-wrap"><div className="pdp-bar" style={{ width: `${c}%`, background: col }} /></div>
                  <span style={{ fontSize: 11, color: col }}>{Math.round(c)}%</span>
                </div>
                <div><ScoreRing score={p.quality} title={`Score de calidad: ${p.quality}/100`} /></div>
                <div><ScoreRing score={p.compliance} title={`Compliance UE: ${p.compliance}/100${p.publishable ? '' : ' · No publicable'}`} /></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                  <StatusTag status={p.status} />
                  <button className="mini-btn" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => setEditingId(p.id)}>✎ Abrir</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected.size > 0 && (
        <div className="pdp-bulk-bar">
          <span className="pdp-bulk-count">{selected.size} seleccionado{selected.size !== 1 ? 's' : ''}</span>
          <div className="pdp-bulk-sep" />
          {canWrite && <button className="mini-btn" disabled={busy} onClick={() => handleBulkStatus('published')}>✓ Publicar</button>}
          {canWrite && <button className="mini-btn" disabled={busy} onClick={() => handleBulkStatus('draft')}>Borrador</button>}
          {canPublish && channels.length > 0 && (
            <button className="mini-btn" disabled={busy} onClick={() => { setTargetChannel(channels[0].id); setChannelModal(true); }}>⊕ Canal…</button>
          )}
          <button className="mini-btn" onClick={() => exportRows(products.filter((p) => selected.has(p.id)))}>↓ Exportar</button>
          {canWrite && <button className="mini-btn" disabled={busy} onClick={() => setToDelete([...selected])}>Eliminar</button>}
          <div className="pdp-bulk-sep" />
          <button className="mini-btn" onClick={() => setSelected(new Set())}>✕ Deseleccionar</button>
        </div>
      )}

      <Modal open={channelModal} onClose={() => !busy && setChannelModal(false)} title="Publicar en canal"
        subtitle={`${selected.size} producto(s) seleccionados`}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setChannelModal(false)} disabled={busy}>Cancelar</button>
            <button className="btn-secondary" onClick={() => handleChannelPublish(false)} disabled={busy || !targetChannel}>Despublicar</button>
            <button className="btn-primary" onClick={() => handleChannelPublish(true)} disabled={busy || !targetChannel}>{busy ? 'Procesando…' : '✓ Publicar'}</button>
          </>
        }>
        <div className="mf-group">
          <label className="mf-label" htmlFor="bulk-channel">Canal</label>
          <select className="mf-select" id="bulk-channel" value={targetChannel} onChange={(e) => setTargetChannel(e.target.value)}>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="mf-hint" style={{ marginTop: 8 }}>Los productos que no cumplen compliance no se publicarán y se indicará cuáles.</div>
      </Modal>

      <ProductCreateModal open={createOpen} categories={categories} onClose={() => setCreateOpen(false)} onCreate={handleCreate} />

      <ProductEditor productId={editingId} categories={categories} canWrite={canWrite}
        onClose={() => setEditingId(null)} onChanged={reload} onOpenProduct={setEditingId} />

      <ConfirmDialog open={Boolean(toDelete)} busy={busy} title="Eliminar productos"
        onCancel={() => setToDelete(null)} onConfirm={handleDelete}
        message={toDelete && (
          <>
            ¿Eliminar {toDelete.length} producto{toDelete.length !== 1 ? 's' : ''}?
            {toDelete.length <= 5 && <> ({toDelete.map((id) => products.find((p) => p.id === id)?.sku).join(', ')})</>}
            <br /><br />Se borrarán también sus valores de atributos, su historial y sus publicaciones en canales. Los activos del DAM se conservan, sin vincular.
            <br /><br />Esta acción no se puede deshacer.
          </>
        )} />
    </div>
  );
}
