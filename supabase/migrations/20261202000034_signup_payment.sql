-- ════════════════════════════════════════════════════════════════════
-- Alta con datos de pago
-- · Las empresas que se registran desde la web (billing_required) deben
--   completar el pago en Stripe al crear la cuenta: prueba gratuita de
--   14 días con tarjeta y datos fiscales; Stripe cobra al terminar la prueba.
-- · Mientras no lo completan, la app les lleva a «Completa tu alta».
-- · El fin de la prueba lo marca Stripe (trial_end).
-- ════════════════════════════════════════════════════════════════════

alter table public.organizations add column if not exists billing_required boolean not null default false;
comment on column public.organizations.billing_required is 'Alta desde la web: debe tener una suscripción de Stripe (tarjeta) para usar la app';

-- Las altas públicas requieren pago (las invitaciones no crean empresa)
do $$
declare def text;
begin
  select pg_get_functiondef('private.handle_new_user()'::regprocedure) into def;
  def := replace(def, $r$  perform private.provision_organization(org);
  return new;$r$, $r$  update public.organizations set billing_required = true where id = org;
  perform private.provision_organization(org);
  return new;$r$);
  if def not like '%billing_required = true%' then raise exception 'No se ha podido actualizar handle_new_user'; end if;
  execute def;
end $$;

-- ¿Debe completar el alta con pago antes de usar la app?
create or replace function public.billing_setup_required()
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_platform_admin() and coalesce((
    select o.billing_required and s.stripe_subscription_id is null and s.status <> 'canceled'
      from public.organizations o join public.subscriptions s on s.organization_id = o.id
     where o.id = private.current_org_id()), false);
$$;
revoke all on function public.billing_setup_required() from public, anon;
grant execute on function public.billing_setup_required() to authenticated;

-- Contexto para la función de pago: suscripción actual y días de prueba
create or replace function public.billing_context()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); s public.subscriptions%rowtype; o public.organizations%rowtype;
begin
  if org is null or not private.can_manage_billing() then
    raise exception 'No tienes permiso para gestionar la facturación' using errcode = '42501';
  end if;
  select * into s from public.subscriptions where organization_id = org;
  select * into o from public.organizations where id = org;
  return jsonb_build_object(
    'organization_id', org,
    'organization_name', o.name,
    'email', (select email from public.users where id = auth.uid()),
    'customer_id', s.stripe_customer_id,
    'subscription_id', s.stripe_subscription_id,
    'has_active_subscription', s.stripe_subscription_id is not null and s.status in ('active', 'past_due', 'trialing'),
    -- Prueba con tarjeta: solo en el alta (nunca ha tenido suscripción de Stripe)
    'trial_days', case when o.billing_required and s.stripe_subscription_id is null and s.current_period_end is null
                       then coalesce((select p.trial_days from public.plans p where p.is_default and p.is_active limit 1), 0) else 0 end,
    'prices', coalesce((select jsonb_object_agg(p.code, p.stripe_price_id) from public.plans p
                          where p.is_active and not p.contact_sales and p.stripe_price_id is not null), '{}'::jsonb));
end $$;

-- billing_overview: añade si falta completar el alta
do $$
declare def text;
begin
  select pg_get_functiondef('public.billing_overview()'::regprocedure) into def;
  def := replace(def, $r$    'read_only', private.org_read_only(org),$r$,
    $r$    'read_only', private.org_read_only(org),
    'setup_required', public.billing_setup_required(),$r$);
  if def not like '%setup_required%' then raise exception 'No se ha podido actualizar billing_overview'; end if;
  execute def;
end $$;

-- stripe_apply_subscription: fin de prueba según Stripe
drop function if exists public.stripe_apply_subscription(uuid, text, text, text, text, timestamptz, timestamptz, boolean);
create function public.stripe_apply_subscription(
  p_org uuid, p_customer text, p_subscription text, p_price text, p_status text,
  p_period_start timestamptz, p_period_end timestamptz, p_cancel_at_period_end boolean, p_trial_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare org uuid := p_org; plan uuid; st public.subscription_status;
begin
  if org is null then select organization_id into org from public.subscriptions where stripe_customer_id = p_customer; end if;
  if org is null then select organization_id into org from public.subscriptions where stripe_subscription_id = p_subscription; end if;
  if org is null then return null; end if;
  if p_status in ('incomplete', 'incomplete_expired') then return org; end if;
  st := case p_status when 'active' then 'active' when 'trialing' then 'trialing' when 'past_due' then 'past_due'
                      when 'canceled' then 'canceled' else 'unpaid' end::public.subscription_status;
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
         trial_ends_at = case when st = 'trialing' then coalesce(p_trial_end, s.trial_ends_at) else null end,
         updated_at = now()
   where s.organization_id = org;
  return org;
end $$;
revoke all on function public.stripe_apply_subscription(uuid, text, text, text, text, timestamptz, timestamptz, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.stripe_apply_subscription(uuid, text, text, text, text, timestamptz, timestamptz, boolean, timestamptz) to service_role;
