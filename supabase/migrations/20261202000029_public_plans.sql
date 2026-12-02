-- ════════════════════════════════════════════════════════════════════
-- Planes visibles en la web pública (pim.lumify.es/precios)
-- Solo datos comerciales: sin IDs de Stripe ni datos internos.
-- ════════════════════════════════════════════════════════════════════
create or replace function public.public_plans()
returns table (
  code text, name text, description text, price_cents integer, currency text, "interval" text,
  max_users integer, max_products integer, max_storage_mb integer, trial_days integer,
  features jsonb, is_default boolean
) language sql stable security definer set search_path = '' as $$
  select p.code, p.name, p.description, p.price_cents, p.currency, p.interval::text,
         p.max_users, p.max_products, p.max_storage_mb, p.trial_days, p.features, p.is_default
    from public.plans p
   where p.is_active
   order by p.sort_order, p.price_cents;
$$;
revoke all on function public.public_plans() from public;
grant execute on function public.public_plans() to anon, authenticated;
