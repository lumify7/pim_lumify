-- ════════════════════════════════════════════════════════════════════
-- Variantes en canales, feeds, mapping e import/export
-- · Se publica el padre: sus variantes válidas viajan con él.
--   Publicar una variante publica su padre.
-- · Feed: una línea por variante con los datos heredados y item_group_id.
-- · Conectores: el payload del padre incluye sus variantes y los ejes.
-- · Import: columnas sku_padre y familia_codigo.
-- ════════════════════════════════════════════════════════════════════

-- Texto visible de un valor (las opciones de lista usan su etiqueta en el idioma)
create or replace function private.value_label(a public.attributes, v jsonb, loc text)
returns text language sql stable set search_path = '' as $$
  select case
    when v is null then null
    when a.type = 'select' then coalesce(
      (select coalesce(nullif(o->'labels'->>loc, ''), o->>'label', o->>'value') from jsonb_array_elements(a.options) o where o->>'value' = v #>> '{}' limit 1),
      v #>> '{}')
    when jsonb_typeof(v) = 'array' then (select string_agg(x, ', ') from jsonb_array_elements_text(v) x)
    else v #>> '{}' end;
$$;

-- Valores de un producto en un idioma: los propios y, en una variante, los heredados del padre (no nivel sku)
create or replace function private.merged_values(pid uuid, loc text, primary_locale text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (select id, parent_id, organization_id from public.products where id = pid)
  select coalesce(jsonb_object_agg(a.code, v.value), '{}'::jsonb)
  from p
  join public.attributes a on a.organization_id = p.organization_id and a.status = 'active'
  cross join lateral (
    select pa.value from public.product_attributes pa
    where pa.attribute_id = a.id
      and (pa.product_id = p.id or (pa.product_id = p.parent_id and a.level <> 'sku'))
      and pa.locale = any (case when a.is_localizable then array[loc, primary_locale] else array[''] end)
      and private.value_is_filled(pa.value)
    order by (pa.product_id = p.id) desc, (pa.locale = loc) desc
    limit 1) v;
$$;

-- Atributos que distinguen las variantes de un padre: los ejes de su familia
-- o, si no hay, los de nivel sku cuyo valor cambia entre variantes.
create or replace function private.variant_axes(pid uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  with kids as (select id from public.products where parent_id = pid),
  fam as (select f.variant_axes from public.product_families f where f.id = private.product_family_id(pid)),
  from_family as (
    select a.id, a.sort_order from public.attributes a, fam
    where a.id = any (fam.variant_axes)
      and exists (select 1 from public.product_attributes pa where pa.attribute_id = a.id and pa.product_id in (select id from kids))),
  detected as (
    select a.id, a.sort_order from public.attributes a
    join public.products p on p.id = pid and a.organization_id = p.organization_id
    where a.level = 'sku' and a.status = 'active' and a.type in ('select', 'text', 'integer', 'decimal')
      and (select count(distinct pa.value) from public.product_attributes pa where pa.attribute_id = a.id and pa.product_id in (select id from kids)) > 1)
  select coalesce(
    (select array_agg(id order by sort_order) from from_family),
    (select array_agg(id order by sort_order) from detected),
    '{}');
$$;

-- ─── Bloqueo por readiness: un padre con variantes está listo si alguna lo está ──
create or replace function private.readiness_block_reason_one(p_channel uuid, p_product uuid)
returns text language sql stable security definer set search_path = '' as $$
  select 'No está listo para «' || mp.name || '»'
         || coalesce(': ' || (select string_agg(i->>'field', ', ') from jsonb_array_elements(mr.issues) i), ' (calcula la readiness en Mapping)')
  from public.mapping_profiles mp
  left join public.mapping_readiness mr on mr.profile_id = mp.id and mr.product_id = p_product
  where mp.channel_id = p_channel and mp.is_active and mp.block_publish and coalesce(mr.ready, false) = false
  limit 1;
$$;
create or replace function private.readiness_block_reason(p_channel uuid, p_product uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.products where parent_id = p_product) then
    if exists (select 1 from public.products c where c.parent_id = p_product and private.readiness_block_reason_one(p_channel, c.id) is null) then
      return null;
    end if;
    return (select 'Ninguna variante está lista' || coalesce(' para «' || mp.name || '»', '')
            from public.mapping_profiles mp where mp.channel_id = p_channel and mp.is_active and mp.block_publish limit 1);
  end if;
  return private.readiness_block_reason_one(p_channel, p_product);
end $$;

-- ─── Publicar: una variante se publica con su padre ─────────────────
create or replace function public.publish_products(p_channel uuid, p_products uuid[], p_publish boolean default true)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ch public.channels%rowtype; req uuid; pid uuid; sku text; kind text; par uuid; note text;
  done uuid[] := '{}'; results jsonb := '[]'::jsonb; connected boolean;
begin
  select * into ch from public.channels where id = p_channel;
  if ch.id is null then raise exception 'Canal no encontrado'; end if;
  if ch.status = 'disabled' and p_publish then raise exception 'El canal "%" está desactivado', ch.name; end if;
  if cardinality(p_products) > 1000 then raise exception 'Máximo 1000 productos por operación'; end if;
  connected := ch.connector_kind <> 'none';
  foreach req in array p_products loop
    sku := null; note := null; pid := req;
    select p.sku, p.kind, p.parent_id into sku, kind, par from public.products p where p.id = req and p.organization_id = ch.organization_id;
    if kind = 'variant' and par is not null then
      select p.sku into note from public.products p where p.id = par;
      note := 'Las variantes se publican con su producto padre ' || note;
      pid := par;
    end if;
    begin
      if sku is null then raise exception 'Producto no encontrado'; end if;
      if pid = any (done) then
        results := results || jsonb_build_object('id', req, 'sku', sku, 'ok', true, 'message', note);
        continue;
      end if;
      done := done || pid;
      if p_publish and private.readiness_block_reason(ch.id, pid) is not null then
        raise exception '%', private.readiness_block_reason(ch.id, pid);
      end if;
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
      results := results || jsonb_build_object('id', req, 'sku', sku, 'ok', true, 'message', note);
    exception when others then
      results := results || jsonb_build_object('id', req, 'sku', sku, 'ok', false, 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;
revoke all on function public.publish_products(uuid, uuid[], boolean) from public, anon;
grant execute on function public.publish_products(uuid, uuid[], boolean) to authenticated;

-- ─── Marcar para sincronizar: lo que cambia en una variante afecta al padre ──
create or replace function private.mark_sync(pid uuid)
returns void language sql security definer set search_path = '' as $$
  update public.product_channel_publish pcp set needs_sync = true
   where pcp.product_id in (select pid union select parent_id from public.products where id = pid and parent_id is not null)
     and pcp.status in ('published', 'pending') and not pcp.needs_sync
     and exists (select 1 from public.channels c where c.id = pcp.channel_id and c.connector_kind <> 'none');
$$;
create or replace function private.mark_product_for_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.mark_sync(coalesce(new.product_id, old.product_id));
  return null;
end $$;
create or replace function private.mark_product_for_sync_p()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.parent_id is not null and old.parent_id is distinct from new.parent_id then
    perform private.mark_sync(old.parent_id);
  end if;
  perform private.mark_sync(new.id);
  return null;
end $$;
drop trigger mark_sync_on_product on public.products;
create trigger mark_sync_on_product after update of name, sku, category_id, status, parent_id, kind on public.products
  for each row execute function private.mark_product_for_sync_p();
create trigger mark_sync_on_variant_insert after insert on public.products
  for each row when (new.parent_id is not null) execute function private.mark_product_for_sync_p();
create or replace function private.mark_sync_on_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.parent_id is not null then perform private.mark_sync(old.parent_id); end if;
  return null;
end $$;
create trigger mark_sync_on_variant_delete after delete on public.products
  for each row execute function private.mark_sync_on_delete();
-- Una variante que deja de cumplir (o vuelve a cumplir) cambia lo que se envía con el padre
create or replace function private.mark_sync_on_compliance()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.is_publishable is distinct from old.is_publishable then
    perform private.mark_sync(new.product_id);
  end if;
  return null;
end $$;
create trigger mark_sync_on_compliance after insert or update of is_publishable on public.product_compliance
  for each row execute function private.mark_sync_on_compliance();

-- ─── Readiness desactualizada también en las variantes ──────────────
create or replace function private.readiness_stale()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid := coalesce(new.product_id, old.product_id);
begin
  delete from public.mapping_readiness where product_id = pid or product_id in (select id from public.products where parent_id = pid);
  return null;
end $$;
create or replace function private.readiness_stale_product()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is distinct from old.name or new.category_id is distinct from old.category_id or new.status is distinct from old.status
     or new.sku is distinct from old.sku or new.parent_id is distinct from old.parent_id or new.kind is distinct from old.kind then
    delete from public.mapping_readiness where product_id = new.id or product_id in (select id from public.products where parent_id = new.id);
  end if;
  return null;
end $$;

-- ─── Payload para conectores: el padre lleva sus variantes ──────────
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
        'product_id', p.id, 'sku', p.sku, 'name', p.name, 'product_status', p.status, 'kind', p.kind,
        'publish_status', pcp.status, 'external_id', pcp.external_id,
        'category', (select c.name from public.categories c where c.id = p.category_id),
        'values', private.merged_values(p.id, loc, primary_locale),
        'images', coalesce((
          select jsonb_agg(jsonb_build_object('path', a.file_path, 'alt', a.alt_text) order by pa.is_main desc, pa.sort_order, pa.created_at)
          from public.product_assets pa join public.assets a on a.id = pa.asset_id
          where pa.product_id = p.id and a.file_type = 'image'
            and (not exists (select 1 from public.asset_channels x where x.asset_id = a.id)
                 or exists (select 1 from public.asset_channels x where x.asset_id = a.id and x.channel_id = ch.id))
        ), '[]'::jsonb),
        'axes', (select coalesce(jsonb_agg(a.name order by array_position(private.variant_axes(p.id), a.id)), '[]'::jsonb)
                 from public.attributes a where a.id = any (private.variant_axes(p.id))),
        'variants', case when p.kind <> 'parent' then '[]'::jsonb else coalesce((
          select jsonb_agg(jsonb_build_object(
            'product_id', v.id, 'sku', v.sku, 'name', v.name, 'product_status', v.status,
            'values', private.merged_values(v.id, loc, primary_locale),
            'options', coalesce((
              select jsonb_agg(jsonb_build_object('name', a.name,
                       'value', coalesce(private.value_label(a, (private.merged_values(v.id, loc, primary_locale))->a.code, loc), v.sku))
                     order by array_position(private.variant_axes(p.id), a.id))
              from public.attributes a where a.id = any (private.variant_axes(p.id))), '[]'::jsonb),
            'images', coalesce((
              select jsonb_agg(jsonb_build_object('path', a.file_path, 'alt', a.alt_text) order by pa.is_main desc, pa.sort_order, pa.created_at)
              from public.product_assets pa join public.assets a on a.id = pa.asset_id
              where pa.product_id = v.id and a.file_type = 'image'
                and (not exists (select 1 from public.asset_channels x where x.asset_id = a.id)
                     or exists (select 1 from public.asset_channels x where x.asset_id = a.id and x.channel_id = ch.id))
            ), '[]'::jsonb)
          ) order by v.sku)
          from public.products v
          left join public.product_compliance vc on vc.product_id = v.id
          where v.parent_id = p.id and coalesce(vc.is_publishable, true)
            and (not ch.only_published or v.status = 'published')
            and private.readiness_block_reason_one(ch.id, v.id) is null
        ), '[]'::jsonb) end
      ))
      from (select * from public.product_channel_publish where channel_id = ch.id and needs_sync order by updated_at limit greatest(1, least(p_limit, 50))) pcp
      join public.products p on p.id = pcp.product_id
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.channel_sync_payload(uuid, int) from public, anon, authenticated;
grant execute on function public.channel_sync_payload(uuid, int) to service_role;

-- ─── Feed: una línea por variante ───────────────────────────────────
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
    select a.id, a.code, a.name, a.type, a.is_localizable, a.level
    from public.attributes a
    left join public.attribute_groups g on g.id = a.group_id
    where a.organization_id = ch.organization_id and a.status = 'active' and a.is_exportable
      and coalesce(g.scope, 'product') = 'product'
      and (a.all_channels or exists (select 1 from public.attribute_channels ac where ac.attribute_id = a.id and ac.channel_id = ch.id))
  ),
  published as (
    select p.*, pcp.published_at
    from public.product_channel_publish pcp
    join public.products p on p.id = pcp.product_id
    where pcp.channel_id = ch.id and pcp.status = 'published'
      and (not ch.only_published or p.status = 'published')
  ),
  -- Un padre con variantes se sustituye por sus variantes publicables
  prods as (
    select pb.id, pb.sku, pb.name, pb.status, pb.category_id, pb.updated_at, pb.published_at, null::uuid as parent_id, null::text as parent_sku
    from published pb
    where not exists (select 1 from public.products v where v.parent_id = pb.id)
    union all
    select v.id, v.sku, v.name, v.status, coalesce(v.category_id, pb.category_id), greatest(v.updated_at, pb.updated_at), pb.published_at, pb.id, pb.sku
    from published pb
    join public.products v on v.parent_id = pb.id
    left join public.product_compliance vc on vc.product_id = v.id
    where coalesce(vc.is_publishable, true) and (not ch.only_published or v.status = 'published')
  )
  select jsonb_build_object(
    'channel', jsonb_build_object('id', ch.id, 'name', ch.name, 'type', ch.type, 'locales', to_jsonb(ch.locales)),
    'generated_at', now(),
    'count', (select count(*) from prods),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sku', pr.sku, 'name', pr.name, 'status', pr.status,
        'parent_sku', pr.parent_sku, 'item_group_id', pr.parent_sku,
        'category', (select jsonb_build_object('code', c.code, 'name', c.name) from public.categories c where c.id = pr.category_id),
        'published_at', pr.published_at, 'updated_at', pr.updated_at,
        'attributes', coalesce((
          select jsonb_object_agg(at.code,
            case when at.is_localizable then
              coalesce((select jsonb_object_agg(x.locale, x.value) from (
                  select distinct on (pa.locale) pa.locale, pa.value from public.product_attributes pa
                  where pa.attribute_id = at.id and pa.locale = any (ch.locales)
                    and (pa.product_id = pr.id or (pa.product_id = pr.parent_id and at.level <> 'sku'))
                  order by pa.locale, (pa.product_id = pr.id) desc) x), '{}'::jsonb)
            else
              (select pa.value from public.product_attributes pa
                where pa.attribute_id = at.id and pa.locale = ''
                  and (pa.product_id = pr.id or (pa.product_id = pr.parent_id and at.level <> 'sku'))
                order by (pa.product_id = pr.id) desc limit 1)
            end)
          from attrs at
          where exists (select 1 from public.product_attributes pa where pa.attribute_id = at.id
                          and (pa.product_id = pr.id or (pa.product_id = pr.parent_id and at.level <> 'sku')))
        ), '{}'::jsonb),
        'assets', coalesce((
          select jsonb_agg(jsonb_build_object('name', a.file_name, 'type', a.file_type, 'alt', a.alt_text, 'main', pa.is_main)
                           order by (pa.product_id = pr.id) desc, pa.is_main desc, pa.sort_order)
          from public.product_assets pa join public.assets a on a.id = pa.asset_id
          where pa.product_id in (pr.id, pr.parent_id)
            and (not exists (select 1 from public.asset_channels x where x.asset_id = a.id)
                 or exists (select 1 from public.asset_channels x where x.asset_id = a.id and x.channel_id = ch.id))
        ), '[]'::jsonb)
      ) order by coalesce(pr.parent_sku, pr.sku), pr.sku)
      from prods pr
    ), '[]'::jsonb)
  ) into out;

  update public.channels set last_sync_at = now() where id = ch.id;
  return out;
end $$;
revoke all on function public.channel_feed(uuid, text) from public;

-- ─── Import de productos con sku_padre y familia_codigo ─────────────
-- Fila: { line, sku, name?, category_code?, status?, parent_sku?, family_code?, values: [...] }
create or replace function public.import_products(p_rows jsonb, p_mode text default 'upsert')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.current_org_id(); uid uuid := auth.uid();
  primary_locale text; r jsonb; v jsonb; pid uuid; cid uuid;
  cur_status public.product_status; attr record; loc text; val jsonb;
  created boolean; note text; results jsonb := '[]'::jsonb;
  par_id uuid; par_kind text; par_cat uuid; fam_id uuid;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Lote no válido (máximo 500 filas)' using errcode = '22023';
  end if;
  select coalesce(o.locales[1], 'ES') into primary_locale from public.organizations o where o.id = org;

  for r in select * from jsonb_array_elements(p_rows) loop
    note := null;
    begin
      if private.io_text(r, 'sku') is null then raise exception 'El SKU es obligatorio'; end if;
      cid := null;
      if private.io_text(r, 'category_code') is not null then
        select c.id into cid from public.categories c where c.organization_id = org and c.code = private.io_text(r, 'category_code');
        if cid is null then raise exception 'La categoría "%" no existe', private.io_text(r, 'category_code'); end if;
      end if;
      -- Producto padre (si la fila es una variante)
      par_id := null; par_cat := null;
      if private.io_text(r, 'parent_sku') is not null then
        if private.io_text(r, 'parent_sku') = private.io_text(r, 'sku') then raise exception 'Un producto no puede ser su propio padre'; end if;
        select p.id, p.kind, p.category_id into par_id, par_kind, par_cat from public.products p
         where p.organization_id = org and p.sku = private.io_text(r, 'parent_sku');
        if par_id is null then raise exception 'El producto padre "%" no existe', private.io_text(r, 'parent_sku'); end if;
        if par_kind = 'variant' then raise exception '"%" es una variante: no puede ser padre', private.io_text(r, 'parent_sku'); end if;
        if cid is null then cid := par_cat; end if;
      end if;
      fam_id := null;
      if private.io_text(r, 'family_code') is not null then
        select f.id into fam_id from public.product_families f where f.organization_id = org and f.code = private.io_text(r, 'family_code');
        if fam_id is null then raise exception 'La familia "%" no existe', private.io_text(r, 'family_code'); end if;
      end if;
      pid := null;
      select p.id, p.status into pid, cur_status from public.products p
       where p.organization_id = org and p.sku = private.io_text(r, 'sku');

      if pid is null then
        if p_mode = 'update' then raise exception 'El producto no existe y el perfil solo permite actualizar'; end if;
        if private.io_text(r, 'name') is null then raise exception 'El nombre es obligatorio para productos nuevos'; end if;
        insert into public.products (organization_id, sku, name, category_id, status, created_by)
        values (org, private.io_text(r, 'sku'), private.io_text(r, 'name'), cid, 'draft', uid)
        returning id into pid;
        created := true;
      else
        if p_mode = 'create' then raise exception 'El producto ya existe y el perfil solo permite crear'; end if;
        update public.products p set name = coalesce(private.io_text(r, 'name'), p.name), category_id = coalesce(cid, p.category_id)
         where p.id = pid;
        created := false;
      end if;
      if par_id is not null then
        if par_kind = 'simple' then update public.products set kind = 'parent' where id = par_id; par_kind := 'parent'; end if;
        update public.products set kind = 'variant', parent_id = par_id where id = pid and parent_id is distinct from par_id;
      end if;
      if fam_id is not null then update public.products set family_id = fam_id where id = pid and family_id is distinct from fam_id; end if;

      for v in select * from jsonb_array_elements(coalesce(r->'values', '[]'::jsonb)) loop
        select a.id, a.type, a.options, a.is_localizable into attr from public.attributes a
         where a.organization_id = org and a.code = v->>'code' and a.status <> 'archived';
        if attr.id is null then raise exception 'El atributo "%" no existe o está archivado', v->>'code'; end if;
        loc := case when attr.is_localizable then coalesce(nullif(v->>'locale', ''), primary_locale) else '' end;
        val := v->'value';
        if val is null or val = 'null'::jsonb then continue; end if;
        if attr.type = 'select' and jsonb_array_length(attr.options) > 0 and not exists (
          select 1 from jsonb_array_elements(attr.options) o where o->>'value' = val #>> '{}') then
          raise exception '"%": el valor "%" no es una opción válida', v->>'code', val #>> '{}';
        end if;
        if attr.type = 'multiselect' and jsonb_array_length(attr.options) > 0 and exists (
          select 1 from jsonb_array_elements_text(case when jsonb_typeof(val) = 'array' then val else jsonb_build_array(val) end) x
           where not exists (select 1 from jsonb_array_elements(attr.options) o where o->>'value' = x)) then
          raise exception '"%": alguno de los valores no es una opción válida', v->>'code';
        end if;
        if attr.type in ('integer', 'decimal') and jsonb_typeof(val) <> 'number' then raise exception '"%": debe ser un número', v->>'code'; end if;
        if attr.type = 'boolean' and jsonb_typeof(val) <> 'boolean' then raise exception '"%": debe ser sí o no', v->>'code'; end if;
        insert into public.product_attributes (product_id, attribute_id, organization_id, locale, value, updated_by)
        values (pid, attr.id, org, loc, val, uid)
        on conflict (product_id, attribute_id, locale) do update set value = excluded.value, updated_by = excluded.updated_by;
      end loop;

      if private.io_text(r, 'status') is not null then
        select p.status into cur_status from public.products p where p.id = pid;
        if (r->>'status')::public.product_status is distinct from cur_status then
          begin
            update public.products set status = (r->>'status')::public.product_status where id = pid;
          exception when others then
            note := 'Guardado, pero no se ha podido publicar: no cumple compliance';
          end;
        end if;
      end if;
      results := results || jsonb_build_object('line', r->'line', 'key', private.io_text(r, 'sku'),
        'result', case when created then 'created' else 'updated' end, 'message', note);
    exception when others then
      results := results || jsonb_build_object('line', r->'line', 'key', r->>'sku', 'result', 'error', 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;


-- ════════════════════════════════════════════════════════════════════
-- (aplicado como migración aparte: variant_axes_on_parent)
-- Ejes de variante del padre: se guardan al crear variantes
-- ════════════════════════════════════════════════════════════════════
alter table public.products add column variant_axes uuid[] not null default '{}';

create or replace function private.variant_axes(pid uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  with kids as (select id from public.products where parent_id = pid),
  own as (
    select a.id, array_position(p.variant_axes, a.id) as pos from public.products p
    join public.attributes a on a.id = any (p.variant_axes)
    where p.id = pid and a.status = 'active'),
  fam as (select f.variant_axes from public.product_families f where f.id = private.product_family_id(pid)),
  from_family as (
    select a.id, array_position(fam.variant_axes, a.id) as pos from public.attributes a, fam
    where a.id = any (fam.variant_axes) and a.status = 'active'
      and exists (select 1 from public.product_attributes pa where pa.attribute_id = a.id and pa.product_id in (select id from kids)))
  select coalesce(
    (select array_agg(id order by pos) from own),
    (select array_agg(id order by pos) from from_family),
    '{}');
$$;

drop function public.create_variants(uuid, jsonb);
create function public.create_variants(p_parent uuid, p_rows jsonb, p_axes text[] default null)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  par   public.products%rowtype;
  r     jsonb;
  k     text;
  attr  public.attributes%rowtype;
  vid   uuid;
  loc   text;
  n     int := 0;
  axes  uuid[];
begin
  select * into par from public.products where id = p_parent;
  if not found then raise exception 'Producto padre no encontrado'; end if;
  if par.kind = 'variant' then raise exception 'Una variante no puede tener variantes'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'No hay variantes que crear'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Máximo 500 variantes por vez'; end if;
  if par.kind = 'simple' then update public.products set kind = 'parent' where id = p_parent; end if;
  select coalesce(o.locales[1], 'ES') into loc from public.organizations o where o.id = par.organization_id;

  if p_axes is not null then
    select array_agg(a.id order by array_position(p_axes, a.code)) into axes
    from public.attributes a where a.organization_id = par.organization_id and a.code = any (p_axes);
    update public.products
       set variant_axes = (select coalesce(array_agg(distinct x), '{}') from unnest(variant_axes || coalesce(axes, '{}')) x)
     where id = p_parent;
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    if coalesce(trim(r->>'sku'), '') = '' then raise exception 'Hay una variante sin SKU'; end if;
    insert into public.products (organization_id, sku, name, category_id, kind, parent_id, created_by)
    values (par.organization_id, trim(r->>'sku'), coalesce(nullif(trim(r->>'name'), ''), par.name), par.category_id, 'variant', par.id, auth.uid())
    returning id into vid;
    for k in select jsonb_object_keys(coalesce(r->'values', '{}'::jsonb)) loop
      select * into attr from public.attributes where organization_id = par.organization_id and code = k;
      if not found then raise exception 'Atributo desconocido: %', k; end if;
      insert into public.product_attributes (product_id, attribute_id, locale, organization_id, value, updated_by)
      values (vid, attr.id, case when attr.is_localizable then loc else '' end, par.organization_id, r->'values'->k, auth.uid());
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.create_variants(uuid, jsonb, text[]) from anon, public;
grant execute on function public.create_variants(uuid, jsonb, text[]) to authenticated;
