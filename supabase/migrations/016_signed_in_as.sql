-- 016: Durga's Password Change (specs/durga-password-plan.md; the owner chose "Way 1" and gave
-- "Design OK", 9 Dec 2026). Its User Details box shows who is signed in: the user name, the group
-- and the e-mail. private.app_users is out of reach of signed-in people, so a person asks this
-- function, which answers for the caller alone. Nothing new is stored.

-- The caller's own row, and only while they are active: a former or unlisted person gets no row,
-- as they may read or write nothing else (CLAUDE.md, Access). That where clause is the check of
-- who calls: no argument can name another person.
create function public.signed_in_as()
returns table (user_name text, user_group text, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.user_name, a.role::text, u.email::text
    from private.app_users as a
    join auth.users as u on u.id = a.user_id
   where a.user_id = (select auth.uid())
     and a.is_active;
$$;

comment on function public.signed_in_as() is
  'Durga''s Password Change: the caller''s own user name, group (role) and e-mail, while active; no row for anyone else.';

revoke all on function public.signed_in_as() from public, anon, authenticated, service_role;
grant execute on function public.signed_in_as() to authenticated;

notify pgrst, 'reload schema';
