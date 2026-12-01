-- ════════════════════════════════════════════════════════════════════
-- Mapping y readiness
-- · mapping_profiles: campos destino (canal o configuración libre) y reglas.
-- · mapping_readiness: último resultado por producto (lo calcula la app con
--   el motor de fórmulas y lo guarda aquí).
-- · Opcional: bloquear la publicación en el canal de productos no listos.
-- ════════════════════════════════════════════════════════════════════

create table public.mapping_profiles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  description     text,
  template        text not null default 'custom'
                  check (template in ('shopify', 'woocommerce', 'prestashop', 'google', 'meta', 'amazon', 'custom')),
  channel_id      uuid,
  locale          text,
  category_id     uuid,
  only_published  boolean not null default false,
  target_fields   jsonb not null default '[]'::jsonb check (jsonb_typeof(target_fields) = 'array'),
  rules           jsonb not null default '{}'::jsonb check (jsonb_typeof(rules) = 'object'),
  block_publish   boolean not null default false,
  is_active       boolean not null default true,
  last_run_at     timestamptz,
  last_ready      integer,
  last_total      integer,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id),
  foreign key (channel_id, organization_id) references public.channels (id, organization_id) on delete set null (channel_id),
  foreign key (category_id, organization_id) references public.categories (id, organization_id) on delete set null (category_id)
);
create index on public.mapping_profiles (organization_id, channel_id);

create table public.mapping_readiness (
  profile_id      uuid not null,
  product_id      uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  ready           boolean not null,
  issues          jsonb not null default '[]'::jsonb,
  computed_at     timestamptz not null default now(),
  primary key (profile_id, product_id),
  foreign key (profile_id, organization_id) references public.mapping_profiles (id, organization_id) on delete cascade,
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade
);
create index on public.mapping_readiness (product_id);

alter table public.mapping_profiles enable row level security;
alter table public.mapping_readiness enable row level security;
do $$
declare t text;
begin
  foreach t in array array['mapping_profiles', 'mapping_readiness'] loop
    execute format($f$
      create policy "tenant_select" on public.%1$I for select to authenticated using ((select private.can_access_org(organization_id)));
      create policy "tenant_insert" on public.%1$I for insert to authenticated with check ((select private.can_write(organization_id, 'mapping')));
      create policy "tenant_update" on public.%1$I for update to authenticated
        using ((select private.can_write(organization_id, 'mapping'))) with check ((select private.can_write(organization_id, 'mapping')));
      create policy "tenant_delete" on public.%1$I for delete to authenticated using ((select private.can_write(organization_id, 'mapping')));
    $f$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
create trigger set_updated_at before update on public.mapping_profiles
  for each row execute function private.set_updated_at();

-- Al cambiar un producto, sus resultados quedan desactualizados (se recalculan al pulsar «Calcular»)
create or replace function private.readiness_stale()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.mapping_readiness where product_id = coalesce(new.product_id, old.product_id);
  return null;
end $$;
create trigger readiness_stale_values after insert or update or delete on public.product_attributes
  for each row execute function private.readiness_stale();

create or replace function private.readiness_stale_product()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is distinct from old.name or new.category_id is distinct from old.category_id or new.status is distinct from old.status or new.sku is distinct from old.sku then
    delete from public.mapping_readiness where product_id = new.id;
  end if;
  return null;
end $$;
create trigger readiness_stale_product after update on public.products
  for each row execute function private.readiness_stale_product();

-- ─── Bloqueo de publicación por readiness ───────────────────────────
-- Si el canal tiene un perfil activo con «block_publish», solo se publica un
-- producto cuyo último cálculo en ese perfil sea «listo».
create or replace function private.readiness_block_reason(p_channel uuid, p_product uuid)
returns text language sql stable security definer set search_path = '' as $$
  select 'No está listo para «' || mp.name || '»'
         || coalesce(': ' || (select string_agg(i->>'field', ', ') from jsonb_array_elements(mr.issues) i), ' (calcula la readiness en Mapping)')
  from public.mapping_profiles mp
  left join public.mapping_readiness mr on mr.profile_id = mp.id and mr.product_id = p_product
  where mp.channel_id = p_channel and mp.is_active and mp.block_publish and coalesce(mr.ready, false) = false
  limit 1;
$$;

do $$
declare def text;
begin
  select pg_get_functiondef('public.publish_products(uuid, uuid[], boolean)'::regprocedure) into def;
  def := replace(def,
    $r$      if sku is null then raise exception 'Producto no encontrado'; end if;
      if p_publish then$r$,
    $r$      if sku is null then raise exception 'Producto no encontrado'; end if;
      if p_publish and private.readiness_block_reason(ch.id, pid) is not null then
        raise exception '%', private.readiness_block_reason(ch.id, pid);
      end if;
      if p_publish then$r$);
  if def not like '%readiness_block_reason%' then raise exception 'No se ha podido actualizar publish_products'; end if;
  execute def;
end $$;
