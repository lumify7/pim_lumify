'use client';

import { useCallback, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ChannelFormModal } from '@/components/channels/ChannelFormModal';
import { ChannelDetailModal } from '@/components/channels/ChannelDetailModal';
import { useChannels } from '@/hooks/useChannels';
import { useProductSearch } from '@/hooks/useProductSearch';
import { useToast } from '@/hooks/useToast';
import { CHANNEL_STATUSES, CHANNEL_TYPES, STORE_CONNECTORS, type Channel, type ChannelInput } from '@/lib/channels';
import { formatNumber, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

const GRID = '180px 120px 1fr 90px 110px 120px 150px';
const head = { padding: '10px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.5px', color: 'var(--text-muted)' } as const;

export function ChannelsModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const ch = useChannels();
  const searchProducts = useProductSearch();
  const [editing, setEditing] = useState<{ channel: Channel | null } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Channel | null>(null);

  const channelProducts = useCallback((id: string) => ch.channelProducts(id), [ch.channelProducts]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(input: ChannelInput, id: string | null, credentials?: { apiKey: string; apiSecret: string }) {
    const res = await ch.saveChannel(input, id, credentials);
    if (!res.error) toast(id ? 'Canal actualizado' : 'Canal creado', input.name);
    return res;
  }

  const active = ch.channels.filter((c) => c.status !== 'disabled');
  const totalPublished = Object.values(ch.stats).reduce((s, x) => s + x.published, 0);
  const detail = ch.channels.find((c) => c.id === detailId) ?? null;

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="⊕" iconBg="rgba(239,68,68,0.12)" title="Canales & Conectividad"
        subtitle="Configuración de canales, locales, credenciales y feeds de publicación"
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            {canWrite && <button className="btn-primary" onClick={() => setEditing({ channel: null })}>+ Nuevo canal</button>}
          </>
        } />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(active.length)}</div><div className="stat-chip-lbl">Canales activos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(ch.channels.filter((c) => c.status === 'connected').length)}</div><div className="stat-chip-lbl">Conectados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(ch.channels.filter((c) => c.status === 'pending').length)}</div><div className="stat-chip-lbl">Sync pendiente</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(totalPublished)}</div><div className="stat-chip-lbl">Publicaciones</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(Object.values(ch.stats).reduce((n, x) => n + x.pending, 0))}</div><div className="stat-chip-lbl">Por sincronizar</div></div>
      </div>

      {ch.error && <div className="mf-error" style={{ marginBottom: 12 }}>{ch.error}</div>}

      <div className="pdp-table-wrap" style={{ overflowX: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: GRID, background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', minWidth: 900 }}>
          {['Canal', 'Conector', 'Endpoint / URL', 'Locales', 'Ult. sync', 'Estado', ''].map((h, i) => <div key={i} style={head}>{h}</div>)}
        </div>
        {ch.loading ? (
          <div className="table-empty-state" style={{ padding: 24, color: 'var(--text-muted)', fontSize: 13 }}>Cargando canales…</div>
        ) : !ch.channels.length ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Aún no hay canales. {canWrite && <button className="btn-primary" style={{ marginLeft: 8 }} onClick={() => setEditing({ channel: null })}>+ Crear el primero</button>}
          </div>
        ) : ch.channels.map((c) => {
          const st = CHANNEL_STATUSES.find((s) => s.value === c.status)!;
          const type = CHANNEL_TYPES.find((t) => t.value === c.type);
          const s = ch.stats[c.id];
          return (
            <div key={c.id} style={{ display: 'grid', gridTemplateColumns: GRID, borderBottom: '1px solid var(--border)', minWidth: 900, alignItems: 'center' }}>
              <div style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => setDetailId(c.id)}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{type?.icon} {c.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {formatNumber(s?.published ?? 0)} publicados
                  {s?.pending ? <span style={{ color: 'var(--warning)' }}> · {formatNumber(s.pending)} por sincronizar</span> : null}
                  {s?.errors ? <span style={{ color: 'var(--danger)' }}> · {formatNumber(s.errors)} con error</span> : null}
                </div>
              </div>
              <div style={{ padding: '12px 14px' }}>
                {c.connector_kind !== 'none'
                  ? <span className="tag tag-green" style={{ fontSize: 10 }} title="Conector nativo">{STORE_CONNECTORS[c.connector_kind].icon} {STORE_CONNECTORS[c.connector_kind].label}</span>
                  : c.connector ? <span className="tag tag-indigo" style={{ fontSize: 10 }}>{c.connector}</span> : <span style={{ color: 'var(--text-muted)' }}>—</span>}
              </div>
              <div style={{ padding: '12px 14px', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-dm-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.endpoint_url ?? ''}>
                {c.endpoint_url || '—'}{c.api_key_hint && <span title="Credenciales guardadas en Vault"> · 🔐</span>}
              </div>
              <div style={{ padding: '12px 14px', fontSize: 11, color: 'var(--text-secondary)' }}>{c.locales.join(', ')}</div>
              <div style={{ padding: '12px 14px', fontSize: 11, color: 'var(--text-muted)' }} title={c.last_sync_at ? new Date(c.last_sync_at).toLocaleString('es-ES') : 'El feed aún no se ha descargado'}>
                {c.last_sync_at ? timeAgo(c.last_sync_at) : 'Nunca'}
              </div>
              <div style={{ padding: '12px 14px' }}>
                <span className={cn('tag', st.tag)}>{st.label}</span>
                {c.feed_enabled && <span className="tag tag-blue" style={{ marginLeft: 4, fontSize: 9 }} title="Feed activo">FEED</span>}
              </div>
              <div style={{ padding: '12px 14px', display: 'flex', gap: 5 }}>
                <button className="mini-btn" onClick={() => setDetailId(c.id)}>Productos</button>
                {canWrite && <button className="mini-btn" onClick={() => setEditing({ channel: c })}>Config</button>}
                {canWrite && <button className="mini-btn" onClick={() => setDeleting(c)} aria-label={`Eliminar ${c.name}`}>✕</button>}
              </div>
            </div>
          );
        })}
      </div>

      <ChannelFormModal open={Boolean(editing)} channel={editing?.channel ?? null} existingNames={ch.channels.map((c) => c.name)}
        onClose={() => setEditing(null)} onSave={save} onClearCredentials={ch.clearCredentials} />

      <ChannelDetailModal channel={detail} stats={detail ? ch.stats[detail.id] : undefined} canWrite={canWrite}
        onClose={() => setDetailId(null)} onEdit={(c) => { setDetailId(null); setEditing({ channel: c }); }}
        rotateFeedToken={ch.rotateFeedToken} publish={ch.publish} channelProducts={channelProducts} searchProducts={searchProducts}
        testConnection={ch.testConnection} syncChannel={ch.syncChannel} />

      <ConfirmDialog open={Boolean(deleting)} title={`Eliminar el canal "${deleting?.name}"`}
        message="Se borrarán sus publicaciones, credenciales y el acceso al feed. Los productos no se eliminan."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          const err = await ch.deleteChannel(deleting.id);
          if (err) toast('No se ha podido eliminar', err, 'error');
          else toast('Canal eliminado', deleting.name);
          setDeleting(null);
        }} />
    </div>
  );
}
