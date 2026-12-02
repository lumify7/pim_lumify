-- ════════════════════════════════════════════════════════════════════
-- Facturación con Stripe, límites de plan y modo solo lectura
-- · Solo lectura: prueba terminada sin plan de pago, o suscripción
--   cancelada / impagada. Se puede ver y exportar, no editar.
-- · Límites del plan: usuarios, productos, assets y almacenamiento.
-- · Resumen de facturación para la pantalla Configuración → Facturación.
-- · Funciones para las Edge Functions «billing» y «stripe-webhook»
--   (estas últimas solo con la service_role).
-- ════════════════════════════════════════════════════════════════════

-- ─── Solo lectura ───────────────────────────────────────────────────
create or replace function private.org_read_only(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.status in ('canceled', 'unpaid')
        or (s.status = 'trialing' and s.stripe_subscription_id is null and s.trial_ends_at is not null and s.trial_ends_at < now())
      from public.subscriptions s where s.organization_id = org
  ), false);
$$;

-- Los permisos de escritura dejan de valer mientras la empresa está en solo lectura
do $$
declare def text;
begin
  select pg_get_functiondef('private.has_permission(text,text)'::regprocedure) into def;
  def := replace(def, $r$when 'write' then true$r$,
                      $r$when 'write' then (level = 'read' or not private.org_read_only(o.id))$r$);
  if def not like '%org_read_only%' then raise exception 'No se ha podido actualizar has_permission'; end if;
  execute def;
end $$;

-- Gestionar la facturación: permiso de escritura en Configuración, aunque la empresa esté en solo lectura
create or replace function private.can_manage_billing()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or exists (
    select 1 from public.users u
      join public.roles r on r.id = u.role_id
      join public.organizations o on o.id = u.organization_id
     where u.id = (select auth.uid()) and u.status = 'active' and o.status = 'active'
       and r.permissions ->> 'configuracion' = 'write');
$$;

-- ─── Límites del plan ───────────────────────────────────────────────
create or replace function private.org_plan(org uuid)
returns public.plans language sql stable security definer set search_path = '' as $$
  select p.* from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = org;
$$;

create or replace function private.fmt_int(n bigint)
returns text language sql immutable set search_path = '' as $$
  select replace(to_char(n, 'FM999,999,999,999'), ',', '.');
$$;

create or replace function private.plan_limit_error(what text, lim bigint, plan_name text)
returns text language sql immutable set search_path = '' as $$
  select format('Has alcanzado el límite de %s de tu plan %s. Mejora tu plan en Configuración → Facturación.',
                what, coalesce(plan_name, ''));
$$;

create or replace function private.enforce_plan_limits()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.plans%rowtype; n bigint; bytes bigint;
begin
  p := private.org_plan(new.organization_id);
  if p.id is null then return new; end if;

  if tg_table_name = 'products' and p.max_products is not null then
    select count(*) into n from public.products where organization_id = new.organization_id;
    if n >= p.max_products then
      raise exception '%', private.plan_limit_error(private.fmt_int(p.max_products) || ' productos', p.max_products, p.name) using errcode = 'P0001';
    end if;

  elsif tg_table_name = 'assets' then
    if p.max_assets is not null then
      select count(*) into n from public.assets where organization_id = new.organization_id;
      if n >= p.max_assets then
        raise exception '%', private.plan_limit_error(private.fmt_int(p.max_assets) || ' assets', p.max_assets, p.name) using errcode = 'P0001';
      end if;
    end if;
    if p.max_storage_mb is not null then
      select coalesce(sum(size_bytes), 0) into bytes from public.assets where organization_id = new.organization_id;
      if bytes + coalesce(new.size_bytes, 0) > p.max_storage_mb::bigint * 1048576 then
        raise exception '%', private.plan_limit_error(
          case when p.max_storage_mb % 1024 = 0 then (p.max_storage_mb / 1024) || ' GB' when p.max_storage_mb > 1024 then replace(round(p.max_storage_mb / 1024.0, 1)::text, '.', ',') || ' GB' else p.max_storage_mb || ' MB' end
          || ' de almacenamiento', p.max_storage_mb, p.name) using errcode = 'P0001';
      end if;
    end if;

  elsif tg_table_name = 'invitations' and p.max_users is not null then
    select (select count(*) from public.users u where u.organization_id = new.organization_id and u.status <> 'inactive')
         + (select count(*) from public.invitations i where i.organization_id = new.organization_id and i.status = 'pending'
              and i.expires_at > now() and lower(i.email) <> lower(new.email))
      into n;
    if n >= p.max_users then
      raise exception '%', private.plan_limit_error(private.fmt_int(p.max_users) || ' usuarios', p.max_users, p.name) using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists enforce_plan_limits on public.products;
create trigger enforce_plan_limits before insert on public.products for each row execute function private.enforce_plan_limits();
drop trigger if exists enforce_plan_limits on public.assets;
create trigger enforce_plan_limits before insert on public.assets for each row execute function private.enforce_plan_limits();
drop trigger if exists enforce_plan_limits on public.invitations;
create trigger enforce_plan_limits before insert on public.invitations for each row execute function private.enforce_plan_limits();

-- ─── Resumen para Configuración → Facturación ───────────────────────
create or replace function public.billing_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); s public.subscriptions%rowtype; p public.plans%rowtype;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  select * into s from public.subscriptions where organization_id = org;
  select * into p from public.plans where id = s.plan_id;
  return jsonb_build_object(
    'plan', case when p.id is null then null else jsonb_build_object(
      'code', p.code, 'name', p.name, 'price_cents', p.price_cents, 'currency', p.currency, 'interval', p.interval,
      'max_users', p.max_users, 'max_products', p.max_products, 'max_assets', p.max_assets, 'max_storage_mb', p.max_storage_mb,
      'is_paid', p.price_cents > 0 and p.stripe_price_id is not null) end,
    'status', s.status,
    'trial_ends_at', s.trial_ends_at,
    'current_period_end', s.current_period_end,
    'cancel_at_period_end', coalesce(s.cancel_at_period_end, false),
    'has_customer', s.stripe_customer_id is not null,
    'has_stripe_subscription', s.stripe_subscription_id is not null,
    'read_only', private.org_read_only(org),
    'can_manage', private.can_manage_billing(),
    'usage', jsonb_build_object(
      'users', (select count(*) from public.users u where u.organization_id = org and u.status <> 'inactive'),
      'pending_invitations', (select count(*) from public.invitations i where i.organization_id = org and i.status = 'pending' and i.expires_at > now()),
      'products', (select count(*) from public.products where organization_id = org),
      'assets', (select count(*) from public.assets where organization_id = org),
      'storage_bytes', (select coalesce(sum(size_bytes), 0) from public.assets where organization_id = org)),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'number', i.number, 'amount_cents', i.amount_cents, 'currency', i.currency, 'status', i.status,
        'issued_at', i.issued_at, 'paid_at', i.paid_at, 'hosted_invoice_url', i.hosted_invoice_url, 'pdf_url', i.pdf_url)
        order by i.issued_at desc nulls last)
      from public.invoices i where i.organization_id = org and i.status <> 'draft'), '[]'::jsonb)
  );
end $$;
revoke all on function public.billing_overview() from public, anon;
grant execute on function public.billing_overview() to authenticated;

-- ─── Para la Edge Function «billing» (con el JWT de quien paga) ──────
create or replace function public.billing_context()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); s public.subscriptions%rowtype;
begin
  if org is null or not private.can_manage_billing() then
    raise exception 'No tienes permiso para gestionar la facturación' using errcode = '42501';
  end if;
  select * into s from public.subscriptions where organization_id = org;
  return jsonb_build_object(
    'organization_id', org,
    'organization_name', (select name from public.organizations where id = org),
    'email', (select email from public.users where id = auth.uid()),
    'customer_id', s.stripe_customer_id,
    'has_active_subscription', s.stripe_subscription_id is not null and s.status in ('active', 'past_due', 'trialing'),
    'prices', coalesce((select jsonb_object_agg(p.code, p.stripe_price_id) from public.plans p
                          where p.is_active and not p.contact_sales and p.stripe_price_id is not null), '{}'::jsonb));
end $$;
revoke all on function public.billing_context() from public, anon;
grant execute on function public.billing_context() to authenticated;

-- ─── Solo service_role (Edge Functions) ─────────────────────────────
create or replace function public.stripe_set_customer(p_org uuid, p_customer text)
returns void language sql security definer set search_path = '' as $$
  update public.subscriptions set stripe_customer_id = p_customer where organization_id = p_org;
$$;

-- Aplica el estado de una suscripción de Stripe a la empresa
create or replace function public.stripe_apply_subscription(
  p_org uuid, p_customer text, p_subscription text, p_price text, p_status text,
  p_period_start timestamptz, p_period_end timestamptz, p_cancel_at_period_end boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare org uuid := p_org; plan uuid; st public.subscription_status;
begin
  if org is null then select organization_id into org from public.subscriptions where stripe_customer_id = p_customer; end if;
  if org is null then select organization_id into org from public.subscriptions where stripe_subscription_id = p_subscription; end if;
  if org is null then return null; end if;
  -- Pagos sin completar: no cambian nada todavía
  if p_status in ('incomplete', 'incomplete_expired') then return org; end if;
  st := case p_status when 'active' then 'active' when 'trialing' then 'trialing' when 'past_due' then 'past_due'
                      when 'canceled' then 'canceled' else 'unpaid' end::public.subscription_status;
  -- Cancelación de una suscripción antigua que ya no es la vigente: se ignora
  if st = 'canceled' and exists (select 1 from public.subscriptions where organization_id = org
       and stripe_subscription_id is not null and stripe_subscription_id <> p_subscription) then
    return org;
  end if;
  select id into plan from public.plans where stripe_price_id = p_price;
  update public.subscriptions s
     set plan_id = coalesce(plan, s.plan_id),
         status = st,
         stripe_customer_id = coalesce(p_customer, s.stripe_customer_id),
         stripe_subscription_id = case when st = 'canceled' then null else p_subscription end,
         current_period_start = p_period_start,
         current_period_end = p_period_end,
         cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
         trial_ends_at = case when st = 'trialing' then s.trial_ends_at else null end,
         updated_at = now()
   where s.organization_id = org;
  return org;
end $$;

-- Copia (o actualiza) una factura de Stripe
create or replace function public.stripe_upsert_invoice(
  p_customer text, p_subscription text, p_invoice text, p_number text, p_amount integer, p_currency text, p_status text,
  p_issued timestamptz, p_due timestamptz, p_paid timestamptz, p_hosted text, p_pdf text)
returns void language plpgsql security definer set search_path = '' as $$
declare org uuid; sub uuid;
begin
  select organization_id, id into org, sub from public.subscriptions
   where stripe_customer_id = p_customer or (p_subscription is not null and stripe_subscription_id = p_subscription) limit 1;
  if org is null then return; end if;
  insert into public.invoices (organization_id, subscription_id, number, amount_cents, currency, status, issued_at, due_at, paid_at,
                               stripe_invoice_id, hosted_invoice_url, pdf_url)
  values (org, sub, p_number, coalesce(p_amount, 0), upper(coalesce(p_currency, 'EUR')),
          case when p_status in ('draft', 'open', 'paid', 'void', 'uncollectible') then p_status else 'open' end::public.invoice_status,
          p_issued, p_due, p_paid, p_invoice, p_hosted, p_pdf)
  on conflict (stripe_invoice_id) do update
     set number = excluded.number, amount_cents = excluded.amount_cents, currency = excluded.currency, status = excluded.status,
         issued_at = excluded.issued_at, due_at = excluded.due_at, paid_at = excluded.paid_at,
         hosted_invoice_url = excluded.hosted_invoice_url, pdf_url = excluded.pdf_url;
end $$;

revoke all on function public.stripe_set_customer(uuid, text) from public, anon, authenticated;
revoke all on function public.stripe_apply_subscription(uuid, text, text, text, text, timestamptz, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.stripe_upsert_invoice(text, text, text, text, integer, text, text, timestamptz, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.stripe_set_customer(uuid, text) to service_role;
grant execute on function public.stripe_apply_subscription(uuid, text, text, text, text, timestamptz, timestamptz, boolean) to service_role;
grant execute on function public.stripe_upsert_invoice(text, text, text, text, integer, text, text, timestamptz, timestamptz, timestamptz, text, text) to service_role;
