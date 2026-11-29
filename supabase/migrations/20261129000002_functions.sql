-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0002 · Funciones, triggers y lógica de negocio
-- Las funciones auxiliares viven en el esquema "private" (no expuesto
-- por la API REST de Supabase).
-- ════════════════════════════════════════════════════════════════════

grant usage on schema private to authenticated, service_role;

-- ─── HELPERS DE SEGURIDAD ───────────────────────────────────────────
create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

create or replace function private.current_org_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select u.organization_id
  from public.users u
  join public.organizations o on o.id = u.organization_id
  where u.id = (select auth.uid()) and u.status = 'active' and o.status = 'active';
$$;

-- level: 'read' | 'write'. El superadmin siempre tiene permiso.
create or replace function private.has_permission(module text, level text default 'read')
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or coalesce((
    select case r.permissions ->> module
             when 'write' then true
             when 'read'  then level = 'read'
             else false
           end
    from public.users u
    join public.roles r on r.id = u.role_id
    join public.organizations o on o.id = u.organization_id
    where u.id = (select auth.uid()) and u.status = 'active' and o.status = 'active'
  ), false);
$$;

-- Acceso de lectura a una organización (miembro o superadmin)
create or replace function private.can_access_org(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or org = private.current_org_id();
$$;

-- Acceso de escritura a una organización para un módulo concreto
create or replace function private.can_write(org uuid, module text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin()
      or (org = private.current_org_id() and private.has_permission(module, 'write'));
$$;

grant execute on all functions in schema private to authenticated;

-- RPC público para que la app sepa si el usuario es superadmin
create or replace function public.is_platform_admin()
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.is_platform_admin();
$$;

-- ─── updated_at ─────────────────────────────────────────────────────
create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['plans','organizations','subscriptions','roles','users','attributes',
                           'categories','channels','products','workflows','product_channel_publish']
  loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t);
  end loop;
end $$;

-- ─── Rol válido para el usuario (sistema o de su organización) ──────
create or replace function private.check_user_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.roles r
    where r.id = new.role_id and (r.organization_id is null or r.organization_id = new.organization_id)
  ) then
    raise exception 'El rol no pertenece a esta organización';
  end if;
  return new;
end $$;

create trigger check_user_role before insert or update of role_id, organization_id on public.users
  for each row execute function private.check_user_role();
create trigger check_invitation_role before insert or update of role_id on public.invitations
  for each row execute function private.check_user_role();

-- ─── Plantilla inicial de un espacio de cliente ─────────────────────
-- Crea los grupos de atributos de la maqueta y los atributos que usa el
-- motor de compliance. Es configuración, no datos de ejemplo.
create or replace function private.provision_organization(org uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g_basic uuid; g_desc uuid; g_reg uuid;
begin
  insert into public.attribute_groups (organization_id, name, sort_order) values
    (org, 'Datos Básicos', 1), (org, 'Descriptivos', 2), (org, 'Logísticos', 3),
    (org, 'Marketing', 4), (org, 'Digitales/DAM', 5), (org, 'Técnicos/Legales', 6),
    (org, 'Regulatorio', 7)
  on conflict do nothing;

  select id into g_basic from public.attribute_groups where organization_id = org and name = 'Datos Básicos';
  select id into g_desc  from public.attribute_groups where organization_id = org and name = 'Descriptivos';
  select id into g_reg   from public.attribute_groups where organization_id = org and name = 'Regulatorio';

  insert into public.attributes
    (organization_id, group_id, code, name, description, type, level, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, regulation, sort_order)
  values
    (org, g_desc, 'descripcion_corta', 'Descripción corta', 'Resumen breve del producto.', 'text', 'product', false, false, true, true, true, null, 1),
    (org, g_desc, 'descripcion_larga', 'Descripción larga', 'Texto descriptivo completo del producto.', 'text_multiline', 'product', false, false, true, true, true, null, 2),
    (org, g_reg, 'composicion_fibras', 'Composición de fibras', 'Composición exacta de materiales según Reg. 1007/2011.', 'text', 'product', true, false, true, true, true, 'Reg. 1007/2011', 10),
    (org, g_reg, 'pais_fabricacion', 'País de fabricación', 'País de fabricación principal (ISO 3166).', 'text', 'product', true, true, true, true, false, 'Reg. 1007/2011', 11),
    (org, g_reg, 'instrucciones_cuidado', 'Instrucciones de cuidado', 'Códigos ISO 3758: lavado, secado, planchado.', 'text', 'product', true, false, true, true, true, 'Reg. 1007/2011', 12),
    (org, g_reg, 'material_reciclado_pct', '% Material reciclado', 'Porcentaje de material reciclado certificado.', 'decimal', 'product', false, true, true, true, false, 'DPP / ESPR', 13),
    (org, g_reg, 'huella_carbono', 'Huella de carbono (kg CO₂e)', 'Impacto climático del ciclo de vida del producto.', 'decimal', 'product', false, false, false, true, false, 'DPP / ESPR', 14),
    (org, g_reg, 'guia_reparacion', 'Guía de reparación', 'URL o texto con instrucciones de reparación.', 'text', 'product', false, false, true, true, true, 'DPP / ESPR', 15),
    (org, g_reg, 'texto_alternativo_imagen', 'Alt-text imagen principal', 'Texto alternativo de la imagen principal (EAA).', 'text', 'product', true, false, false, false, true, 'EAA 2025', 16),
    (org, g_reg, 'precio_referencia_30d', 'Precio referencia 30 días', 'Precio más bajo de los últimos 30 días (Directiva Omnibus).', 'decimal', 'sku', true, false, false, true, false, 'Directiva Omnibus', 17)
  on conflict (organization_id, code) do nothing;

  insert into public.category_trees (organization_id, name) values (org, 'Principal')
  on conflict do nothing;
end $$;

-- ─── Alta de usuario (trigger sobre auth.users) ─────────────────────
-- · Si existe una invitación pendiente para su email → se une a esa
--   organización con el rol invitado.
-- · Si no → se crea una organización nueva (registro SaaS) y el usuario
--   queda como PIM_MANAGER con el plan por defecto en prueba.
-- Nunca se confía en metadatos enviados por el cliente para elegir org.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  inv     public.invitations%rowtype;
  org     uuid;
  mgr     uuid;
  plan    public.plans%rowtype;
  company text;
  base    text;
begin
  select * into inv from public.invitations
  where lower(email) = lower(new.email) and status = 'pending' and expires_at > now()
  order by created_at desc limit 1;

  if found then
    insert into public.users (id, organization_id, role_id, email, full_name)
    values (new.id, inv.organization_id, inv.role_id, new.email,
            coalesce(inv.full_name, new.raw_user_meta_data ->> 'full_name'));
    update public.invitations set status = 'accepted' where id = inv.id;
    return new;
  end if;

  company := nullif(trim(new.raw_user_meta_data ->> 'company_name'), '');
  if company is null then
    company := split_part(new.email, '@', 2);
  end if;
  base := trim(both '-' from regexp_replace(lower(extensions.unaccent(company)), '[^a-z0-9]+', '-', 'g'));
  if base = '' then base := 'empresa'; end if;

  insert into public.organizations (name, slug)
  values (company, base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  returning id into org;

  select id into mgr from public.roles where is_system and name = 'PIM_MANAGER';

  insert into public.users (id, organization_id, role_id, email, full_name)
  values (new.id, org, mgr, new.email, new.raw_user_meta_data ->> 'full_name');

  select * into plan from public.plans where is_default and is_active limit 1;
  if found then
    insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_start)
    values (org, plan.id,
            case when plan.trial_days > 0 then 'trialing' else 'active' end::public.subscription_status,
            case when plan.trial_days > 0 then now() + make_interval(days => plan.trial_days) end,
            now());
  end if;

  perform private.provision_organization(org);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Mantener el email sincronizado
create or replace function private.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.users set email = new.email where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- Último acceso (lo llama la app tras iniciar sesión)
create or replace function public.touch_last_access()
returns void language sql security definer set search_path = '' as $$
  update public.users set last_access_at = now() where id = (select auth.uid());
$$;
revoke execute on function public.touch_last_access() from anon;

-- ─── CATEGORÍAS: nivel automático y prevención de ciclos ────────────
create or replace function private.set_category_level()
returns trigger language plpgsql set search_path = '' as $$
declare
  parent public.categories%rowtype;
  cursor_id uuid;
  depth int := 0;
begin
  if new.parent_id is null then
    new.level := 1;
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'Una categoría no puede ser su propio padre';
  end if;
  select * into parent from public.categories where id = new.parent_id;
  if parent.tree_id <> new.tree_id then
    raise exception 'La categoría padre debe pertenecer al mismo árbol';
  end if;
  -- recorre hacia arriba para detectar ciclos
  cursor_id := parent.id;
  while cursor_id is not null loop
    if cursor_id = new.id then
      raise exception 'Jerarquía circular de categorías';
    end if;
    select c.parent_id into cursor_id from public.categories c where c.id = cursor_id;
    depth := depth + 1;
    exit when depth > 50;
  end loop;
  new.level := parent.level + 1;
  return new;
end $$;

create trigger set_category_level before insert or update of parent_id, tree_id on public.categories
  for each row execute function private.set_category_level();

-- Al mover una categoría, recalcula el nivel de sus descendientes
create or replace function private.cascade_category_level()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.level is distinct from old.level then
    update public.categories set parent_id = parent_id where parent_id = new.id;
  end if;
  return null;
end $$;

create trigger cascade_category_level after update of level on public.categories
  for each row execute function private.cascade_category_level();

-- ─── COMPLETITUD Y COMPLIANCE ───────────────────────────────────────
create or replace function private.value_is_filled(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is not null
     and v <> 'null'::jsonb
     and v <> '""'::jsonb
     and v <> '[]'::jsonb
     and not (jsonb_typeof(v) = 'string' and trim(v #>> '{}') = '');
$$;

create or replace function private.normalize_text(t text)
returns text language sql stable set search_path = '' as $$
  select lower(extensions.unaccent(coalesce(t, '')));
$$;

-- Recalcula completitud (atributos obligatorios activos con valor) y
-- compliance (regulaciones de sistema + propias de la organización).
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
begin
  select * into prod from public.products where id = pid;
  if not found then return; end if;

  -- códigos de atributo con valor en cualquier locale
  select coalesce(array_agg(distinct a.code), '{}') into filled
  from public.product_attributes pa
  join public.attributes a on a.id = pa.attribute_id
  where pa.product_id = pid and private.value_is_filled(pa.value);

  -- Completitud
  select count(*), count(*) filter (where a.code = any (filled))
    into req_total, req_filled
  from public.attributes a
  where a.organization_id = prod.organization_id and a.is_required and a.status = 'active';

  update public.products
     set completeness_score = case when req_total = 0 then 100
                                   else round(req_filled::numeric * 100 / req_total, 2) end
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
          'severity', 'error', 'message', 'Green claim detectado: "' || found_terms[1] || '"',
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

    else -- manual: no penaliza automáticamente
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
end $$;

-- Reevaluar todos los productos de una organización
create or replace function private.evaluate_org_products(org uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  for pid in select id from public.products where organization_id = org loop
    perform private.evaluate_product(pid);
  end loop;
end $$;

create or replace function private.trg_product_evaluate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.evaluate_product(new.id);
  return null;
end $$;

create trigger evaluate_on_product after insert or update of name on public.products
  for each row execute function private.trg_product_evaluate();

create or replace function private.trg_product_attribute_evaluate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.evaluate_product(coalesce(new.product_id, old.product_id));
  return null;
end $$;

create trigger evaluate_on_product_attribute after insert or update or delete on public.product_attributes
  for each row execute function private.trg_product_attribute_evaluate();

create or replace function private.trg_attribute_evaluate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare org uuid := coalesce(new.organization_id, old.organization_id);
begin
  if exists (select 1 from public.organizations where id = org) then
    perform private.evaluate_org_products(org);
  end if;
  return null;
end $$;

create trigger evaluate_on_attribute_change
  after update of is_required, status, code or delete on public.attributes
  for each row execute function private.trg_attribute_evaluate();

create or replace function private.trg_regulation_evaluate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  org := coalesce(new.organization_id, old.organization_id);
  if org is null then
    for org in select id from public.organizations loop
      perform private.evaluate_org_products(org);
    end loop;
  else
    perform private.evaluate_org_products(org);
  end if;
  return null;
end $$;

create trigger evaluate_on_regulation_change
  after insert or update or delete on public.compliance_regulations
  for each row execute function private.trg_regulation_evaluate();

-- No se puede publicar en un canal un producto que no cumple compliance
create or replace function private.check_publishable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and exists (
    select 1 from public.product_compliance pc
    where pc.product_id = new.product_id and not pc.is_publishable
  ) then
    raise exception 'El producto no cumple los requisitos de compliance y no se puede publicar';
  end if;
  return new;
end $$;

create trigger check_publishable before insert or update of status on public.product_channel_publish
  for each row execute function private.check_publishable();

-- ─── REGISTRO DE ACTIVIDAD ──────────────────────────────────────────
create or replace function private.log_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec    jsonb := to_jsonb(coalesce(new, old));
  module text := tg_argv[0];
  label  text := tg_argv[1];
  act    text := case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end;
  verb   text := case tg_op when 'INSERT' then 'creado' when 'UPDATE' then 'actualizado' else 'eliminado' end;
  title  text := coalesce(rec ->> 'name', rec ->> 'file_name', rec ->> 'sku', rec ->> 'code', '');
begin
  -- Si la organización se está eliminando (borrado en cascada) no se registra nada
  insert into public.activity_log (organization_id, user_id, module, action, entity_id, message)
  select o.id, (select auth.uid()), module, act, rec ->> 'id',
         label || ' ' || verb || case when title <> '' then ': ' || title else '' end
  from public.organizations o where o.id = (rec ->> 'organization_id')::uuid;
  return null;
end $$;

create trigger log_activity after insert or delete on public.products
  for each row execute function private.log_activity('productos', 'Producto');
-- Solo cambios hechos por personas (no el recálculo automático de completitud)
create trigger log_activity_update after update on public.products
  for each row when (old.name is distinct from new.name or old.sku is distinct from new.sku
                     or old.status is distinct from new.status or old.category_id is distinct from new.category_id)
  execute function private.log_activity('productos', 'Producto');
create trigger log_activity after insert or update or delete on public.attributes
  for each row execute function private.log_activity('atributos', 'Atributo');
create trigger log_activity after insert or delete on public.categories
  for each row execute function private.log_activity('categorias', 'Categoría');
create trigger log_activity after insert or delete on public.assets
  for each row execute function private.log_activity('dam', 'Activo');
create trigger log_activity after insert or update or delete on public.channels
  for each row execute function private.log_activity('canales', 'Canal');
create trigger log_activity after insert or update on public.workflows
  for each row execute function private.log_activity('workflows', 'Workflow');
