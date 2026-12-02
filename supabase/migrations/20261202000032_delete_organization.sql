-- ════════════════════════════════════════════════════════════════════
-- Eliminar una empresa (solo administración de la plataforma)
-- El borrado completo lo orquesta la Edge Function «org-admin»:
--   1) admin_prepare_org_deletion: valida y devuelve usuarios y archivos.
--   2) borra los archivos del Storage (API de Storage).
--   3) admin_delete_organization: borra la empresa y todo lo que cuelga de ella.
--   4) borra las cuentas de acceso (Auth Admin API).
-- Reglas: confirmar con el nombre exacto, no la propia empresa, no una
-- empresa con administradores de la plataforma y no una con suscripción de
-- pago activa en Stripe.
-- ════════════════════════════════════════════════════════════════════

create or replace function private.org_deletion_check(p_org uuid, p_confirm text)
returns public.organizations language plpgsql stable security definer set search_path = '' as $$
declare o public.organizations%rowtype;
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma puede eliminar empresas' using errcode = '42501';
  end if;
  select * into o from public.organizations where id = p_org;
  if o.id is null then raise exception 'La empresa no existe' using errcode = 'P0002'; end if;
  if coalesce(trim(p_confirm), '') <> o.name then
    raise exception 'Escribe el nombre exacto de la empresa para confirmar' using errcode = '22023';
  end if;
  if exists (select 1 from public.users u where u.id = auth.uid() and u.organization_id = p_org) then
    raise exception 'No puedes eliminar la empresa a la que perteneces' using errcode = '42501';
  end if;
  if exists (select 1 from public.users u join public.platform_admins pa on pa.user_id = u.id where u.organization_id = p_org) then
    raise exception 'La empresa tiene administradores de la plataforma; quítales ese permiso antes de eliminarla' using errcode = '42501';
  end if;
  if exists (select 1 from public.subscriptions s where s.organization_id = p_org
             and s.stripe_subscription_id is not null and s.status in ('active', 'past_due', 'trialing')) then
    raise exception 'La empresa tiene una suscripción de pago activa en Stripe. Cancélala antes de eliminarla' using errcode = '42501';
  end if;
  return o;
end $$;

-- Paso 1: validar y devolver lo que hay que borrar fuera de la base de datos
create or replace function public.admin_prepare_org_deletion(p_org uuid, p_confirm text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.organizations%rowtype;
begin
  o := private.org_deletion_check(p_org, p_confirm);
  return jsonb_build_object(
    'name', o.name,
    'user_ids', coalesce((select jsonb_agg(u.id) from public.users u where u.organization_id = p_org), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('bucket', so.bucket_id, 'path', so.name))
                         from storage.objects so where so.name like p_org::text || '/%'), '[]'::jsonb),
    'products', (select count(*) from public.products p where p.organization_id = p_org),
    'assets', (select count(*) from public.assets a where a.organization_id = p_org)
  );
end $$;

-- Paso 3: borrar la empresa (en cascada: usuarios, productos, assets, canales, suscripción…)
create or replace function public.admin_delete_organization(p_org uuid, p_confirm text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.organizations%rowtype; n_users int; n_products int; n_assets int;
begin
  o := private.org_deletion_check(p_org, p_confirm);
  select count(*) into n_users from public.users where organization_id = p_org;
  select count(*) into n_products from public.products where organization_id = p_org;
  select count(*) into n_assets from public.assets where organization_id = p_org;
  -- Facturación primero, mientras la empresa existe (su auditoría automática la referencia)
  delete from public.invoices where organization_id = p_org;
  delete from public.subscriptions where organization_id = p_org;
  insert into public.admin_audit_log (admin_id, organization_id, action, details)
  values (auth.uid(), p_org, 'organization.delete',
          jsonb_build_object('name', o.name, 'slug', o.slug, 'users', n_users, 'products', n_products, 'assets', n_assets,
                             'reason', 'Empresa eliminada: ' || o.name));
  delete from public.organizations where id = p_org;
end $$;

revoke all on function public.admin_prepare_org_deletion(uuid, text) from public, anon;
revoke all on function public.admin_delete_organization(uuid, text) from public, anon;
grant execute on function public.admin_prepare_org_deletion(uuid, text) to authenticated;
grant execute on function public.admin_delete_organization(uuid, text) to authenticated;
