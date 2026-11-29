-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0006 · Endurecimiento
-- ════════════════════════════════════════════════════════════════════

-- La actividad solo registra acciones de personas (no el aprovisionamiento)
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
  if (select auth.uid()) is null then
    return null;
  end if;
  insert into public.activity_log (organization_id, user_id, module, action, entity_id, message)
  select o.id, (select auth.uid()), module, act, rec ->> 'id',
         label || ' ' || verb || case when title <> '' then ': ' || title else '' end
  from public.organizations o where o.id = (rec ->> 'organization_id')::uuid;
  return null;
end $$;

-- Sin sesión no se ve nada (ni siquiera la estructura vía GraphQL)
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
revoke execute on function public.touch_last_access() from public, anon;
grant execute on function public.touch_last_access() to authenticated;
revoke execute on all functions in schema private from public, anon;
revoke execute on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
