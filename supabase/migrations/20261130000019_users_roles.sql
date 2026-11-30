-- ════════════════════════════════════════════════════════════════════
-- Módulo 10 · Usuarios, roles y configuración
-- ════════════════════════════════════════════════════════════════════

-- Módulos válidos en los permisos de un rol
create or replace function private.valid_modules()
returns text[] language sql immutable set search_path = '' as $$
  select array['dashboard','atributos','productos','categorias','import','mapping','workflows','canales','gdsn','dam','usuarios','configuracion','compliance'];
$$;

-- ─── Roles personalizados ───────────────────────────────────────────
create or replace function private.validate_role()
returns trigger language plpgsql set search_path = '' as $$
declare k text; v text;
begin
  if jsonb_typeof(new.permissions) <> 'object' then raise exception 'Permisos no válidos' using errcode = '23514'; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(new.permissions) loop
    if k <> all (private.valid_modules()) then raise exception 'Módulo desconocido: %', k using errcode = '23514'; end if;
    if v not in ('none', 'read', 'write') then raise exception 'Nivel de permiso no válido para %: %', k, v using errcode = '23514'; end if;
  end loop;
  if not new.is_system and exists (select 1 from public.roles r where r.is_system and lower(r.name) = lower(trim(new.name))) then
    raise exception 'Ese nombre está reservado para un rol del sistema' using errcode = '23505';
  end if;
  new.name := trim(new.name);
  return new;
end $$;
create trigger validate_role before insert or update on public.roles
  for each row execute function private.validate_role();

-- ─── Siempre debe quedar un administrador de usuarios ───────────────
create or replace function private.org_has_admin(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.organization_id = p_org and u.status = 'active' and r.permissions->>'usuarios' = 'write');
$$;

create or replace function private.protect_users()
returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); org uuid := coalesce(new.organization_id, old.organization_id);
begin
  -- Nadie cambia su propio rol ni su estado (salvo el superadmin)
  if tg_op = 'UPDATE' and me is not null and new.id = me and not private.is_platform_admin()
     and (new.role_id is distinct from old.role_id or new.status is distinct from old.status and old.status <> 'invited') then
    raise exception 'No puedes cambiar tu propio rol ni desactivarte' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' and me is not null and old.id = me then
    raise exception 'No puedes eliminar tu propio usuario' using errcode = '42501';
  end if;
  -- El rol debe ser de sistema o de la misma empresa
  if tg_op = 'UPDATE' and new.role_id is distinct from old.role_id and not exists (
    select 1 from public.roles r where r.id = new.role_id and (r.organization_id is null or r.organization_id = new.organization_id)) then
    raise exception 'Rol no válido para esta empresa' using errcode = '23514';
  end if;
  if exists (select 1 from public.organizations where id = org) and not private.org_has_admin(org) then
    raise exception 'Debe quedar al menos un usuario activo con permiso de gestión de usuarios' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger protect_users after update or delete on public.users
  for each row execute function private.protect_users();

create or replace function private.protect_roles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  for org in select distinct u.organization_id from public.users u where u.role_id = new.id loop
    if not private.org_has_admin(org) then
      raise exception 'Este cambio dejaría a la empresa sin ningún administrador de usuarios' using errcode = '23514';
    end if;
  end loop;
  return null;
end $$;
create trigger protect_roles after update of permissions on public.roles
  for each row execute function private.protect_roles();

-- ─── Invitaciones ───────────────────────────────────────────────────
-- Al invitar desde el panel (auth.users.invited_at) el usuario queda «invitado»
-- hasta que entra por primera vez.
do $$
declare def text;
begin
  select pg_get_functiondef('private.handle_new_user()'::regprocedure) into def;
  def := replace(def,
    $r$    insert into public.users (id, organization_id, role_id, email, full_name)
    values (new.id, inv.organization_id, inv.role_id, new.email,
            coalesce(inv.full_name, new.raw_user_meta_data ->> 'full_name'));$r$,
    $r$    insert into public.users (id, organization_id, role_id, email, full_name, status)
    values (new.id, inv.organization_id, inv.role_id, new.email,
            coalesce(inv.full_name, new.raw_user_meta_data ->> 'full_name'),
            case when new.invited_at is not null and new.last_sign_in_at is null then 'invited' else 'active' end::public.user_status);$r$);
  if def not like '%''invited''%' then raise exception 'No se ha podido actualizar handle_new_user'; end if;
  execute def;
end $$;

-- El primer acceso activa al usuario invitado
create or replace function public.touch_last_access()
returns void language sql security definer set search_path = '' as $$
  update public.users
     set last_access_at = now(),
         status = case when status = 'invited' then 'active'::public.user_status else status end
   where id = (select auth.uid());
$$;
revoke execute on function public.touch_last_access() from anon;

-- Los invitados aún no activos pueden leer su perfil para completar el alta
-- (getSession los trata como pendientes hasta touch_last_access)

-- Crear la invitación (la llama la Edge Function con el JWT del usuario)
create or replace function public.create_invitation(p_email text, p_full_name text, p_role uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare org uuid := private.current_org_id(); iid uuid; em text := lower(trim(p_email));
begin
  if org is null or not private.can_write(org, 'usuarios') then
    raise exception 'No tienes permiso para invitar usuarios' using errcode = '42501';
  end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email no válido'; end if;
  if not exists (select 1 from public.roles r where r.id = p_role and (r.organization_id is null or r.organization_id = org)) then
    raise exception 'Rol no válido';
  end if;
  if exists (select 1 from public.users u where lower(u.email) = em) then
    raise exception 'Ese email ya tiene una cuenta en Lumify' using errcode = '23505';
  end if;
  update public.invitations set status = 'revoked' where lower(email) = em and status = 'pending';
  insert into public.invitations (organization_id, email, role_id, full_name, invited_by)
  values (org, em, p_role, nullif(trim(coalesce(p_full_name, '')), ''), auth.uid())
  returning id into iid;
  return iid;
end $$;

-- ¿Puede el usuario actual gestionar a este otro usuario? (para la Edge Function)
create or replace function public.can_manage_user(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'email', u.email, 'status', u.status)
  from public.users u
  where u.id = p_user and u.id <> (select auth.uid()) and private.can_write(u.organization_id, 'usuarios');
$$;

-- ─── Mi perfil ──────────────────────────────────────────────────────
create or replace function public.update_my_profile(p_full_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(trim(p_full_name), '') = '' then raise exception 'El nombre no puede estar vacío'; end if;
  update public.users set full_name = left(trim(p_full_name), 120) where id = auth.uid();
end $$;

-- ─── Resumen de la cuenta (Configuración) ───────────────────────────
create or replace function public.org_summary()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with o as (select private.current_org_id() as id)
  select jsonb_build_object(
    'users', (select count(*) from public.users u, o where u.organization_id = o.id and u.status = 'active'),
    'invited', (select count(*) from public.users u, o where u.organization_id = o.id and u.status = 'invited'),
    'products', (select count(*) from public.products p, o where p.organization_id = o.id),
    'attributes', (select count(*) from public.attributes a, o where a.organization_id = o.id),
    'categories', (select count(*) from public.categories c, o where c.organization_id = o.id),
    'assets', (select count(*) from public.assets a, o where a.organization_id = o.id),
    'storage_bytes', (select coalesce(sum(size_bytes), 0) from public.assets a, o where a.organization_id = o.id),
    'channels', (select count(*) from public.channels c, o where c.organization_id = o.id),
    'plan', (select jsonb_build_object('name', pl.name, 'status', s.status, 'trial_ends_at', s.trial_ends_at)
             from public.subscriptions s join public.plans pl on pl.id = s.plan_id, o where s.organization_id = o.id));
$$;

-- La empresa solo puede editar nombre y ajustes (no slug ni estado)
revoke update on public.organizations from authenticated;
grant update (name, locales, settings) on public.organizations to authenticated;

revoke all on function public.create_invitation(text, text, uuid) from public, anon;
revoke all on function public.can_manage_user(uuid) from public, anon;
revoke all on function public.update_my_profile(text) from public, anon;
revoke all on function public.org_summary() from public, anon;
grant execute on function public.create_invitation(text, text, uuid) to authenticated;
grant execute on function public.can_manage_user(uuid) to authenticated;
grant execute on function public.update_my_profile(text) to authenticated;
grant execute on function public.org_summary() to authenticated;
