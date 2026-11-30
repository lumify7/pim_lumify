-- ════════════════════════════════════════════════════════════════════
-- Módulo 6: importación de productos por CSV.
-- La validación previa se hace en el navegador; esta función vuelve a
-- comprobar todo y aplica cada fila en su propio savepoint, de modo que
-- una fila con error no estropea las demás. SECURITY INVOKER: RLS manda.
--
-- p_rows: [{ line, sku, name?, category_code?, status?,
--            values: [{ code, locale?, value }] }]
-- Celda vacía = no se toca (el cliente no la envía).
-- ════════════════════════════════════════════════════════════════════
create or replace function public.import_products(p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  org      uuid := private.current_org_id();
  uid      uuid := auth.uid();
  primary_locale text;
  r        jsonb;
  v        jsonb;
  pid      uuid;
  cid      uuid;
  cur_status public.product_status;
  attr     record;
  loc      text;
  val      jsonb;
  created  boolean;
  note     text;
  results  jsonb := '[]'::jsonb;
begin
  if org is null then
    raise exception 'Sesión no válida' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Formato de filas no válido' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'Máximo 500 filas por lote' using errcode = '22023';
  end if;
  select coalesce(o.locales[1], 'ES') into primary_locale from public.organizations o where o.id = org;

  for r in select * from jsonb_array_elements(p_rows) loop
    note := null;
    begin
      if coalesce(trim(r->>'sku'), '') = '' then
        raise exception 'El SKU es obligatorio';
      end if;

      cid := null;
      if coalesce(trim(r->>'category_code'), '') <> '' then
        select c.id into cid from public.categories c
         where c.organization_id = org and c.code = trim(r->>'category_code');
        if cid is null then
          raise exception 'La categoría "%" no existe', trim(r->>'category_code');
        end if;
      end if;

      select p.id, p.status into pid, cur_status from public.products p
       where p.organization_id = org and p.sku = trim(r->>'sku');

      if pid is null then
        if coalesce(trim(r->>'name'), '') = '' then
          raise exception 'El nombre es obligatorio para productos nuevos';
        end if;
        insert into public.products (organization_id, sku, name, category_id, status, created_by)
        values (org, trim(r->>'sku'), trim(r->>'name'), cid, 'draft', uid)
        returning id, status into pid, cur_status;
        created := true;
      else
        update public.products p
           set name = coalesce(nullif(trim(r->>'name'), ''), p.name),
               category_id = coalesce(cid, p.category_id)
         where p.id = pid;
        created := false;
      end if;

      for v in select * from jsonb_array_elements(coalesce(r->'values', '[]'::jsonb)) loop
        select a.id, a.type, a.options, a.is_localizable into attr
          from public.attributes a
         where a.organization_id = org and a.code = v->>'code' and a.status <> 'archived';
        if attr.id is null then
          raise exception 'El atributo "%" no existe o está archivado', v->>'code';
        end if;
        loc := case when attr.is_localizable then coalesce(nullif(v->>'locale', ''), primary_locale) else '' end;
        val := v->'value';
        if val is null or val = 'null'::jsonb then continue; end if;

        if attr.type = 'select' and jsonb_array_length(attr.options) > 0 and not exists (
          select 1 from jsonb_array_elements(attr.options) o where o->>'value' = val #>> '{}'
        ) then
          raise exception '"%": el valor "%" no es una opción válida', v->>'code', val #>> '{}';
        end if;
        if attr.type = 'multiselect' and jsonb_array_length(attr.options) > 0 and exists (
          select 1 from jsonb_array_elements_text(case when jsonb_typeof(val) = 'array' then val else jsonb_build_array(val) end) x
           where not exists (select 1 from jsonb_array_elements(attr.options) o where o->>'value' = x)
        ) then
          raise exception '"%": alguno de los valores no es una opción válida', v->>'code';
        end if;
        if attr.type in ('integer', 'decimal') and jsonb_typeof(val) <> 'number' then
          raise exception '"%": debe ser un número', v->>'code';
        end if;
        if attr.type = 'boolean' and jsonb_typeof(val) <> 'boolean' then
          raise exception '"%": debe ser sí o no', v->>'code';
        end if;

        insert into public.product_attributes (product_id, attribute_id, organization_id, locale, value, updated_by)
        values (pid, attr.id, org, loc, val, uid)
        on conflict (product_id, attribute_id, locale)
        do update set value = excluded.value, updated_by = excluded.updated_by;
      end loop;

      -- El estado se aplica al final: publicar exige cumplir compliance
      if coalesce(r->>'status', '') <> '' then
        select p.status into cur_status from public.products p where p.id = pid;
        if (r->>'status')::public.product_status is distinct from cur_status then
          begin
            update public.products set status = (r->>'status')::public.product_status where id = pid;
          exception when others then
            note := 'Guardado, pero no se ha podido publicar: no cumple compliance';
          end;
        end if;
      end if;

      results := results || jsonb_build_object(
        'line', r->'line', 'sku', trim(r->>'sku'),
        'result', case when created then 'created' else 'updated' end, 'message', note);
    exception when others then
      results := results || jsonb_build_object(
        'line', r->'line', 'sku', r->>'sku', 'result', 'error', 'message', sqlerrm);
    end;
  end loop;

  return results;
end $$;

revoke all on function public.import_products(jsonb) from public, anon;
grant execute on function public.import_products(jsonb) to authenticated;
