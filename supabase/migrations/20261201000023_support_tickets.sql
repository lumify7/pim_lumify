-- ════════════════════════════════════════════════════════════════════
-- Centro de ayuda · Tickets de soporte
-- Los clientes abren incidencias; el equipo de la plataforma (superadmin)
-- las ve todas, responde y cambia su estado. Todo pasa por funciones.
-- ════════════════════════════════════════════════════════════════════

create table public.support_tickets (
  id              uuid primary key default gen_random_uuid(),
  number          bigint generated always as identity unique,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  subject         text not null check (length(trim(subject)) between 3 and 200),
  category        text not null default 'question' check (category in ('question', 'bug', 'feature', 'data', 'billing', 'other')),
  priority        text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  module          text,
  status          text not null default 'open' check (status in ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  created_by      uuid references auth.users (id) on delete set null,
  assigned_to     uuid references auth.users (id) on delete set null,
  first_response_at timestamptz,
  resolved_at     timestamptz,
  last_message_at timestamptz not null default now(),
  last_message_by_staff boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.support_tickets (organization_id, status, last_message_at desc);
create index on public.support_tickets (status, last_message_at desc);

create table public.support_messages (
  id         bigint generated always as identity primary key,
  ticket_id  uuid not null references public.support_tickets (id) on delete cascade,
  author_id  uuid references auth.users (id) on delete set null,
  author_name text,
  is_staff   boolean not null default false,
  body       text not null check (length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);
create index on public.support_messages (ticket_id, created_at);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
create policy "ticket_select" on public.support_tickets for select to authenticated
  using ((select private.is_platform_admin()) or organization_id = (select private.current_org_id()));
create policy "message_select" on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id
                 and ((select private.is_platform_admin()) or t.organization_id = (select private.current_org_id()))));
revoke insert, update, delete on public.support_tickets, public.support_messages from authenticated;
revoke all on public.support_tickets, public.support_messages from anon;
create trigger set_updated_at before update on public.support_tickets
  for each row execute function private.set_updated_at();

create or replace function private.my_display_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(u.full_name, u.email) from public.users u where u.id = (select auth.uid());
$$;

-- ─── Abrir ticket ───────────────────────────────────────────────────
create or replace function public.create_ticket(p_subject text, p_body text, p_category text default 'question',
                                                p_priority text default 'normal', p_module text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); tid uuid;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Describe el problema o la consulta'; end if;
  insert into public.support_tickets (organization_id, subject, category, priority, module, created_by)
  values (org, trim(p_subject), coalesce(p_category, 'question'), coalesce(p_priority, 'normal'), nullif(trim(coalesce(p_module, '')), ''), auth.uid())
  returning id into tid;
  insert into public.support_messages (ticket_id, author_id, author_name, is_staff, body)
  values (tid, auth.uid(), private.my_display_name(), false, trim(p_body));
  return tid;
end $$;

-- ─── Responder ──────────────────────────────────────────────────────
create or replace function public.add_ticket_message(p_ticket uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.support_tickets%rowtype; staff boolean := private.is_platform_admin();
begin
  select * into t from public.support_tickets where id = p_ticket for update;
  if t.id is null or not (staff or t.organization_id = private.current_org_id()) then raise exception 'Ticket no encontrado'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Escribe un mensaje'; end if;
  -- Si el superadmin está supervisando la empresa del ticket, responde como equipo
  insert into public.support_messages (ticket_id, author_id, author_name, is_staff, body)
  values (t.id, auth.uid(), case when staff then 'Equipo Lumify' else private.my_display_name() end, staff, trim(p_body));
  update public.support_tickets set
    last_message_at = now(), last_message_by_staff = staff,
    first_response_at = case when staff and first_response_at is null then now() else first_response_at end,
    status = case
      when staff and status in ('open', 'in_progress') then 'waiting_customer'
      when not staff and status in ('waiting_customer', 'resolved', 'closed') then 'open'
      else status end,
    resolved_at = case when not staff and status in ('resolved', 'closed') then null else resolved_at end
  where id = t.id;
end $$;

-- ─── Cambiar estado / asignar ───────────────────────────────────────
-- El cliente solo puede cerrar o reabrir; el equipo, cualquier estado.
create or replace function public.set_ticket_status(p_ticket uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.support_tickets%rowtype; staff boolean := private.is_platform_admin();
begin
  select * into t from public.support_tickets where id = p_ticket;
  if t.id is null or not (staff or t.organization_id = private.current_org_id()) then raise exception 'Ticket no encontrado'; end if;
  if p_status not in ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed') then raise exception 'Estado no válido'; end if;
  if not staff and p_status not in ('closed', 'open') then raise exception 'Solo el equipo de soporte puede cambiar a ese estado' using errcode = '42501'; end if;
  update public.support_tickets set status = p_status,
    resolved_at = case when p_status in ('resolved', 'closed') then coalesce(resolved_at, now()) else null end
  where id = t.id;
  if staff then perform private.audit(t.organization_id, 'ticket_status', jsonb_build_object('ticket', t.number, 'status', p_status)); end if;
end $$;

create or replace function public.admin_update_ticket(p_ticket uuid, p_priority text default null, p_assign_to_me boolean default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  update public.support_tickets set
    priority = coalesce(p_priority, priority),
    assigned_to = case when p_assign_to_me is null then assigned_to when p_assign_to_me then auth.uid() else null end,
    status = case when p_assign_to_me and status = 'open' then 'in_progress' else status end
  where id = p_ticket;
end $$;

-- ─── Métricas para el panel de plataforma ───────────────────────────
create or replace function public.support_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  return jsonb_build_object(
    'open', (select count(*) from public.support_tickets where status = 'open'),
    'in_progress', (select count(*) from public.support_tickets where status = 'in_progress'),
    'waiting_customer', (select count(*) from public.support_tickets where status = 'waiting_customer'),
    'resolved_30d', (select count(*) from public.support_tickets where resolved_at > now() - interval '30 days'),
    'urgent', (select count(*) from public.support_tickets where priority in ('urgent', 'high') and status in ('open', 'in_progress')),
    'avg_first_response_h', (select round(avg(extract(epoch from first_response_at - created_at)) / 3600, 1)
                               from public.support_tickets where first_response_at is not null and created_at > now() - interval '90 days'));
end $$;

revoke all on function public.create_ticket(text, text, text, text, text) from public, anon;
revoke all on function public.add_ticket_message(uuid, text) from public, anon;
revoke all on function public.set_ticket_status(uuid, text) from public, anon;
revoke all on function public.admin_update_ticket(uuid, text, boolean) from public, anon;
revoke all on function public.support_stats() from public, anon;
grant execute on function public.create_ticket(text, text, text, text, text) to authenticated;
grant execute on function public.add_ticket_message(uuid, text) to authenticated;
grant execute on function public.set_ticket_status(uuid, text) to authenticated;
grant execute on function public.admin_update_ticket(uuid, text, boolean) to authenticated;
grant execute on function public.support_stats() to authenticated;
