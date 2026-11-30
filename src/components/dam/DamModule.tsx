'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { AssetModal } from '@/components/dam/AssetModal';
import { AssetThumb, ProductPicker } from '@/components/dam/DamParts';
import { UploadModal } from '@/components/dam/UploadModal';
import { useDam, type ProductRef } from '@/hooks/useDam';
import { useSignedUrls } from '@/hooks/useSignedUrls';
import { useToast } from '@/hooks/useToast';
import { ASSET_TYPES, filterAssets, formatBytes, type Asset, type AssetType } from '@/lib/dam';
import { formatNumber, timeAgo } from '@/lib/format';
import { splitTerms } from '@/lib/products';
import { cn } from '@/lib/utils';

type View = 'list' | 'gallery';
const VIEW_KEY = 'lumify.dam.view';

export function DamModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const dam = useDam();
  const [view, setView] = useState<View>('gallery');
  const [search, setSearch] = useState('');
  const [chips, setChips] = useState<string[]>([]);
  const [types, setTypes] = useState<Set<AssetType>>(new Set());
  const [channels, setChannels] = useState<Set<string>>(new Set());
  const [link, setLink] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkTarget, setLinkTarget] = useState<ProductRef[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === 'list' || v === 'gallery') setView(v);
    } catch { /* sin almacenamiento local */ }
  }, []);
  function changeView(v: View) {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignorar */ }
  }

  const filtered = useMemo(() => filterAssets(dam.assets, {
    terms: [...chips, ...(search.trim() ? [search.trim()] : [])], types, channels, link,
  }), [dam.assets, chips, search, types, channels, link]);

  // Las URLs firmadas solo se piden para las imágenes visibles
  const signed = useSignedUrls(useMemo(
    () => filtered.filter((a) => a.file_type === 'image' || a.file_type === 'video').slice(0, 300).map((a) => a.file_path),
    [filtered],
  ));
  const openAsset = dam.assets.find((a) => a.id === openId) ?? null;
  const openUrl = useSignedUrls(useMemo(() => (openAsset ? [openAsset.file_path] : []), [openAsset]))(openAsset?.file_path);

  useEffect(() => {
    setSelected((s) => new Set([...s].filter((id) => dam.assets.some((a) => a.id === id))));
  }, [dam.assets]);

  function handleSearch(value: string) {
    if (/[,\n;\t]/.test(value)) {
      const terms = splitTerms(value);
      const last = /[,\n;\t]\s*$/.test(value) ? '' : terms.pop() ?? '';
      setChips((c) => [...new Set([...c, ...terms])]);
      setSearch(last);
    } else setSearch(value);
  }

  function toggle<T>(set: Set<T>, v: T, apply: (s: Set<T>) => void) {
    const next = new Set(set);
    if (next.has(v)) next.delete(v); else next.add(v);
    apply(next);
  }

  async function doDelete() {
    if (!confirmDelete) return;
    setBusy(true);
    const err = await dam.deleteAssets(confirmDelete);
    setBusy(false);
    if (err) return toast('No se ha podido eliminar', err, 'error');
    toast('Activos eliminados', `${confirmDelete.length} activo(s) y sus archivos eliminados.`);
    if (openId && confirmDelete.includes(openId)) setOpenId(null);
    setConfirmDelete(null);
  }

  async function doLink() {
    if (!linkTarget.length) return;
    setBusy(true);
    for (const p of linkTarget) {
      const err = await dam.linkToProduct([...selected], p.id);
      if (err) {
        setBusy(false);
        return toast('No se han podido vincular', err, 'error');
      }
    }
    setBusy(false);
    toast('Activos vinculados', `${selected.size} activo(s) vinculados a ${linkTarget.map((p) => p.sku).join(', ')}.`);
    setLinkOpen(false);
    setLinkTarget([]);
  }

  const stats = {
    total: dam.assets.length,
    images: dam.assets.filter((a) => a.file_type === 'image').length,
    linked: dam.assets.filter((a) => a.products.length).length,
    bytes: dam.assets.reduce((s, a) => s + (a.size_bytes ?? 0), 0),
  };
  const allChecked = filtered.length > 0 && filtered.every((a) => selected.has(a.id));
  const channelName = (id: string) => dam.channels.find((c) => c.id === id)?.name ?? '';

  const actions = (a: Asset) => (
    <div className="dam-card-actions">
      <button className="mini-btn" onClick={() => setOpenId(a.id)}>{canWrite ? 'Editar' : 'Ver'}</button>
      {canWrite && <button className="mini-btn" onClick={() => setConfirmDelete([a.id])} aria-label={`Eliminar ${a.file_name}`}>✕</button>}
    </div>
  );

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="⊡" iconBg="rgba(236,72,153,0.12)" title="DAM — Gestión de Activos Digitales"
        subtitle={`Biblioteca centralizada de imágenes, vídeos y documentos · ${formatBytes(stats.bytes)} usados`}
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <Link className="btn-secondary" href="/import-export" title="Exporta o importa metadatos con un perfil de Activos DAM">⇅ Metadatos CSV</Link>
            {canWrite && <button className="btn-primary" onClick={() => setUploadOpen(true)}>+ Subir activos</button>}
          </>
        } />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#ec4899' }}>{formatNumber(stats.total)}</div><div className="stat-chip-lbl">Activos totales</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(stats.images)}</div><div className="stat-chip-lbl">Imágenes</div></div>
        <div className="stat-chip" role="button" style={{ cursor: 'pointer' }} onClick={() => setLink(link === 'linked' ? 'all' : 'linked')}>
          <div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(stats.linked)}</div><div className="stat-chip-lbl">Vinculados{link === 'linked' ? ' ✓' : ''}</div>
        </div>
        <div className="stat-chip" role="button" style={{ cursor: 'pointer' }} onClick={() => setLink(link === 'unlinked' ? 'all' : 'unlinked')}>
          <div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(stats.total - stats.linked)}</div><div className="stat-chip-lbl">Sin asignar{link === 'unlinked' ? ' ✓' : ''}</div>
        </div>
      </div>

      <div style={{ marginBottom: 10 }}>
        <textarea className="pdp-search-textarea" rows={1} value={search} onChange={(e) => handleSearch(e.target.value)}
          placeholder="Buscar por nombre, SKU o producto… Pega varios separados por comas" aria-label="Buscar activos" />
        {chips.length > 0 && (
          <div className="pdp-chips-row">
            {chips.map((c) => <span className="pdp-chip" key={c}>{c}<span className="pdp-chip-x" onClick={() => setChips((x) => x.filter((y) => y !== c))}>✕</span></span>)}
            <span className="pdp-chip" style={{ cursor: 'pointer' }} onClick={() => setChips([])}>Limpiar ({chips.length})</span>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Tipo:</span>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          <button className={cn('pdp-lang-option', !types.size && 'active')} style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setTypes(new Set())}>Todos</button>
          {(Object.keys(ASSET_TYPES) as AssetType[]).map((t) => (
            <button key={t} className={cn('pdp-lang-option', types.has(t) && 'active')} style={{ fontSize: 11, padding: '4px 10px' }}
              onClick={() => toggle(types, t, setTypes)}>{ASSET_TYPES[t].label}</button>
          ))}
        </div>
        {dam.channels.length > 0 && (
          <>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 8 }}>Canal:</span>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {dam.channels.map((c) => (
                <button key={c.id} className={cn('pdp-lang-option', channels.has(c.id) && 'active')} style={{ fontSize: 11, padding: '4px 10px' }}
                  onClick={() => toggle(channels, c.id, setChannels)}>{c.name}</button>
              ))}
            </div>
          </>
        )}
        <span className="dam-results-info" style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
          {filtered.length === dam.assets.length ? `${formatNumber(dam.assets.length)} activos` : `${formatNumber(filtered.length)} de ${formatNumber(dam.assets.length)}`}
        </span>
        <div className="dam-view-toggle">
          <button className={cn('dam-view-btn', view === 'list' && 'active')} onClick={() => changeView('list')} title="Lista" aria-label="Vista lista">≡</button>
          <button className={cn('dam-view-btn', view === 'gallery' && 'active')} onClick={() => changeView('gallery')} title="Galería" aria-label="Vista galería">⊞</button>
        </div>
      </div>

      {dam.error && <div className="mf-error" style={{ marginBottom: 12 }}>{dam.error}</div>}

      {dam.loading ? (
        <div className="dam-empty">Cargando activos…</div>
      ) : !dam.assets.length ? (
        <div className="dam-empty">
          Aún no hay activos. {canWrite && <button className="btn-primary" style={{ marginLeft: 8 }} onClick={() => setUploadOpen(true)}>+ Subir los primeros</button>}
        </div>
      ) : !filtered.length ? (
        <div className="dam-empty">No hay activos que coincidan con los filtros.</div>
      ) : view === 'gallery' ? (
        <div className="dam-gallery">
          {filtered.map((a) => (
            <div key={a.id} className={cn('dam-card', selected.has(a.id) && 'dam-selected')}>
              <input type="checkbox" className="dam-gallery-card-check" checked={selected.has(a.id)}
                onChange={() => toggle(selected, a.id, setSelected)} aria-label={`Seleccionar ${a.file_name}`} />
              <div style={{ cursor: 'pointer' }} onClick={() => setOpenId(a.id)}>
                <div className="dam-thumb" style={{ padding: 0, overflow: 'hidden' }}>
                  <AssetThumb type={a.file_type} url={signed(a.file_path)} name={a.alt_text || a.file_name} fill />
                </div>
              </div>
              <div className="dam-card-body">
                <div className="dam-card-name" title={a.file_name}>{a.file_name}</div>
                <div className="dam-card-meta">
                  {ASSET_TYPES[a.file_type].label} · {formatBytes(a.size_bytes)}
                  {a.products.length ? ` · ${a.products.length === 1 ? a.products[0].sku : `${a.products.length} productos`}` : ''}
                </div>
                {actions(a)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="dam-table-wrap">
          <div className="dam-list-header">
            <div><input type="checkbox" className="pdp-row-checkbox" checked={allChecked} aria-label="Seleccionar todos"
              onChange={() => setSelected(allChecked ? new Set() : new Set(filtered.map((a) => a.id)))} /></div>
            <div /><div>Nombre</div><div>Tipo</div><div>Peso</div><div>Productos</div><div>Canales</div><div>Subido</div><div />
          </div>
          {filtered.map((a) => (
            <div key={a.id} className={cn('dam-list-row', selected.has(a.id) && 'dam-selected')}>
              <div><input type="checkbox" className="pdp-row-checkbox" checked={selected.has(a.id)} onChange={() => toggle(selected, a.id, setSelected)} aria-label={`Seleccionar ${a.file_name}`} /></div>
              <div style={{ cursor: 'pointer' }} onClick={() => setOpenId(a.id)}><AssetThumb type={a.file_type} url={signed(a.file_path)} name={a.file_name} size={32} /></div>
              <div style={{ fontSize: 12, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.file_name}>{a.file_name}</div>
              <div><span className={cn('tag', ASSET_TYPES[a.file_type].tag)}>{ASSET_TYPES[a.file_type].label}</span></div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatBytes(a.size_bytes)}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {a.products.length ? (
                  <>
                    <code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 10, color: '#ec4899' }}>{a.products[0].sku}</code>
                    {a.products.length > 1 && <span style={{ fontSize: 11 }}> +{a.products.length - 1}</span>}
                    <br /><span style={{ fontSize: 11 }}>{a.products[0].name.slice(0, 24)}</span>
                  </>
                ) : '—'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{a.channel_ids.map(channelName).join(', ') || '—'}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }} title={new Date(a.created_at).toLocaleString('es-ES')}>{timeAgo(a.created_at)}</div>
              {actions(a)}
            </div>
          ))}
        </div>
      )}

      {selected.size > 0 && (
        <div className="dam-bulk-bar">
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--info)' }}>{selected.size} activo{selected.size === 1 ? '' : 's'} seleccionado{selected.size === 1 ? '' : 's'}</span>
          <div className="pdp-bulk-sep" />
          {canWrite && <button className="mini-btn" onClick={() => setLinkOpen(true)}>⛓ Vincular a producto</button>}
          {canWrite && <button className="mini-btn" onClick={() => setConfirmDelete([...selected])}>Eliminar</button>}
          <div className="pdp-bulk-sep" />
          <button className="mini-btn" onClick={() => setSelected(new Set())}>✕ Deseleccionar</button>
        </div>
      )}

      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} channels={dam.channels}
        searchProducts={dam.searchProducts} upload={dam.upload} />

      <AssetModal asset={openAsset} url={openUrl} canWrite={canWrite} channels={dam.channels} metaAttributes={dam.metaAttributes}
        userName={dam.userName} searchProducts={dam.searchProducts} onClose={() => setOpenId(null)}
        onSave={dam.updateAsset} onReplace={dam.replaceFile} onDelete={(a) => setConfirmDelete([a.id])} />

      <Modal open={linkOpen} onClose={() => !busy && setLinkOpen(false)} title="Vincular a producto"
        subtitle={`${selected.size} activo(s) seleccionados`}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setLinkOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn-primary" onClick={doLink} disabled={busy || !linkTarget.length}>{busy ? 'Vinculando…' : 'Vincular'}</button>
          </>
        }>
        <ProductPicker selected={linkTarget} onChange={setLinkTarget} search={dam.searchProducts} />
      </Modal>

      <ConfirmDialog open={Boolean(confirmDelete)} busy={busy}
        title={`Eliminar ${confirmDelete?.length === 1 ? 'activo' : `${confirmDelete?.length} activos`}`}
        message="Se borrarán los archivos y sus vínculos con productos. Esta acción no se puede deshacer."
        onCancel={() => setConfirmDelete(null)} onConfirm={doDelete} />
    </div>
  );
}
