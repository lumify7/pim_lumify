'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { AssetThumb, MetadataFields, ProductPicker } from '@/components/dam/DamParts';
import { downloadUrl } from '@/hooks/useSignedUrls';
import { useToast } from '@/hooks/useToast';
import type { AssetPatch, ProductRef } from '@/hooks/useDam';
import type { Attribute } from '@/lib/attributes';
import type { Json } from '@/lib/types/database';
import { ASSET_TYPES, formatBytes, type Asset } from '@/lib/dam';
import { timeAgo } from '@/lib/format';

export function AssetModal({
  asset, url, canWrite, channels, metaAttributes, userName, searchProducts, onClose, onSave, onReplace, onDelete,
}: {
  asset: Asset | null;
  url: string | null;
  canWrite: boolean;
  channels: { id: string; name: string }[];
  metaAttributes: Attribute[];
  userName: (id: string | null) => string | null;
  searchProducts: (q: string) => Promise<ProductRef[]>;
  onClose: () => void;
  onSave: (a: Asset, patch: AssetPatch) => Promise<string | null>;
  onReplace: (a: Asset, file: File) => Promise<string | null>;
  onDelete: (a: Asset) => void;
}) {
  const toast = useToast();
  const replaceRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [alt, setAlt] = useState('');
  const [metadata, setMetadata] = useState<Record<string, Json>>({});
  const [products, setProducts] = useState<ProductRef[]>([]);
  const [channelIds, setChannelIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!asset) return;
    setName(asset.file_name);
    setAlt(asset.alt_text ?? '');
    setMetadata(asset.metadata);
    setProducts(asset.products.map(({ id, sku, name: n }) => ({ id, sku, name: n })));
    setChannelIds(asset.channel_ids);
    setError(null);
  }, [asset]);

  if (!asset) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const cfg = ASSET_TYPES[asset.file_type];
  const ro = !canWrite;

  async function save() {
    if (!asset) return;
    if (!name.trim()) return setError('El nombre no puede estar vacío.');
    setBusy(true);
    const err = await onSave(asset, {
      file_name: name.trim(), alt_text: alt.trim() || null, metadata,
      channel_ids: channelIds, product_ids: products.map((p) => p.id),
    });
    setBusy(false);
    if (err) setError(err);
    else {
      toast('Activo guardado', name.trim());
      onClose();
    }
  }

  async function download() {
    if (!asset) return;
    try {
      window.open(await downloadUrl(asset.file_path, asset.file_name), '_blank', 'noopener');
    } catch (e) {
      toast('No se ha podido descargar', (e as Error).message, 'error');
    }
  }

  async function replace(file: File | undefined) {
    if (!asset || !file) return;
    setBusy(true);
    const err = await onReplace(asset, file);
    setBusy(false);
    if (err) toast('No se ha podido reemplazar', err, 'error');
    else toast('Archivo reemplazado', `${file.name} sustituye al archivo anterior. Se mantienen vínculos y metadatos.`);
  }

  return (
    <Modal open onClose={() => !busy && onClose()} width={760} title={asset.file_name}
      subtitle={`${cfg.label} · ${formatBytes(asset.size_bytes)}${asset.width ? ` · ${asset.width}×${asset.height}px` : ''} · subido ${timeAgo(asset.created_at).toLowerCase()}${userName(asset.uploaded_by) ? ` por ${userName(asset.uploaded_by)}` : ''}`}
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          {canWrite && <button className="btn-secondary" style={{ marginRight: error ? 0 : 'auto', color: 'var(--danger)' }} onClick={() => onDelete(asset)} disabled={busy}>Eliminar</button>}
          <button className="btn-secondary" onClick={download}>↓ Descargar</button>
          {canWrite && <button className="btn-secondary" onClick={() => replaceRef.current?.click()} disabled={busy}>⟳ Reemplazar archivo</button>}
          {canWrite ? <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
            : <button className="btn-primary" onClick={onClose}>Cerrar</button>}
        </>
      }>
      <input ref={replaceRef} type="file" hidden onChange={(e) => { replace(e.target.files?.[0]); e.target.value = ''; }} />
      <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 20, alignItems: 'start' }}>
        <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
          {asset.file_type === 'video' && url ? (
            <video src={url} controls style={{ width: '100%', display: 'block' }} />
          ) : (
            <div style={{ aspectRatio: '1 / 1', display: 'flex' }}><AssetThumb type={asset.file_type} url={url} name={asset.alt_text || asset.file_name} fill /></div>
          )}
        </div>
        <div>
          <div className="mf-group">
            <label className="mf-label" htmlFor="am-name">Nombre</label>
            <input className="mf-input" id="am-name" value={name} readOnly={ro} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="mf-group" style={{ marginTop: 12 }}>
            <label className="mf-label" htmlFor="am-alt">Texto alternativo (accesibilidad)</label>
            <input className="mf-input" id="am-alt" value={alt} readOnly={ro} placeholder="Describe la imagen para lectores de pantalla"
              onChange={(e) => setAlt(e.target.value)} />
          </div>
          <div className="mf-hint" style={{ marginTop: 8, wordBreak: 'break-all' }}>{asset.mime_type ?? '—'}</div>
        </div>
      </div>

      <div className="modal-section-title">Productos vinculados · {products.length}</div>
      <ProductPicker selected={products} onChange={setProducts} search={searchProducts} disabled={ro} />
      {asset.products.some((p) => p.is_main) && (
        <div className="mf-hint" style={{ marginTop: 6 }}>
          ★ Imagen principal de: {asset.products.filter((p) => p.is_main).map((p) => p.sku).join(', ')}
        </div>
      )}

      {channels.length > 0 && (
        <>
          <div className="modal-section-title">Canales</div>
          <div className="mf-channel-list">
            {channels.map((c) => (
              <span key={c.id} className={channelIds.includes(c.id) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                onClick={() => !ro && setChannelIds((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]))}>{c.name}</span>
            ))}
          </div>
        </>
      )}

      <div className="modal-section-title">Metadatos DAM</div>
      <MetadataFields attributes={metaAttributes} values={metadata} onChange={setMetadata} disabled={ro} />
    </Modal>
  );
}
