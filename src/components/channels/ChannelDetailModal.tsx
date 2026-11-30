'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ProductPicker } from '@/components/dam/DamParts';
import { useToast } from '@/hooks/useToast';
import type { ChannelStats, PublishResult, SyncSummary } from '@/hooks/useChannels';
import type { ProductRef } from '@/hooks/useDam';
import { CHANNEL_STATUSES, STORE_CONNECTORS, feedUrl, type Channel } from '@/lib/channels';
import { formatNumber, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

type Row = {
  id: string; sku: string; name: string; status: string; publish_status: string; published_at: string | null;
  error_message: string | null; updated_at: string; external_url: string | null; needs_sync: boolean;
};

const PUBLISH_LABEL: Record<string, { label: string; tag: string }> = {
  published: { label: 'Publicado', tag: 'tag-green' },
  pending: { label: 'Pendiente', tag: 'tag-amber' },
  error: { label: 'Error', tag: 'tag-red' },
  unpublished: { label: 'Despublicado', tag: 'tag-gray' },
};

export function ChannelDetailModal({
  channel, stats, canWrite, onClose, onEdit, rotateFeedToken, publish, channelProducts, searchProducts, testConnection, syncChannel,
}: {
  channel: Channel | null;
  stats: ChannelStats | undefined;
  canWrite: boolean;
  onClose: () => void;
  onEdit: (c: Channel) => void;
  rotateFeedToken: (id: string) => Promise<{ token?: string; error: string | null }>;
  publish: (channelId: string, ids: string[], publish: boolean) => Promise<PublishResult[]>;
  channelProducts: (channelId: string) => Promise<Row[]>;
  searchProducts: (q: string) => Promise<ProductRef[]>;
  testConnection: (id: string) => Promise<{ ok: boolean; message: string }>;
  syncChannel: (id: string, onProgress?: (s: SyncSummary) => void) => Promise<SyncSummary & { error?: string }>;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [toPublish, setToPublish] = useState<ProductRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | 'published' | 'unpublished'>('all');
  const [origin, setOrigin] = useState('');
  const [syncing, setSyncing] = useState<SyncSummary | null>(null);
  const [syncReport, setSyncReport] = useState<(SyncSummary & { error?: string }) | null>(null);
  const [testing, setTesting] = useState(false);

  const refresh = useCallback(async () => {
    if (channel) setRows(await channelProducts(channel.id));
  }, [channel, channelProducts]);

  useEffect(() => {
    setToken(null);
    setToPublish([]);
    setFilter('all');
    setSyncReport(null);
    setOrigin(window.location.origin);
    refresh();
  }, [channel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!channel) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const st = CHANNEL_STATUSES.find((s) => s.value === channel.status)!;
  const url = feedUrl(origin, channel.id, channel.feed_format);

  async function rotate() {
    if (!channel) return;
    if (channel.feed_token_hint && !window.confirm('Se generará un token nuevo y el actual dejará de funcionar. ¿Continuar?')) return;
    const res = await rotateFeedToken(channel.id);
    if (res.error) toast('No se ha podido generar el token', res.error, 'error');
    else setToken(res.token!);
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copiado', what);
    } catch {
      toast('No se ha podido copiar', 'Selecciona el texto y cópialo manualmente.', 'error');
    }
  }

  async function run(ids: string[], on: boolean) {
    if (!channel || !ids.length) return;
    setBusy(true);
    const res = await publish(channel.id, ids, on);
    setBusy(false);
    const failed = res.filter((r) => !r.ok);
    if (failed.length) {
      toast(`${res.length - failed.length} de ${res.length} ${on ? 'publicados' : 'despublicados'}`,
        failed.slice(0, 3).map((f) => `${f.sku || 'Producto'}: ${f.message}`).join(' · '), 'error');
    } else toast(on ? 'Productos publicados' : 'Productos despublicados', `${res.length} en ${channel.name}`);
    setToPublish([]);
    refresh();
  }

  const store = channel.connector_kind !== 'none' ? STORE_CONNECTORS[channel.connector_kind] : null;

  async function doTest() {
    if (!channel) return;
    setTesting(true);
    const res = await testConnection(channel.id);
    setTesting(false);
    toast(res.ok ? 'Conexión correcta' : 'No se ha podido conectar', res.message, res.ok ? 'info' : 'error');
  }

  async function doSync() {
    if (!channel) return;
    setSyncReport(null);
    setSyncing({ processed: 0, ok: 0, failed: 0, remaining: stats?.pending ?? 0, results: [] });
    const res = await syncChannel(channel.id, (p) => setSyncing(p));
    setSyncing(null);
    setSyncReport(res);
    refresh();
    if (res.error) toast('Sincronización interrumpida', res.error, 'error');
    else toast(res.failed ? 'Sincronización con errores' : 'Sincronización completada',
      `${res.ok} correcto(s)${res.failed ? ` · ${res.failed} con error` : ''}`, res.failed ? 'error' : 'info');
  }

  const shown = rows.filter((r) => filter === 'all' || (filter === 'published' ? r.publish_status === 'published' : r.publish_status !== 'published'));

  return (
    <Modal open onClose={() => !busy && onClose()} width={820} title={channel.name}
      subtitle={`${channel.connector || 'Sin conector'} · ${channel.locales.join(', ')} · última sync ${channel.last_sync_at ? timeAgo(channel.last_sync_at).toLowerCase() : 'nunca'}`}
      footer={
        <>
          {canWrite && <button className="btn-secondary" style={{ marginRight: 'auto' }} onClick={() => onEdit(channel)}>⚙ Configuración</button>}
          <button className="btn-primary" onClick={onClose}>Cerrar</button>
        </>
      }>
      <div className="stats-row" style={{ marginBottom: 16 }}>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(stats?.published ?? 0)}</div><div className="stat-chip-lbl">Publicados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--text-muted)' }}>{formatNumber(stats?.unpublished ?? 0)}</div><div className="stat-chip-lbl">Despublicados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(stats?.attributes ?? 0)}</div><div className="stat-chip-lbl">Atributos visibles</div></div>
        <div className="stat-chip"><div className="stat-chip-val"><span className={cn('tag', st.tag)}>{st.label}</span></div><div className="stat-chip-lbl">Estado</div></div>
      </div>

      {store && (
        <>
          <div className="modal-section-title">Sincronización con {store.label}{store.beta ? ' · beta' : ''}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {canWrite && (
              <button className="btn-primary" disabled={Boolean(syncing) || !stats?.pending || channel.status === 'disabled'} onClick={doSync}>
                {syncing ? `Sincronizando… ${syncing.processed} hechos, quedan ${syncing.remaining}` : `↻ Sincronizar ahora (${stats?.pending ?? 0})`}
              </button>
            )}
            {canWrite && <button className="btn-secondary" disabled={testing || Boolean(syncing)} onClick={doTest}>{testing ? 'Probando…' : '⚡ Probar conexión'}</button>}
            <span className="mf-hint">
              {stats?.pending ? `${stats.pending} producto(s) con cambios pendientes de enviar.` : 'Todo está sincronizado.'}
              {!channel.api_key_hint && ' Faltan las credenciales: añádelas en Configuración.'}
            </span>
          </div>
          {syncReport && syncReport.results.some((r) => !r.ok) && (
            <div style={{ marginTop: 10, maxHeight: 140, overflowY: 'auto', fontSize: 12 }}>
              {syncReport.results.filter((r) => !r.ok).map((r, i) => (
                <div key={i} className="ie-error-text"><code>{r.sku}</code>: {r.message}</div>
              ))}
            </div>
          )}
          <div className="mf-hint" style={{ marginTop: 8 }}>
            Al publicar, los productos quedan «Pendientes» hasta sincronizar. Los cambios posteriores en un producto publicado también quedan pendientes.
          </div>
        </>
      )}

      <div className="modal-section-title">Feed de productos</div>
      {!channel.feed_enabled ? (
        <div className="mf-hint">El feed está desactivado. Actívalo en {canWrite ? <button type="button" onClick={() => onEdit(channel)} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', padding: 0, fontSize: 'inherit' }}>Configuración</button> : 'Configuración'} para que la plataforma pueda descargar los productos.</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <code style={{ flex: 1, fontFamily: 'var(--font-dm-mono)', fontSize: 11, padding: '8px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</code>
            <button className="mini-btn" onClick={() => copy(url, 'URL del feed')}>Copiar URL</button>
          </div>
          {token ? (
            <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.3)', marginBottom: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--warning)', marginBottom: 6 }}>⚠ Copia el token ahora: no se volverá a mostrar.</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <code style={{ flex: 1, fontFamily: 'var(--font-dm-mono)', fontSize: 11, wordBreak: 'break-all' }}>{token}</code>
                <button className="mini-btn" onClick={() => copy(token, 'Token del feed')}>Copiar token</button>
              </div>
              <div className="mf-hint" style={{ marginTop: 8 }}>
                Uso: cabecera <code>Authorization: Bearer &lt;token&gt;</code>. Formatos: JSON, o CSV añadiendo <code>?format=csv</code>.
              </div>
            </div>
          ) : (
            <div className="mf-hint" style={{ marginBottom: 8 }}>
              {channel.feed_token_hint ? `Token activo ${channel.feed_token_hint}. ` : 'Aún no hay token: genera uno para activar el acceso. '}
              Se envía en la cabecera <code>Authorization: Bearer &lt;token&gt;</code>.
            </div>
          )}
          {canWrite && <button className="mini-btn" onClick={rotate}>{channel.feed_token_hint ? '↻ Regenerar token' : '🔑 Generar token'}</button>}
          <div className="mf-hint" style={{ marginTop: 8 }}>
            El feed incluye los productos publicados en este canal{channel.only_published ? ' con estado «Publicado»' : ''}, sus atributos exportables visibles en el canal
            (<Link href="/atributos" style={{ color: 'var(--accent)' }}>configúralos en Atributos</Link>) y solo los idiomas del canal.
          </div>
        </>
      )}

      {canWrite && (
        <>
          <div className="modal-section-title">Publicar productos</div>
          <ProductPicker selected={toPublish} onChange={setToPublish} search={searchProducts} disabled={busy} />
          <button className="btn-primary" style={{ marginTop: 10 }} disabled={busy || !toPublish.length || channel.status === 'disabled'}
            onClick={() => run(toPublish.map((p) => p.id), true)}>
            {busy ? 'Publicando…' : `✓ Publicar ${toPublish.length || ''} en ${channel.name}`}
          </button>
          <div className="mf-hint" style={{ marginTop: 6 }}>Solo se publican los productos que cumplen compliance. Para publicar muchos a la vez, usa la selección múltiple en PDP.</div>
        </>
      )}

      <div className="modal-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span>Productos en el canal · {rows.length}{rows.length === 500 ? '+' : ''}</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 4, textTransform: 'none', letterSpacing: 0 }}>
          {(['all', 'published', 'unpublished'] as const).map((f) => (
            <button key={f} className={cn('pdp-lang-option', filter === f && 'active')} style={{ fontSize: 10, padding: '3px 8px' }} onClick={() => setFilter(f)}>
              {f === 'all' ? 'Todos' : f === 'published' ? 'Publicados' : 'No publicados'}
            </button>
          ))}
        </span>
      </div>
      {!shown.length ? (
        <div className="mf-hint">No hay productos {filter === 'all' ? 'en este canal todavía' : 'con este filtro'}.</div>
      ) : (
        <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
          {shown.map((r) => {
            const ps = PUBLISH_LABEL[r.publish_status] ?? PUBLISH_LABEL.pending;
            return (
              <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 110px 110px 90px', gap: 8, alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                <Link href={`/productos?abrir=${r.id}`} style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 11, color: 'var(--accent)' }}>{r.sku}</Link>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.error_message ?? r.name}>
                  {r.name}
                  {r.external_url && <a href={r.external_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', marginLeft: 6 }} title="Ver en la tienda">↗</a>}
                  {r.error_message && <span className="ie-error-text"> · {r.error_message}</span>}
                </span>
                <span>
                  <span className={cn('tag', ps.tag)}>{ps.label}</span>
                  {r.needs_sync && r.publish_status !== 'pending' && <span className="tag tag-amber" style={{ marginLeft: 4, fontSize: 9 }} title="Cambios pendientes de sincronizar">↻</span>}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>{timeAgo(r.updated_at)}</span>
                {canWrite && (
                  r.publish_status === 'published'
                    ? <button className="mini-btn" disabled={busy} onClick={() => run([r.id], false)}>Despublicar</button>
                    : <button className="mini-btn" disabled={busy || channel.status === 'disabled'} onClick={() => run([r.id], true)}>Publicar</button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
