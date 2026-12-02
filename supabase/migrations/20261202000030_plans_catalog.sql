-- ════════════════════════════════════════════════════════════════════
-- Catálogo de planes
-- · Límite de número de assets (max_assets).
-- · Planes «a medida» (contact_sales): se muestran en /precios con sus
--   límites, pero se contratan hablando con ventas, no con Stripe.
-- · Starter (mensual y anual) con sus precios de Stripe; Growth y Business
--   a medida. La prueba gratuita usa los límites de Starter.
-- ════════════════════════════════════════════════════════════════════
alter table public.plans
  add column if not exists max_assets integer check (max_assets is null or max_assets >= 0),
  add column if not exists contact_sales boolean not null default false;

comment on column public.plans.max_assets is 'Número máximo de assets en el DAM (null = ilimitado)';
comment on column public.plans.contact_sales is 'Plan a medida: se contrata hablando con ventas, sin pago online';

drop function if exists public.public_plans();
create function public.public_plans()
returns table (
  code text, name text, description text, price_cents integer, currency text, "interval" text,
  max_users integer, max_products integer, max_assets integer, max_storage_mb integer, trial_days integer,
  features jsonb, is_default boolean, contact_sales boolean
) language sql stable security definer set search_path = '' as $$
  select p.code, p.name, p.description, p.price_cents, p.currency, p.interval::text,
         p.max_users, p.max_products, p.max_assets, p.max_storage_mb, p.trial_days, p.features, p.is_default, p.contact_sales
    from public.plans p
   where p.is_active
   order by p.sort_order, p.price_cents;
$$;
revoke all on function public.public_plans() from public;
grant execute on function public.public_plans() to anon, authenticated;

-- Prueba gratuita: límites de Starter
update public.plans
   set max_users = 3, max_products = 2000, max_assets = 5000, max_storage_mb = 10240, sort_order = 0
 where code = 'trial';

insert into public.plans (code, name, description, price_cents, currency, interval, max_users, max_products, max_assets, max_storage_mb, trial_days, stripe_price_id, contact_sales, sort_order)
values
  ('starter', 'Starter', 'Para ordenar y publicar tu catálogo', 4900, 'EUR', 'month', 3, 2000, 5000, 10240, 0, 'price_1UiEKgPZWoKobRGj3j3nOJxb', false, 10),
  ('starter_anual', 'Starter', 'Para ordenar y publicar tu catálogo', 49000, 'EUR', 'year', 3, 2000, 5000, 10240, 0, 'price_1UiEKgPZWoKobRGjE8Rf0uMk', false, 11),
  ('growth', 'Growth', 'Para catálogos en crecimiento y varios equipos', 0, 'EUR', 'month', 10, 20000, 50000, 51200, 0, null, true, 20),
  ('business', 'Business', 'Para grandes catálogos y operaciones multicanal', 0, 'EUR', 'month', 25, 100000, 250000, 204800, 0, null, true, 30)
on conflict (code) do nothing;
