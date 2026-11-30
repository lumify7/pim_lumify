'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { IoLog } from '@/hooks/useImportExport';
import type { IoProfile } from '@/lib/importExport';
import { timeAgo } from '@/lib/format';

const TYPE_LABEL: Record<IoLog['type'], string> = { import: 'Importación', export: 'Exportación', template: 'Plantilla' };
const PREFIX: Record<IoLog['type'], string> = { import: '#IMP-', export: '#EXP-', template: '#PLT-' };
const ENTITY_LABEL: Record<string, string> = { products: 'Productos', categories: 'Categorías', attributes: 'Atributos', attribute_options: 'Opciones de atributo' };
const GRID = '110px 110px 80px 80px 1fr 140px';
const cell = { padding: '10px 14px', fontSize: 12 } as const;
const head = { padding: '10px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.5px', color: 'var(--text-muted)' } as const;

export function IoHistory({ logs, profiles }: { logs: IoLog[]; profiles: IoProfile[] }) {
  const profileName = (id: string | null) => profiles.find((p) => p.id === id)?.name;
  const [open, setOpen] = useState<IoLog | null>(null);
  const shown = logs.slice(0, 50);

  return (
    <div className="ie-history-wrap">
      <div className="ie-history-title">Historial de operaciones</div>
      {!shown.length ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>Todavía no se ha realizado ninguna operación.</div>
      ) : (
        <div className="pdp-table-wrap" style={{ overflowX: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: GRID, background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', minWidth: 640 }}>
            {['ID', 'Tipo', 'OK', 'Errores', 'Detalle', 'Fecha'].map((h) => <div key={h} style={head}>{h}</div>)}
          </div>
          {shown.map((l) => (
            <div key={l.id} role={l.errors.length ? 'button' : undefined} tabIndex={l.errors.length ? 0 : undefined}
              onClick={() => l.errors.length && setOpen(l)}
              onKeyDown={(e) => e.key === 'Enter' && l.errors.length && setOpen(l)}
              title={l.errors.length ? 'Ver errores' : undefined}
              style={{ display: 'grid', gridTemplateColumns: GRID, borderBottom: '1px solid var(--border)', minWidth: 640, cursor: l.errors.length ? 'pointer' : 'default' }}>
              <div style={{ ...cell, fontFamily: 'var(--font-dm-mono)', color: 'var(--accent)' }}>{PREFIX[l.type]}{l.id.slice(0, 4).toUpperCase()}</div>
              <div style={cell}>{TYPE_LABEL[l.type]}</div>
              <div style={cell}>{l.type === 'import' || l.rows_ok ? <span className="tag tag-green">{l.rows_ok} OK</span> : null}</div>
              <div style={cell}>{l.rows_error > 0 ? <span className="tag tag-red">{l.rows_error} err</span> : null}</div>
              <div style={{ ...cell, color: 'var(--text-secondary)' }}>
                {ENTITY_LABEL[l.entity] ?? l.entity}{profileName(l.profile_id) ? ` · ${profileName(l.profile_id)}` : ''}{l.file_name ? ` · ${l.file_name}` : ''}
                {l.user_name && <span style={{ color: 'var(--text-muted)' }}> · {l.user_name}</span>}
              </div>
              <div style={{ ...cell, color: 'var(--text-muted)' }} title={new Date(l.created_at).toLocaleString('es-ES')}>{timeAgo(l.created_at)}</div>
            </div>
          ))}
        </div>
      )}

      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title="Filas con error"
        subtitle={open ? `${open.file_name ?? ''} · ${open.rows_error} error(es)${open.errors.length < open.rows_error ? ` (se muestran ${open.errors.length})` : ''}` : ''}
        footer={<button className="btn-secondary" onClick={() => setOpen(null)}>Cerrar</button>}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {open?.errors.map((e, i) => (
            <div key={i} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              {e.line != null && <span style={{ color: 'var(--text-muted)' }}>Fila {e.line} · </span>}
              <code style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--accent)' }}>{e.key ?? e.sku ?? e.code ?? ''}</code>{' '}
              <span className="ie-error-text">{e.message ?? e.reason}</span>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
