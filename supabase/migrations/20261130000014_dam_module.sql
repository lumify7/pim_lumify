-- ════════════════════════════════════════════════════════════════════
-- Módulo 7 · DAM
-- · Un activo puede vincularse a varios productos (product_assets), con
--   una imagen principal por producto.
-- · Canales por activo (asset_channels).
-- · Metadatos: atributos de grupos con scope = 'asset' (p. ej. "Digitales/DAM").
--   Se guardan en assets.metadata y no cuentan en la completitud del producto.
-- ════════════════════════════════════════════════════════════════════

-- ─── Grupos de atributos de producto o de activo ───────────────────
alter table public.attribute_groups
  add column scope text not null default 'product' check (scope in ('product', 'asset'));
update public.attribute_groups set scope = 'asset' where name = 'Digitales/DAM';

-- Las empresas nuevas también nacen con "Digitales/DAM" como grupo de activos
do $$
declare def text;
begin
  select pg_get_functiondef('private.provision_organization(uuid)'::regprocedure) into def;
  def := regexp_replace(def, 'on conflict do nothing;',
    E'on conflict do nothing;\n  update public.attribute_groups set scope = ''asset'' where organization_id = org and name = ''Digitales/DAM'';');
  execute def;
end $$;

-- ─── Activos ────────────────────────────────────────────────────────
drop trigger if exists evaluate_on_asset on public.assets;
alter table public.assets
  drop column product_id,
  drop column is_main,
  drop column sort_order,
  add column width integer,
  add column height integer,
  add column updated_at timestamptz not null default now(),
  add constraint assets_metadata_object check (jsonb_typeof(metadata) = 'object'),
  add constraint assets_path_in_org check (split_part(file_path, '/', 1) = organization_id::text),
  add unique (id, organization_id);
create index on public.assets (organization_id, created_at desc);
create trigger set_updated_at before update on public.assets
  for each row execute function private.set_updated_at();

create table public.product_assets (
  product_id      uuid not null,
  asset_id        uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  is_main         boolean not null default false,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  primary key (product_id, asset_id),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade,
  foreign key (asset_id, organization_id) references public.assets (id, organization_id) on delete cascade
);
create index on public.product_assets (asset_id);
create unique index product_assets_one_main on public.product_assets (product_id) where is_main;

create table public.asset_channels (
  asset_id        uuid not null,
  channel_id      uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  primary key (asset_id, channel_id),
  foreign key (asset_id, organization_id) references public.assets (id, organization_id) on delete cascade,
  foreign key (channel_id, organization_id) references public.channels (id, organization_id) on delete cascade
);
create index on public.asset_channels (channel_id);

-- RLS: mismo esquema que el resto (vincular activos exige permiso de DAM o de productos)
alter table public.product_assets enable row level security;
alter table public.asset_channels enable row level security;
create policy "tenant_select" on public.product_assets for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "tenant_write" on public.product_assets for all to authenticated
  using ((select private.can_write(organization_id, 'dam')) or (select private.can_write(organization_id, 'productos')))
  with check ((select private.can_write(organization_id, 'dam')) or (select private.can_write(organization_id, 'productos')));
create policy "tenant_select" on public.asset_channels for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "tenant_write" on public.asset_channels for all to authenticated
  using ((select private.can_write(organization_id, 'dam')))
  with check ((select private.can_write(organization_id, 'dam')));
revoke all on public.product_assets, public.asset_channels from anon;

-- Si se quita la imagen principal, pasa a serlo la siguiente imagen
create or replace function private.ensure_main_asset()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid := coalesce(new.product_id, old.product_id);
begin
  if not exists (select 1 from public.product_assets where product_id = pid and is_main) then
    update public.product_assets pa set is_main = true
     where pa.product_id = pid and pa.asset_id = (
       select pa2.asset_id from public.product_assets pa2 join public.assets a on a.id = pa2.asset_id
        where pa2.product_id = pid and a.file_type = 'image'
        order by pa2.sort_order, pa2.created_at limit 1);
  end if;
  return null;
end $$;
create trigger ensure_main_asset after insert or delete on public.product_assets
  for each row execute function private.ensure_main_asset();

-- Marca la imagen principal de un producto (desmarca la anterior)
create or replace function public.set_main_asset(p_product uuid, p_asset uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.product_assets where product_id = p_product and asset_id = p_asset) then
    raise exception 'El activo no está vinculado a este producto';
  end if;
  update public.product_assets set is_main = false where product_id = p_product and is_main and asset_id <> p_asset;
  update public.product_assets set is_main = true where product_id = p_product and asset_id = p_asset;
end $$;
revoke all on function public.set_main_asset(uuid, uuid) from public, anon;
grant execute on function public.set_main_asset(uuid, uuid) to authenticated;

-- Calidad del producto: imagen vinculada; completitud sin atributos de activo
do $$
declare def text;
begin
  select pg_get_functiondef('private.evaluate_product(uuid)'::regprocedure) into def;
  def := replace(def,
    'exists (select 1 from public.assets where product_id = pid and file_type = ''image'')',
    'exists (select 1 from public.product_assets pa join public.assets a on a.id = pa.asset_id where pa.product_id = pid and a.file_type = ''image'')');
  def := replace(def,
    'where a.organization_id = prod.organization_id and a.is_required and a.status = ''active'';',
    'where a.organization_id = prod.organization_id and a.is_required and a.status = ''active''
    and not exists (select 1 from public.attribute_groups g where g.id = a.group_id and g.scope = ''asset'');');
  if def not like '%public.product_assets pa join%' or def not like '%g.scope = ''asset''%' then
    raise exception 'No se ha podido actualizar evaluate_product';
  end if;
  execute def;
end $$;

create trigger evaluate_on_product_asset after insert or update or delete on public.product_assets
  for each row execute function private.trg_related_evaluate();

-- Cambiar el scope de un grupo recalcula la completitud de la empresa
create or replace function private.trg_group_scope_reevaluate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if new.scope is distinct from old.scope then
    for pid in select id from public.products where organization_id = new.organization_id loop
      perform private.evaluate_product(pid);
    end loop;
  end if;
  return null;
end $$;
create trigger group_scope_reevaluate after update of scope on public.attribute_groups
  for each row execute function private.trg_group_scope_reevaluate();

-- ─── Métricas del DAM ───────────────────────────────────────────────
create or replace function public.dam_stats()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'total', count(*),
    'images', count(*) filter (where a.file_type = 'image'),
    'linked', count(*) filter (where exists (select 1 from public.product_assets pa where pa.asset_id = a.id)),
    'bytes', coalesce(sum(a.size_bytes), 0))
  from public.assets a
  where a.organization_id = private.current_org_id();
$$;
revoke all on function public.dam_stats() from public, anon;
grant execute on function public.dam_stats() to authenticated;
