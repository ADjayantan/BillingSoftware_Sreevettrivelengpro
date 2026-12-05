-- =============================================================================
-- 012: Durga's Party Master (specs/durga-party-plan.md, approved 2 Dec 2026).
-- A party code for every customer, given by the database: the first letter of the name and the
-- next number for that letter (K001), or a party's Durga code typed by a person, so the staff keep
-- the codes they know. Durga's contact fields. Nothing about a bill changes.
-- =============================================================================

-- 1. The new columns. --------------------------------------------------------------------------
alter table public.customers
  add column party_code     text,
  add column mobile         text check (mobile ~ '^\+?[0-9]{10,15}$'),
  add column email          text check (char_length(email) <= 120 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  add column contact_person text check (char_length(btrim(contact_person)) between 1 and 60),
  add column contact_mobile text check (contact_mobile ~ '^\+?[0-9]{10,15}$'),
  add column gst_date       date,
  -- The date a GSTIN was given: there is none without the GSTIN.
  add constraint customers_gst_date_needs_gstin check (gst_date is null or gstin is not null);

-- 2. Codes for the customers already there, in the order they were made. Giving a new column its
--    first values is not an edit by a person: each row's stamp and the edit log stay as they were.
alter table public.customers disable trigger customers_stamp;
alter table public.customers disable trigger customers_log;
update public.customers as c
   set party_code = n.code
  from (
    select l.id,
           l.letter || lpad(n_in_letter::text, greatest(3, length(n_in_letter::text)), '0') as code
      from (
        select id,
               case when upper(left(btrim(name), 1)) ~ '^[A-Z]$' then upper(left(btrim(name), 1)) else 'P' end as letter,
               row_number() over (
                 partition by case when upper(left(btrim(name), 1)) ~ '^[A-Z]$' then upper(left(btrim(name), 1)) else 'P' end
                 order by created_at, id
               ) as n_in_letter
          from public.customers
      ) as l
  ) as n
 where c.id = n.id;
alter table public.customers enable trigger customers_stamp;
alter table public.customers enable trigger customers_log;

alter table public.customers
  alter column party_code set not null,
  add constraint customers_party_code_shape check (party_code ~ '^[A-Z][A-Z0-9]{0,4}$'),
  add constraint customers_party_code_key unique (party_code);
comment on column public.customers.party_code is
  'Durga''s party code: the first letter of the name and the next number for it (K001), given by private.customers_party_code, or a party''s Durga code typed by a person. Never two the same.';

-- 3. A code for every new customer; a typed one in capitals; an update without one keeps it. ------
create function private.customers_party_code()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_letter text;
  v_next   integer;
begin
  if new.party_code is not null and btrim(new.party_code) <> '' then
    new.party_code := upper(btrim(new.party_code));
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.party_code := old.party_code;
    return new;
  end if;
  v_letter := upper(left(btrim(new.name), 1));
  if v_letter !~ '^[A-Z]$' then
    v_letter := 'P';
  end if;
  -- One writer per letter: two parties of one letter saved at once wait for each other, and the
  -- second counts the first. The unique constraint stays the last word.
  perform pg_advisory_xact_lock(hashtext('studflow.party_code.' || v_letter));
  select coalesce(max(substr(c.party_code, 2)::integer), 0) + 1
    into v_next
    from public.customers as c
   where c.party_code ~ ('^' || v_letter || '[0-9]+$');
  new.party_code := v_letter || lpad(v_next::text, greatest(3, length(v_next::text)), '0');
  return new;
end;
$$;
revoke execute on function private.customers_party_code() from public, anon;

create trigger customers_party_code
  before insert or update on public.customers
  for each row execute function private.customers_party_code();

-- 4. The search finds a party by its code and its mobile too. A generated column cannot be given a
--    new expression before Postgres 17, so it is made again.
alter table public.customers drop column search_text;
alter table public.customers
  add column search_text text generated always as (
    upper(party_code || ' ' || name || coalesce(' ' || phone, '') || coalesce(' ' || mobile, '') || coalesce(' ' || gstin, ''))
  ) stored;
