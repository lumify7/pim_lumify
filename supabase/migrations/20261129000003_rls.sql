-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0003 · Row Level Security
-- · Un cliente solo ve y modifica datos de SU organización.
-- · Escribir exige permiso "write" del rol sobre el módulo.
-- · El superadmin (platform_admins) puede ver y gestionar todo.
-- ════════════════════════════════════════════════════════════════════

-- Activar RLS en todas las tablas públicas
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ─── Tablas de cliente: política genérica por módulo ────────────────
do $$
declare
  rec record;
begin
  for rec in
    select * from (values
      ('attribute_groups',        'atributos'),
      ('attributes',              'atributos'),
      ('attribute_channels',      'atributos'),
      ('category_trees',          'categorias'),
      ('categories',              'categorias'),
      ('products',                'productos'),
      ('product_attributes',      'productos'),
      ('channels',                'canales'),
      ('product_channel_publish', 'canales'),
      ('assets',                  'dam'),
      ('workflows',               'workflows'),
      ('workflow_events',         'workflows'),
      ('import_export_logs',      'import'),
      ('invitations',             'usuarios')
    ) as v(tbl, module)
  loop
    execute format($f$
      create policy "tenant_select" on public.%1$I for select to authenticated
        using ((select private.can_access_org(organization_id)));
      create policy "tenant_insert" on public.%1$I for insert to authenticated
        with check ((select private.can_write(organization_id, %2$L)));
      create policy "tenant_update" on public.%1$I for update to authenticated
        using ((select private.can_write(organization_id, %2$L)))
        with check ((select private.can_write(organization_id, %2$L)));
      create policy "tenant_delete" on public.%1$I for delete to authenticated
        using ((select private.can_write(organization_id, %2$L)));
    $f$, rec.tbl, rec.module);
  end loop;
end $$;

-- Los usuarios con permiso de productos también pueden vincular activos
-- y registrar sus importaciones; con esto basta la política genérica.

-- ─── Organizaciones ─────────────────────────────────────────────────
create policy "org_select" on public.organizations for select to authenticated
  using ((select private.can_access_org(id)));
create policy "org_update" on public.organizations for update to authenticated
  using ((select private.can_write(id, 'configuracion')))
  with check ((select private.can_write(id, 'configuracion')));
create policy "org_admin_insert" on public.organizations for insert to authenticated
  with check ((select private.is_platform_admin()));
create policy "org_admin_delete" on public.organizations for delete to authenticated
  using ((select private.is_platform_admin()));

-- Un cliente no puede suspenderse/reactivarse a sí mismo
create or replace function private.protect_org_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- auth.uid() es null para service role / SQL de administración
  if new.status is distinct from old.status and (select auth.uid()) is not null
     and not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma puede cambiar el estado de una organización';
  end if;
  return new;
end $$;
create trigger protect_org_status before update of status on public.organizations
  for each row execute function private.protect_org_status();

-- ─── Usuarios ───────────────────────────────────────────────────────
create policy "users_select" on public.users for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "users_update" on public.users for update to authenticated
  using ((select private.can_write(organization_id, 'usuarios')))
  with check ((select private.can_write(organization_id, 'usuarios')));
create policy "users_delete" on public.users for delete to authenticated
  using ((select private.can_write(organization_id, 'usuarios')) and id <> (select auth.uid()));
-- El alta de usuarios la hace el trigger handle_new_user (security definer)

-- ─── Roles ──────────────────────────────────────────────────────────
create policy "roles_select" on public.roles for select to authenticated
  using (organization_id is null or (select private.can_access_org(organization_id)));
create policy "roles_insert" on public.roles for insert to authenticated
  with check (organization_id is not null and (select private.can_write(organization_id, 'usuarios')));
create policy "roles_update" on public.roles for update to authenticated
  using ((organization_id is not null and (select private.can_write(organization_id, 'usuarios')))
         or (select private.is_platform_admin()))
  with check ((organization_id is not null and (select private.can_write(organization_id, 'usuarios')))
              or (select private.is_platform_admin()));
create policy "roles_delete" on public.roles for delete to authenticated
  using (organization_id is not null and (select private.can_write(organization_id, 'usuarios')));

-- ─── Compliance ─────────────────────────────────────────────────────
create policy "regulations_select" on public.compliance_regulations for select to authenticated
  using (organization_id is null or (select private.can_access_org(organization_id)));
create policy "regulations_write" on public.compliance_regulations for all to authenticated
  using ((organization_id is null and (select private.is_platform_admin()))
         or (organization_id is not null and (select private.can_write(organization_id, 'compliance'))))
  with check ((organization_id is null and (select private.is_platform_admin()))
              or (organization_id is not null and (select private.can_write(organization_id, 'compliance'))));

create policy "product_compliance_select" on public.product_compliance for select to authenticated
  using ((select private.can_access_org(organization_id)));
-- product_compliance solo lo escribe el motor (triggers security definer)

-- ─── Actividad (solo lectura; la escriben los triggers) ─────────────
create policy "activity_select" on public.activity_log for select to authenticated
  using ((select private.can_access_org(organization_id)));

-- ─── Plataforma: planes, suscripciones, facturas, auditoría ────────
create policy "plans_select" on public.plans for select to authenticated
  using (is_active or (select private.is_platform_admin()));
create policy "plans_admin" on public.plans for all to authenticated
  using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));

create policy "subscriptions_select" on public.subscriptions for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "subscriptions_admin" on public.subscriptions for all to authenticated
  using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));

create policy "invoices_select" on public.invoices for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "invoices_admin" on public.invoices for all to authenticated
  using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));

create policy "platform_admins_select" on public.platform_admins for select to authenticated
  using ((select private.is_platform_admin()));
-- Altas de superadmin solo por SQL / service role, nunca desde la app.

create policy "audit_select" on public.admin_audit_log for select to authenticated
  using ((select private.is_platform_admin()));
create policy "audit_insert" on public.admin_audit_log for insert to authenticated
  with check ((select private.is_platform_admin()) and admin_id = (select auth.uid()));
