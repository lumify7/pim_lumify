-- ════════════════════════════════════════════════════════════════════
-- Productos padre y variantes
-- · kind: simple | parent | variant. Una variante cuelga de un padre (un nivel).
-- · Las variantes heredan del padre los valores de los atributos que no son
--   de nivel «sku» mientras no tengan valor propio, y también su familia.
-- · Al borrar el padre, sus variantes pasan a ser productos simples.
-- ════════════════════════════════════════════════════════════════════

alter table public.products
  add column kind text not null default 'simple' check (kind in ('simple', 'parent', 'variant')),
  add column parent_id uuid,
  add foreign key (parent_id, organization_id) references public.products (id, organization_id) on delete set null (parent_id);
alter table public.products add constraint products_variant_has_parent check ((kind = 'variant') = (parent_id is not null));
create index on public.products (parent_id);

create or replace function private.trg_product_kind_check()
returns trigger language plpgsql security definer set search_path = '' as $$
declare par public.products%rowtype; children int;
begin
  -- Al quitar el padre (o borrarlo) la variante pasa a ser un producto simple
  if new.parent_id is null and new.kind = 'variant' and tg_op = 'UPDATE' and old.parent_id is not null then
    new.kind := 'simple';
  end if;
  if new.kind = 'variant' then
    if new.parent_id = new.id then raise exception 'Un producto no puede ser variante de sí mismo'; end if;
    select * into par from public.products where id = new.parent_id;
    if par.kind <> 'parent' then
      raise exception 'El producto % no es un producto padre', par.sku;
    end if;
  end if;
  if tg_op = 'UPDATE' and old.kind = 'parent' and new.kind <> 'parent' then
    select count(*) into children from public.products where parent_id = new.id;
    if children > 0 then
      raise exception 'Este producto tiene % variante(s): desvincúlalas o elimínalas antes de cambiar su tipo', children;
    end if;
  end if;
  return new;
end $$;
create trigger product_kind_check before insert or update of kind, parent_id on public.products
  for each row execute function private.trg_product_kind_check();

-- ─── Familia efectiva: la propia, la del padre o la de la categoría ──
create or replace function private.product_family_id(pid uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare p public.products%rowtype; fid uuid; cid uuid; i int := 0;
begin
  select * into p from public.products where id = pid;
  if not found then return null; end if;
  if p.family_id is not null then return p.family_id; end if;
  if p.parent_id is not null then
    fid := private.product_family_id(p.parent_id);
    if fid is not null then return fid; end if;
  end if;
  cid := p.category_id;
  while cid is not null and i < 50 loop
    select c.family_id, c.parent_id into fid, cid from public.categories c where c.id = cid;
    if fid is not null then return fid; end if;
    i := i + 1;
  end loop;
  return null;
end $$;

-- ─── evaluate_product con herencia del padre ────────────────────────
create or replace function private.evaluate_product(pid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prod       public.products%rowtype;
  fam        public.product_families%rowtype;
  req_total  int;
  req_filled int;
  reg        public.compliance_regulations%rowtype;
  filled     text[];
  skip       text[] := '{}';   -- en un padre, los atributos de nivel sku se rellenan en las variantes
  srcs       uuid[];
  issues     jsonb := '[]'::jsonb;
  total_pts  numeric := 0;
  earned_pts numeric := 0;
  blockers   int := 0;
  f          text;
  texts      text;
  found_terms text[];
  quality    int := 0;
  child      uuid;
begin
  select * into prod from public.products where id = pid;
  if not found then return; end if;
  select * into fam from public.product_families where id = private.product_family_id(pid);
  srcs := case when prod.parent_id is null then array[pid] else array[pid, prod.parent_id] end;

  -- Atributos con valor: propios y, en una variante, los heredados del padre (no de nivel sku)
  select coalesce(array_agg(distinct a.code), '{}') into filled
  from public.product_attributes pa
  join public.attributes a on a.id = pa.attribute_id
  where private.value_is_filled(pa.value)
    and (pa.product_id = pid or (pa.product_id = prod.parent_id and a.level <> 'sku'));

  if prod.kind = 'parent' then
    select coalesce(array_agg(code), '{}') into skip
    from public.attributes where organization_id = prod.organization_id and level = 'sku';
  end if;

  if fam.id is not null then
    select count(*), count(*) filter (where a.code = any (filled)) into req_total, req_filled
    from public.family_attributes fa join public.attributes a on a.id = fa.attribute_id
    where fa.family_id = fam.id and fa.required and a.status = 'active' and not a.code = any (skip);
  else
    select count(*), count(*) filter (where a.code = any (filled)) into req_total, req_filled
    from public.attributes a
    where a.organization_id = prod.organization_id and a.is_required and a.status = 'active' and not a.code = any (skip)
      and not exists (select 1 from public.attribute_groups g where g.id = a.group_id and g.scope = 'asset');
  end if;

  if length(trim(prod.name)) > 0 then quality := quality + 15; end if;
  if 'descripcion_corta' = any (filled) then quality := quality + 15; end if;
  if 'descripcion_larga' = any (filled) then quality := quality + 20; end if;
  if (select count(distinct locale) from public.product_attributes
      where product_id = any (srcs) and locale <> '' and private.value_is_filled(value)) >= 2 then
    quality := quality + 15;
  end if;
  if exists (select 1 from public.product_assets pa join public.assets a on a.id = pa.asset_id where pa.product_id = any (srcs) and a.file_type = 'image') then
    quality := quality + 20;
  end if;
  if exists (select 1 from public.product_channel_publish where product_id = pid and status = 'published') then
    quality := quality + 15;
  end if;

  update public.products
     set completeness_score = case when req_total = 0 then 100 else round(req_filled::numeric * 100 / req_total, 2) end,
         quality_score = quality
   where id = pid;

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
      where pa.product_id = any (srcs) and a.type in ('text', 'text_multiline');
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
        if f = any (filled) or f = any (skip) then
          earned_pts := earned_pts + 1;
        else
          blockers := blockers + 1;
          issues := issues || jsonb_build_object('regulation', reg.code, 'regulation_name', reg.name,
            'severity', 'error', 'message', 'Campo obligatorio vacío: ' || f, 'field', f);
        end if;
      end loop;
      foreach f in array reg.recommended_attributes loop
        total_pts := total_pts + 0.5;
        if f = any (filled) or f = any (skip) then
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

  -- Lo que cambia en el padre afecta a lo que heredan sus variantes
  if prod.kind = 'parent' then
    for child in select id from public.products where parent_id = pid loop
      perform private.evaluate_product(child);
    end loop;
  end if;
end $$;

create or replace function private.trg_product_family_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.family_id is distinct from old.family_id or new.category_id is distinct from old.category_id
     or new.parent_id is distinct from old.parent_id or new.kind is distinct from old.kind then
    perform private.evaluate_product(new.id);
  end if;
  return null;
end $$;
drop trigger product_family_changed on public.products;
create trigger product_family_changed after update of family_id, category_id, parent_id, kind on public.products
  for each row execute function private.trg_product_family_changed();

-- ─── Crear variantes de un padre ─────────────────────────────────────
-- p_rows: [{ "sku": "...", "name": "...", "values": { "<código atributo>": <valor> } }]
-- Todo o nada: si un SKU ya existe no se crea ninguna.
create or replace function public.create_variants(p_parent uuid, p_rows jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  par   public.products%rowtype;
  r     jsonb;
  k     text;
  attr  public.attributes%rowtype;
  vid   uuid;
  loc   text;
  n     int := 0;
begin
  select * into par from public.products where id = p_parent;
  if not found then raise exception 'Producto padre no encontrado'; end if;
  if par.kind = 'variant' then raise exception 'Una variante no puede tener variantes'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'No hay variantes que crear'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Máximo 500 variantes por vez'; end if;
  if par.kind = 'simple' then update public.products set kind = 'parent' where id = p_parent; end if;
  select coalesce(o.locales[1], 'ES') into loc from public.organizations o where o.id = par.organization_id;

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
revoke execute on function public.create_variants(uuid, jsonb) from anon, public;
grant execute on function public.create_variants(uuid, jsonb) to authenticated;

-- ─── Lista PDP con tipo, padre y nº de variantes ─────────────────────
drop function public.product_list(text);
create function public.product_list(p_locale text default 'ES')
returns table (
  id uuid, sku text, name text, status public.product_status,
  category_id uuid, category_name text,
  completeness numeric, quality integer, compliance integer, publishable boolean,
  short_description text, locales text[], channel_ids uuid[], filter_values jsonb,
  updated_at timestamptz, kind text, parent_id uuid, variant_count integer
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.sku, p.name, p.status, coalesce(p.category_id, par.category_id), coalesce(c.name, pcat.name),
         p.completeness_score, p.quality_score, coalesce(pc.score, 100), coalesce(pc.is_publishable, true),
         (select pa.value #>> '{}' from public.product_attributes pa
           join public.attributes a on a.id = pa.attribute_id
           where pa.product_id in (p.id, p.parent_id) and a.code = 'descripcion_corta' and pa.locale in (p_locale, '')
           order by (pa.product_id = p.id) desc, (pa.locale = p_locale) desc limit 1),
         coalesce((select array_agg(distinct pa.locale) from public.product_attributes pa
           where pa.product_id = p.id and pa.locale <> '' and private.value_is_filled(pa.value)), '{}'),
         coalesce((select array_agg(pcp.channel_id) from public.product_channel_publish pcp
           where pcp.product_id = p.id and pcp.status = 'published'), '{}'),
         coalesce((select jsonb_object_agg(x.code, x.value) from (
             select distinct on (a.code) a.code, pa.value from public.product_attributes pa
             join public.attributes a on a.id = pa.attribute_id
             where pa.product_id in (p.id, p.parent_id) and a.is_filterable and pa.locale in (p_locale, '')
               and (pa.product_id = p.id or a.level <> 'sku')
             order by a.code, (pa.product_id = p.id) desc) x), '{}'::jsonb),
         p.updated_at, p.kind, p.parent_id,
         (select count(*)::int from public.products ch where ch.parent_id = p.id)
  from public.products p
  left join public.products par on par.id = p.parent_id
  left join public.categories c on c.id = p.category_id
  left join public.categories pcat on pcat.id = par.category_id
  left join public.product_compliance pc on pc.product_id = p.id
  where p.organization_id = private.current_org_id()
  order by p.updated_at desc;
$$;
revoke execute on function public.product_list(text) from public, anon;
grant execute on function public.product_list(text) to authenticated;
