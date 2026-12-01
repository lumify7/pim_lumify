'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { NewTicketModal, TICKET_CATEGORY, TICKET_COLS, TICKET_PRIORITY, TICKET_STATUS, TicketThread, type Ticket } from '@/components/help/Tickets';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Soporte para la empresa: sus tickets, nuevo ticket y conversación. */
export function SupportCenter() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const params = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [filter, setFilter] = useState<'active' | 'closed' | 'all'>('active');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase.from('support_tickets').select(TICKET_COLS)
      .eq('organization_id', user.organization.id).order('last_message_at', { ascending: false });
    setTickets((data ?? []) as Ticket[]);
    setLoading(false);
  }, [supabase, user.organization.id]);

  useEffect(() => {
    load();
    if (params.get('nuevo')) setCreating(true);
  }, [load, params]);

  const list = tickets.filter((t) => filter === 'all' || (filter === 'closed' ? ['resolved', 'closed'].includes(t.status) : !['resolved', 'closed'].includes(t.status)));
  const waiting = tickets.filter((t) => t.status === 'waiting_customer').length;
  const open = tickets.find((t) => t.id === openId) ?? null;

  return (
    <div className="page" style={{ maxWidth: 1000 }}>
      <ModulePageHeader icon="🎧" iconBg="rgba(245,158,11,0.12)" title="Soporte"
        subtitle={<><Link href="/ayuda" style={{ color: 'var(--accent)' }}>Centro de ayuda</Link> · Tickets de {user.organization.name}</>}
        actions={<button className="btn-primary" onClick={() => setCreating(true)}>+ Nuevo ticket</button>} />

      {waiting > 0 && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)', marginBottom: 14, fontSize: 13 }}>
          💬 Tienes {waiting} ticket(s) con respuesta del equipo de soporte esperando tu respuesta.
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {([['active', 'Abiertos'], ['closed', 'Resueltos'], ['all', 'Todos']] as const).map(([k, l]) => (
          <button key={k} className={cn('pdp-lang-option', filter === k && 'active')} style={{ fontSize: 11 }} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>

      <div className="pdp-table-wrap">
        <table className="data-table">
          <thead><tr><th>#</th><th>Asunto</th><th>Tipo</th><th>Prioridad</th><th>Estado</th><th>Última actividad</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={6} style={{ color: 'var(--text-muted)' }}>Cargando…</td></tr> : !list.length ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 28 }}>
                {tickets.length ? 'No hay tickets con este filtro.' : 'Aún no has abierto ningún ticket. Antes de hacerlo, quizá la respuesta esté en la documentación.'}
              </td></tr>
            ) : list.map((t) => (
              <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                <td style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--text-muted)' }}>#{t.number}</td>
                <td style={{ fontWeight: t.status === 'waiting_customer' ? 600 : 400 }}>{t.subject}</td>
                <td style={{ fontSize: 12 }}>{TICKET_CATEGORY[t.category]}</td>
                <td><span className={cn('tag', TICKET_PRIORITY[t.priority]?.tag)}>{TICKET_PRIORITY[t.priority]?.label}</span></td>
                <td><span className={cn('tag', TICKET_STATUS[t.status]?.tag)}>{TICKET_STATUS[t.status]?.label}</span></td>
                <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{timeAgo(t.last_message_at)}{t.last_message_by_staff ? ' · soporte' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TicketThread ticket={open} staff={false} onClose={() => setOpenId(null)} onChanged={load} />
      <NewTicketModal open={creating} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); load().then(() => setOpenId(id)); }} />
    </div>
  );
}
