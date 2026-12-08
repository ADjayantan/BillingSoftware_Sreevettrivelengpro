-- 015: Durga's Login (specs/durga-login-plan.md; the owner chose "Way 2" and gave "Design OK",
-- 7 Dec 2026). Each person may have a short user name, as in Durga: OWNER, OFFICE, SURESH K.
-- Supabase signs in only with an e-mail, so the server first looks up the e-mail of a name,
-- with the secret key. Nobody else may ask: anyone could collect e-mails by trying names.

alter table private.app_users
  add column user_name text
    constraint app_users_user_name_shape
    check (user_name ~ '^[A-Z0-9]+( [A-Z0-9]+)*$' and char_length(user_name) <= 15);

-- One name, one person; many may still have none (nulls are distinct).
create unique index app_users_user_name_key on private.app_users (user_name);

comment on column private.app_users.user_name is
  'Durga''s user name: capital letters and digits, single spaces, at most 15. Given in the SQL editor until the User Entry screen exists.';

-- The e-mail of an active user's name, else null: an unknown or inactive name must get the
-- same words on the screen as a wrong password, so the caller is not told which it was.
create function public.login_email(p_user_name text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'login_email: only the server looks up a name' using errcode = '42501';
  end if;
  return (
    select u.email::text
      from private.app_users as a
      join auth.users as u on u.id = a.user_id
     where a.is_active
       and a.user_name = upper(btrim(regexp_replace(coalesce(p_user_name, ''), '\s+', ' ', 'g')))
  );
end;
$$;

comment on function public.login_email(text) is
  'Sign-in only (the server, with the secret key): the e-mail of an active user name, else null. Spaces are joined and letters made capitals first.';

revoke all on function public.login_email(text) from public, anon, authenticated, service_role;
grant execute on function public.login_email(text) to service_role;

notify pgrst, 'reload schema';
