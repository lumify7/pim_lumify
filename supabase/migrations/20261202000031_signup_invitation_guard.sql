-- ════════════════════════════════════════════════════════════════════
-- Alta pública ≠ invitación
-- Un usuario solo se une a una empresa existente si lo ha creado la propia
-- empresa al invitarlo (función user-admin): invitación por email o enlace
-- (auth.users.invited_at) o usuario con contraseña temporal
-- (app_metadata.lumify_invite, que el usuario no puede escribir).
-- Quien se registra desde /registro siempre crea su propia empresa, aunque
-- su email tenga una invitación pendiente en otra.
-- ════════════════════════════════════════════════════════════════════
do $$
declare def text;
begin
  select pg_get_functiondef('private.handle_new_user()'::regprocedure) into def;
  def := replace(def,
    $r$  select * into inv from public.invitations
  where lower(email) = lower(new.email) and status = 'pending' and expires_at > now()
  order by created_at desc limit 1;

  if found then$r$,
    $r$  -- Solo los usuarios creados por la empresa al invitar pueden unirse a ella
  if new.invited_at is not null or coalesce(new.raw_app_meta_data ->> 'lumify_invite', '') = 'true' then
    select * into inv from public.invitations
    where lower(email) = lower(new.email) and status = 'pending' and expires_at > now()
    order by created_at desc limit 1;
  end if;

  if inv.id is not null then$r$);
  if def not like '%lumify_invite%' then raise exception 'No se ha podido actualizar handle_new_user'; end if;
  execute def;
end $$;
