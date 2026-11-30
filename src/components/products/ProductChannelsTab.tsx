'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { friendlyChannelError, type PublishResult } from '@/hooks/useChannels';
import { CHANNEL_STATUSES, CHANNEL_TYPES } from '@/lib/channels';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

type Row = {
  id: string; name: string; type: string; status: string; locales: string[];
  publish?: { status: string; published_at: string | null; error_message: string | null; updated_at: string; external_url: string | null; needs_sync: boolean };
};

/** Pestaña «Canales» de la ficha: dónde está publicado el producto y publicar/despublicar. */
export function ProductChannelsTab({
  productId, publishable, canWrite, onChanged,
}: {
  productId: string;
  publishable: boolean;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const orgId = useCurrentUser().organization.id;
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [chs, pubs] = await Promise.all([
      supabase.from('channels').select('id, name, type, status, locales').eq('organization_id', orgId).order('name'),
      supabase.from('product_channel_publish').select('channel_id, status, published_at, error_message, updated_at, external_url, needs_sync').eq('product_id', productId),
    ]);
    const byChannel = new Map((pubs.data ?? []).map((p) => [p.channel_id, p]));
    setRows((chs.data ?? []).map((c) => ({ ...c, publish: byChannel.get(c.id) })));
    setLoading(false);
  }, [supabase, orgId, productId]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(row: Row, on: boolean) {
    setBusy(row.id);
    const { data, error } = await supabase.rpc('publish_products', { p_channel: row.id, p_products: [productId], p_publish: on });
    setBusy(null);
    const res = (data ?? []) as unknown as PublishResult[];
    if (error) toast('No se ha podido completar', friendlyChannelError(error), 'error');
    else if (res[0] && !res[0].ok) toast(on ? 'No se ha podido publicar' : 'No se ha podido despublicar', res[0].message ?? '', 'error');
    else toast(on ? 'Publicado' : 'Despublicado', row.name);
    await load();
    onChanged();
  }

  if (loading) return <div className="mf-hint">Cargando canales…</div>;
  if (!rows.length) {
    return (
      <div className="mf-hint">
        Aún no hay canales. Créalos en <Link href="/canales" style={{ color: 'var(--accent)' }}>Canales</Link> para publicar este producto.
      </div>
    );
  }

  return (
    <>
      {!publishable && (
        <div style={{ fontSize: 12, color: 'var(--danger)', padding: '8px 10px', background: 'rgba(239,68,68,.08)', borderRadius: 6, marginBottom: 14 }}>
          🔒 Este producto no cumple compliance: no se puede publicar en ningún canal hasta corregirlo (pestaña ⚖️ Compliance).
        </div>
      )}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
        {rows.map((r) => {
          const type = CHANNEL_TYPES.find((t) => t.value === r.type);
          const cst = CHANNEL_STATUSES.find((s) => s.value === r.status);
          const published = r.publish?.status === 'published' || r.publish?.status === 'pending';
          return (
            <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 150px 110px', gap: 10, alignItems: 'center', padding: '10px 12px', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
              <div>
                <div style={{ fontWeight: 500 }}>{type?.icon} {r.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.locales.join(', ')} · <span className={cn('tag', cst?.tag)} style={{ fontSize: 9 }}>{cst?.label}</span></div>
              </div>
              <div>
                {r.publish?.status === 'published' ? <span className="tag tag-green">Publicado</span>
                  : r.publish?.status === 'pending' ? <span className="tag tag-amber" title="Se enviará a la tienda al sincronizar el canal">Pendiente</span>
                    : r.publish?.status === 'error' ? <span className="tag tag-red">Error</span>
                      : r.publish ? <span className="tag tag-gray">Despublicado</span>
                        : <span style={{ color: 'var(--text-muted)' }}>No publicado</span>}
                {r.publish?.needs_sync && r.publish.status === 'published' && <span className="tag tag-amber" style={{ marginLeft: 4, fontSize: 9 }} title="Cambios pendientes de sincronizar">↻</span>}
                {r.publish?.external_url && <a href={r.publish.external_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', marginLeft: 6 }} title="Ver en la tienda">↗</a>}
              </div>
              <div style={{ fontSize: 11, color: r.publish?.error_message ? 'var(--danger)' : 'var(--text-muted)' }}>
                {r.publish?.error_message ?? (r.publish ? timeAgo(r.publish.updated_at) : '—')}
              </div>
              <div>
                {canWrite && (published
                  ? <button className="mini-btn" disabled={busy === r.id} onClick={() => toggle(r, false)}>Despublicar</button>
                  : <button className="mini-btn" disabled={busy === r.id || !publishable || r.status === 'disabled'}
                      title={!publishable ? 'No cumple compliance' : r.status === 'disabled' ? 'Canal desactivado' : undefined}
                      onClick={() => toggle(r, true)}>{!publishable ? '🔒 ' : ''}Publicar</button>)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mf-hint" style={{ marginTop: 10 }}>
        Si el producto deja de cumplir compliance se despublica automáticamente de todos los canales.
      </div>
    </>
  );
}
