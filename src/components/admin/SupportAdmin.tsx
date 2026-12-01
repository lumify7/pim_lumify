'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { TICKET_CATEGORY, TICKET_COLS, TICKET_PRIORITY, TICKET_STATUS, TicketThread, staffStatusLabel, type Ticket } from '@/components/help/Tickets';
import { createClient } from '@/lib/supabase/client';
import { formatNumber, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

type Stats = { open: number; in_progress: number; waiting_customer: number; resolved_30d: number; urgent: number; avg_first_response_h: number | null };

/** Bandeja de soporte de la plataforma: todos los tickets de todas las empresas. */
export function SupportAdmin({ orgName }: { orgName: (id: string) => string }) {
  const supabase = useMemo(() => createClient(), []);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<'pending' | 'waiting_customer' | 'closed' | 'all'>('pending');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [t, s] = await Promise.all([
      supabase.from('support_tickets').select(TICKET_COLS).order('last_message_at', { ascending: false }).limit(500),
      supabase.rpc('support_stats'),
    ]);
    setTickets((t.data ?? []) as Ticket[]);
    setStats(s.data as unknown as Stats);
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const rank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
  const list = tickets
    .filter((t) => filter === 'all' || (filter === 'pending' ? ['open', 'in_progress'].includes(t.status) : filter === 'closed' ? ['resolved', 'closed'].includes(t.status) : t.status === filter))
    .sort((a, b) => (filter === 'pending' ? rank[a.priority] - rank[b.priority] : 0) || b.last_message_at.localeCompare(a.last_message_at));
  const open = tickets.find((t) => t.id === openId) ?? null;

  return (
    <div>
      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber((stats?.open ?? 0) + (stats?.in_progress ?? 0))}</div><div className="stat-chip-lbl">Por atender</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(stats?.urgent ?? 0)}</div><div className="stat-chip-lbl">Alta / urgente</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(stats?.waiting_customer ?? 0)}</div><div className="stat-chip-lbl">Esperando al cliente</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(stats?.resolved_30d ?? 0)}</div><div className="stat-chip-lbl">Resueltos (30 días)</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{stats?.avg_first_response_h == null ? '—' : `${stats.avg_first_response_h} h`}</div><div className="stat-chip-lbl">1ª respuesta media</div></div>
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {([['pending', 'Por atender'], ['waiting_customer', 'Esperando al cliente'], ['closed', 'Resueltos'], ['all', 'Todos']] as const).map(([k, l]) => (
          <button key={k} className={cn('pdp-lang-option', filter === k && 'active')} style={{ fontSize: 11 }} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <div className="pdp-table-wrap" style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ minWidth: 900 }}>
          <thead><tr><th>#</th><th>Empresa</th><th>Asunto</th><th>Tipo</th><th>Prioridad</th><th>Estado</th><th>Última actividad</th></tr></thead>
          <tbody>
            {!list.length ? <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>No hay tickets aquí. 🎉</td></tr> : list.map((t) => (
              <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                <td style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--text-muted)' }}>#{t.number}</td>
                <td>{orgName(t.organization_id)}</td>
                <td style={{ fontWeight: t.last_message_by_staff ? 400 : 600 }}>{t.subject}{!t.assigned_to && ['open', 'in_progress'].includes(t.status) && <span className="tag tag-gray" style={{ marginLeft: 6, fontSize: 9 }}>Sin asignar</span>}</td>
                <td style={{ fontSize: 12 }}>{TICKET_CATEGORY[t.category]}</td>
                <td><span className={cn('tag', TICKET_PRIORITY[t.priority]?.tag)}>{TICKET_PRIORITY[t.priority]?.label}</span></td>
                <td><span className={cn('tag', TICKET_STATUS[t.status]?.tag)}>{staffStatusLabel(t.status)}</span></td>
                <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{timeAgo(t.last_message_at)}{t.last_message_by_staff ? ' · nosotros' : ' · cliente'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TicketThread ticket={open} staff orgName={open ? orgName(open.organization_id) : undefined} onClose={() => setOpenId(null)} onChanged={load} />
    </div>
  );
}
