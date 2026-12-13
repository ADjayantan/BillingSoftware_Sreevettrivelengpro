-- =============================================================================
-- StudFlow AI · 020_durga_masters.sql
-- -----------------------------------------------------------------------------
-- Durga Part 3: Masters (specs/durga-masters-plan.md).
--   1. public.pin_codes (pincodedir) + lookup/report support
--   2. public.item_groups (itgrpmaster) for Item Master grouping
--   3. public.customers extra address, type, fax and website columns
--   4. public.stud_items short description, group link, units, location and
--      opening/min/max/re-order stock columns
-- Existing billing math, units (pcs/kg) and issued bills stay unchanged.
-- =============================================================================

-- 1. Pincode Directory (pincodedir) ---------------------------------------------
create table public.pin_codes (
  id          uuid primary key default gen_random_uuid(),
  pincode     text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  post_office text not null check (char_length(btrim(post_office)) between 1 and 60),
  taluk       text not null check (char_length(btrim(taluk)) between 1 and 60),
  district    text not null check (char_length(btrim(district)) between 1 and 60),
  state_code  text not null default '33' check (state_code ~ '^[0-9]{2}$'),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  search_text text generated always as (
    upper(pincode || ' ' || post_office || ' ' || taluk || ' ' || district)
  ) stored,
  constraint pin_codes_office_key unique (pincode, post_office)
);

create index pin_codes_pincode_idx on public.pin_codes (pincode);

create function private.pin_codes_clean()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.pincode     := btrim(new.pincode);
  new.post_office := regexp_replace(upper(btrim(new.post_office)), '\s+', ' ', 'g');
  new.taluk       := regexp_replace(upper(btrim(new.taluk)), '\s+', ' ', 'g');
  new.district    := regexp_replace(upper(btrim(new.district)), '\s+', ' ', 'g');
  new.state_code  := btrim(coalesce(nullif(new.state_code, ''), '33'));
  return new;
end;
$$;
revoke all on function private.pin_codes_clean() from public, anon, authenticated, service_role;

create trigger pin_codes_clean         before insert or update on public.pin_codes for each row execute function private.pin_codes_clean();
create trigger pin_codes_stamp         before insert or update on public.pin_codes for each row execute function private.stamp_row();
create trigger pin_codes_stamp_creator before insert or update on public.pin_codes for each row execute function private.stamp_creator();
create trigger pin_codes_log           after update or delete  on public.pin_codes for each row execute function private.log_change();

alter table public.pin_codes enable row level security;
create policy pin_codes_select on public.pin_codes for select to authenticated using ((select private.is_staff()));
create policy pin_codes_insert on public.pin_codes for insert to authenticated with check ((select private.is_staff()));
create policy pin_codes_update on public.pin_codes for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy pin_codes_delete on public.pin_codes for delete to authenticated using ((select private.is_staff()));

revoke all on table public.pin_codes from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.pin_codes to authenticated;
grant select on table public.pin_codes to service_role;


-- 2. Item Groups (itgrpmaster) ------------------------------------------------
create table public.item_groups (
  id           uuid primary key default gen_random_uuid(),
  group_code   text not null check (group_code ~ '^[A-Z0-9]{1,5}$'),
  group_name   text not null check (char_length(btrim(group_name)) between 1 and 40),
  product_code smallint not null default 2 check (product_code between 0 and 9),
  hsn_sac      text check (hsn_sac ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$'),
  size_length  numeric(10,2) check (size_length > 0 and size_length <= 10000 and size_length < 'Infinity'),
  rate         numeric(14,4) check (rate >= 0 and rate <= 100000000 and rate < 'Infinity'),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint item_groups_code_key unique (group_code)
);

create function private.item_groups_clean()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.group_code := upper(btrim(new.group_code));
  new.group_name := regexp_replace(upper(btrim(new.group_name)), '\s+', ' ', 'g');
  return new;
end;
$$;
revoke all on function private.item_groups_clean() from public, anon, authenticated, service_role;

create trigger item_groups_clean         before insert or update on public.item_groups for each row execute function private.item_groups_clean();
create trigger item_groups_stamp         before insert or update on public.item_groups for each row execute function private.stamp_row();
create trigger item_groups_stamp_creator before insert or update on public.item_groups for each row execute function private.stamp_creator();
create trigger item_groups_log           after update or delete  on public.item_groups for each row execute function private.log_change();

alter table public.item_groups enable row level security;
create policy item_groups_select on public.item_groups for select to authenticated using ((select private.is_staff()));
create policy item_groups_insert on public.item_groups for insert to authenticated with check ((select private.is_staff()));
create policy item_groups_update on public.item_groups for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy item_groups_delete on public.item_groups for delete to authenticated using ((select private.is_staff()));

revoke all on table public.item_groups from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.item_groups to authenticated;
grant select on table public.item_groups to service_role;


-- 3. Party Master extra columns -----------------------------------------------
alter table public.customers
  add column street_place text check (char_length(btrim(street_place)) between 1 and 500),
  add column post_office  text check (char_length(btrim(post_office)) between 1 and 60),
  add column pincode      text check (pincode ~ '^[1-9][0-9]{5}$'),
  add column taluk        text check (char_length(btrim(taluk)) between 1 and 60),
  add column district     text check (char_length(btrim(district)) between 1 and 60),
  add column party_type   text not null default 'ALL' check (party_type in ('ALL', 'PURCHASE', 'SALES', 'SUB CONTRACT', 'MAINTENANCE', 'SERVICE', 'OTHERS')),
  add column fax          text check (char_length(btrim(fax)) between 1 and 20),
  add column website      text check (char_length(btrim(website)) between 1 and 120);

alter table public.customers drop column search_text;
alter table public.customers
  add column search_text text generated always as (
    upper(
      party_code || ' ' || name
      || coalesce(' ' || phone, '')
      || coalesce(' ' || mobile, '')
      || coalesce(' ' || gstin, '')
      || coalesce(' ' || pincode, '')
      || coalesce(' ' || district, '')
    )
  ) stored;


-- Cover both direct and idempotent counter saves in the same transaction. A party
-- may introduce an office but cannot change an existing directory entry.
create function private.remember_party_office() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.pincode is not null and new.post_office is not null
     and new.taluk is not null and new.district is not null then
    insert into public.pin_codes (pincode, post_office, taluk, district, state_code)
    values (new.pincode, new.post_office, new.taluk, new.district, new.state_code)
    on conflict (pincode, post_office) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.remember_party_office() from public, anon, authenticated, service_role;
create trigger customers_remember_office after insert or update of pincode, post_office, taluk, district, state_code
  on public.customers for each row execute function private.remember_party_office();

-- 4. Item Master extra columns ------------------------------------------------
alter table public.stud_items
  add column short_description text check (char_length(btrim(short_description)) between 1 and 40),
  add column group_id          uuid references public.item_groups (id),
  add column purchase_unit     text not null default 'NOS' check (purchase_unit in ('NOS', 'KGS', 'MTS', 'SET', 'BOX', 'TONNE', 'GMS', 'MM')),
  add column stock_unit        text not null default 'NOS' check (stock_unit in ('NOS', 'KGS', 'MTS', 'SET', 'BOX', 'TONNE', 'GMS', 'MM')),
  add column conversion_factor numeric(12,4) check (conversion_factor > 0 and conversion_factor <= 1000000 and conversion_factor < 'Infinity'),
  add column location          text check (char_length(btrim(location)) between 1 and 20),
  add column opening_stock     numeric(12,3) check (opening_stock >= 0 and opening_stock <= 100000000 and opening_stock < 'Infinity'),
  add column stock_date        date,
  add column min_stock         numeric(12,3) check (min_stock >= 0 and min_stock <= 100000000 and min_stock < 'Infinity'),
  add column max_stock         numeric(12,3) check (max_stock >= 0 and max_stock <= 100000000 and max_stock < 'Infinity'),
  add column reorder_level     numeric(12,3) check (reorder_level >= 0 and reorder_level <= 100000000 and reorder_level < 'Infinity'),
  add column reorder_qty       numeric(12,3) check (reorder_qty >= 0 and reorder_qty <= 100000000 and reorder_qty < 'Infinity'),
  add constraint stud_items_stock_range check (max_stock >= min_stock);

create index stud_items_group_id_idx on public.stud_items (group_id);

create or replace function private.stud_items_identify()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.product_no := old.product_no;
  end if;
  if btrim(coalesce(new.sku_code, '')) = '' then
    new.sku_code := private.product_code(new.product_no);
  end if;
  new.location := case
    when btrim(coalesce(new.location, '')) = '' then null
    else regexp_replace(upper(btrim(new.location)), '\s+', ' ', 'g')
  end;
  new.short_description := case
    when btrim(coalesce(new.short_description, '')) = '' then null
    else btrim(new.short_description)
  end;
  return new;
end;
$$;
revoke all on function private.stud_items_identify() from public, anon, authenticated, service_role;

alter table public.stud_items drop column search_text;
alter table public.stud_items
  add column search_text text generated always as (
    upper(
      coalesce(name || ' ', '')
      || coalesce(short_description || ' ', '')
      || sku_code
      || coalesce(' M' || trim_scale(diameter_mm)::text || 'X' || trim_scale(length_mm)::text || ' ' || material_grade, '')
      || coalesce(' ' || location, '')
    )
  ) stored;

notify pgrst, 'reload schema';
