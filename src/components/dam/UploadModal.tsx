'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ProductPicker } from '@/components/dam/DamParts';
import type { ProductRef, UploadResult } from '@/hooks/useDam';
import { ASSET_TYPES, MAX_UPLOAD_BYTES, assetTypeOf, formatBytes } from '@/lib/dam';
import { cn } from '@/lib/utils';

export function UploadModal({
  open, onClose, channels, searchProducts, upload, fixedProduct,
}: {
  open: boolean;
  onClose: () => void;
  channels: { id: string; name: string }[];
  searchProducts: (q: string) => Promise<ProductRef[]>;
  upload: (files: File[], opts: { productIds?: string[]; channelIds?: string[] }, onEach?: (r: UploadResult) => void) => Promise<UploadResult[]>;
  fixedProduct?: ProductRef;       // subir desde la ficha de un producto
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [products, setProducts] = useState<ProductRef[]>([]);
  const [channelIds, setChannelIds] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState<Record<string, UploadResult>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setProducts(fixedProduct ? [fixedProduct] : []);
    setChannelIds([]);
    setStatus({});
    setBusy(false);
  }, [open, fixedProduct]);

  function add(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list).filter((f) => !files.some((x) => x.name === f.name && x.size === f.size));
    setFiles((cur) => [...cur, ...incoming]);
  }

  async function submit() {
    if (!files.length) return;
    setBusy(true);
    const results = await upload(files, { productIds: products.map((p) => p.id), channelIds }, (r) => setStatus((s) => ({ ...s, [r.name]: r })));
    setBusy(false);
    if (results.every((r) => r.ok)) onClose();
  }

  const done = Object.keys(status).length > 0 && !busy;
  const failed = Object.values(status).filter((r) => !r.ok).length;

  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={640} title="Subir activos"
      subtitle={fixedProduct ? `Se vincularán a ${fixedProduct.sku}` : 'Imágenes, vídeos, PDFs y documentos · máx. 500 MB por archivo'}
      footer={
        <>
          {done && failed > 0 && <span className="mf-error" style={{ marginRight: 'auto' }}>{failed} archivo(s) no se han podido subir</span>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>{done ? 'Cerrar' : 'Cancelar'}</button>
          {!done && (
            <button className="btn-primary" onClick={submit} disabled={busy || !files.length}>
              {busy ? `Subiendo ${Object.keys(status).length} / ${files.length}…` : `↑ Subir ${files.length || ''} archivo${files.length === 1 ? '' : 's'}`}
            </button>
          )}
        </>
      }>
      <div className={cn('dam-dropzone', dragOver && 'drag-over')} role="button" tabIndex={0}
        onClick={() => !busy && inputRef.current?.click()}
        onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!busy) add(e.dataTransfer.files); }}>
        <div className="dam-dropzone-icon">⊡</div>
        <div className="dam-dropzone-text">Arrastra archivos aquí o haz clic para seleccionarlos</div>
        <div className="dam-dropzone-sub">Puedes subir varios a la vez</div>
      </div>
      <input ref={inputRef} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />

      {files.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16, maxHeight: 220, overflowY: 'auto' }}>
          {files.map((f) => {
            const st = status[f.name];
            const type = assetTypeOf(f.name, f.type);
            const tooBig = f.size > MAX_UPLOAD_BYTES;
            return (
              <div key={f.name + f.size} className="dam-file-preview" style={{ marginBottom: 0, padding: '8px 12px' }}>
                <span className="dam-file-preview-icon" style={{ fontSize: 18 }}>{ASSET_TYPES[type].icon}</span>
                <span className="dam-file-preview-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                <span className="dam-file-preview-size">{formatBytes(f.size)}</span>
                {st ? (
                  st.ok ? <span className="tag tag-green">Subido</span> : <span className="tag tag-red" title={st.error}>Error</span>
                ) : tooBig ? <span className="tag tag-red">&gt; 500 MB</span> : !busy && (
                  <button className="dam-file-remove" type="button" onClick={() => setFiles((cur) => cur.filter((x) => x !== f))} aria-label="Quitar">✕</button>
                )}
              </div>
            );
          })}
          {Object.values(status).filter((r) => !r.ok).map((r) => (
            <div key={r.name} className="ie-error-text">{r.name}: {r.error}</div>
          ))}
        </div>
      )}

      {!fixedProduct && (
        <>
          <div className="modal-section-title">Vincular a productos (opcional)</div>
          <ProductPicker selected={products} onChange={setProducts} search={searchProducts} disabled={busy} />
        </>
      )}

      {channels.length > 0 && (
        <>
          <div className="modal-section-title">Canales (opcional)</div>
          <div className="mf-channel-list">
            {channels.map((c) => (
              <span key={c.id} className={channelIds.includes(c.id) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                onClick={() => !busy && setChannelIds((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]))}>{c.name}</span>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
