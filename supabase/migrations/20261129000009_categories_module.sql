-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0009 · Módulo de Categorías
-- ════════════════════════════════════════════════════════════════════

-- Al mover una categoría a otro árbol, su rama entera la acompaña
create or replace function private.cascade_category_tree()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tree_id is distinct from old.tree_id then
    update public.categories set tree_id = new.tree_id where parent_id = new.id;
  end if;
  return null;
end $$;

create trigger cascade_category_tree after update of tree_id on public.categories
  for each row execute function private.cascade_category_tree();

-- Al cambiar de árbol, si el padre queda en otro árbol, la categoría pasa a raíz
create or replace function private.detach_parent_on_tree_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tree_id is distinct from old.tree_id and new.parent_id is not null
     and exists (select 1 from public.categories p where p.id = new.parent_id and p.tree_id <> new.tree_id) then
    new.parent_id := null;
  end if;
  return new;
end $$;

-- Debe ejecutarse antes que set_category_level (orden alfabético de triggers)
create trigger a_detach_parent_on_tree_change before update of tree_id on public.categories
  for each row execute function private.detach_parent_on_tree_change();

-- Nº de productos por categoría (directos) de la organización del usuario
create or replace function public.category_product_counts()
returns table (category_id uuid, products bigint)
language sql stable security invoker set search_path = '' as $$
  select p.category_id, count(*)
  from public.products p
  where p.organization_id = private.current_org_id() and p.category_id is not null
  group by p.category_id;
$$;
revoke execute on function public.category_product_counts() from public, anon;
grant execute on function public.category_product_counts() to authenticated;
