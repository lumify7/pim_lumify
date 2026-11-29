-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0008 · Módulo de Atributos
-- ════════════════════════════════════════════════════════════════════

-- Tipo "image" (referencia a un activo del DAM), presente en la maqueta
alter type public.attribute_type add value if not exists 'image';

-- Los atributos que usa una regulación de compliance no se pueden
-- eliminar ni cambiar de código (sí archivar). Si la organización se
-- está borrando entera, se permite.
create or replace function private.protect_compliance_attributes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare reg_name text;
begin
  if not exists (select 1 from public.organizations where id = old.organization_id) then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.code = old.code then
    return new;
  end if;
  select r.name into reg_name
  from public.compliance_regulations r
  where (r.organization_id is null or r.organization_id = old.organization_id)
    and r.is_active
    and (old.code = any (r.required_attributes) or old.code = any (r.recommended_attributes))
  limit 1;
  if reg_name is not null then
    raise exception 'El atributo "%" lo usa la regulación % y no se puede eliminar ni cambiar de código. Puedes archivarlo.', old.code, reg_name
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;

create trigger protect_compliance_attributes
  before delete or update of code on public.attributes
  for each row execute function private.protect_compliance_attributes();

-- Uso de cada atributo (nº de productos con valor), para avisar antes de borrar
create or replace function public.attribute_usage()
returns table (attribute_id uuid, products bigint)
language sql stable security invoker set search_path = '' as $$
  select pa.attribute_id, count(distinct pa.product_id)
  from public.product_attributes pa
  where pa.organization_id = private.current_org_id()
  group by pa.attribute_id;
$$;
revoke execute on function public.attribute_usage() from public, anon;
grant execute on function public.attribute_usage() to authenticated;
