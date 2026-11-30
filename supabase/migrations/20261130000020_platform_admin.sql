-- ════════════════════════════════════════════════════════════════════
-- Panel de plataforma (superadmin / owner)
-- · Modo supervisión: el superadmin «entra» en el espacio de un cliente y
--   toda la app (RLS y funciones) trabaja con esa empresa.
-- · Métricas globales, acciones de administración y auditoría completa.
-- ════════════════════════════════════════════════════════════════════

create table public.admin_supervision (
  admin_id        uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  started_at      timestamptz not null default now()
);
alter table public.admin_supervision enable row level security;
create policy "own_select" on public.admin_supervision for select to authenticated
  using (admin_id = (select auth.uid()) and (select private.is_platform_admin()));
revoke insert, update, delete on public.admin_supervision from authenticated;
revoke all on public.admin_supervision from anon;

-- La empresa «actual» es la supervisada si el superadmin está en modo supervisión
create or replace function private.current_org_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.organization_id from public.admin_supervision s
       join public.platform_admins pa on pa.user_id = s.admin_id
      where s.admin_id = (select auth.uid())),
    (select u.organization_id from public.users u
       join public.organizations o on o.id = u.organization_id
      where u.id = (select auth.uid()) and u.status = 'active' and o.status = 'active'));
$$;

create or replace function private.assert_platform_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = '42501';
  end if;
end $$;

create or replace function private.audit(p_org uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (admin_id, organization_id, action, details)
  values ((select auth.uid()), p_org, p_action, coalesce(p_details, '{}'::jsonb));
$$;

-- ─── Supervisión ────────────────────────────────────────────────────
create or replace function public.start_supervision(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  if not exists (select 1 from public.organizations where id = p_org) then raise exception 'Empresa no encontrada'; end if;
  insert into public.admin_supervision (admin_id, organization_id) values (auth.uid(), p_org)
  on conflict (admin_id) do update set organization_id = excluded.organization_id, started_at = now();
  perform private.audit(p_org, 'enter_workspace');
end $$;

create or replace function public.stop_supervision()
returns void language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  perform private.assert_platform_admin();
  delete from public.admin_supervision where admin_id = auth.uid() returning organization_id into org;
  if org is not null then perform private.audit(org, 'exit_workspace'); end if;
end $$;

-- ─── Vista global ───────────────────────────────────────────────────
create or replace function public.platform_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare rows jsonb;
begin
  perform private.assert_platform_admin();
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into rows from (
    select o.id, o.name, o.slug, o.status, o.created_at, o.locales,
           pl.id as plan_id, pl.name as plan_name, pl.code as plan_code, pl.price_cents, pl.interval,
           pl.max_users, pl.max_products, pl.max_storage_mb,
           s.status as subscription_status, s.trial_ends_at, s.current_period_end, s.cancel_at_period_end,
           (select count(*) from public.users u where u.organization_id = o.id and u.status = 'active') as users,
           (select count(*) from public.users u where u.organization_id = o.id and u.status = 'invited') as invited,
           (select count(*) from public.products p where p.organization_id = o.id) as products,
           (select coalesce(sum(a.size_bytes), 0) from public.assets a where a.organization_id = o.id) as storage_bytes,
           (select count(*) from public.channels c where c.organization_id = o.id) as channels,
           greatest((select max(u.last_access_at) from public.users u where u.organization_id = o.id),
                    (select max(l.created_at) from public.activity_log l where l.organization_id = o.id)) as last_activity,
           (select coalesce(sum(i.amount_cents), 0) from public.invoices i where i.organization_id = o.id and i.status = 'paid') as paid_cents,
           (select count(*) from public.invoices i where i.organization_id = o.id and i.status = 'open') as open_invoices
      from public.organizations o
      left join public.subscriptions s on s.organization_id = o.id
      left join public.plans pl on pl.id = s.plan_id
  ) x;
  return jsonb_build_object(
    'organizations', rows,
    'totals', jsonb_build_object(
      'organizations', (select count(*) from public.organizations),
      'active', (select count(*) from public.organizations where status = 'active'),
      'suspended', (select count(*) from public.organizations where status = 'suspended'),
      'users', (select count(*) from public.users where status = 'active'),
      'trialing', (select count(*) from public.subscriptions where status = 'trialing'),
      'paying', (select count(*) from public.subscriptions s join public.plans p on p.id = s.plan_id where s.status = 'active' and p.price_cents > 0),
      'past_due', (select count(*) from public.subscriptions where status in ('past_due', 'unpaid')),
      'mrr_cents', (select coalesce(sum(case when p.interval = 'year' then p.price_cents / 12 else p.price_cents end), 0)
                      from public.subscriptions s join public.plans p on p.id = s.plan_id where s.status = 'active'),
      'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.invoices where status = 'paid'),
      'products', (select count(*) from public.products),
      'storage_bytes', (select coalesce(sum(size_bytes), 0) from public.assets)));
end $$;

-- ─── Acciones sobre una empresa ─────────────────────────────────────
create or replace function public.admin_set_org_status(p_org uuid, p_status public.org_status, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  update public.organizations set status = p_status where id = p_org;
  if not found then raise exception 'Empresa no encontrada'; end if;
  perform private.audit(p_org, case when p_status = 'suspended' then 'suspend_organization' else 'reactivate_organization' end,
                        jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.admin_update_subscription(
  p_org uuid, p_plan uuid, p_status public.subscription_status,
  p_trial_ends_at timestamptz default null, p_period_end timestamptz default null, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_platform_admin();
  if not exists (select 1 from public.plans where id = p_plan) then raise exception 'Plan no encontrado'; end if;
  insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end, notes)
  values (p_org, p_plan, p_status, p_trial_ends_at, now(), p_period_end, p_notes)
  on conflict (organization_id) do update set
    plan_id = excluded.plan_id, status = excluded.status, trial_ends_at = excluded.trial_ends_at,
    current_period_start = case when public.subscriptions.plan_id <> excluded.plan_id then now() else public.subscriptions.current_period_start end,
    current_period_end = excluded.current_period_end, notes = excluded.notes;
end $$;

-- ─── Auditoría automática de cambios en facturación ────────────────
create or replace function private.audit_billing()
returns trigger language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  if (select auth.uid()) is null then return null; end if;   -- cambios del sistema (webhooks, SQL)
  org := nullif(coalesce(to_jsonb(new)->>'organization_id', to_jsonb(old)->>'organization_id'), '')::uuid;
  insert into public.admin_audit_log (admin_id, organization_id, action, details)
  values ((select auth.uid()), org, tg_table_name || '.' || lower(tg_op),
          jsonb_build_object('old', case when tg_op <> 'INSERT' then to_jsonb(old) end,
                             'new', case when tg_op <> 'DELETE' then to_jsonb(new) end));
  return null;
end $$;
create trigger audit_billing after insert or update or delete on public.plans
  for each row execute function private.audit_billing();
create trigger audit_billing after insert or update or delete on public.subscriptions
  for each row execute function private.audit_billing();
create trigger audit_billing after insert or update or delete on public.invoices
  for each row execute function private.audit_billing();

revoke all on function public.start_supervision(uuid) from public, anon;
revoke all on function public.stop_supervision() from public, anon;
revoke all on function public.platform_overview() from public, anon;
revoke all on function public.admin_set_org_status(uuid, public.org_status, text) from public, anon;
revoke all on function public.admin_update_subscription(uuid, uuid, public.subscription_status, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.start_supervision(uuid) to authenticated;
grant execute on function public.stop_supervision() to authenticated;
grant execute on function public.platform_overview() to authenticated;
grant execute on function public.admin_set_org_status(uuid, public.org_status, text) to authenticated;
grant execute on function public.admin_update_subscription(uuid, uuid, public.subscription_status, timestamptz, timestamptz, text) to authenticated;
