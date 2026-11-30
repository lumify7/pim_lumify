'use client';

import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/attributes/AttributeBadges';
import type { Attribute, AttributeGroup, ChannelRef } from '@/lib/attributes';

const yesNo = (v: boolean) => (v ? <span className="attr-tag attr-tag-flag">Sí</span> : 'No');

export function AttributeViewModal({
  attribute, groups, channels, usage, onClose,
}: {
  attribute: Attribute | null;
  groups: AttributeGroup[];
  channels: ChannelRef[];
  usage: number;
  onClose: () => void;
}) {
  const a = attribute;
  const ch = !a ? '' : a.all_channels ? 'Todos los canales'
    : a.channel_ids.map((id) => channels.find((c) => c.id === id)?.name).filter(Boolean).join(', ') || '—';

  return (
    <Modal open={Boolean(a)} onClose={onClose} title={a?.name ?? ''} subtitle={a ? `Vista de solo lectura — ${a.code}` : ''}>
      {a && (
        <>
          <div className="view-row"><span className="view-label">Código</span><span className="view-val"><code style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--accent)' }}>{a.code}</code></span></div>
          <div className="view-row"><span className="view-label">Nombre</span><span className="view-val">{a.name}</span></div>
          {Object.keys(a.labels).length > 0 && (
            <div className="view-row"><span className="view-label">Traducciones</span><span className="view-val" style={{ color: 'var(--text-secondary)' }}>
              {Object.entries(a.labels).map(([l, v]) => `${l}: ${v}`).join(' · ')}
            </span></div>
          )}
          <div className="view-row"><span className="view-label">Descripción</span><span className="view-val" style={{ color: 'var(--text-secondary)' }}>{a.description || '—'}</span></div>
          <div className="view-row"><span className="view-label">Tipo</span><span className="view-val"><span className="attr-tag">{a.type}</span></span></div>
          <div className="view-row"><span className="view-label">Grupo</span><span className="view-val">{groups.find((g) => g.id === a.group_id)?.name ?? 'Sin grupo'}</span></div>
          <div className="view-row"><span className="view-label">Nivel</span><span className="view-val">{a.level}</span></div>
          <div className="view-row"><span className="view-label">Estado</span><span className="view-val"><StatusBadge status={a.status} /></span></div>
          <div className="view-row"><span className="view-label">Obligatorio</span><span className="view-val">{yesNo(a.is_required)}</span></div>
          <div className="view-row"><span className="view-label">Filtrable</span><span className="view-val">{yesNo(a.is_filterable)}</span></div>
          <div className="view-row"><span className="view-label">Visible en PDP</span><span className="view-val">{yesNo(a.is_pdp_visible)}</span></div>
          <div className="view-row"><span className="view-label">Exportable</span><span className="view-val">{yesNo(a.is_exportable)}</span></div>
          <div className="view-row"><span className="view-label">Traducible</span><span className="view-val">{yesNo(a.is_localizable)}</span></div>
          <div className="view-row"><span className="view-label">Canales</span><span className="view-val" style={{ color: 'var(--text-secondary)' }}>{ch}</span></div>
          {a.regulation && (
            <div className="view-row"><span className="view-label">Regulación</span><span className="view-val"><span className="attr-tag attr-tag-reg">⚖ {a.regulation}</span></span></div>
          )}
          <div className="view-row"><span className="view-label">En uso</span><span className="view-val">{usage} producto(s) con valor</span></div>
          {a.options.length > 0 && (
            <div className="view-row" style={{ alignItems: 'flex-start' }}>
              <span className="view-label">Opciones ({a.options.length})</span>
              <span className="view-val">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                  {a.options.map((o) => (
                    <span key={o.value} style={{ fontSize: 11 }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, background: 'var(--accent-soft)', color: 'var(--accent)', fontFamily: 'var(--font-dm-mono)' }}>{o.value}</span>{' '}
                      <span style={{ color: 'var(--text-secondary)' }}>{o.label}</span>
                      {o.labels && Object.keys(o.labels).length > 0 && (
                        <span style={{ color: 'var(--text-muted)' }}> ({Object.entries(o.labels).map(([l, v]) => `${l}: ${v}`).join(', ')})</span>
                      )}
                    </span>
                  ))}
                </div>
              </span>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
