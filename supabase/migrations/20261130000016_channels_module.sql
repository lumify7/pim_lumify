-- ════════════════════════════════════════════════════════════════════
-- Módulo 8 · Canales
-- · Credenciales de API cifradas en Supabase Vault (nunca legibles desde
--   la app; solo se guardan los 4 últimos caracteres como pista).
-- · Feed de productos por canal con token (se guarda solo su hash).
-- · Publicación por lotes y despublicación automática si deja de cumplir.
-- ════════════════════════════════════════════════════════════════════

alter table public.channels
  add column description     text,
  add column secret_id        uuid,             -- vault.secrets.id
  add column api_key_hint     text,             -- "••••1234"
  add column feed_enabled     boolean not null default false,
  add column feed_token_hash  text,
  add column feed_token_hint  text,
  add column feed_format      text not null default 'json' check (feed_format in ('json', 'csv')),
  add column only_published   boolean not null default true;   -- el feed solo incluye productos con estado «publicado»

-- Nadie puede escribir directamente las columnas sensibles: solo las funciones de abajo
revoke insert, update on public.channels from authenticated;
grant insert (organization_id, name, type, connector, endpoint_url, locales, status, description, feed_enabled, feed_format, only_published)
  on public.channels to authenticated;
grant update (name, type, connector, endpoint_url, locales, status, description, feed_enabled, feed_format, only_published)
  on public.channels to authenticated;

-- Los idiomas del canal deben estar configurados en la empresa
create or replace function private.validate_channel_locales()
returns trigger language plpgsql security definer set search_path = '' as $$
declare org_locales text[];
begin
  if coalesce(cardinality(new.locales), 0) = 0 then
    raise exception 'El canal debe publicar en al menos un idioma' using errcode = '23514';
  end if;
  select o.locales into org_locales from public.organizations o where o.id = new.organization_id;
  if not (new.locales <@ org_locales) then
    raise exception 'Algún idioma del canal no está configurado en la empresa (Configuración → Idiomas)' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validate_channel_locales before insert or update of locales on public.channels
  for each row execute function private.validate_channel_locales();

-- Al borrar un canal se borra su secreto de Vault
create or replace function private.drop_channel_secret()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.secret_id is not null then delete from vault.secrets where id = old.secret_id; end if;
  return old;
end $$;
create trigger drop_channel_secret after delete on public.channels
  for each row execute function private.drop_channel_secret();

-- ─── Credenciales ───────────────────────────────────────────────────
create or replace function public.set_channel_credentials(p_channel uuid, p_api_key text, p_api_secret text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare ch public.channels%rowtype; payload text; hint text;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null or not private.can_write(ch.organization_id, 'canales') then
    raise exception 'No tienes permiso para configurar este canal' using errcode = '42501';
  end if;
  if coalesce(trim(p_api_key), '') = '' then raise exception 'La API key no puede estar vacía'; end if;
  payload := jsonb_build_object('api_key', trim(p_api_key), 'api_secret', nullif(trim(coalesce(p_api_secret, '')), ''))::text;
  hint := '••••' || right(trim(p_api_key), 4);
  if ch.secret_id is not null and exists (select 1 from vault.secrets where id = ch.secret_id) then
    perform vault.update_secret(ch.secret_id, payload);
  else
    ch.secret_id := vault.create_secret(payload, 'channel_' || ch.id::text, 'Credenciales del canal ' || ch.name);
  end if;
  update public.channels set secret_id = ch.secret_id, api_key_hint = hint where id = ch.id;
  return hint;
end $$;

create or replace function public.clear_channel_credentials(p_channel uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ch public.channels%rowtype;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null or not private.can_write(ch.organization_id, 'canales') then
    raise exception 'No tienes permiso para configurar este canal' using errcode = '42501';
  end if;
  if ch.secret_id is not null then delete from vault.secrets where id = ch.secret_id; end if;
  update public.channels set secret_id = null, api_key_hint = null where id = ch.id;
end $$;

-- ─── Token del feed ─────────────────────────────────────────────────
-- Devuelve el token en claro una sola vez; solo se guarda su hash.
create or replace function public.rotate_feed_token(p_channel uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare ch public.channels%rowtype; token text;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null or not private.can_write(ch.organization_id, 'canales') then
    raise exception 'No tienes permiso para configurar este canal' using errcode = '42501';
  end if;
  token := 'lfd_' || encode(extensions.gen_random_bytes(24), 'hex');
  update public.channels
     set feed_token_hash = encode(extensions.digest(token, 'sha256'), 'hex'),
         feed_token_hint = '…' || right(token, 4),
         feed_enabled = true
   where id = ch.id;
  return token;
end $$;

-- ─── Publicación ────────────────────────────────────────────────────
-- p_publish = true publica, false despublica. Devuelve el resultado por producto.
create or replace function public.publish_products(p_channel uuid, p_products uuid[], p_publish boolean default true)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare ch public.channels%rowtype; pid uuid; sku text; results jsonb := '[]'::jsonb;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null then raise exception 'Canal no encontrado'; end if;
  if ch.status = 'disabled' and p_publish then raise exception 'El canal "%" está desactivado', ch.name; end if;
  if cardinality(p_products) > 1000 then raise exception 'Máximo 1000 productos por operación'; end if;
  foreach pid in array p_products loop
    select p.sku into sku from public.products p where p.id = pid and p.organization_id = ch.organization_id;
    begin
      if sku is null then raise exception 'Producto no encontrado'; end if;
      if p_publish then
        insert into public.product_channel_publish (product_id, channel_id, organization_id, status, published_at, error_message)
        values (pid, ch.id, ch.organization_id, 'published', now(), null)
        on conflict (product_id, channel_id) do update
          set status = 'published', published_at = now(), error_message = null, updated_at = now();
      else
        update public.product_channel_publish set status = 'unpublished', updated_at = now()
         where product_id = pid and channel_id = ch.id;
      end if;
      results := results || jsonb_build_object('id', pid, 'sku', sku, 'ok', true);
    exception when others then
      results := results || jsonb_build_object('id', pid, 'sku', sku, 'ok', false, 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;

-- Si un producto deja de cumplir compliance, se despublica de sus canales
create or replace function private.unpublish_noncompliant()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_publishable and (tg_op = 'INSERT' or old.is_publishable) then
    update public.product_channel_publish
       set status = 'unpublished', error_message = 'Despublicado automáticamente: dejó de cumplir compliance', updated_at = now()
     where product_id = new.product_id and status in ('published', 'pending');
  end if;
  return null;
end $$;
create trigger unpublish_noncompliant after insert or update of is_publishable on public.product_compliance
  for each row execute function private.unpublish_noncompliant();

-- ─── Métricas por canal ─────────────────────────────────────────────
create or replace function public.channel_stats()
returns table (channel_id uuid, published bigint, unpublished bigint, errors bigint, attributes bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id,
         count(pcp.product_id) filter (where pcp.status = 'published'),
         count(pcp.product_id) filter (where pcp.status = 'unpublished'),
         count(pcp.product_id) filter (where pcp.status = 'error'),
         (select count(*) from public.attributes a
           where a.organization_id = c.organization_id and a.status = 'active' and a.is_exportable
             and (a.all_channels or exists (select 1 from public.attribute_channels ac where ac.attribute_id = a.id and ac.channel_id = c.id)))
  from public.channels c
  left join public.product_channel_publish pcp on pcp.channel_id = c.id
  where c.organization_id = private.current_org_id()
  group by c.id;
$$;

-- ─── Feed público (con token) ───────────────────────────────────────
-- Accesible sin sesión: valida el token contra el hash. Incluye los
-- productos publicados en el canal, los atributos exportables visibles en
-- el canal y solo los idiomas del canal.
create or replace function public.channel_feed(p_channel uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ch public.channels%rowtype; out jsonb;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null or not ch.feed_enabled or ch.status = 'disabled' or ch.feed_token_hash is null
     or ch.feed_token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') then
    raise exception 'Feed no disponible' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizations o where o.id = ch.organization_id and o.status = 'active') then
    raise exception 'Feed no disponible' using errcode = '42501';
  end if;

  with attrs as (
    select a.id, a.code, a.name, a.type, a.is_localizable
    from public.attributes a
    left join public.attribute_groups g on g.id = a.group_id
    where a.organization_id = ch.organization_id and a.status = 'active' and a.is_exportable
      and coalesce(g.scope, 'product') = 'product'
      and (a.all_channels or exists (select 1 from public.attribute_channels ac where ac.attribute_id = a.id and ac.channel_id = ch.id))
  ),
  prods as (
    select p.id, p.sku, p.name, p.status, p.category_id, p.updated_at, pcp.published_at
    from public.product_channel_publish pcp
    join public.products p on p.id = pcp.product_id
    where pcp.channel_id = ch.id and pcp.status = 'published'
      and (not ch.only_published or p.status = 'published')
  )
  select jsonb_build_object(
    'channel', jsonb_build_object('id', ch.id, 'name', ch.name, 'type', ch.type, 'locales', to_jsonb(ch.locales)),
    'generated_at', now(),
    'count', (select count(*) from prods),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sku', pr.sku, 'name', pr.name, 'status', pr.status,
        'category', (select jsonb_build_object('code', c.code, 'name', c.name) from public.categories c where c.id = pr.category_id),
        'published_at', pr.published_at, 'updated_at', pr.updated_at,
        'attributes', coalesce((
          select jsonb_object_agg(at.code,
            case when at.is_localizable then
              coalesce((select jsonb_object_agg(pa.locale, pa.value) from public.product_attributes pa
                         where pa.product_id = pr.id and pa.attribute_id = at.id and pa.locale = any (ch.locales)), '{}'::jsonb)
            else
              (select pa.value from public.product_attributes pa where pa.product_id = pr.id and pa.attribute_id = at.id and pa.locale = '')
            end)
          from attrs at
          where exists (select 1 from public.product_attributes pa where pa.product_id = pr.id and pa.attribute_id = at.id)
        ), '{}'::jsonb),
        'assets', coalesce((
          select jsonb_agg(jsonb_build_object('name', a.file_name, 'type', a.file_type, 'alt', a.alt_text, 'main', pa.is_main) order by pa.is_main desc, pa.sort_order)
          from public.product_assets pa join public.assets a on a.id = pa.asset_id
          where pa.product_id = pr.id
            and (not exists (select 1 from public.asset_channels x where x.asset_id = a.id)
                 or exists (select 1 from public.asset_channels x where x.asset_id = a.id and x.channel_id = ch.id))
        ), '[]'::jsonb)
      ) order by pr.sku)
      from prods pr
    ), '[]'::jsonb)
  ) into out;

  update public.channels set last_sync_at = now() where id = ch.id;
  return out;
end $$;

revoke all on function public.set_channel_credentials(uuid, text, text) from public, anon;
revoke all on function public.clear_channel_credentials(uuid) from public, anon;
revoke all on function public.rotate_feed_token(uuid) from public, anon;
revoke all on function public.publish_products(uuid, uuid[], boolean) from public, anon;
revoke all on function public.channel_stats() from public, anon;
revoke all on function public.channel_feed(uuid, text) from public;
grant execute on function public.set_channel_credentials(uuid, text, text) to authenticated;
grant execute on function public.clear_channel_credentials(uuid) to authenticated;
grant execute on function public.rotate_feed_token(uuid) to authenticated;
grant execute on function public.publish_products(uuid, uuid[], boolean) to authenticated;
grant execute on function public.channel_stats() to authenticated;
grant execute on function public.channel_feed(uuid, text) to anon, authenticated;
