-- ════════════════════════════════════════════════════════════════════
-- Familias de producto
-- Una familia define qué atributos tiene un producto, cuáles son
-- obligatorios en ella y qué regulaciones le aplican. Un producto toma la
-- familia indicada en su ficha o, si no, la de su categoría (o la de la
-- categoría superior más cercana).
-- ════════════════════════════════════════════════════════════════════

create table public.product_families (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  code             text not null check (code ~ '^[a-z0-9_]+$'),
  name             text not null check (length(trim(name)) > 0),
  description      text,
  regulation_codes text[] not null default '{}',
  variant_axes     uuid[] not null default '{}',   -- atributos que distinguen las variantes (fase 2)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, code),
  unique (id, organization_id)
);

create table public.family_attributes (
  family_id       uuid not null,
  attribute_id    uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  required        boolean not null default false,
  sort_order      integer not null default 0,
  primary key (family_id, attribute_id),
  foreign key (family_id, organization_id) references public.product_families (id, organization_id) on delete cascade,
  foreign key (attribute_id, organization_id) references public.attributes (id, organization_id) on delete cascade
);
create index on public.family_attributes (attribute_id);

alter table public.categories add column family_id uuid,
  add foreign key (family_id, organization_id) references public.product_families (id, organization_id) on delete set null (family_id);
alter table public.products add column family_id uuid,
  add foreign key (family_id, organization_id) references public.product_families (id, organization_id) on delete set null (family_id);

alter table public.product_families enable row level security;
alter table public.family_attributes enable row level security;
do $$
declare t text;
begin
  foreach t in array array['product_families', 'family_attributes'] loop
    execute format($f$
      create policy "tenant_select" on public.%1$I for select to authenticated using ((select private.can_access_org(organization_id)));
      create policy "tenant_insert" on public.%1$I for insert to authenticated with check ((select private.can_write(organization_id, 'atributos')));
      create policy "tenant_update" on public.%1$I for update to authenticated
        using ((select private.can_write(organization_id, 'atributos'))) with check ((select private.can_write(organization_id, 'atributos')));
      create policy "tenant_delete" on public.%1$I for delete to authenticated using ((select private.can_write(organization_id, 'atributos')));
    $f$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
create trigger set_updated_at before update on public.product_families
  for each row execute function private.set_updated_at();

-- ─── Regulaciones: generales o solo por familia ─────────────────────
alter table public.compliance_regulations add column applies_by_default boolean not null default true;
-- Las regulaciones sectoriales solo se aplican si la familia del producto las incluye
update public.compliance_regulations set applies_by_default = false where organization_id is null and code in ('dpp', 'textil');

insert into public.compliance_regulations
  (organization_id, code, name, description, icon, deadline_label, check_type, required_attributes, recommended_attributes, is_active, sort_order, applies_by_default)
select null, 'cosmeticos', 'Reg. (CE) 1223/2009',
  'Reglamento de productos cosméticos: lista de ingredientes (INCI), contenido nominal, persona responsable en la UE, periodo tras apertura y precauciones.',
  '🧴', 'En vigor', 'fields',
  array['ingredientes_inci', 'contenido_nominal', 'persona_responsable'],
  array['periodo_tras_apertura', 'precauciones_uso'], true, 7, false
where not exists (select 1 from public.compliance_regulations where organization_id is null and code = 'cosmeticos');

-- ─── Familia efectiva de un producto ────────────────────────────────
create or replace function private.product_family_id(pid uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select c.id, c.parent_id, c.family_id, 0 as depth
      from public.products p join public.categories c on c.id = p.category_id where p.id = pid
    union all
    select c.id, c.parent_id, c.family_id, up.depth + 1
      from up join public.categories c on c.id = up.parent_id where up.family_id is null and up.depth < 50
  )
  select coalesce(
    (select family_id from public.products where id = pid),
    (select family_id from up where family_id is not null order by depth limit 1));
$$;

create or replace function public.product_family(p_product uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
  select private.product_family_id(p.id) from public.products p where p.id = p_product;
$$;

-- Nº de productos por familia (efectiva)
create or replace function public.family_usage()
returns table (family_id uuid, products bigint)
language sql stable security invoker set search_path = '' as $$
  select private.product_family_id(p.id), count(*)
  from public.products p
  where p.organization_id = private.current_org_id()
  group by 1;
$$;

-- ─── evaluate_product con familias ──────────────────────────────────
create or replace function private.evaluate_product(pid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prod       public.products%rowtype;
  fam        public.product_families%rowtype;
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
  select * into fam from public.product_families where id = private.product_family_id(pid);

  select coalesce(array_agg(distinct a.code), '{}') into filled
  from public.product_attributes pa
  join public.attributes a on a.id = pa.attribute_id
  where pa.product_id = pid and private.value_is_filled(pa.value);

  -- Completitud: obligatorios de la familia o, sin familia, los obligatorios generales
  if fam.id is not null then
    select count(*), count(*) filter (where a.code = any (filled)) into req_total, req_filled
    from public.family_attributes fa join public.attributes a on a.id = fa.attribute_id
    where fa.family_id = fam.id and fa.required and a.status = 'active';
  else
    select count(*), count(*) filter (where a.code = any (filled)) into req_total, req_filled
    from public.attributes a
    where a.organization_id = prod.organization_id and a.is_required and a.status = 'active'
      and not exists (select 1 from public.attribute_groups g where g.id = a.group_id and g.scope = 'asset');
  end if;

  if length(trim(prod.name)) > 0 then quality := quality + 15; end if;
  if 'descripcion_corta' = any (filled) then quality := quality + 15; end if;
  if 'descripcion_larga' = any (filled) then quality := quality + 20; end if;
  if (select count(distinct locale) from public.product_attributes
      where product_id = pid and locale <> '' and private.value_is_filled(value)) >= 2 then
    quality := quality + 15;
  end if;
  if exists (select 1 from public.product_assets pa join public.assets a on a.id = pa.asset_id where pa.product_id = pid and a.file_type = 'image') then
    quality := quality + 20;
  end if;
  if exists (select 1 from public.product_channel_publish where product_id = pid and status = 'published') then
    quality := quality + 15;
  end if;

  update public.products
     set completeness_score = case when req_total = 0 then 100 else round(req_filled::numeric * 100 / req_total, 2) end,
         quality_score = quality
   where id = pid;

  -- Compliance: las generales siempre; las sectoriales solo si la familia las incluye
  for reg in
    select * from public.compliance_regulations r
    where r.is_active and (r.organization_id is null or r.organization_id = prod.organization_id)
      and (r.applies_by_default or r.code = any (coalesce(fam.regulation_codes, '{}')))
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
      if coalesce(array_length(reg.required_attributes, 1), 0) = 0 then earned_pts := earned_pts + 1; end if;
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

  if prod.status = 'published' and blockers > 0 then
    update public.products set status = 'incomplete' where id = pid;
  end if;
end $$;

-- ─── Recalcular cuando cambia la familia ────────────────────────────
create or replace function private.reevaluate_org_family(p_org uuid, p_family uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  for pid in select p.id from public.products p
             where p.organization_id = p_org and (p_family is null or private.product_family_id(p.id) = p_family) loop
    perform private.evaluate_product(pid);
  end loop;
end $$;

create or replace function private.trg_product_family_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.family_id is distinct from old.family_id or new.category_id is distinct from old.category_id then
    perform private.evaluate_product(new.id);
  end if;
  return null;
end $$;
create trigger product_family_changed after update of family_id, category_id on public.products
  for each row execute function private.trg_product_family_changed();

create or replace function private.trg_category_family_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.family_id is distinct from old.family_id or new.parent_id is distinct from old.parent_id then
    perform private.reevaluate_org_family(new.organization_id, null);
  end if;
  return null;
end $$;
create trigger category_family_changed after update of family_id, parent_id on public.categories
  for each row execute function private.trg_category_family_changed();

create or replace function private.trg_family_def_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'product_families' then
    if new.regulation_codes is distinct from old.regulation_codes then
      perform private.reevaluate_org_family(new.organization_id, new.id);
    end if;
  else
    perform private.reevaluate_org_family(coalesce(new.organization_id, old.organization_id), coalesce(new.family_id, old.family_id));
  end if;
  return null;
end $$;
create trigger family_def_changed after update of regulation_codes on public.product_families
  for each row execute function private.trg_family_def_changed();
-- Cambios en atributos de la familia: un recálculo por sentencia
create or replace function private.trg_family_attrs_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    for r in select distinct organization_id, family_id from new_rows loop
      perform private.reevaluate_org_family(r.organization_id, r.family_id);
    end loop;
  elsif tg_op = 'DELETE' then
    for r in select distinct o.organization_id, o.family_id from old_rows o
             where exists (select 1 from public.product_families f where f.id = o.family_id) loop
      perform private.reevaluate_org_family(r.organization_id, r.family_id);
    end loop;
  else
    for r in select distinct organization_id, family_id from new_rows loop
      perform private.reevaluate_org_family(r.organization_id, r.family_id);
    end loop;
  end if;
  return null;
end $$;
create trigger family_attrs_ins after insert on public.family_attributes
  referencing new table as new_rows for each statement execute function private.trg_family_attrs_changed();
create trigger family_attrs_upd after update on public.family_attributes
  referencing new table as new_rows for each statement execute function private.trg_family_attrs_changed();
create trigger family_attrs_del after delete on public.family_attributes
  referencing old table as old_rows for each statement execute function private.trg_family_attrs_changed();

-- ─── Plantillas de familia ──────────────────────────────────────────
-- Crea la familia y los atributos que falten (en el grupo «Regulatorio»
-- o «Descriptivos»). Los atributos existentes se reutilizan tal cual.
create or replace function public.create_family_from_template(p_template text, p_name text, p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org   uuid := private.current_org_id();
  tpl   jsonb;
  regs  text[];
  a     jsonb;
  gid   uuid;
  aid   uuid;
  fid   uuid;
  n     int := 0;
begin
  if org is null or not private.can_write(org, 'atributos') then
    raise exception 'No tienes permiso para gestionar familias' using errcode = '42501';
  end if;
  tpl := case p_template
    when 'general' then '[
      {"code":"descripcion_corta","name":"Descripción corta","type":"text","group":"Descriptivos","loc":true},
      {"code":"descripcion_larga","name":"Descripción larga","type":"text_multiline","group":"Descriptivos","loc":true}]'::jsonb
    when 'textil' then '[
      {"code":"descripcion_corta","name":"Descripción corta","type":"text","group":"Descriptivos","loc":true},
      {"code":"descripcion_larga","name":"Descripción larga","type":"text_multiline","group":"Descriptivos","loc":true},
      {"code":"composicion_fibras","name":"Composición de fibras","type":"text","group":"Regulatorio","req":true,"loc":true,"reg":"Reg. 1007/2011"},
      {"code":"instrucciones_cuidado","name":"Instrucciones de cuidado","type":"text","group":"Regulatorio","req":true,"loc":true,"reg":"Reg. 1007/2011"},
      {"code":"pais_fabricacion","name":"País de fabricación","type":"text","group":"Regulatorio","req":true},
      {"code":"material_reciclado_pct","name":"% material reciclado","type":"decimal","group":"Regulatorio","reg":"DPP / ESPR"},
      {"code":"guia_reparacion","name":"Guía de reparación","type":"text","group":"Regulatorio","loc":true,"reg":"DPP / ESPR"},
      {"code":"huella_carbono","name":"Huella de carbono (kg CO₂e)","type":"decimal","group":"Regulatorio"}]'::jsonb
    when 'cosmetica' then '[
      {"code":"descripcion_corta","name":"Descripción corta","type":"text","group":"Descriptivos","loc":true},
      {"code":"descripcion_larga","name":"Descripción larga","type":"text_multiline","group":"Descriptivos","loc":true},
      {"code":"ingredientes_inci","name":"Ingredientes (INCI)","type":"text_multiline","group":"Regulatorio","req":true,"reg":"Reg. (CE) 1223/2009"},
      {"code":"contenido_nominal","name":"Contenido nominal (ml / g)","type":"text","group":"Regulatorio","req":true,"reg":"Reg. (CE) 1223/2009"},
      {"code":"persona_responsable","name":"Persona responsable UE","type":"text","group":"Regulatorio","req":true,"reg":"Reg. (CE) 1223/2009"},
      {"code":"periodo_tras_apertura","name":"Periodo tras apertura (PAO)","type":"text","group":"Regulatorio","reg":"Reg. (CE) 1223/2009"},
      {"code":"precauciones_uso","name":"Precauciones de uso","type":"text_multiline","group":"Regulatorio","loc":true,"reg":"Reg. (CE) 1223/2009"},
      {"code":"pais_fabricacion","name":"País de fabricación","type":"text","group":"Regulatorio"}]'::jsonb
    else null end;
  if tpl is null then raise exception 'Plantilla desconocida: %', p_template; end if;
  regs := case p_template when 'textil' then array['textil', 'dpp'] when 'cosmetica' then array['cosmeticos'] else '{}' end;

  insert into public.product_families (organization_id, code, name, regulation_codes)
  values (org, p_code, p_name, regs) returning id into fid;

  for a in select * from jsonb_array_elements(tpl) loop
    select id into aid from public.attributes where organization_id = org and code = a->>'code';
    if aid is null then
      insert into public.attribute_groups (organization_id, name, sort_order)
      values (org, a->>'group', 90) on conflict (organization_id, name) do nothing;
      select id into gid from public.attribute_groups where organization_id = org and name = a->>'group';
      insert into public.attributes (organization_id, group_id, code, name, type, is_localizable, regulation)
      values (org, gid, a->>'code', a->>'name', (a->>'type')::public.attribute_type,
              coalesce((a->>'loc')::boolean, false), a->>'reg')
      returning id into aid;
    end if;
    insert into public.family_attributes (family_id, attribute_id, organization_id, required, sort_order)
    values (fid, aid, org, coalesce((a->>'req')::boolean, false), n);
    n := n + 1;
  end loop;
  return fid;
end $$;
revoke execute on function public.create_family_from_template(text, text, text) from anon, public;
grant execute on function public.create_family_from_template(text, text, text) to authenticated;
revoke execute on function public.family_usage() from anon, public;
grant execute on function public.family_usage() to authenticated;
revoke execute on function public.product_family(uuid) from anon, public;
grant execute on function public.product_family(uuid) to authenticated;
