-- ════════════════════════════════════════════════════════════════════
-- Perfiles de import/export y un importador seguro por entidad.
-- Todos los importadores son SECURITY INVOKER (RLS manda) y aplican cada
-- fila en su propio savepoint: una fila con error no afecta a las demás.
-- p_mode: 'upsert' (crear y actualizar) · 'create' (solo crear) · 'update' (solo actualizar)
-- ════════════════════════════════════════════════════════════════════

create type public.io_entity as enum ('products', 'categories', 'attributes', 'attribute_options');
create type public.io_usage  as enum ('both', 'export', 'import');

create table public.io_profiles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  description     text,
  entity          public.io_entity not null,
  usage           public.io_usage not null default 'both',
  mode            text not null default 'upsert' check (mode in ('upsert', 'create', 'update')),
  config          jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);
create index on public.io_profiles (organization_id, entity);
alter table public.io_profiles enable row level security;
create policy "tenant_select" on public.io_profiles for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "tenant_insert" on public.io_profiles for insert to authenticated
  with check ((select private.can_write(organization_id, 'import')));
create policy "tenant_update" on public.io_profiles for update to authenticated
  using ((select private.can_write(organization_id, 'import')))
  with check ((select private.can_write(organization_id, 'import')));
create policy "tenant_delete" on public.io_profiles for delete to authenticated
  using ((select private.can_write(organization_id, 'import')));
create trigger set_updated_at before update on public.io_profiles
  for each row execute function private.set_updated_at();
revoke all on public.io_profiles from anon;

alter table public.import_export_logs
  add column profile_id uuid,
  add foreign key (profile_id) references public.io_profiles (id) on delete set null;

-- Utilidad: valor de texto de una fila ('' → null)
create or replace function private.io_text(r jsonb, k text)
returns text language sql immutable set search_path = '' as $$
  select nullif(trim(r->>k), '')
$$;
grant execute on function private.io_text(jsonb, text) to authenticated;

-- ─── Productos ──────────────────────────────────────────────────────
drop function if exists public.import_products(jsonb);
create or replace function public.import_products(p_rows jsonb, p_mode text default 'upsert')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.current_org_id(); uid uuid := auth.uid();
  primary_locale text; r jsonb; v jsonb; pid uuid; cid uuid;
  cur_status public.product_status; attr record; loc text; val jsonb;
  created boolean; note text; results jsonb := '[]'::jsonb;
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

-- ─── Categorías ─────────────────────────────────────────────────────
-- Fila: { line, code, name?, parent_code?, tree?, description?, status? }
-- El cliente envía padres antes que hijos. parent_code vacío = no cambia.
create or replace function public.import_categories(p_rows jsonb, p_mode text default 'upsert')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.current_org_id(); r jsonb; cur public.categories%rowtype;
  parent public.categories%rowtype; tid uuid; created boolean; results jsonb := '[]'::jsonb;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Lote no válido (máximo 500 filas)' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if private.io_text(r, 'code') is null then raise exception 'El código es obligatorio'; end if;
      if private.io_text(r, 'status') is not null and private.io_text(r, 'status') not in ('draft', 'active', 'archived') then
        raise exception 'Estado "%" no válido (draft, active o archived)', private.io_text(r, 'status');
      end if;
      parent := null; tid := null;
      if private.io_text(r, 'parent_code') is not null then
        select * into parent from public.categories c where c.organization_id = org and c.code = private.io_text(r, 'parent_code');
        if parent.id is null then raise exception 'La categoría padre "%" no existe', private.io_text(r, 'parent_code'); end if;
        tid := parent.tree_id;
      elsif private.io_text(r, 'tree') is not null then
        select t.id into tid from public.category_trees t where t.organization_id = org and lower(t.name) = lower(private.io_text(r, 'tree'));
        if tid is null then
          insert into public.category_trees (organization_id, name) values (org, private.io_text(r, 'tree')) returning id into tid;
        end if;
      end if;

      cur := null;
      select * into cur from public.categories c where c.organization_id = org and c.code = private.io_text(r, 'code');
      if cur.id is null then
        if p_mode = 'update' then raise exception 'La categoría no existe y el perfil solo permite actualizar'; end if;
        if private.io_text(r, 'name') is null then raise exception 'El nombre es obligatorio para categorías nuevas'; end if;
        if tid is null then raise exception 'Indica el árbol o la categoría padre'; end if;
        insert into public.categories (organization_id, tree_id, parent_id, code, name, description, status)
        values (org, tid, parent.id, private.io_text(r, 'code'), private.io_text(r, 'name'), private.io_text(r, 'description'),
                coalesce(private.io_text(r, 'status'), 'active')::public.lifecycle_status);
        created := true;
      else
        if p_mode = 'create' then raise exception 'La categoría ya existe y el perfil solo permite crear'; end if;
        update public.categories c set
          name = coalesce(private.io_text(r, 'name'), c.name),
          description = coalesce(private.io_text(r, 'description'), c.description),
          status = coalesce(private.io_text(r, 'status')::public.lifecycle_status, c.status),
          tree_id = coalesce(tid, c.tree_id),
          parent_id = case when parent.id is not null then parent.id
                           when tid is not null and tid <> c.tree_id then null else c.parent_id end
         where c.id = cur.id;
        created := false;
      end if;
      results := results || jsonb_build_object('line', r->'line', 'key', private.io_text(r, 'code'),
        'result', case when created then 'created' else 'updated' end, 'message', null);
    exception when others then
      results := results || jsonb_build_object('line', r->'line', 'key', r->>'code', 'result', 'error', 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;

-- ─── Atributos ──────────────────────────────────────────────────────
-- Fila: { line, code, name?, type?, group?, level?, status?, description?,
--         is_required?, is_filterable?, is_pdp_visible?, is_exportable?, is_localizable?, labels? }
create or replace function public.import_attributes(p_rows jsonb, p_mode text default 'upsert')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.current_org_id(); r jsonb; cur public.attributes%rowtype;
  gid uuid; created boolean; results jsonb := '[]'::jsonb; flag text;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Lote no válido (máximo 500 filas)' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if private.io_text(r, 'code') is null or private.io_text(r, 'code') !~ '^[a-z0-9_]+$' then
        raise exception 'Código no válido (solo minúsculas, números y _)';
      end if;
      foreach flag in array array['is_required', 'is_filterable', 'is_pdp_visible', 'is_exportable', 'is_localizable'] loop
        if r ? flag and jsonb_typeof(r->flag) not in ('boolean', 'null') then raise exception '"%" debe ser sí o no', flag; end if;
      end loop;
      gid := null;
      if private.io_text(r, 'group') is not null then
        select g.id into gid from public.attribute_groups g where g.organization_id = org and lower(g.name) = lower(private.io_text(r, 'group'));
        if gid is null then
          insert into public.attribute_groups (organization_id, name, sort_order)
          values (org, private.io_text(r, 'group'), (select coalesce(max(sort_order), 0) + 1 from public.attribute_groups where organization_id = org))
          returning id into gid;
        end if;
      end if;
      cur := null;
      select * into cur from public.attributes a where a.organization_id = org and a.code = private.io_text(r, 'code');
      if cur.id is null then
        if p_mode = 'update' then raise exception 'El atributo no existe y el perfil solo permite actualizar'; end if;
        if private.io_text(r, 'name') is null then raise exception 'El nombre es obligatorio para atributos nuevos'; end if;
        insert into public.attributes (organization_id, code, name, type, group_id, level, status, description,
          is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, labels)
        values (org, private.io_text(r, 'code'), private.io_text(r, 'name'),
          coalesce(private.io_text(r, 'type'), 'text')::public.attribute_type, gid,
          coalesce(private.io_text(r, 'level'), 'product')::public.attribute_level,
          coalesce(private.io_text(r, 'status'), 'draft')::public.lifecycle_status,
          private.io_text(r, 'description'),
          coalesce((r->>'is_required')::boolean, false), coalesce((r->>'is_filterable')::boolean, false),
          coalesce((r->>'is_pdp_visible')::boolean, true), coalesce((r->>'is_exportable')::boolean, true),
          coalesce((r->>'is_localizable')::boolean, false), coalesce(r->'labels', '{}'::jsonb));
        created := true;
      else
        if p_mode = 'create' then raise exception 'El atributo ya existe y el perfil solo permite crear'; end if;
        if private.io_text(r, 'type') is not null and private.io_text(r, 'type')::public.attribute_type <> cur.type then
          raise exception 'No se puede cambiar el tipo de un atributo existente (% → %)', cur.type, private.io_text(r, 'type');
        end if;
        update public.attributes a set
          name = coalesce(private.io_text(r, 'name'), a.name),
          group_id = coalesce(gid, a.group_id),
          level = coalesce(private.io_text(r, 'level')::public.attribute_level, a.level),
          status = coalesce(private.io_text(r, 'status')::public.lifecycle_status, a.status),
          description = coalesce(private.io_text(r, 'description'), a.description),
          is_required = coalesce((r->>'is_required')::boolean, a.is_required),
          is_filterable = coalesce((r->>'is_filterable')::boolean, a.is_filterable),
          is_pdp_visible = coalesce((r->>'is_pdp_visible')::boolean, a.is_pdp_visible),
          is_exportable = coalesce((r->>'is_exportable')::boolean, a.is_exportable),
          is_localizable = coalesce((r->>'is_localizable')::boolean, a.is_localizable),
          labels = a.labels || coalesce(r->'labels', '{}'::jsonb)
         where a.id = cur.id;
        created := false;
      end if;
      results := results || jsonb_build_object('line', r->'line', 'key', private.io_text(r, 'code'),
        'result', case when created then 'created' else 'updated' end, 'message', null);
    exception when others then
      results := results || jsonb_build_object('line', r->'line', 'key', r->>'code', 'result', 'error', 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;

-- ─── Opciones de atributos (attribute values) ──────────────────────
-- Fila: { line, attribute_code, value, label?, labels? }
create or replace function public.import_attribute_options(p_rows jsonb, p_mode text default 'upsert')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.current_org_id(); r jsonb; attr public.attributes%rowtype;
  idx int; opt jsonb; created boolean; results jsonb := '[]'::jsonb; val text;
begin
  if org is null then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Lote no válido (máximo 500 filas)' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      val := private.io_text(r, 'value');
      if private.io_text(r, 'attribute_code') is null or val is null then
        raise exception 'attribute_code y value son obligatorios';
      end if;
      attr := null;
      select * into attr from public.attributes a where a.organization_id = org and a.code = private.io_text(r, 'attribute_code');
      if attr.id is null then raise exception 'El atributo "%" no existe', private.io_text(r, 'attribute_code'); end if;
      if attr.type not in ('select', 'multiselect') then
        raise exception 'El atributo "%" no es de tipo select/multiselect', attr.code;
      end if;
      select o.ord - 1 into idx from jsonb_array_elements(attr.options) with ordinality o(v, ord) where o.v->>'value' = val;
      if idx is null then
        if p_mode = 'update' then raise exception 'La opción no existe y el perfil solo permite actualizar'; end if;
        opt := jsonb_build_object('value', val, 'label', coalesce(private.io_text(r, 'label'), val),
                                  'labels', coalesce(r->'labels', '{}'::jsonb));
        update public.attributes set options = options || jsonb_build_array(opt) where id = attr.id;
        created := true;
      else
        if p_mode = 'create' then raise exception 'La opción ya existe y el perfil solo permite crear'; end if;
        opt := attr.options->idx;
        opt := jsonb_set(opt, '{label}', to_jsonb(coalesce(private.io_text(r, 'label'), opt->>'label', val)));
        opt := jsonb_set(opt, '{labels}', coalesce(opt->'labels', '{}'::jsonb) || coalesce(r->'labels', '{}'::jsonb));
        update public.attributes set options = jsonb_set(options, array[idx::text], opt) where id = attr.id;
        created := false;
      end if;
      results := results || jsonb_build_object('line', r->'line', 'key', attr.code || ':' || val,
        'result', case when created then 'created' else 'updated' end, 'message', null);
    exception when others then
      results := results || jsonb_build_object('line', r->'line', 'key', coalesce(r->>'attribute_code', '') || ':' || coalesce(r->>'value', ''),
        'result', 'error', 'message', sqlerrm);
    end;
  end loop;
  return results;
end $$;

revoke all on function public.import_products(jsonb, text) from public, anon;
revoke all on function public.import_categories(jsonb, text) from public, anon;
revoke all on function public.import_attributes(jsonb, text) from public, anon;
revoke all on function public.import_attribute_options(jsonb, text) from public, anon;
grant execute on function public.import_products(jsonb, text) to authenticated;
grant execute on function public.import_categories(jsonb, text) to authenticated;
grant execute on function public.import_attributes(jsonb, text) to authenticated;
grant execute on function public.import_attribute_options(jsonb, text) to authenticated;
