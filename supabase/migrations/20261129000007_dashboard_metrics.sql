-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0007 · Métricas del dashboard
-- Todo se calcula en vivo sobre la organización del usuario.
-- SECURITY INVOKER: RLS se sigue aplicando.
-- ════════════════════════════════════════════════════════════════════
create or replace function public.dashboard_metrics()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with org as (select private.current_org_id() as id),
  p as (
    select pr.* from public.products pr, org where pr.organization_id = org.id
  ),
  pc as (
    select c.* from public.product_compliance c, org where c.organization_id = org.id
  ),
  w as (
    select wf.* from public.workflows wf, org where wf.organization_id = org.id
  ),
  ch as (
    select c.* from public.channels c, org where c.organization_id = org.id
  )
  select jsonb_build_object(
    'products', jsonb_build_object(
      'total',            (select count(*) from p),
      'published',        (select count(*) from p where status = 'published'),
      'draft',            (select count(*) from p where status = 'draft'),
      'incomplete',       (select count(*) from p where status = 'incomplete'),
      'created_this_month', (select count(*) from p where created_at >= date_trunc('month', now())),
      'avg_completeness', (select round(avg(completeness_score))::int from p)
    ),
    'compliance', jsonb_build_object(
      'avg_score',        (select round(avg(score))::int from pc),
      'non_publishable',  (select count(*) from pc where not is_publishable)
    ),
    'workflows', jsonb_build_object(
      'active',  (select count(*) from w where status in ('pending', 'in_progress', 'blocked')),
      'pending', (select count(*) from w where status = 'pending'),
      'blocked', (select count(*) from w where status = 'blocked')
    ),
    'channels', jsonb_build_object(
      'total',     (select count(*) from ch),
      'connected', (select count(*) from ch where status = 'connected'),
      'by_channel', coalesce((
        select jsonb_agg(x order by x.published desc, x.name)
        from (
          select c.id, c.name, c.status,
                 count(pcp.product_id) filter (where pcp.status = 'published') as published
          from ch c
          left join public.product_channel_publish pcp on pcp.channel_id = c.id
          group by c.id, c.name, c.status
        ) x
      ), '[]'::jsonb)
    ),
    'activity', coalesce((
      select jsonb_agg(a order by a.created_at desc, a.id desc)
      from (
        select al.id, al.module, al.action, al.message, al.created_at,
               coalesce(u.full_name, u.email) as user_name
        from public.activity_log al
        join org on al.organization_id = org.id
        left join public.users u on u.id = al.user_id
        order by al.created_at desc, al.id desc
        limit 8
      ) a
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.dashboard_metrics() from public, anon;
grant execute on function public.dashboard_metrics() to authenticated;
