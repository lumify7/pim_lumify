'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/hooks/useToast';
import { MODULES } from '@/lib/modules';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

export type Ticket = {
  id: string; number: number; organization_id: string; subject: string; category: string; priority: string; module: string | null;
  status: string; created_at: string; last_message_at: string; last_message_by_staff: boolean; resolved_at: string | null;
  assigned_to: string | null; first_response_at: string | null;
};
type Message = { id: number; author_name: string | null; is_staff: boolean; body: string; created_at: string };

export const TICKET_STATUS: Record<string, { label: string; tag: string }> = {
  open: { label: 'Abierto', tag: 'tag-amber' },
  in_progress: { label: 'En curso', tag: 'tag-blue' },
  waiting_customer: { label: 'Esperando tu respuesta', tag: 'tag-indigo' },
  resolved: { label: 'Resuelto', tag: 'tag-green' },
  closed: { label: 'Cerrado', tag: 'tag-gray' },
};
export const TICKET_CATEGORY: Record<string, string> = {
  question: 'Consulta', bug: 'Error / incidencia', feature: 'Sugerencia', data: 'Datos / importación', billing: 'Facturación', other: 'Otro',
};
export const TICKET_PRIORITY: Record<string, { label: string; tag: string }> = {
  low: { label: 'Baja', tag: 'tag-gray' }, normal: { label: 'Normal', tag: 'tag-blue' },
  high: { label: 'Alta', tag: 'tag-amber' }, urgent: { label: 'Urgente', tag: 'tag-red' },
};
/** Para el equipo de soporte, «esperando respuesta» es del cliente. */
export const staffStatusLabel = (s: string) => (s === 'waiting_customer' ? 'Esperando al cliente' : TICKET_STATUS[s]?.label ?? s);

export const TICKET_COLS = 'id, number, organization_id, subject, category, priority, module, status, created_at, last_message_at, last_message_by_staff, resolved_at, assigned_to, first_response_at';

/** Conversación de un ticket con respuesta y acciones de estado. */
export function TicketThread({ ticket, staff, orgName, onClose, onChanged }: {
  ticket: Ticket | null; staff: boolean; orgName?: string; onClose: () => void; onChanged: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!ticket) return;
    const { data } = await supabase.from('support_messages').select('id, author_name, is_staff, body, created_at').eq('ticket_id', ticket.id).order('created_at');
    setMessages(data ?? []);
  }, [supabase, ticket]);

  useEffect(() => {
    setReply('');
    load();
  }, [load]);

  if (!ticket) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const t = ticket;

  async function send() {
    if (!reply.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc('add_ticket_message', { p_ticket: t.id, p_body: reply });
    setBusy(false);
    if (error) return toast('No se ha podido enviar', error.message, 'error');
    setReply('');
    await load();
    onChanged();
  }

  async function status(s: string) {
    setBusy(true);
    const { error } = await supabase.rpc('set_ticket_status', { p_ticket: t.id, p_status: s });
    setBusy(false);
    if (error) return toast('No se ha podido cambiar el estado', error.message, 'error');
    toast('Estado actualizado', staff ? staffStatusLabel(s) : TICKET_STATUS[s].label);
    onChanged();
  }

  async function adminUpdate(patch: { p_priority?: string; p_assign_to_me?: boolean }) {
    const { error } = await supabase.rpc('admin_update_ticket', { p_ticket: t.id, ...patch });
    if (error) return toast('No se ha podido actualizar', error.message, 'error');
    onChanged();
  }

  const closed = t.status === 'resolved' || t.status === 'closed';
  const moduleLabel = MODULES.find((m) => m.id === t.module)?.label;

  return (
    <Modal open onClose={() => !busy && onClose()} width={760} title={`#${t.number} · ${t.subject}`}
      subtitle={`${orgName ? `${orgName} · ` : ''}${TICKET_CATEGORY[t.category] ?? t.category}${moduleLabel ? ` · ${moduleLabel}` : ''} · abierto ${timeAgo(t.created_at).toLowerCase()}`}
      footer={
        <>
          {staff ? (
            <>
              <select className="pdp-filter-select" value={t.status} onChange={(e) => status(e.target.value)} disabled={busy} aria-label="Estado" style={{ marginRight: 'auto' }}>
                {Object.keys(TICKET_STATUS).map((s) => <option key={s} value={s}>{staffStatusLabel(s)}</option>)}
              </select>
              <select className="pdp-filter-select" value={t.priority} onChange={(e) => adminUpdate({ p_priority: e.target.value })} aria-label="Prioridad">
                {Object.entries(TICKET_PRIORITY).map(([k, v]) => <option key={k} value={k}>Prioridad {v.label.toLowerCase()}</option>)}
              </select>
              {!t.assigned_to && <button className="btn-secondary" onClick={() => adminUpdate({ p_assign_to_me: true })}>Asignármelo</button>}
            </>
          ) : closed
            ? <button className="btn-secondary" style={{ marginRight: 'auto' }} disabled={busy} onClick={() => status('open')}>Reabrir</button>
            : <button className="btn-secondary" style={{ marginRight: 'auto' }} disabled={busy} onClick={() => status('closed')}>✓ Marcar como resuelto y cerrar</button>}
          <button className="btn-primary" onClick={onClose}>Cerrar</button>
        </>
      }>
      <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
        <span className={cn('tag', TICKET_STATUS[t.status]?.tag)}>{staff ? staffStatusLabel(t.status) : TICKET_STATUS[t.status]?.label}</span>
        <span className={cn('tag', TICKET_PRIORITY[t.priority]?.tag)}>Prioridad {TICKET_PRIORITY[t.priority]?.label.toLowerCase()}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 380, overflowY: 'auto', marginBottom: 14 }}>
        {messages.map((m) => (
          <div key={m.id} style={{
            alignSelf: m.is_staff === staff ? 'flex-end' : 'flex-start', maxWidth: '85%', padding: '10px 12px', borderRadius: 10,
            background: m.is_staff ? 'rgba(99,102,241,0.12)' : 'var(--bg-surface)', border: '1px solid var(--border)',
          }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
              {m.is_staff ? '🎧 ' : ''}{m.author_name ?? '—'} · <span title={new Date(m.created_at).toLocaleString('es-ES')}>{timeAgo(m.created_at)}</span>
            </div>
            <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{m.body}</div>
          </div>
        ))}
      </div>
      <textarea className="mf-textarea" style={{ minHeight: 80 }} placeholder={closed && !staff ? 'Escribe para reabrir el ticket…' : 'Escribe tu respuesta…'}
        value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Respuesta" />
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn-primary" disabled={busy || !reply.trim()} onClick={send}>{busy ? 'Enviando…' : staff ? 'Responder al cliente' : 'Enviar'}</button>
      </div>
    </Modal>
  );
}

/** Formulario para abrir un ticket. */
export function NewTicketModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('question');
  const [priority, setPriority] = useState('normal');
  const [module, setModule] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubject(''); setBody(''); setCategory('question'); setPriority('normal'); setModule(''); setError(null);
  }, [open]);

  async function submit() {
    if (subject.trim().length < 3) return setError('Escribe un asunto (mínimo 3 caracteres).');
    if (!body.trim()) return setError('Describe tu consulta o el problema.');
    setBusy(true);
    const { data, error: err } = await supabase.rpc('create_ticket', {
      p_subject: subject.trim(), p_body: body.trim(), p_category: category, p_priority: priority, p_module: module || undefined,
    });
    setBusy(false);
    if (err) return setError(err.message);
    toast('Ticket enviado', 'Te responderemos lo antes posible. Puedes seguir su estado aquí.');
    onCreated(data as string);
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={640} title="Contactar con soporte" subtitle="Cuéntanos qué necesitas; cuanto más detalle, antes lo resolvemos"
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Enviando…' : 'Enviar ticket'}</button>
        </>
      }>
      <div className="mf-group"><label className="mf-label" htmlFor="tk-subject">Asunto *</label>
        <input className="mf-input" id="tk-subject" autoFocus maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ej: Error al importar el CSV de productos" /></div>
      <div className="modal-grid-2" style={{ marginTop: 12, gridTemplateColumns: '1fr 1fr 1fr' }}>
        <div className="mf-group"><label className="mf-label" htmlFor="tk-cat">Tipo</label>
          <select className="mf-select" id="tk-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            {Object.entries(TICKET_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div className="mf-group"><label className="mf-label" htmlFor="tk-mod">Módulo</label>
          <select className="mf-select" id="tk-mod" value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="">General</option>
            {MODULES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select></div>
        <div className="mf-group"><label className="mf-label" htmlFor="tk-pri">Prioridad</label>
          <select className="mf-select" id="tk-pri" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {Object.entries(TICKET_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select></div>
      </div>
      <div className="mf-group" style={{ marginTop: 12 }}><label className="mf-label" htmlFor="tk-body">Descripción *</label>
        <textarea className="mf-textarea" id="tk-body" style={{ minHeight: 140 }} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={'Qué estabas haciendo, qué esperabas y qué ha pasado.\nSi es un error, copia el mensaje exacto.\nNo incluyas contraseñas ni claves.'} /></div>
    </Modal>
  );
}
