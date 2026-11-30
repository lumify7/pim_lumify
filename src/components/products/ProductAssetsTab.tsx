'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { AssetThumb } from '@/components/dam/DamParts';
import { UploadModal } from '@/components/dam/UploadModal';
import { useSignedUrls } from '@/hooks/useSignedUrls';
import { useToast } from '@/hooks/useToast';
import type { EditorAsset } from '@/hooks/useProductEditor';
import type { UploadResult } from '@/lib/damUpload';
import { ASSET_TYPES, type AssetType } from '@/lib/dam';
import { cn } from '@/lib/utils';

type SearchAsset = Omit<EditorAsset, 'is_main'>;

/** Pestaña «Activos DAM» de la ficha: imágenes vinculadas, principal, vincular y subir. */
export function ProductAssetsTab({
  product, assets, canLink, canUpload, setMainAsset, unlinkAsset, linkAssets, searchAssets, uploadToProduct,
}: {
  product: { id: string; sku: string; name: string };
  assets: EditorAsset[];
  canLink: boolean;     // permiso de productos o DAM
  canUpload: boolean;   // permiso de DAM
  setMainAsset: (id: string) => Promise<string | null>;
  unlinkAsset: (id: string) => Promise<string | null>;
  linkAssets: (ids: string[]) => Promise<string | null>;
  searchAssets: (q: string) => Promise<SearchAsset[]>;
  uploadToProduct: (files: File[], opts: { productIds?: string[]; channelIds?: string[] }, onEach?: (r: UploadResult) => void) => Promise<UploadResult[]>;
}) {
  const toast = useToast();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchAsset[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const signed = useSignedUrls(useMemo(
    () => [...assets, ...results].filter((a) => a.file_type === 'image').map((a) => a.file_path),
    [assets, results],
  ));

  useEffect(() => {
    if (!pickerOpen) return;
    const t = setTimeout(async () => setResults(await searchAssets(q)), 200);
    return () => clearTimeout(t);
  }, [q, pickerOpen, searchAssets]);

  async function run(fn: () => Promise<string | null>, ok: string) {
    setBusy(true);
    const err = await fn();
    setBusy(false);
    if (err) toast('No se ha podido completar', err, 'error');
    else toast(ok, product.sku);
  }

  async function confirmLink() {
    await run(() => linkAssets([...picked]), `${picked.size} activo(s) vinculados`);
    setPickerOpen(false);
    setPicked(new Set());
    setQ('');
  }

  const linked = new Set(assets.map((a) => a.id));

  return (
    <>
      {(canLink || canUpload) && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {canLink && <button className="btn-secondary" onClick={() => setPickerOpen(true)}>⛓ Vincular del DAM</button>}
          {canUpload && <button className="btn-primary" onClick={() => setUploadOpen(true)}>↑ Subir y vincular</button>}
        </div>
      )}

      {(Object.keys(ASSET_TYPES) as AssetType[]).map((type) => {
        const cfg = ASSET_TYPES[type];
        const list = assets.filter((x) => x.file_type === type);
        return (
          <div key={type} style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--text-muted)', marginBottom: 10 }}>
              {cfg.icon} {cfg.label} <span style={{ fontSize: 11, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 999, padding: '1px 8px', fontWeight: 400 }}>{list.length}</span>
            </div>
            {list.length ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 10 }}>
                {list.map((x) => (
                  <div key={x.id} style={{ border: `1px solid ${x.is_main ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 8, overflow: 'hidden', background: 'var(--bg-card)' }}>
                    <div style={{ aspectRatio: '1 / 1', display: 'flex', position: 'relative' }}>
                      <AssetThumb type={x.file_type} url={signed(x.file_path)} name={x.alt_text || x.file_name} fill />
                      {x.is_main && <span className="tag tag-indigo" style={{ position: 'absolute', top: 6, left: 6 }}>★ Principal</span>}
                    </div>
                    <div style={{ padding: '6px 8px' }}>
                      <div style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={x.file_name}>{x.file_name}</div>
                      {canLink && (
                        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                          {type === 'image' && !x.is_main && (
                            <button className="mini-btn" disabled={busy} title="Marcar como imagen principal"
                              onClick={() => run(() => setMainAsset(x.id), 'Imagen principal actualizada')}>★</button>
                          )}
                          <button className="mini-btn" disabled={busy} title="Desvincular de este producto"
                            onClick={() => run(() => unlinkAsset(x.id), 'Activo desvinculado')}>Quitar</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : <div className="mf-hint">Sin {cfg.label.toLowerCase()}s vinculados.</div>}
          </div>
        );
      })}
      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        Los metadatos de cada activo se editan en el <Link href="/dam" style={{ color: 'var(--accent)' }}>módulo DAM</Link>.
      </div>

      <Modal open={pickerOpen} onClose={() => !busy && setPickerOpen(false)} width={720} title="Vincular activos del DAM"
        subtitle={`a ${product.sku} · ${product.name}`}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPickerOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn-primary" onClick={confirmLink} disabled={busy || !picked.size}>Vincular {picked.size || ''}</button>
          </>
        }>
        <input className="mf-input" placeholder="Buscar por nombre de archivo…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus style={{ marginBottom: 12 }} />
        {!results.length ? (
          <div className="mf-hint">No hay activos{q ? ' con ese nombre' : ''}. Súbelos desde el DAM o con «Subir y vincular».</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10, maxHeight: 380, overflowY: 'auto' }}>
            {results.map((a) => {
              const already = linked.has(a.id);
              const on = picked.has(a.id);
              return (
                <div key={a.id} role="button" tabIndex={0} aria-pressed={on}
                  onClick={() => !already && setPicked((p) => { const n = new Set(p); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}
                  className={cn(on && 'dam-selected')}
                  style={{ border: `1px solid ${on ? 'var(--info)' : 'var(--border)'}`, borderRadius: 8, overflow: 'hidden', cursor: already ? 'default' : 'pointer', opacity: already ? 0.45 : 1 }}>
                  <div style={{ aspectRatio: '1 / 1', display: 'flex' }}><AssetThumb type={a.file_type} url={signed(a.file_path)} name={a.file_name} fill /></div>
                  <div style={{ padding: '5px 7px', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {already ? '✓ ' : on ? '● ' : ''}{a.file_name}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} channels={[]}
        searchProducts={async () => []} upload={uploadToProduct} fixedProduct={product} />
    </>
  );
}
