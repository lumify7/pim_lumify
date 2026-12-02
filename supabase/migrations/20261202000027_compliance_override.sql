-- ════════════════════════════════════════════════════════════════════
-- Publicación forzada
-- Un rol con el permiso «forzar_compliance» (PIM_MANAGER por defecto) puede
-- publicar un producto aunque no cumpla compliance, indicando un motivo.
-- Queda registrado en el historial del producto. Mientras está forzado no
-- se despublica automáticamente; al quitar el forzado vuelve a aplicarse.
-- ════════════════════════════════════════════════════════════════════

create or replace function private.valid_modules()
returns text[] language sql immutable set search_path = '' as $$
  select array['dashboard','atributos','productos','categorias','import','mapping','workflows','canales','gdsn','dam','usuarios','configuracion','compliance','forzar_compliance'];
$$;
update public.roles set permissions = permissions || '{"forzar_compliance":"write"}'::jsonb where is_system and name = 'PIM_MANAGER';

alter table public.products
  add column compliance_override boolean not null default false,
  add column override_reason text,
  add column override_by uuid references auth.users (id) on delete set null,
  add column override_at timestamptz;

-- Solo las funciones de forzado pueden cambiar estas columnas
create or replace function private.protect_override()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.compliance_override, new.override_reason, new.override_by, new.override_at)
     is distinct from (old.compliance_override, old.override_reason, old.override_by, old.override_at)
     and coalesce(current_setting('lumify.override', true), '') <> '1' then
    raise exception 'Usa «Forzar publicación» para cambiar el forzado de compliance' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger protect_override before update on public.products
  for each row execute function private.protect_override();

create or replace function private.check_product_publishable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'published' or new.compliance_override then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'Crea el producto en borrador y publícalo cuando cumpla los requisitos de compliance.' using errcode = 'P0001';
  end if;
  if old.status is distinct from 'published' and exists (
    select 1 from public.product_compliance pc where pc.product_id = new.id and not pc.is_publishable) then
    raise exception 'No se puede publicar "%": no cumple los requisitos de compliance. Revisa la pestaña Compliance.', new.sku using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function private.check_publishable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('published', 'pending')
     and not exists (select 1 from public.products p where p.id = new.product_id and p.compliance_override)
     and exists (select 1 from public.product_compliance pc where pc.product_id = new.product_id and not pc.is_publishable) then
    raise exception 'El producto no cumple los requisitos de compliance y no se puede publicar';
  end if;
  return new;
end $$;

create or replace function private.unpublish_noncompliant()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_publishable and (tg_op = 'INSERT' or old.is_publishable)
     and not exists (select 1 from public.products p where p.id = new.product_id and p.compliance_override) then
    update public.product_channel_publish
       set status = 'unpublished', error_message = 'Despublicado automáticamente: dejó de cumplir compliance',
           needs_sync = external_id is not null, updated_at = now()
     where product_id = new.product_id and status in ('published', 'pending');
  end if;
  return null;
end $$;

-- evaluate_product: no pasa a «incompleto» un producto forzado
do $$
declare def text;
begin
  select pg_get_functiondef('private.evaluate_product(uuid)'::regprocedure) into def;
  def := replace(def, $r$if prod.status = 'published' and blockers > 0 then$r$,
                      $r$if prod.status = 'published' and blockers > 0 and not prod.compliance_override then$r$);
  if def not like '%not prod.compliance_override%' then raise exception 'No se ha podido actualizar evaluate_product'; end if;
  execute def;
end $$;

create or replace function private.can_force_compliance(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or (org = private.current_org_id() and private.has_permission('forzar_compliance', 'write'));
$$;

create or replace function public.force_publish(p_product uuid, p_reason text, p_publish boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.products%rowtype;
begin
  select * into p from public.products where id = p_product;
  if p.id is null or not private.can_force_compliance(p.organization_id) then
    raise exception 'No tienes permiso para forzar la publicación' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'Indica el motivo (mínimo 10 caracteres)'; end if;
  perform set_config('lumify.override', '1', true);
  update public.products
     set compliance_override = true, override_reason = trim(p_reason), override_by = auth.uid(), override_at = now(),
         status = case when p_publish then 'published' else status end
   where id = p_product;
  perform set_config('lumify.override', '', true);
  insert into public.product_history (product_id, organization_id, user_id, field, locale, old_value, new_value)
  values (p_product, p.organization_id, auth.uid(), 'publicacion_forzada', '', null, trim(p_reason));
end $$;

create or replace function public.remove_compliance_override(p_product uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.products%rowtype;
begin
  select * into p from public.products where id = p_product;
  if p.id is null or not private.can_force_compliance(p.organization_id) then
    raise exception 'No tienes permiso para quitar el forzado' using errcode = '42501';
  end if;
  perform set_config('lumify.override', '1', true);
  update public.products set compliance_override = false, override_reason = null, override_by = null, override_at = null where id = p_product;
  perform set_config('lumify.override', '', true);
  insert into public.product_history (product_id, organization_id, user_id, field, locale, old_value, new_value)
  values (p_product, p.organization_id, auth.uid(), 'publicacion_forzada', '', p.override_reason, null);
  -- Vuelve a aplicarse compliance: si no cumple, pasa a incompleto y se despublica de los canales
  perform private.evaluate_product(p_product);
  if exists (select 1 from public.product_compliance pc where pc.product_id = p_product and not pc.is_publishable) then
    update public.product_channel_publish
       set status = 'unpublished', error_message = 'Despublicado: se quitó la publicación forzada y no cumple compliance',
           needs_sync = external_id is not null, updated_at = now()
     where product_id = p_product and status in ('published', 'pending');
  end if;
end $$;
revoke all on function public.force_publish(uuid, text, boolean) from public, anon;
revoke all on function public.remove_compliance_override(uuid) from public, anon;
grant execute on function public.force_publish(uuid, text, boolean) to authenticated;
grant execute on function public.remove_compliance_override(uuid) to authenticated;
