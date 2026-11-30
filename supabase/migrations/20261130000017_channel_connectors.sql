-- ════════════════════════════════════════════════════════════════════
-- Conectores nativos de canal: Shopify, WooCommerce y PrestaShop.
-- La sincronización la ejecuta la Edge Function «channel-sync»: es la
-- única que puede leer las credenciales de Vault (rol service_role).
-- ════════════════════════════════════════════════════════════════════

alter table public.channels
  add column connector_kind text not null default 'none'
    check (connector_kind in ('none', 'shopify', 'woocommerce', 'prestashop')),
  add column settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object');
grant insert (connector_kind, settings), update (connector_kind, settings) on public.channels to authenticated;

alter table public.product_channel_publish
  add column external_id  text,
  add column external_url text,
  add column needs_sync   boolean not null default false,
  add column synced_at    timestamptz;
create index on public.product_channel_publish (channel_id) where needs_sync;

-- Compliance también bloquea dejar un producto «pendiente» de publicar
create or replace function private.check_publishable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('published', 'pending') and exists (
    select 1 from public.product_compliance pc
    where pc.product_id = new.product_id and not pc.is_publishable
  ) then
    raise exception 'El producto no cumple los requisitos de compliance y no se puede publicar';
  end if;
  return new;
end $$;

-- Publicar: en canales con conector queda «pendiente» hasta sincronizar
create or replace function public.publish_products(p_channel uuid, p_products uuid[], p_publish boolean default true)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare ch public.channels%rowtype; pid uuid; sku text; results jsonb := '[]'::jsonb; connected boolean;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null then raise exception 'Canal no encontrado'; end if;
  if ch.status = 'disabled' and p_publish then raise exception 'El canal "%" está desactivado', ch.name; end if;
  if cardinality(p_products) > 1000 then raise exception 'Máximo 1000 productos por operación'; end if;
  connected := ch.connector_kind <> 'none';
  foreach pid in array p_products loop
    select p.sku into sku from public.products p where p.id = pid and p.organization_id = ch.organization_id;
    begin
      if sku is null then raise exception 'Producto no encontrado'; end if;
      if p_publish then
        insert into public.product_channel_publish (product_id, channel_id, organization_id, status, published_at, error_message, needs_sync)
        values (pid, ch.id, ch.organization_id, case when connected then 'pending' else 'published' end::public.publish_status,
                case when connected then null else now() end, null, connected)
        on conflict (product_id, channel_id) do update
          set status = case when connected then 'pending' else 'published' end::public.publish_status,
              published_at = case when connected then public.product_channel_publish.published_at else now() end,
              error_message = null, needs_sync = connected, updated_at = now();
      else
        update public.product_channel_publish
           set status = 'unpublished', updated_at = now(),
               needs_sync = connected and external_id is not null
         where product_id = pid and channel_id = ch.id;
      end if;
      results := results || jsonb_build_object('id', pid, 'sku', sku, 'ok', true);
    exception when others then
      results := results || jsonb_build_object('id', pid, 'sku', sku, 'ok', false, 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;

-- Si deja de cumplir: se despublica y, si está en una tienda, se marca para pasarlo a borrador allí
create or replace function private.unpublish_noncompliant()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_publishable and (tg_op = 'INSERT' or old.is_publishable) then
    update public.product_channel_publish
       set status = 'unpublished', error_message = 'Despublicado automáticamente: dejó de cumplir compliance',
           needs_sync = external_id is not null, updated_at = now()
     where product_id = new.product_id and status in ('published', 'pending');
  end if;
  return null;
end $$;

-- Cambios en el producto → pendiente de sincronizar en las tiendas donde está publicado
create or replace function private.mark_product_for_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid := coalesce(new.product_id, old.product_id);
begin
  update public.product_channel_publish pcp set needs_sync = true
   where pcp.product_id = pid and pcp.status in ('published', 'pending') and not pcp.needs_sync
     and exists (select 1 from public.channels c where c.id = pcp.channel_id and c.connector_kind <> 'none');
  return null;
end $$;
create or replace function private.mark_product_for_sync_p()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.product_channel_publish pcp set needs_sync = true
   where pcp.product_id = new.id and pcp.status in ('published', 'pending') and not pcp.needs_sync
     and exists (select 1 from public.channels c where c.id = pcp.channel_id and c.connector_kind <> 'none');
  return null;
end $$;
create trigger mark_sync_on_values after insert or update or delete on public.product_attributes
  for each row execute function private.mark_product_for_sync();
create trigger mark_sync_on_assets after insert or update or delete on public.product_assets
  for each row execute function private.mark_product_for_sync();
create trigger mark_sync_on_product after update of name, category_id, status on public.products
  for each row execute function private.mark_product_for_sync_p();

-- Pendientes de sincronizar por canal (para la app)
create or replace function public.channel_sync_pending()
returns table (channel_id uuid, pending bigint, errors bigint)
language sql stable security invoker set search_path = '' as $$
  select pcp.channel_id, count(*) filter (where pcp.needs_sync), count(*) filter (where pcp.status = 'error')
  from public.product_channel_publish pcp
  where pcp.organization_id = private.current_org_id()
  group by pcp.channel_id;
$$;

-- ¿Puede el usuario actual sincronizar este canal? (lo usa la Edge Function con el JWT del usuario)
create or replace function public.can_sync_channel(p_channel uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.channels c where c.id = p_channel and private.can_write(c.organization_id, 'canales'));
$$;

-- ─── Solo service_role (Edge Function) ─────────────────────────────
create or replace function public.channel_secret_for_sync(p_channel uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret::jsonb
  from public.channels c join vault.decrypted_secrets s on s.id = c.secret_id
  where c.id = p_channel;
$$;

-- Productos a sincronizar con sus datos (atributos en el idioma del canal)
create or replace function public.channel_sync_payload(p_channel uuid, p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ch public.channels%rowtype; loc text; primary_locale text;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null then raise exception 'Canal no encontrado'; end if;
  select coalesce(o.locales[1], 'ES') into primary_locale from public.organizations o where o.id = ch.organization_id;
  loc := coalesce(nullif(ch.settings->>'locale', ''), ch.locales[1], primary_locale);
  return jsonb_build_object(
    'channel', jsonb_build_object('id', ch.id, 'name', ch.name, 'kind', ch.connector_kind, 'endpoint', ch.endpoint_url,
                                  'settings', ch.settings, 'locale', loc, 'only_published', ch.only_published),
    'remaining', (select count(*) from public.product_channel_publish where channel_id = ch.id and needs_sync),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id', p.id, 'sku', p.sku, 'name', p.name, 'product_status', p.status,
        'publish_status', pcp.status, 'external_id', pcp.external_id,
        'category', (select c.name from public.categories c where c.id = p.category_id),
        'values', coalesce((
          select jsonb_object_agg(a.code, coalesce(
            (select pa.value from public.product_attributes pa where pa.product_id = p.id and pa.attribute_id = a.id and pa.locale = case when a.is_localizable then loc else '' end),
            (select pa.value from public.product_attributes pa where pa.product_id = p.id and pa.attribute_id = a.id and a.is_localizable and pa.locale = primary_locale)))
          from public.attributes a
          where a.organization_id = ch.organization_id and a.status = 'active'
            and exists (select 1 from public.product_attributes pa where pa.product_id = p.id and pa.attribute_id = a.id)
        ), '{}'::jsonb),
        'images', coalesce((
          select jsonb_agg(jsonb_build_object('path', a.file_path, 'alt', a.alt_text) order by pa.is_main desc, pa.sort_order, pa.created_at)
          from public.product_assets pa join public.assets a on a.id = pa.asset_id
          where pa.product_id = p.id and a.file_type = 'image'
            and (not exists (select 1 from public.asset_channels x where x.asset_id = a.id)
                 or exists (select 1 from public.asset_channels x where x.asset_id = a.id and x.channel_id = ch.id))
        ), '[]'::jsonb)
      ))
      from (select * from public.product_channel_publish where channel_id = ch.id and needs_sync order by updated_at limit greatest(1, least(p_limit, 50))) pcp
      join public.products p on p.id = pcp.product_id
    ), '[]'::jsonb)
  );
end $$;

-- Resultado de sincronizar un producto
create or replace function public.channel_sync_result(
  p_channel uuid, p_product uuid, p_ok boolean, p_external_id text default null, p_external_url text default null, p_message text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare cur public.product_channel_publish%rowtype;
begin
  select * into cur from public.product_channel_publish where channel_id = p_channel and product_id = p_product;
  if cur.product_id is null then return; end if;
  if not p_ok then
    update public.product_channel_publish
       set status = case when cur.status = 'unpublished' then 'unpublished' else 'error' end::public.publish_status,
           error_message = left(coalesce(p_message, 'Error de sincronización'), 500), needs_sync = false, synced_at = now(), updated_at = now()
     where channel_id = p_channel and product_id = p_product;
    return;
  end if;
  begin
    update public.product_channel_publish
       set status = case when cur.status = 'unpublished' then 'unpublished' else 'published' end::public.publish_status,
           published_at = case when cur.status = 'unpublished' then cur.published_at else coalesce(cur.published_at, now()) end,
           external_id = coalesce(p_external_id, cur.external_id), external_url = coalesce(p_external_url, cur.external_url),
           error_message = null, needs_sync = false, synced_at = now(), updated_at = now()
     where channel_id = p_channel and product_id = p_product;
  exception when others then
    update public.product_channel_publish
       set status = 'error', error_message = left(sqlerrm, 500), needs_sync = false, synced_at = now(), updated_at = now()
     where channel_id = p_channel and product_id = p_product;
  end;
end $$;

-- Estado de la conexión tras probar o sincronizar
create or replace function public.channel_connection_result(p_channel uuid, p_ok boolean, p_synced boolean default false)
returns void language sql security definer set search_path = '' as $$
  update public.channels
     set status = case when status = 'disabled' then status when p_ok then 'connected' else 'error' end::public.channel_status,
         last_sync_at = case when p_synced then now() else last_sync_at end
   where id = p_channel;
$$;

revoke all on function public.channel_secret_for_sync(uuid) from public, anon, authenticated;
revoke all on function public.channel_sync_payload(uuid, int) from public, anon, authenticated;
revoke all on function public.channel_sync_result(uuid, uuid, boolean, text, text, text) from public, anon, authenticated;
revoke all on function public.channel_connection_result(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.channel_secret_for_sync(uuid) to service_role;
grant execute on function public.channel_sync_payload(uuid, int) to service_role;
grant execute on function public.channel_sync_result(uuid, uuid, boolean, text, text, text) to service_role;
grant execute on function public.channel_connection_result(uuid, boolean, boolean) to service_role;
revoke all on function public.channel_sync_pending() from public, anon;
revoke all on function public.can_sync_channel(uuid) from public, anon;
grant execute on function public.channel_sync_pending() to authenticated;
grant execute on function public.can_sync_channel(uuid) to authenticated;
