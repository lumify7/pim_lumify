-- ════════════════════════════════════════════════════════════════════
-- Traducción de etiquetas de atributos/opciones + locales gestionados
-- solo desde Configuración.
-- ════════════════════════════════════════════════════════════════════

-- Etiqueta del atributo por idioma: {"EN": "Colour", "FR": "Couleur"}.
-- `name` sigue siendo la etiqueta en el idioma principal (locales[1]).
-- Las opciones (jsonb) admiten igualmente {"value","label","labels":{…}}.
alter table public.attributes
  add column labels jsonb not null default '{}'::jsonb
  check (jsonb_typeof(labels) = 'object');

-- Locales de la organización: no vacíos, códigos de 2 letras, sin duplicados.
-- El primero es el idioma principal.
create or replace function private.validate_org_locales()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(cardinality(new.locales), 0) = 0 then
    raise exception 'La empresa debe tener al menos un idioma configurado' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.locales) l where l !~ '^[A-Z]{2}$') then
    raise exception 'Código de idioma no válido (usa 2 letras, p. ej. ES, EN)' using errcode = '23514';
  end if;
  if cardinality(new.locales) <> (select count(distinct l) from unnest(new.locales) l) then
    raise exception 'Hay idiomas duplicados' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validate_org_locales before insert or update of locales on public.organizations
  for each row execute function private.validate_org_locales();

-- Los valores traducibles solo se pueden guardar en idiomas configurados.
create or replace function private.validate_value_locale()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.locale <> '' and not exists (
    select 1 from public.organizations o
    where o.id = new.organization_id and new.locale = any (o.locales)
  ) then
    raise exception 'El idioma % no está configurado en la empresa. Añádelo en Configuración.', new.locale
      using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validate_value_locale before insert or update of locale on public.product_attributes
  for each row execute function private.validate_value_locale();
