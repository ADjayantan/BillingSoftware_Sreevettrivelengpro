-- =============================================================================
-- StudFlow AI · 014_rate_master.sql
-- -----------------------------------------------------------------------------
-- Durga's Rate Master (specs/durga-rate-plan.md, approved 6 Dec 2026: "Way 1, all recommended",
-- then "exactly as it is in the Durga app"). A rate per party, item, unit and date, with Durga's
-- discount, CGST / SGST / IGST %, packing and transport per unit, purchase unit and conversion
-- factor: what a person typed, never a figure worked out from it (billing-math.ts rateNet does that).
-- Rates are kept by date: a new one is typed with its own date, a wrong one is deleted and typed
-- again (no Edit, as in Durga). A bill takes the party's newest rate dated on or before the bill's
-- date (party_rates_on); the Rate Master lists an item's rates with party_rates_listed. Nothing earlier
-- changes: tables, functions and the bill stay as they are.
-- =============================================================================


-- =============================================================================
-- 1. The rates
-- =============================================================================
create table public.party_rates (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references public.customers (id),
  stud_item_id      uuid not null references public.stud_items (id),
  -- Durga's Store Unit: NOS is a rate per piece, KGS a rate per kg.
  unit              public.billing_unit not null,
  -- Rate / Unit: a selling rate, so whole paise.
  rate              numeric(14,2) not null check (rate > 0 and rate < 'Infinity'),
  rate_date         date not null check (rate_date between date '2000-01-01' and date '2099-12-31'),
  discount_percent  numeric(5,2) not null check (discount_percent >= 0 and discount_percent < 100),
  -- Typed by a person, as every GST % in StudFlow: no default. Half of a GST % of 0.25 is 0.125.
  cgst_percent      numeric(6,3) not null check (cgst_percent between 0 and 100),
  sgst_percent      numeric(6,3) not null check (sgst_percent between 0 and 100),
  igst_percent      numeric(6,3) not null check (igst_percent between 0 and 100),
  -- Packing and transport per unit, added into Durga's Net Rate / Unit.
  packing           numeric(14,2) not null check (packing >= 0 and packing < 'Infinity'),
  transport         numeric(14,2) not null check (transport >= 0 and transport < 'Infinity'),
  -- Kept and shown; StudFlow keeps no stock, so they change nothing yet.
  purchase_unit     text check (purchase_unit ~ '^[A-Z0-9]{1,5}$'),
  conversion_factor numeric(10,4) check (conversion_factor > 0 and conversion_factor < 100000),
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- "Rate for this Item with This Date already Entered".
  constraint party_rates_one_a_day unique (customer_id, stud_item_id, unit, rate_date)
);

comment on table public.party_rates is
  'Durga''s Rate Master: a party''s rate for an item, per unit and date, as typed. A bill takes the newest dated on or before its date.';

-- The unique key leads with customer_id; the item's list (the Rate Master) and the FK need this one.
create index party_rates_item_idx on public.party_rates (stud_item_id, rate_date desc);

create trigger party_rates_stamp         before insert or update on public.party_rates for each row execute function private.stamp_row();
create trigger party_rates_stamp_creator before insert or update on public.party_rates for each row execute function private.stamp_creator();
create trigger party_rates_log           after update or delete on public.party_rates for each row execute function private.log_change();


-- =============================================================================
-- 2. The rates a bill takes
-- =============================================================================
-- The newest rate of each item and unit dated on or before the bill's day: one row each, however
-- long the history, so no answer is cut at 1000 rows. Run as the caller: RLS shows staff only.
create function public.party_rates_on(p_customer uuid, p_on date, p_items uuid[])
returns table (stud_item_id uuid, unit public.billing_unit, rate text, discount_percent text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (r.stud_item_id, r.unit) r.stud_item_id, r.unit, r.rate::text, r.discount_percent::text
    from public.party_rates r
   where r.customer_id = p_customer
     and r.rate_date <= p_on
     and r.stud_item_id = any (p_items)
   order by r.stud_item_id, r.unit, r.rate_date desc
$$;

-- The Rate Master's list: an item's rates for every party, by party code, newest date first, with
-- what the screen shows of the party. p_take rows from p_skip, at most 101: the route asks one more
-- than a page shows, to tell whether there is a next page. Run as the caller: RLS shows staff only.
create function public.party_rates_listed(p_item uuid, p_skip integer, p_take integer)
returns table (id uuid, customer_id uuid, stud_item_id uuid, unit public.billing_unit, rate text, rate_date text,
               discount_percent text, cgst_percent text, sgst_percent text, igst_percent text, packing text,
               transport text, purchase_unit text, conversion_factor text, party jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.customer_id, r.stud_item_id, r.unit, r.rate::text, r.rate_date::text, r.discount_percent::text,
         r.cgst_percent::text, r.sgst_percent::text, r.igst_percent::text, r.packing::text, r.transport::text,
         r.purchase_unit, r.conversion_factor::text,
         jsonb_build_object('id', c.id, 'name', c.name, 'party_code', c.party_code, 'state_code', c.state_code, 'is_sez', c.is_sez)
    from public.party_rates r
    join public.customers c on c.id = r.customer_id
   where r.stud_item_id = p_item
   order by c.party_code, r.rate_date desc, r.unit
   limit least(greatest(p_take, 0), 101) offset greatest(p_skip, 0)
$$;


-- =============================================================================
-- 3. Who may do what
-- =============================================================================
alter table public.party_rates enable row level security;
create policy party_rates_select on public.party_rates for select to authenticated
  using ((select private.is_staff()));
create policy party_rates_insert on public.party_rates for insert to authenticated
  with check ((select private.is_staff()));
-- Staff correct a rate by deleting it: the edit log keeps the old row and who deleted it.
create policy party_rates_delete on public.party_rates for delete to authenticated
  using ((select private.is_staff()));

revoke all on table public.party_rates from public, anon, authenticated, service_role;
grant select, insert, delete on table public.party_rates to authenticated;
-- The weekly backup reads it with the cron key.
grant select on table public.party_rates to service_role;

revoke all on function public.party_rates_on(uuid, date, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.party_rates_on(uuid, date, uuid[]) to authenticated;
revoke all on function public.party_rates_listed(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.party_rates_listed(uuid, integer, integer) to authenticated;

notify pgrst, 'reload schema';
