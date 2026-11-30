'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import type { Person, RoleRef } from '@/hooks/useWorkflows';
import { timeAgo } from '@/lib/format';
import { CHECKS, EVENT_LABEL, PRIORITY, STATUS, isMine, isOverdue, type Workflow, type WorkflowEvent } from '@/lib/workflows';
import { cn } from '@/lib/utils';

export function WorkflowDetailModal({
  workflow, people, roles, canManage, onClose, act, events, onDelete,
}: {
  workflow: Workflow | null;
  people: Person[];
  roles: RoleRef[];
  canManage: boolean;
  onClose: () => void;
  act: (id: string, action: string, comment?: string, userId?: string | null) => Promise<string | null>;
  events: (id: string) => Promise<WorkflowEvent[]>;
  onDelete: (w: Workflow) => void;
}) {
  const user = useCurrentUser();
  const toast = useToast();
  const [comment, setComment] = useState('');
  const [history, setHistory] = useState<WorkflowEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [assignee, setAssignee] = useState('');

  useEffect(() => {
    setComment('');
    setAssignee(workflow?.assigned_to ?? '');
    if (workflow) events(workflow.id).then(setHistory);
  }, [workflow?.id, workflow?.updated_at, workflow?.stage_index, workflow?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!workflow) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const w = workflow;
  const closed = Boolean(w.completed_at);
  const mine = isMine(w, user.id, user.role.id);
  const canAct = !closed && (canManage || mine);
  const stage = w.stages[w.stage_index];
  const personName = (id: string | null) => people.find((p) => p.id === id)?.name ?? null;
  const roleName = (id: string | null | undefined) => roles.find((r) => r.id === id)?.name ?? null;
  const assignedLabel = personName(w.assigned_to) ?? (w.assigned_role ? `Rol ${roleName(w.assigned_role)}` : 'Cualquiera con permiso');

  async function run(action: string, ok: string, needsComment = false) {
    if (needsComment && !comment.trim()) return toast('Falta el motivo', 'Escribe un comentario explicando el motivo.', 'error');
    setBusy(true);
    const err = await act(w.id, action, comment.trim() || undefined, action === 'reassign' ? (assignee || null) : undefined);
    setBusy(false);
    if (err) return toast('No se ha podido completar', err, 'error');
    toast(ok, w.name);
    setComment('');
  }

  return (
    <Modal open onClose={() => !busy && onClose()} width={780} title={w.name}
      subtitle={`${w.product ? `${w.product.sku} · ${w.product.name}` : 'Sin producto'} · iniciado ${timeAgo(w.created_at).toLowerCase()}`}
      footer={
        <>
          {canManage && <button className="btn-secondary" style={{ marginRight: 'auto', color: 'var(--danger)' }} onClick={() => onDelete(w)} disabled={busy}>Eliminar</button>}
          <button className="btn-primary" onClick={onClose}>Cerrar</button>
        </>
      }>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        <span className={cn('tag', STATUS[w.status].tag)}>{STATUS[w.status].label}</span>
        <span className={cn('tag', PRIORITY[w.priority].tag)}>Prioridad {PRIORITY[w.priority].label.toLowerCase()}</span>
        {isOverdue(w) && <span className="tag tag-red">⏰ Etapa vencida</span>}
        {w.due_date && <span className="tag tag-gray">Fecha límite {new Date(w.due_date).toLocaleDateString('es-ES')}</span>}
        {w.on_complete === 'publish' && <span className="tag tag-gray">Publica el producto al terminar</span>}
        {w.product && <Link href={`/productos?abrir=${w.product.id}`} className="tag tag-indigo">Abrir ficha ↗</Link>}
      </div>

      {/* Etapas */}
      <div className="ie-steps" style={{ marginBottom: 16, overflowX: 'auto' }}>
        {w.stages.map((s, i) => {
          const done = w.status === 'approved' || i < w.stage_index;
          const active = !closed && i === w.stage_index;
          return (
            <div key={i} style={{ display: 'contents' }}>
              {i > 0 && <div className={cn('ie-step-line', done && 'done')} />}
              <div className={cn('ie-step', done && 'done', active && 'active')} title={roleName(s.role_id) ?? personName(s.user_id ?? null) ?? ''}>
                <div className="ie-step-num">{done ? '✓' : i + 1}</div>
                <div className="ie-step-label">{s.name}</div>
              </div>
            </div>
          );
        })}
      </div>

      {!closed && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-title">Etapa actual: {w.current_stage}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 10 }}>
            <span>Asignada a: <strong>{assignedLabel}</strong>{mine && ' (tú)'}</span>
            {w.stage_due_at && <span style={{ color: isOverdue(w) ? 'var(--danger)' : undefined }}>Vence: {new Date(w.stage_due_at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</span>}
          </div>
          {stage?.checks?.length ? (
            <div style={{ fontSize: 12, marginBottom: 10 }}>
              Para aprobar se exige: {stage.checks.map((c) => CHECKS.find((x) => x.value === c)?.label).join(' · ')}
            </div>
          ) : null}

          {canAct ? (
            <>
              <textarea className="mf-textarea" style={{ minHeight: 60 }} placeholder="Comentario (obligatorio para devolver, rechazar o bloquear)"
                value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Comentario" />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                {w.status === 'blocked' ? (
                  <button className="btn-primary" disabled={busy} onClick={() => run('unblock', 'Workflow desbloqueado')}>Desbloquear</button>
                ) : (
                  <button className="btn-primary" disabled={busy} onClick={() => run('approve', w.stage_index + 1 < w.stages.length ? 'Etapa aprobada' : 'Workflow completado')}>
                    ✓ Aprobar{w.stage_index + 1 < w.stages.length ? ` y pasar a «${w.stages[w.stage_index + 1].name}»` : ' y finalizar'}
                  </button>
                )}
                {w.stage_index > 0 && <button className="btn-secondary" disabled={busy} onClick={() => run('return', 'Devuelto a la etapa anterior', true)}>↩ Devolver</button>}
                {w.status !== 'blocked' && <button className="btn-secondary" disabled={busy} onClick={() => run('block', 'Workflow bloqueado', true)}>⏸ Bloquear</button>}
                <button className="btn-secondary" style={{ color: 'var(--danger)' }} disabled={busy} onClick={() => run('reject', 'Workflow rechazado', true)}>✕ Rechazar</button>
              </div>
              {canManage && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                  <select className="mf-select" style={{ maxWidth: 260 }} value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Reasignar a">
                    <option value="">{w.assigned_role ? `Rol ${roleName(w.assigned_role)} (sin persona)` : 'Sin persona concreta'}</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button className="mini-btn" disabled={busy || assignee === (w.assigned_to ?? '')} onClick={() => run('reassign', 'Etapa reasignada')}>Reasignar</button>
                </div>
              )}
            </>
          ) : (
            <div className="mf-hint">Esta etapa está asignada a {assignedLabel}. Puedes dejar un comentario.</div>
          )}
        </div>
      )}

      {(closed || !canAct) && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <input className="mf-input" placeholder="Añadir un comentario…" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Comentario" />
          <button className="btn-secondary" disabled={busy || !comment.trim()} onClick={() => run('comment', 'Comentario añadido')}>Comentar</button>
        </div>
      )}

      <div className="modal-section-title">Historial</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {history.map((e) => (
          <div key={e.id} style={{ display: 'flex', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
            <span style={{ color: 'var(--text-muted)', width: 110, flexShrink: 0 }} title={new Date(e.created_at).toLocaleString('es-ES')}>{timeAgo(e.created_at)}</span>
            <div style={{ flex: 1 }}>
              <strong>{EVENT_LABEL[e.action] ?? e.action}</strong>
              {e.from_stage && e.to_stage && e.from_stage !== e.to_stage ? <> · {e.from_stage} → {e.to_stage}</> : e.to_stage ? <> · {e.to_stage}</> : null}
              {personName(e.user_id) && <span style={{ color: 'var(--text-muted)' }}> · {personName(e.user_id)}</span>}
              {e.comment && <div style={{ color: 'var(--text-secondary)', marginTop: 3, whiteSpace: 'pre-wrap' }}>“{e.comment}”</div>}
            </div>
          </div>
        ))}
        {!history.length && <div className="mf-hint">Sin actividad todavía.</div>}
      </div>
    </Modal>
  );
}
