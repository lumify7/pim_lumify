-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0010 · Módulo de Productos + compliance
-- ════════════════════════════════════════════════════════════════════

-- ─── Score de calidad (criterios de la maqueta) ─────────────────────
alter table public.products add column quality_score integer not null default 0;

-- ─── Historial de cambios por producto (pestaña Timeline) ───────────
create table public.product_history (
  id              bigint generated always as identity primary key,
  product_id      uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null,
  field           text not null,
  locale          text not null default '',
  old_value       text,
  new_value       text,
  created_at      timestamptz not null default now(),
  foreign key (product_id, organization_id) references public.products (id, organization_id) on delete cascade
);
create index on public.product_history (product_id, created_at desc);
alter table public.product_history enable row level security;
create policy "history_select" on public.product_history for select to authenticated
  using ((select private.can_access_org(organization_id)));
revoke all on public.product_history from anon;

create or replace function private.log_product_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then return null; end if;
  if tg_op = 'INSERT' then
    insert into public.product_history (product_id, organization_id, user_id, field, new_value)
    values (new.id, new.organization_id, uid, 'creado', new.sku);
    return null;
  end if;
  if new.sku is distinct from old.sku then
    insert into public.product_history (product_id, organization_id, user_id, field, old_value, new_value)
    values (new.id, new.organization_id, uid, 'sku', old.sku, new.sku);
  end if;
  if new.name is distinct from old.name then
    insert into public.product_history (product_id, organization_id, user_id, field, old_value, new_value)
    values (new.id, new.organization_id, uid, 'nombre', old.name, new.name);
  end if;
  if new.status is distinct from old.status then
    insert into public.product_history (product_id, organization_id, user_id, field, old_value, new_value)
    values (new.id, new.organization_id, uid, 'estado', old.status::text, new.status::text);
  end if;
  if new.category_id is distinct from old.category_id then
    insert into public.product_history (product_id, organization_id, user_id, field, old_value, new_value)
    values (new.id, new.organization_id, uid, 'categoría',
            (select name from public.categories where id = old.category_id),
            (select name from public.categories where id = new.category_id));
  end if;
  return null;
end $$;

create trigger log_product_changes after insert or update on public.products
  for each row execute function private.log_product_changes();

create or replace function private.log_product_attribute_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  rec public.product_attributes := coalesce(new, old);
  code text;
begin
  if uid is null then return null; end if;
  if tg_op = 'UPDATE' and new.value is not distinct from old.value then return null; end if;
  if not exists (select 1 from public.products where id = rec.product_id) then return null; end if;
  select a.code into code from public.attributes a where a.id = rec.attribute_id;
  insert into public.product_history (product_id, organization_id, user_id, field, locale, old_value, new_value)
  values (rec.product_id, rec.organization_id, uid, coalesce(code, '?'), rec.locale,
          case when tg_op = 'INSERT' then null else left(old.value #>> '{}', 500) end,
          case when tg_op = 'DELETE' then null else left(new.value #>> '{}', 500) end);
  return null;
end $$;

create trigger log_product_attribute_changes after insert or update or delete on public.product_attributes
  for each row execute function private.log_product_attribute_changes();

-- ─── Publicar exige cumplir compliance ──────────────────────────────
create or replace function private.check_product_publishable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'published' then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'Crea el producto en borrador y publícalo cuando cumpla los requisitos de compliance.'
      using errcode = 'P0001';
  end if;
  if old.status is distinct from 'published' and exists (
    select 1 from public.product_compliance pc where pc.product_id = new.id and not pc.is_publishable
  ) then
    raise exception 'No se puede publicar "%": no cumple los requisitos de compliance. Revisa la pestaña Compliance.', new.sku
      using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger check_product_publishable before insert or update of status on public.products
  for each row execute function private.check_product_publishable();

-- ─── evaluate_product: añade calidad y despublica si deja de cumplir ─
create or replace function private.evaluate_product(pid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prod       public.products%rowtype;
  req_total  int;
  req_filled int;
  reg        public.compliance_regulations%rowtype;
  filled     text[];
  issues     jsonb := '[]'::jsonb;
  total_pts  numeric := 0;
  earned_pts numeric := 0;
  blockers   int := 0;
  f          text;
  texts      text;
  found_terms text[];
  quality    int := 0;
begin
  select * into prod from public.products where id = pid;
  if not found then return; end if;

  select coalesce(array_agg(distinct a.code), '{}') into filled
  from public.product_attributes pa
  join public.attributes a on a.id = pa.attribute_id
  where pa.product_id = pid and private.value_is_filled(pa.value);

  -- Completitud
  select count(*), count(*) filter (where a.code = any (filled))
    into req_total, req_filled
  from public.attributes a
  where a.organization_id = prod.organization_id and a.is_required and a.status = 'active';

  -- Calidad (0-100): nombre 15, desc. corta 15, desc. larga 20,
  -- ≥2 idiomas 15, imagen en DAM 20, publicado en ≥1 canal 15
  if length(trim(prod.name)) > 0 then quality := quality + 15; end if;
  if 'descripcion_corta' = any (filled) then quality := quality + 15; end if;
  if 'descripcion_larga' = any (filled) then quality := quality + 20; end if;
  if (select count(distinct locale) from public.product_attributes
      where product_id = pid and locale <> '' and private.value_is_filled(value)) >= 2 then
    quality := quality + 15;
  end if;
  if exists (select 1 from public.assets where product_id = pid and file_type = 'image') then
    quality := quality + 20;
  end if;
  if exists (select 1 from public.product_channel_publish where product_id = pid and status = 'published') then
    quality := quality + 15;
  end if;

  update public.products
     set completeness_score = case when req_total = 0 then 100
                                   else round(req_filled::numeric * 100 / req_total, 2) end,
         quality_score = quality
   where id = pid;

  -- Compliance
  for reg in
    select * from public.compliance_regulations r
    where r.is_active and (r.organization_id is null or r.organization_id = prod.organization_id)
    order by r.sort_order
  loop
    if reg.check_type = 'banned_terms' then
      total_pts := total_pts + 1;
      select prod.name || ' ' || coalesce(string_agg(pa.value #>> '{}', ' '), '') into texts
      from public.product_attributes pa
      join public.attributes a on a.id = pa.attribute_id
      where pa.product_id = pid and a.type in ('text', 'text_multiline');
      texts := private.normalize_text(texts);
      select coalesce(array_agg(u.term), '{}') into found_terms
      from unnest(reg.banned_terms) as u(term)
      where position(private.normalize_text(u.term) in texts) > 0;
      if array_length(found_terms, 1) > 0 then
        blockers := blockers + 1;
        issues := issues || jsonb_build_object('regulation', reg.code, 'regulation_name', reg.name,
          'severity', 'error', 'message', 'Green claim detectado: "' || found_terms[1] || '"'
            || case when array_length(found_terms, 1) > 1 then ' (+' || (array_length(found_terms, 1) - 1) || ' más)' else '' end,
          'terms', to_jsonb(found_terms));
      else
        earned_pts := earned_pts + 1;
      end if;

    elsif reg.check_type = 'fields' then
      total_pts := total_pts + greatest(coalesce(array_length(reg.required_attributes, 1), 0), 1);
      if coalesce(array_length(reg.required_attributes, 1), 0) = 0 then
        earned_pts := earned_pts + 1;
      end if;
      foreach f in array reg.required_attributes loop
        if f = any (filled) then
          earned_pts := earned_pts + 1;
        else
          blockers := blockers + 1;
          issues := issues || jsonb_build_object('regulation', reg.code, 'regulation_name', reg.name,
            'severity', 'error', 'message', 'Campo obligatorio vacío: ' || f, 'field', f);
        end if;
      end loop;
      foreach f in array reg.recommended_attributes loop
        total_pts := total_pts + 0.5;
        if f = any (filled) then
          earned_pts := earned_pts + 0.5;
        else
          issues := issues || jsonb_build_object('regulation', reg.code, 'regulation_name', reg.name,
            'severity', 'warning', 'message', 'Campo recomendado vacío: ' || f, 'field', f);
        end if;
      end loop;

    else
      total_pts := total_pts + 1;
      earned_pts := earned_pts + 1;
    end if;
  end loop;

  insert into public.product_compliance (product_id, organization_id, score, is_publishable, issues, evaluated_at)
  values (pid, prod.organization_id,
          case when total_pts = 0 then 100 else least(100, round(earned_pts * 100 / total_pts))::int end,
          blockers = 0, issues, now())
  on conflict (product_id) do update
    set score = excluded.score, is_publishable = excluded.is_publishable,
        issues = excluded.issues, evaluated_at = excluded.evaluated_at;

  -- Si un producto publicado deja de cumplir, pasa a "incompleto"
  if prod.status = 'published' and blockers > 0 then
    update public.products set status = 'incomplete' where id = pid;
  end if;
end $$;

-- Reevaluar cuando cambian sus activos o publicaciones (afecta a la calidad)
create or replace function private.trg_related_evaluate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.product_id is not null then perform private.evaluate_product(old.product_id); end if;
  if tg_op <> 'DELETE' and new.product_id is not null
     and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id or to_jsonb(new) <> to_jsonb(old)) then
    perform private.evaluate_product(new.product_id);
  end if;
  return null;
end $$;

create trigger evaluate_on_asset after insert or update or delete on public.assets
  for each row execute function private.trg_related_evaluate();
create trigger evaluate_on_publish after insert or update or delete on public.product_channel_publish
  for each row execute function private.trg_related_evaluate();

-- Recalcular los productos existentes con la nueva lógica
do $$
declare pid uuid;
begin
  for pid in select id from public.products loop
    perform private.evaluate_product(pid);
  end loop;
end $$;

-- ─── Listado de productos (una sola llamada para la tabla) ──────────
create or replace function public.product_list(p_locale text default 'ES')
returns table (
  id uuid, sku text, name text, status public.product_status,
  category_id uuid, category_name text,
  completeness numeric, quality integer, compliance integer, publishable boolean,
  short_description text, locales text[], channel_ids uuid[], filter_values jsonb,
  updated_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.sku, p.name, p.status, p.category_id, c.name,
         p.completeness_score, p.quality_score, coalesce(pc.score, 100), coalesce(pc.is_publishable, true),
         (select pa.value #>> '{}' from public.product_attributes pa
           join public.attributes a on a.id = pa.attribute_id
           where pa.product_id = p.id and a.code = 'descripcion_corta' and pa.locale in (p_locale, '')
           order by (pa.locale = p_locale) desc limit 1),
         coalesce((select array_agg(distinct pa.locale) from public.product_attributes pa
           where pa.product_id = p.id and pa.locale <> '' and private.value_is_filled(pa.value)), '{}'),
         coalesce((select array_agg(pcp.channel_id) from public.product_channel_publish pcp
           where pcp.product_id = p.id and pcp.status = 'published'), '{}'),
         coalesce((select jsonb_object_agg(a.code, pa.value) from public.product_attributes pa
           join public.attributes a on a.id = pa.attribute_id
           where pa.product_id = p.id and a.is_filterable and pa.locale in (p_locale, '')), '{}'::jsonb),
         p.updated_at
  from public.products p
  left join public.categories c on c.id = p.category_id
  left join public.product_compliance pc on pc.product_id = p.id
  where p.organization_id = private.current_org_id()
  order by p.updated_at desc;
$$;
revoke execute on function public.product_list(text) from public, anon;
grant execute on function public.product_list(text) to authenticated;

-- ─── Resumen de compliance por regulación ───────────────────────────
create or replace function public.compliance_overview()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with pc as (
    select pc.* from public.product_compliance pc where pc.organization_id = private.current_org_id()
  ),
  issues as (
    select i ->> 'regulation' as reg, i ->> 'severity' as sev, pc.product_id
    from pc, jsonb_array_elements(pc.issues) i
  )
  select jsonb_build_object(
    'products', (select count(*) from pc),
    'publishable', (select count(*) from pc where is_publishable),
    'avg_score', (select round(avg(score))::int from pc),
    'regulations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', r.code, 'name', r.name, 'description', r.description, 'icon', r.icon,
        'deadline', r.deadline_label, 'check_type', r.check_type,
        'required', r.required_attributes, 'recommended', r.recommended_attributes,
        'failing', (select count(distinct product_id) from issues where reg = r.code and sev = 'error'),
        'warnings', (select count(distinct product_id) from issues where reg = r.code and sev = 'warning')
      ) order by r.sort_order)
      from public.compliance_regulations r
      where r.is_active and (r.organization_id is null or r.organization_id = private.current_org_id())
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.compliance_overview() from public, anon;
grant execute on function public.compliance_overview() to authenticated;

-- Helpers usados por product_list (security invoker)
grant execute on function private.value_is_filled(jsonb) to authenticated;
grant execute on function private.normalize_text(text) to authenticated;
