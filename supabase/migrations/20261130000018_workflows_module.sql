-- ════════════════════════════════════════════════════════════════════
-- Módulo 9 · Workflows
-- · Plantillas con etapas (rol/persona responsable, plazo, requisitos).
-- · Instancias por producto que avanzan etapa a etapa.
-- · Todas las acciones pasan por workflow_action (reglas y permisos en BD).
-- ════════════════════════════════════════════════════════════════════

create table public.workflow_templates (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  description     text,
  -- [{ "name", "role_id"?, "user_id"?, "sla_days"?, "checks": ["compliance"|"complete"|"image"] }]
  stages          jsonb not null check (jsonb_typeof(stages) = 'array' and jsonb_array_length(stages) between 1 and 12),
  trigger         text not null default 'manual' check (trigger in ('manual', 'product_created')),
  on_complete     text not null default 'none' check (on_complete in ('none', 'publish')),
  default_priority public.workflow_priority not null default 'normal',
  is_active       boolean not null default true,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);
alter table public.workflow_templates enable row level security;
create policy "tenant_select" on public.workflow_templates for select to authenticated
  using ((select private.can_access_org(organization_id)));
create policy "tenant_insert" on public.workflow_templates for insert to authenticated
  with check ((select private.can_write(organization_id, 'workflows')));
create policy "tenant_update" on public.workflow_templates for update to authenticated
  using ((select private.can_write(organization_id, 'workflows')))
  with check ((select private.can_write(organization_id, 'workflows')));
create policy "tenant_delete" on public.workflow_templates for delete to authenticated
  using ((select private.can_write(organization_id, 'workflows')));
create trigger set_updated_at before update on public.workflow_templates
  for each row execute function private.set_updated_at();
revoke all on public.workflow_templates from anon;

alter table public.workflows
  add column template_id   uuid,
  add column stages        jsonb not null default '[]'::jsonb,   -- copia de las etapas al iniciar
  add column stage_index   integer not null default 0,
  add column assigned_role uuid references public.roles (id) on delete set null,
  add column stage_due_at  timestamptz,
  add column on_complete   text not null default 'none',
  add column completed_at  timestamptz,
  add foreign key (template_id, organization_id) references public.workflow_templates (id, organization_id) on delete set null (template_id);
create index on public.workflows (assigned_to) where completed_at is null;
create index on public.workflows (product_id);

alter table public.workflow_events
  add column from_stage text,
  add column to_stage   text;
create index on public.workflow_events (workflow_id, created_at);

-- Las instancias y su historial solo cambian a través de las funciones de abajo
revoke insert, update on public.workflows from authenticated;
revoke insert, update, delete on public.workflow_events from authenticated;

-- ─── Utilidades ─────────────────────────────────────────────────────
create or replace function private.wf_stage_name(stages jsonb, idx int)
returns text language sql immutable set search_path = '' as $$
  select coalesce(stages->idx->>'name', 'Etapa ' || (idx + 1));
$$;

-- Requisitos de una etapa no cumplidos (texto para el usuario)
create or replace function private.wf_failed_checks(p_product uuid, p_checks jsonb)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare out text[] := '{}'; c text;
begin
  if p_product is null or p_checks is null then return out; end if;
  for c in select jsonb_array_elements_text(p_checks) loop
    if c = 'compliance' and exists (select 1 from public.product_compliance where product_id = p_product and not is_publishable) then
      out := array_append(out, 'El producto no cumple compliance');
    elsif c = 'complete' and (select completeness_score from public.products where id = p_product) < 100 then
      out := array_append(out, 'La ficha no está completa al 100 %');
    elsif c = 'image' and not exists (select 1 from public.product_assets where product_id = p_product and is_main) then
      out := array_append(out, 'Falta la imagen principal');
    end if;
  end loop;
  return out;
end $$;

-- ¿Puede el usuario actual actuar sobre este workflow?
create or replace function private.wf_can_act(w public.workflows)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_write(w.organization_id, 'workflows')
      or (w.organization_id = private.current_org_id() and (
            w.assigned_to = (select auth.uid())
         or (w.assigned_to is null and w.assigned_role is not null
             and w.assigned_role = (select u.role_id from public.users u where u.id = (select auth.uid())))));
$$;

-- Asigna la etapa idx (rol/persona y vencimiento)
create or replace function private.wf_enter_stage(p_wf uuid, p_idx int)
returns void language plpgsql security definer set search_path = '' as $$
declare st jsonb;
begin
  select stages->p_idx into st from public.workflows where id = p_wf;
  update public.workflows set
    stage_index = p_idx,
    current_stage = private.wf_stage_name(stages, p_idx),
    assigned_to = nullif(st->>'user_id', '')::uuid,
    assigned_role = nullif(st->>'role_id', '')::uuid,
    stage_due_at = case when (st->>'sla_days') ~ '^\d+$' and (st->>'sla_days')::int > 0
                        then now() + make_interval(days => (st->>'sla_days')::int) end
  where id = p_wf;
end $$;

-- ─── Iniciar un workflow ────────────────────────────────────────────
create or replace function public.start_workflow(
  p_template uuid, p_product uuid, p_priority public.workflow_priority default null,
  p_due date default null, p_comment text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.workflow_templates%rowtype; wid uuid; pname text;
begin
  select * into t from public.workflow_templates where id = p_template;
  if t.id is null or not private.can_write(t.organization_id, 'workflows') then
    raise exception 'No tienes permiso para iniciar workflows' using errcode = '42501';
  end if;
  if not t.is_active then raise exception 'La plantilla "%" está desactivada', t.name; end if;
  if p_product is not null then
    select name into pname from public.products where id = p_product and organization_id = t.organization_id;
    if pname is null then raise exception 'Producto no encontrado'; end if;
    if exists (select 1 from public.workflows where template_id = t.id and product_id = p_product and completed_at is null) then
      raise exception 'Este producto ya tiene un workflow "%" en curso', t.name;
    end if;
  end if;
  insert into public.workflows (organization_id, name, description, product_id, status, priority, due_date, created_by,
                                template_id, stages, on_complete)
  values (t.organization_id, t.name, t.description, p_product, 'pending', coalesce(p_priority, t.default_priority), p_due,
          auth.uid(), t.id, t.stages, t.on_complete)
  returning id into wid;
  perform private.wf_enter_stage(wid, 0);
  insert into public.workflow_events (workflow_id, organization_id, user_id, action, comment, to_stage)
  values (wid, t.organization_id, auth.uid(), 'create', nullif(trim(coalesce(p_comment, '')), ''), private.wf_stage_name(t.stages, 0));
  return wid;
end $$;

-- ─── Acciones ───────────────────────────────────────────────────────
-- p_action: approve | return | reject | block | unblock | reassign | comment
create or replace function public.workflow_action(
  p_workflow uuid, p_action text, p_comment text default null, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  w public.workflows%rowtype; n int; failed text[]; from_name text; to_name text;
  cmt text := nullif(trim(coalesce(p_comment, '')), ''); ev public.workflow_action;
begin
  select * into w from public.workflows where id = p_workflow for update;
  if w.id is null or not private.can_access_org(w.organization_id) then raise exception 'Workflow no encontrado'; end if;
  if p_action <> 'comment' and w.completed_at is not null then raise exception 'El workflow ya está cerrado'; end if;
  if p_action = 'comment' then
    if cmt is null then raise exception 'Escribe un comentario'; end if;
  elsif not private.wf_can_act(w) then
    raise exception 'Esta etapa está asignada a otra persona o rol' using errcode = '42501';
  end if;
  n := jsonb_array_length(w.stages);
  from_name := private.wf_stage_name(w.stages, w.stage_index);

  if p_action = 'approve' then
    if w.status = 'blocked' then raise exception 'Desbloquea el workflow antes de aprobar'; end if;
    failed := private.wf_failed_checks(w.product_id, w.stages->w.stage_index->'checks');
    if cardinality(failed) > 0 then
      raise exception 'No se puede aprobar «%»: %', from_name, array_to_string(failed, '; ');
    end if;
    if w.stage_index + 1 < n then
      perform private.wf_enter_stage(w.id, w.stage_index + 1);
      update public.workflows set status = 'in_progress' where id = w.id;
      to_name := private.wf_stage_name(w.stages, w.stage_index + 1);
    else
      if w.on_complete = 'publish' and w.product_id is not null then
        update public.products set status = 'published' where id = w.product_id and status <> 'published';
      end if;
      update public.workflows set status = 'approved', completed_at = now(), assigned_to = null, assigned_role = null,
             stage_due_at = null, current_stage = 'Completado' where id = w.id;
      to_name := 'Completado';
    end if;
    ev := 'approve';
  elsif p_action = 'return' then
    if w.stage_index = 0 then raise exception 'Ya está en la primera etapa'; end if;
    if cmt is null then raise exception 'Indica el motivo para devolver la etapa'; end if;
    perform private.wf_enter_stage(w.id, w.stage_index - 1);
    update public.workflows set status = case when w.stage_index - 1 = 0 then 'pending' else 'in_progress' end::public.workflow_status where id = w.id;
    to_name := private.wf_stage_name(w.stages, w.stage_index - 1);
    ev := 'reject';
  elsif p_action = 'reject' then
    if cmt is null then raise exception 'Indica el motivo del rechazo'; end if;
    update public.workflows set status = 'rejected', completed_at = now(), assigned_to = null, assigned_role = null, stage_due_at = null where id = w.id;
    to_name := 'Rechazado';
    ev := 'reject';
  elsif p_action = 'block' then
    if cmt is null then raise exception 'Indica el motivo del bloqueo'; end if;
    update public.workflows set status = 'blocked' where id = w.id;
    ev := 'block';
  elsif p_action = 'unblock' then
    update public.workflows set status = case when w.stage_index = 0 then 'pending' else 'in_progress' end::public.workflow_status where id = w.id;
    ev := 'unblock';
  elsif p_action = 'reassign' then
    if p_user is not null and not exists (select 1 from public.users where id = p_user and organization_id = w.organization_id and status = 'active') then
      raise exception 'Usuario no válido';
    end if;
    update public.workflows set assigned_to = p_user where id = w.id;
    to_name := coalesce((select coalesce(full_name, email) from public.users where id = p_user), 'Rol de la etapa');
    ev := 'reassign';
  elsif p_action = 'comment' then
    ev := 'comment';
  else
    raise exception 'Acción no válida';
  end if;

  insert into public.workflow_events (workflow_id, organization_id, user_id, action, comment, from_stage, to_stage)
  values (w.id, w.organization_id, auth.uid(), ev, cmt, from_name, to_name);
  return (select to_jsonb(x) from (select status, stage_index, current_stage, completed_at from public.workflows where id = w.id) x);
end $$;

-- Eliminar (solo quien gestiona workflows)
create or replace function public.delete_workflow(p_workflow uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  select organization_id into org from public.workflows where id = p_workflow;
  if org is null or not private.can_write(org, 'workflows') then
    raise exception 'No tienes permiso para eliminar workflows' using errcode = '42501';
  end if;
  delete from public.workflows where id = p_workflow;
end $$;

-- ─── Inicio automático al crear un producto ─────────────────────────
create or replace function private.wf_on_product_created()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.workflow_templates%rowtype; wid uuid;
begin
  for t in select * from public.workflow_templates
           where organization_id = new.organization_id and is_active and trigger = 'product_created' loop
    insert into public.workflows (organization_id, name, description, product_id, status, priority, created_by, template_id, stages, on_complete)
    values (t.organization_id, t.name, t.description, new.id, 'pending', t.default_priority, auth.uid(), t.id, t.stages, t.on_complete)
    returning id into wid;
    perform private.wf_enter_stage(wid, 0);
    insert into public.workflow_events (workflow_id, organization_id, user_id, action, comment, to_stage)
    values (wid, t.organization_id, auth.uid(), 'create', 'Iniciado automáticamente al crear el producto', private.wf_stage_name(t.stages, 0));
  end loop;
  return null;
end $$;
create trigger wf_on_product_created after insert on public.products
  for each row execute function private.wf_on_product_created();

-- ─── Métricas ───────────────────────────────────────────────────────
create or replace function public.workflow_stats()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with w as (select * from public.workflows where organization_id = private.current_org_id()),
       me as (select id, role_id from public.users where id = (select auth.uid()))
  select jsonb_build_object(
    'active',    (select count(*) from w where completed_at is null),
    'pending',   (select count(*) from w where completed_at is null and status <> 'blocked'),
    'completed', (select count(*) from w where status = 'approved'),
    'rejected',  (select count(*) from w where status = 'rejected'),
    'blocked',   (select count(*) from w where status = 'blocked'),
    'overdue',   (select count(*) from w where completed_at is null and stage_due_at < now()),
    'mine',      (select count(*) from w, me where w.completed_at is null
                    and (w.assigned_to = me.id or (w.assigned_to is null and w.assigned_role = me.role_id))));
$$;

revoke all on function public.start_workflow(uuid, uuid, public.workflow_priority, date, text) from public, anon;
revoke all on function public.workflow_action(uuid, text, text, uuid) from public, anon;
revoke all on function public.delete_workflow(uuid) from public, anon;
revoke all on function public.workflow_stats() from public, anon;
grant execute on function public.start_workflow(uuid, uuid, public.workflow_priority, date, text) to authenticated;
grant execute on function public.workflow_action(uuid, text, text, uuid) to authenticated;
grant execute on function public.delete_workflow(uuid) to authenticated;
grant execute on function public.workflow_stats() to authenticated;
