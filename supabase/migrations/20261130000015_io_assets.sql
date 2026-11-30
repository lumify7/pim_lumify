-- ════════════════════════════════════════════════════════════════════
-- Import/Export de metadatos de activos DAM (solo actualizar: los
-- archivos se suben desde el DAM).
-- Fila: { line, id, file_name?, alt_text?, products?: [sku], channels?: [nombre],
--         metadata?: { codigo: valor } }
-- products / channels, si vienen, sustituyen los vínculos actuales.
-- ════════════════════════════════════════════════════════════════════
alter type public.io_entity add value if not exists 'assets';

create or replace function public.import_assets(p_rows jsonb, p_mode text default 'update')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.current_org_id(); r jsonb; cur public.assets%rowtype; k text; v jsonb;
  attr record; ids uuid[]; missing text; results jsonb := '[]'::jsonb;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Lote no válido (máximo 500 filas)' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if p_mode = 'create' then raise exception 'Los activos se crean subiendo archivos en el DAM'; end if;
      cur := null;
      if private.io_text(r, 'id') ~* '^[0-9a-f-]{36}$' then
        select * into cur from public.assets a where a.organization_id = org and a.id = private.io_text(r, 'id')::uuid;
      end if;
      if cur.id is null then raise exception 'El activo "%" no existe', coalesce(r->>'id', ''); end if;

      -- Metadatos: solo atributos de grupos de activos, con tipo válido
      for k, v in select * from jsonb_each(coalesce(r->'metadata', '{}'::jsonb)) loop
        select a.type, a.options into attr from public.attributes a
          join public.attribute_groups g on g.id = a.group_id and g.scope = 'asset'
         where a.organization_id = org and a.code = k and a.status <> 'archived';
        if attr.type is null then raise exception '"%" no es un atributo de metadatos DAM', k; end if;
        if attr.type = 'select' and jsonb_array_length(attr.options) > 0
           and not exists (select 1 from jsonb_array_elements(attr.options) o where o->>'value' = v #>> '{}') then
          raise exception '"%": el valor "%" no es una opción válida', k, v #>> '{}';
        end if;
        if attr.type in ('integer', 'decimal') and jsonb_typeof(v) <> 'number' then raise exception '"%": debe ser un número', k; end if;
        if attr.type = 'boolean' and jsonb_typeof(v) <> 'boolean' then raise exception '"%": debe ser sí o no', k; end if;
      end loop;

      update public.assets a set
        file_name = coalesce(private.io_text(r, 'file_name'), a.file_name),
        alt_text = coalesce(private.io_text(r, 'alt_text'), a.alt_text),
        metadata = a.metadata || coalesce(r->'metadata', '{}'::jsonb)
       where a.id = cur.id;

      if jsonb_typeof(r->'products') = 'array' then
        select array_agg(p.id), string_agg(x, ', ') filter (where p.id is null) into ids, missing
          from jsonb_array_elements_text(r->'products') x
          left join public.products p on p.organization_id = org and p.sku = x;
        if missing is not null then raise exception 'SKU no encontrado: %', missing; end if;
        delete from public.product_assets where asset_id = cur.id and product_id <> all (coalesce(ids, '{}'));
        insert into public.product_assets (product_id, asset_id, organization_id)
          select unnest(ids), cur.id, org on conflict do nothing;
      end if;

      if jsonb_typeof(r->'channels') = 'array' then
        select array_agg(c.id), string_agg(x, ', ') filter (where c.id is null) into ids, missing
          from jsonb_array_elements_text(r->'channels') x
          left join public.channels c on c.organization_id = org and lower(c.name) = lower(x);
        if missing is not null then raise exception 'Canal no encontrado: %', missing; end if;
        delete from public.asset_channels where asset_id = cur.id and channel_id <> all (coalesce(ids, '{}'));
        insert into public.asset_channels (asset_id, channel_id, organization_id)
          select cur.id, unnest(ids), org on conflict do nothing;
      end if;

      results := results || jsonb_build_object('line', r->'line', 'key', cur.id, 'result', 'updated', 'message', null);
    exception when others then
      results := results || jsonb_build_object('line', r->'line', 'key', r->>'id', 'result', 'error', 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;
revoke all on function public.import_assets(jsonb, text) from public, anon;
grant execute on function public.import_assets(jsonb, text) to authenticated;
