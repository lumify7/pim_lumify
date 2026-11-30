'use client';

import { useState } from 'react';
import { useToast } from '@/hooks/useToast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ProfileFormModal } from '@/components/import-export/ProfileFormModal';
import type { IoLog, ProfileInput } from '@/hooks/useImportExport';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatNumber } from '@/lib/format';
import {
  ENTITIES, MODES, USAGES, defaultProfiles, exportRows, profileColumns, profileSummary, slug, templateComments,
  type ExportAsset, type ExportProduct, type IoEntity, type IoProfile, type ProfileContext,
} from '@/lib/importExport';
import { cn } from '@/lib/utils';

export function ProfilesPanel({
  profiles, ctx, canWrite, onSave, onCreateMany, onDelete, onImport, fetchProducts, fetchAssets, logOperation,
}: {
  profiles: IoProfile[];
  ctx: ProfileContext;
  canWrite: boolean;
  onSave: (input: ProfileInput, id?: string) => Promise<string | null>;
  onCreateMany: (list: ProfileInput[]) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onImport: (profile: IoProfile) => void;
  fetchProducts: (p: IoProfile) => Promise<ExportProduct[]>;
  fetchAssets: () => Promise<ExportAsset[]>;
  logOperation: (e: { type: IoLog['type']; entity: IoEntity; profile_id: string | null; file_name: string; status: IoLog['status']; rows_processed: number; rows_ok: number; rows_error: number }) => Promise<void>;
}) {
  const toast = useToast();
  const [entity, setEntity] = useState<'all' | IoEntity>('all');
  const [editing, setEditing] = useState<{ profile: IoProfile | null; duplicate?: boolean } | null>(null);
  const [deleting, setDeleting] = useState<IoProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const list = profiles.filter((p) => entity === 'all' || p.entity === entity);

  async function save(input: ProfileInput, id?: string) {
    const err = await onSave(input, id);
    if (!err) {
      setEditing(null);
      toast(id ? 'Perfil actualizado' : 'Perfil creado', input.name);
    }
    return err;
  }

  async function download(p: IoProfile, kind: 'data' | 'template') {
    setBusy(`${p.id}:${kind}`);
    try {
      const headers = profileColumns(p, ctx).map((c) => c.header);
      let rows: string[][];
      if (kind === 'template') rows = templateComments(p, ctx).map((c) => [c]);
      else rows = exportRows(p, ctx, {
        products: p.entity === 'products' ? await fetchProducts(p) : undefined,
        assets: p.entity === 'assets' ? await fetchAssets() : undefined,
      });
      const date = new Date().toISOString().slice(0, 10);
      const fname = `${kind === 'template' ? 'plantilla-' : ''}${slug(p.name)}-${date}.csv`;
      downloadCsv(fname, toCsv(headers, rows));
      if (canWrite) {
        await logOperation({
          type: kind === 'template' ? 'template' : 'export', entity: p.entity, profile_id: p.id, file_name: fname, status: 'completed',
          rows_processed: kind === 'template' ? 0 : rows.length, rows_ok: kind === 'template' ? 0 : rows.length, rows_error: 0,
        });
      }
      toast(kind === 'template' ? 'Plantilla descargada' : 'Exportación lista',
        kind === 'template' ? `${fname} lista para rellenar e importar.` : `${formatNumber(rows.length)} registro(s) en ${fname}.`);
    } catch (e) {
      toast('No se ha podido exportar', (e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function createDefaults() {
    const err = await onCreateMany(defaultProfiles(ctx));
    if (err) toast('No se han podido crear los perfiles', err, 'error');
    else toast('Perfiles creados', 'Ya tienes un perfil básico para cada tipo de dato. Edítalos o duplícalos a tu medida.');
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="ie-tree-grid">
          <button className={cn('ie-tree-pill', entity === 'all' && 'selected')} onClick={() => setEntity('all')}>Todos ({profiles.length})</button>
          {(Object.keys(ENTITIES) as IoEntity[]).map((e) => (
            <button key={e} className={cn('ie-tree-pill', entity === e && 'selected')} onClick={() => setEntity(e)}>
              {ENTITIES[e].icon} {ENTITIES[e].label} ({profiles.filter((p) => p.entity === e).length})
            </button>
          ))}
        </div>
        {canWrite && <button className="btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing({ profile: null })}>+ Nuevo perfil</button>}
      </div>

      {!profiles.length ? (
        <div className="panel" style={{ textAlign: 'center', padding: 28 }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>⇅</div>
          <div style={{ fontWeight: 500, marginBottom: 6 }}>Aún no hay perfiles de import/export</div>
          <div className="activity-time" style={{ maxWidth: 520, margin: '0 auto 14px' }}>
            Un perfil fija qué columnas, atributos e idiomas lleva el archivo. Al importar, solo se aceptan archivos que encajan con el perfil.
          </div>
          {canWrite && (
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button className="btn-secondary" onClick={createDefaults}>Crear perfiles básicos</button>
              <button className="btn-primary" onClick={() => setEditing({ profile: null })}>+ Nuevo perfil</button>
            </div>
          )}
        </div>
      ) : !list.length ? (
        <div className="activity-time" style={{ padding: '12px 0' }}>No hay perfiles de este tipo.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
          {list.map((p) => (
            <div key={p.id} className="ie-cat-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ie-cat-card-name">{p.name}</div>
                  {p.description && <div className="ie-cat-card-meta">{p.description}</div>}
                </div>
                <span className="attr-tag">{ENTITIES[p.entity].icon} {ENTITIES[p.entity].label}</span>
              </div>
              <div className="ie-cat-card-meta">{profileSummary(p, ctx)}</div>
              <div className="ie-cat-card-meta">
                {USAGES.find((u) => u.value === p.usage)?.label}
                {p.usage !== 'export' && <> · {MODES.find((m) => m.value === p.mode)?.label}</>}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                {p.usage !== 'import' && (
                  <button className="mini-btn" disabled={Boolean(busy)} onClick={() => download(p, 'data')}>
                    {busy === `${p.id}:data` ? 'Exportando…' : '↓ Exportar'}
                  </button>
                )}
                {p.usage !== 'export' && (
                  <>
                    <button className="mini-btn" disabled={Boolean(busy)} onClick={() => download(p, 'template')}>↓ Plantilla</button>
                    {canWrite && <button className="mini-btn" onClick={() => onImport(p)}>↑ Importar</button>}
                  </>
                )}
                {canWrite && (
                  <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                    <button className="mini-btn" title="Editar" onClick={() => setEditing({ profile: p })}>✎</button>
                    <button className="mini-btn" title="Duplicar" onClick={() => setEditing({ profile: p, duplicate: true })}>⧉</button>
                    <button className="mini-btn" title="Eliminar" onClick={() => setDeleting(p)}>🗑</button>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ProfileFormModal open={Boolean(editing)} profile={editing?.profile ?? null} duplicate={editing?.duplicate}
        ctx={ctx} onClose={() => setEditing(null)} onSave={save} />

      <ConfirmDialog open={Boolean(deleting)} title="Eliminar perfil"
        message={`Se eliminará el perfil "${deleting?.name}". El historial de operaciones se conserva.`}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          const err = await onDelete(deleting.id);
          if (err) toast('No se ha podido eliminar', err, 'error');
          else toast('Perfil eliminado', deleting.name);
          setDeleting(null);
        }} />
    </div>
  );
}
