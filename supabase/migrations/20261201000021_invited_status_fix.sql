-- Supabase marca invited_at justo después de crear el usuario (enlace o email de
-- invitación). Si aún no ha entrado nunca, su estado en la app es «invitado».
create or replace function private.handle_user_invited()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.invited_at is not null and old.invited_at is null and new.last_sign_in_at is null then
    update public.users set status = 'invited'
     where id = new.id and status = 'active' and last_access_at is null;
  end if;
  return new;
end $$;

create trigger on_auth_user_invited after update of invited_at on auth.users
  for each row execute function private.handle_user_invited();

-- Corrige a quien ya quedó como «activo» sin haber entrado nunca tras una invitación
update public.users u set status = 'invited'
  from auth.users a
 where a.id = u.id and a.invited_at is not null and a.last_sign_in_at is null
   and u.status = 'active' and u.last_access_at is null;
