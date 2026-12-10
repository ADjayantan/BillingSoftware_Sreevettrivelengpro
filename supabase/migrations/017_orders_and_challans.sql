-- =============================================================================
-- StudFlow AI · 017_orders_and_challans.sql
-- -----------------------------------------------------------------------------
-- Durga's chain (specs/durga-order-plan.md, 10 Dec 2026: "everything as in Durga"): Customer Order,
-- Delivery Challan before the bill, and a Sales Invoice whose lines may come from either.
--   1 the ORD series                      6 saving and deleting an order
--   2 orders and their lines              7 saving and cancelling a challan
--   3 a challan that has no bill yet      8 what the screens read
--   4 a bill's lines: Order Mode, Ref No, where they come from, the discount
--   5 what is pending                     9 sync_invoice, Home, who may do what
-- What is pending is never stored: ordered (or sent) less what live challans and bills took of it.
-- A DIRECT bill takes no DC number, as in Durga: its deliveries row stays as its dispatch record.
-- The DC series counts challans made on their own, and job-work bills that give material back.
-- =============================================================================


-- =============================================================================
-- 1. The ORD series: from 1 in each year by itself, as payments
-- =============================================================================
alter table private.document_sequences drop constraint document_sequences_series_check;
alter table private.document_sequences
  add constraint document_sequences_series_check check (series in ('INV', 'DC', 'REC', 'ORD'));

create function private.next_order_seq(p_fiscal_year text)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_next integer;
begin
  insert into private.document_sequences as s (series, fiscal_year, last_value)
  values ('ORD', p_fiscal_year, 1)
  on conflict (series, fiscal_year)
  do update set last_value = s.last_value + 1,
                updated_at = now()
  returning s.last_value into v_next;
  return v_next;
end;
$$;


-- =============================================================================
-- 2. Orders
-- =============================================================================
create table public.customer_orders (
  id               uuid primary key default gen_random_uuid(),
  order_no         text not null unique,
  fiscal_year      text not null,
  order_seq        integer not null check (order_seq > 0),
  -- Minted by the screen: the same again answers the same number.
  client_order_id  uuid not null unique,
  sync_fingerprint text not null check (sync_fingerprint ~ '^[0-9a-f]{64}$'),
  order_date       date not null,
  customer_id      uuid not null references public.customers (id),
  gross_total      numeric(14,2) not null check (gross_total >= 0 and gross_total < 'Infinity'),
  discount_percent numeric(5,2)  not null check (discount_percent >= 0 and discount_percent < 100),
  discount_amount  numeric(14,2) not null check (discount_amount >= 0 and discount_amount < 'Infinity'),
  -- Typed by a person, as every GST % in StudFlow: no default.
  cgst_percent     numeric(6,3)  not null check (cgst_percent between 0 and 100),
  sgst_percent     numeric(6,3)  not null check (sgst_percent between 0 and 100),
  igst_percent     numeric(6,3)  not null check (igst_percent between 0 and 100),
  cgst             numeric(14,2) not null check (cgst >= 0 and cgst < 'Infinity'),
  sgst             numeric(14,2) not null check (sgst >= 0 and sgst < 'Infinity'),
  igst             numeric(14,2) not null check (igst >= 0 and igst < 'Infinity'),
  other_charges    numeric(14,2) not null check (other_charges >= 0 and other_charges < 'Infinity'),
  round_off        numeric(4,2)  not null check (round_off > -1 and round_off < 1),
  net_amount       numeric(14,2) not null check (net_amount >= 0 and net_amount < 'Infinity'),
  created_by       uuid,   -- no FK: the audit trail must outlive a deleted login
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint customer_orders_fy_seq_key      unique (fiscal_year, order_seq),
  constraint customer_orders_fy_matches_date check (fiscal_year = private.fiscal_year_of(order_date)),
  constraint customer_orders_no_matches_seq  check (order_no = private.format_document_no('ORD', fiscal_year, order_seq)),
  constraint customer_orders_discount        check (abs(discount_amount - gross_total * discount_percent / 100) <= 0.005),
  constraint customer_orders_tax             check (
    abs(cgst - (gross_total - discount_amount) * cgst_percent / 100) <= 0.005
    and abs(sgst - (gross_total - discount_amount) * sgst_percent / 100) <= 0.005
    and abs(igst - (gross_total - discount_amount) * igst_percent / 100) <= 0.005),
  constraint customer_orders_total_identity  check (net_amount = gross_total - discount_amount + cgst + sgst + igst + other_charges + round_off),
  constraint customer_orders_net_lands       check (net_amount = trunc(net_amount))
);
create index customer_orders_customer_idx on public.customer_orders (customer_id, order_date);
comment on table public.customer_orders is
  'Durga''s Customer Order: what a party asked for. Not a GST document: an order nothing went out on may be deleted.';

create table public.customer_order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.customer_orders (id),
  line_no      smallint not null check (line_no between 1 and 500),
  stud_item_id uuid not null references public.stud_items (id),
  description  text not null check (char_length(btrim(description)) between 1 and 300),
  hsn_sac      text not null check (hsn_sac ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$'),
  billing_unit public.billing_unit not null,
  -- In its own unit: whole pieces, or kg.
  quantity     numeric(14,6) not null check (quantity > 0 and quantity < 'Infinity'),
  unit_rate    numeric(14,6) not null check (unit_rate >= 0 and unit_rate < 'Infinity'),
  line_total   numeric(14,2) not null check (line_total >= 0 and line_total < 'Infinity'),
  ref_no       text not null check (char_length(btrim(ref_no)) between 1 and 40),
  ref_date     date not null check (ref_date between date '2000-01-01' and date '2100-12-31'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  -- Deferred: an edit may put the lines in another order.
  constraint customer_order_items_line_key unique (order_id, line_no) deferrable initially deferred,
  constraint customer_order_items_pieces   check (billing_unit <> 'pcs' or quantity = trunc(quantity)),
  constraint customer_order_items_amount   check (abs(line_total - unit_rate * quantity) <= 0.005)
);
create index customer_order_items_stud_item_idx on public.customer_order_items (stud_item_id);


-- =============================================================================
-- 3. A challan that has no bill yet
-- =============================================================================
alter table public.deliveries
  alter column invoice_id  drop not null,
  alter column dc_no       drop not null,
  alter column fiscal_year drop not null,
  alter column dc_seq      drop not null,
  add column customer_id         uuid references public.customers (id),
  add column customer_snapshot   jsonb check (jsonb_typeof(customer_snapshot) = 'object'),
  add column supplier_snapshot   jsonb check (jsonb_typeof(supplier_snapshot) = 'object'),
  add column client_challan_id   uuid unique,
  add column sync_fingerprint    text check (sync_fingerprint ~ '^[0-9a-f]{64}$'),
  add column cancelled_at        timestamptz,
  add column cancellation_reason text check (char_length(btrim(cancellation_reason)) between 3 and 300),
  add column created_by          uuid,
  add constraint deliveries_numbered check (num_nulls(dc_no, fiscal_year, dc_seq) in (0, 3)),
  -- A row of a bill has the bill's party; a challan of its own has a number and its own party.
  add constraint deliveries_own_challan check (
    case when invoice_id is null
         then dc_no is not null
              and num_nulls(customer_id, customer_snapshot, supplier_snapshot, client_challan_id, sync_fingerprint) = 0
         else num_nonnulls(customer_id, customer_snapshot, supplier_snapshot, client_challan_id, sync_fingerprint, cancelled_at) = 0 end),
  add constraint deliveries_cancellation_pair check ((cancelled_at is null) = (cancellation_reason is null));
create index deliveries_customer_idx on public.deliveries (customer_id) where customer_id is not null;
comment on column public.deliveries.dc_no is
  'Only a real challan has a number: one made on its own, or of a job-work bill that gives material back.';

create trigger deliveries_stamp_creator before insert or update on public.deliveries for each row execute function private.stamp_creator();

create table public.delivery_items (
  id            uuid primary key default gen_random_uuid(),
  delivery_id   uuid not null references public.deliveries (id),
  line_no       smallint not null check (line_no between 1 and 500),
  stud_item_id  uuid not null references public.stud_items (id),
  description   text not null check (char_length(btrim(description)) between 1 and 300),
  hsn_sac       text not null check (hsn_sac ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$'),
  billing_unit  public.billing_unit not null,
  quantity      numeric(14,6) not null check (quantity > 0 and quantity < 'Infinity'),
  unit_rate     numeric(14,6) not null check (unit_rate >= 0 and unit_rate < 'Infinity'),
  line_total    numeric(14,2) not null check (line_total >= 0 and line_total < 'Infinity'),
  ref_no        text not null check (char_length(btrim(ref_no)) between 1 and 40),
  ref_date      date not null check (ref_date between date '2000-01-01' and date '2100-12-31'),
  order_mode    text not null check (order_mode in ('DIRECT', 'ORDER')),
  order_item_id uuid references public.customer_order_items (id),
  -- The order as it stands on this line: its number and date never change.
  order_no      text,
  order_date    date,
  source_qty    numeric(14,6) check (source_qty > 0 and source_qty < 'Infinity'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint delivery_items_line_key unique (delivery_id, line_no) deferrable initially deferred,
  constraint delivery_items_pieces   check (billing_unit <> 'pcs' or quantity = trunc(quantity)),
  constraint delivery_items_amount   check (abs(line_total - unit_rate * quantity) <= 0.005),
  constraint delivery_items_source   check ((order_mode = 'ORDER') = (order_item_id is not null))
);
create index delivery_items_stud_item_idx  on public.delivery_items (stud_item_id);
create index delivery_items_order_item_idx on public.delivery_items (order_item_id) where order_item_id is not null;

create trigger customer_orders_stamp         before insert or update on public.customer_orders      for each row execute function private.stamp_row();
create trigger customer_orders_stamp_creator before insert or update on public.customer_orders      for each row execute function private.stamp_creator();
create trigger customer_orders_log           after update or delete  on public.customer_orders      for each row execute function private.log_change();
create trigger customer_order_items_stamp    before insert or update on public.customer_order_items for each row execute function private.stamp_row();
create trigger customer_order_items_log      after update or delete  on public.customer_order_items for each row execute function private.log_change();
create trigger delivery_items_stamp          before insert or update on public.delivery_items       for each row execute function private.stamp_row();
create trigger delivery_items_log            after update or delete  on public.delivery_items       for each row execute function private.log_change();

-- The guard of 001, for a challan of its own too: who it went to and its number are fixed, and
-- it is cancelled only by cancel_challan, which first looks whether a bill has its lines.
create or replace function private.deliveries_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.cancelled_at is not null and to_jsonb(new) - 'updated_at' is distinct from to_jsonb(old) - 'updated_at' then
      raise exception 'Delivery challan % is cancelled; that cannot be changed', old.dc_no using errcode = '23514';
    end if;
    if (new.invoice_id, new.dc_no, new.fiscal_year, new.dc_seq, new.dc_date, new.customer_id, new.customer_snapshot,
        new.supplier_snapshot, new.client_challan_id, new.sync_fingerprint)
       is distinct from
       (old.invoice_id, old.dc_no, old.fiscal_year, old.dc_seq, old.dc_date, old.customer_id, old.customer_snapshot,
        old.supplier_snapshot, old.client_challan_id, old.sync_fingerprint) then
      raise exception 'Delivery challan %: invoice link, number and date are immutable', coalesce(old.dc_no, 'of a bill')
        using errcode = '23514';
    end if;
    if (new.cancelled_at, new.cancellation_reason) is distinct from (old.cancelled_at, old.cancellation_reason)
       and current_user in ('anon', 'authenticated', 'service_role') then
      raise exception 'Delivery challan %: delete it on the Delivery Challan page', old.dc_no using errcode = '23514';
    end if;
  end if;

  -- Brief rule: freight the buyer pays the transporter for is shown on the DC only.
  if new.freight_paid_by = 'buyer_to_pay'
     and exists (select 1 from public.invoices as i
                  where i.id = new.invoice_id and i.delivery_charge <> 0) then
    raise exception 'Freight paid by the buyer must not also be billed (invoice delivery_charge must be 0)'
      using errcode = '23514';
  end if;

  if new.status >= 'dispatched' and new.dispatched_at is null then
    new.dispatched_at := now();
  end if;
  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;
  return new;
end;
$$;


-- =============================================================================
-- 4. The bill
-- =============================================================================
alter table public.invoices
  add column discount_percent numeric(5,2)  not null default 0 check (discount_percent >= 0 and discount_percent < 100),
  add column discount_amount  numeric(14,2) not null default 0 check (discount_amount >= 0 and discount_amount < 'Infinity'),
  add column transport        text check (char_length(btrim(transport)) between 1 and 80),
  -- The clock of the PC that made the bill: no time zone.
  add column prepared_time    timestamp(0) check (prepared_time between timestamp '2000-01-01' and timestamp '2100-12-31'),
  add column dispatched_time  timestamp(0) check (dispatched_time between timestamp '2000-01-01' and timestamp '2100-12-31'),
  drop constraint invoices_total_identity,
  add constraint invoices_total_identity check (grand_total = subtotal - discount_amount + packing_charge + delivery_charge
                                                              + cgst + sgst + igst + round_off),
  -- The discount is on the goods: never more than its % of all the lines.
  add constraint invoices_discount check (discount_amount <= subtotal * discount_percent / 100 + 0.005),
  drop constraint invoices_po_no_check,
  add constraint invoices_po_no_check check (char_length(btrim(po_no)) between 1 and 200);

alter table public.invoice_items
  add column discount_amount  numeric(14,2) not null default 0 check (discount_amount >= 0 and discount_amount < 'Infinity'),
  add column order_mode       text not null default 'DIRECT' check (order_mode in ('DIRECT', 'DC', 'ORDER')),
  add column ref_no           text check (char_length(btrim(ref_no)) between 1 and 40),
  add column ref_date         date check (ref_date between date '2000-01-01' and date '2100-12-31'),
  add column delivery_item_id uuid references public.delivery_items (id),
  add column order_item_id    uuid references public.customer_order_items (id),
  -- The challan and the order as they stand on this line: their numbers and dates never change.
  add column dc_no            text,
  add column dc_date          date,
  add column order_no         text,
  add column order_date       date,
  add column source_qty       numeric(14,6) check (source_qty > 0 and source_qty < 'Infinity'),
  add constraint invoice_items_discount check (discount_amount <= line_total),
  add constraint invoice_items_source check (
    case order_mode when 'DC'    then delivery_item_id is not null and order_item_id is null
                    when 'ORDER' then order_item_id is not null and delivery_item_id is null
                    else num_nonnulls(delivery_item_id, order_item_id) = 0 end);
create index invoice_items_delivery_item_idx on public.invoice_items (delivery_item_id) where delivery_item_id is not null;
create index invoice_items_order_item_idx    on public.invoice_items (order_item_id) where order_item_id is not null;
comment on column public.invoice_items.line_total is 'Quantity x rate, before the discount. Taxable value = line_total - discount_amount.';


-- =============================================================================
-- 5. What is pending
-- =============================================================================
-- Of an order's line: less what live challans and live bills took of it. p_challan and p_invoice are the
-- ones being edited: their own quantities do not count against themselves.
create function private.order_line_pending(p_line uuid, p_quantity numeric, p_challan uuid, p_invoice uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select p_quantity
       - coalesce((select sum(t.quantity)
                     from public.delivery_items as t
                     join public.deliveries as d on d.id = t.delivery_id
                    where t.order_item_id = p_line and d.cancelled_at is null and d.id is distinct from p_challan), 0)
       - coalesce((select sum(case t.billing_unit when 'pcs' then t.qty_pieces else t.total_weight_kg end)
                     from public.invoice_items as t
                     join public.invoices as i on i.id = t.invoice_id
                    where t.order_item_id = p_line and i.cancelled_at is null and i.id is distinct from p_invoice), 0)
$$;

-- Of a challan's line: less what live bills took of it.
create function private.challan_line_pending(p_line uuid, p_quantity numeric, p_invoice uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select p_quantity
       - coalesce((select sum(case t.billing_unit when 'pcs' then t.qty_pieces else t.total_weight_kg end)
                     from public.invoice_items as t
                     join public.invoices as i on i.id = t.invoice_id
                    where t.delivery_item_id = p_line and i.cancelled_at is null and i.id is distinct from p_invoice), 0)
$$;

-- Locks what the lines take of (orders before challans, each by id) and refuses what is not there to take.
-- p_lines: order_mode, source_id, stud_item_id, billing_unit, quantity.
create function private.check_sources(p_caller text, p_lines jsonb, p_customer uuid, p_challan uuid, p_invoice uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_line record;
begin
  perform 1 from public.customer_order_items as t
    where t.id in (select x.source_id from jsonb_to_recordset(p_lines) as x(order_mode text, source_id uuid) where x.order_mode = 'ORDER')
    order by t.id for update;
  perform 1 from public.delivery_items as t
    where t.id in (select x.source_id from jsonb_to_recordset(p_lines) as x(order_mode text, source_id uuid) where x.order_mode = 'DC')
    order by t.id for update;

  for v_line in
    select x.order_mode, x.stud_item_id, x.billing_unit, x.taken,
           s.customer_id, s.stud_item_id as of_item, s.billing_unit as of_unit, s.pending
      from (select l.order_mode, l.source_id, l.stud_item_id, l.billing_unit, sum(l.quantity) as taken
              from jsonb_to_recordset(p_lines)
                     as l(order_mode text, source_id uuid, stud_item_id uuid, billing_unit public.billing_unit, quantity numeric)
             where l.order_mode <> 'DIRECT'
             group by 1, 2, 3, 4) as x
      left join lateral (
        select o.customer_id, t.stud_item_id, t.billing_unit, private.order_line_pending(t.id, t.quantity, p_challan, p_invoice) as pending
          from public.customer_order_items as t
          join public.customer_orders as o on o.id = t.order_id
         where x.order_mode = 'ORDER' and t.id = x.source_id
        union all
        select d.customer_id, t.stud_item_id, t.billing_unit, private.challan_line_pending(t.id, t.quantity, p_invoice)
          from public.delivery_items as t
          join public.deliveries as d on d.id = t.delivery_id
         where x.order_mode = 'DC' and t.id = x.source_id and d.cancelled_at is null
      ) as s on true
  loop
    if v_line.customer_id is distinct from p_customer then
      raise exception '%: %', p_caller,
        case v_line.order_mode when 'ORDER' then 'No Order for this Entry' else 'No Pending Details For this Party' end
        using errcode = '23514';
    end if;
    if (v_line.stud_item_id, v_line.billing_unit) is distinct from (v_line.of_item, v_line.of_unit) then
      raise exception '%: Check Item Code for this Order', p_caller using errcode = '23514';
    end if;
    if v_line.taken is null or v_line.taken > v_line.pending then
      raise exception '%: Quantity is Higher than Pending Quantity', p_caller using errcode = '23514';
    end if;
  end loop;
end;
$$;

-- The lines of an order or a challan as they were sent, numbered by their place. The database never rounds.
create function private.numbered_lines(p_caller text, p_lines jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 500 then
    raise exception '%: 1 to 500 lines are needed', p_caller using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) as x(quantity numeric, unit_rate numeric, line_total numeric)
              where x.quantity <> round(x.quantity, 6) or x.unit_rate <> round(x.unit_rate, 6) or x.line_total <> round(x.line_total, 2)) then
    raise exception '%: a line has more decimal places than its column allows', p_caller using errcode = '22023';
  end if;
  if (select count(x.id) <> count(distinct x.id) from jsonb_to_recordset(p_lines) as x(id uuid)) then
    raise exception '%: a line is there twice', p_caller using errcode = '22023';
  end if;
  return (select jsonb_agg(l.line || jsonb_build_object('line_no', l.place) order by l.place)
            from jsonb_array_elements(p_lines) with ordinality as l(line, place));
end;
$$;

create function private.day_of(p_caller text, p_payload jsonb, p_key text)
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(p_payload ->> p_key, '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception '%: % must be YYYY-MM-DD', p_caller, p_key using errcode = '22023';
  end if;
  if (p_payload ->> p_key)::date > private.today_ist() then
    raise exception '%: % % is after today (% IST)', p_caller, p_key, p_payload ->> p_key, private.today_ist() using errcode = '22023';
  end if;
  return (p_payload ->> p_key)::date;
end;
$$;


-- =============================================================================
-- 6. Saving and deleting an order
-- =============================================================================
-- New: client_order_id, order_date, customer_id. Edit: order_id; number, date and party stay.
create function public.save_customer_order(p_payload jsonb)
returns table (order_id uuid, order_no text, replayed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_lines       jsonb;
  v_order       public.customer_orders%rowtype;
  v_client      uuid;
  v_fingerprint text;
  v_date        date;
  v_year        text;
  v_field       text;
begin
  if not private.is_staff() then
    raise exception 'save_customer_order: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'save_customer_order: payload must be a JSON object' using errcode = '22023';
  end if;
  v_lines := private.numbered_lines('save_customer_order', p_payload -> 'lines');
  foreach v_field in array array['gross_total', 'discount_percent', 'discount_amount', 'cgst', 'sgst', 'igst', 'other_charges', 'round_off', 'net_amount'] loop
    if (p_payload ->> v_field)::numeric <> round((p_payload ->> v_field)::numeric, 2) then
      raise exception 'save_customer_order: % has more than 2 decimal places', v_field using errcode = '22023';
    end if;
  end loop;
  if (select sum(x.line_total) from jsonb_to_recordset(v_lines) as x(line_total numeric)) is distinct from (p_payload ->> 'gross_total')::numeric then
    raise exception 'save_customer_order: the total does not equal the sum of the lines' using errcode = '23514';
  end if;

  if p_payload ->> 'order_id' is not null then
    select o.* into v_order from public.customer_orders as o where o.id = (p_payload ->> 'order_id')::uuid for update;
    if not found then
      raise exception 'save_customer_order: This order is not in the books any more' using errcode = '23503';
    end if;
    perform 1 from public.customer_order_items as t where t.order_id = v_order.id order by t.id for update;
    if exists (select 1 from jsonb_to_recordset(v_lines) as x(id uuid)
                where x.id is not null
                  and not exists (select 1 from public.customer_order_items as t where t.id = x.id and t.order_id = v_order.id)) then
      raise exception 'save_customer_order: A line of this order is gone: find the order again' using errcode = '23503';
    end if;
    -- A line that something went out on stays: the same product, the same unit, at least what went out.
    if exists (
      select 1
        from public.customer_order_items as t
        left join jsonb_to_recordset(v_lines) as x(id uuid, stud_item_id uuid, billing_unit public.billing_unit) on x.id = t.id
       where t.order_id = v_order.id
         and (x.id is null or (x.stud_item_id, x.billing_unit) is distinct from (t.stud_item_id, t.billing_unit))
         and (exists (select 1 from public.delivery_items as d where d.order_item_id = t.id)
              or exists (select 1 from public.invoice_items as i where i.order_item_id = t.id))
    ) then
      raise exception 'save_customer_order: A line that is on a challan or a bill stays on its order' using errcode = '23514';
    end if;
    if exists (select 1 from jsonb_to_recordset(v_lines) as x(id uuid, quantity numeric)
                where x.id is not null and private.order_line_pending(x.id, x.quantity, null, null) < 0) then
      raise exception 'save_customer_order: This order has more on challans and bills already' using errcode = '23514';
    end if;

    update public.customer_orders as o
       set gross_total = (p_payload ->> 'gross_total')::numeric, discount_percent = (p_payload ->> 'discount_percent')::numeric,
           discount_amount = (p_payload ->> 'discount_amount')::numeric, cgst_percent = (p_payload ->> 'cgst_percent')::numeric,
           sgst_percent = (p_payload ->> 'sgst_percent')::numeric, igst_percent = (p_payload ->> 'igst_percent')::numeric,
           cgst = (p_payload ->> 'cgst')::numeric, sgst = (p_payload ->> 'sgst')::numeric, igst = (p_payload ->> 'igst')::numeric,
           other_charges = (p_payload ->> 'other_charges')::numeric, round_off = (p_payload ->> 'round_off')::numeric,
           net_amount = (p_payload ->> 'net_amount')::numeric
     where o.id = v_order.id;
    delete from public.customer_order_items as t
     where t.order_id = v_order.id
       and not exists (select 1 from jsonb_to_recordset(v_lines) as x(id uuid) where x.id = t.id);
    update public.customer_order_items as t
       set line_no = x.line_no, stud_item_id = x.stud_item_id, description = x.description, hsn_sac = x.hsn_sac,
           billing_unit = x.billing_unit, quantity = x.quantity, unit_rate = x.unit_rate, line_total = x.line_total,
           ref_no = btrim(x.ref_no), ref_date = x.ref_date
      from jsonb_to_recordset(v_lines) as x(id uuid, line_no smallint, stud_item_id uuid, description text, hsn_sac text,
                                            billing_unit public.billing_unit, quantity numeric, unit_rate numeric,
                                            line_total numeric, ref_no text, ref_date date)
     where t.id = x.id;
  else
    v_client := (p_payload ->> 'client_order_id')::uuid;
    if v_client is null then
      raise exception 'save_customer_order: client_order_id is missing' using errcode = '22023';
    end if;
    v_fingerprint := encode(sha256(convert_to(p_payload::text, 'UTF8')), 'hex');
    perform pg_advisory_xact_lock(hashtextextended('studflow.save_customer_order:' || v_client::text, 0));
    select o.* into v_order from public.customer_orders as o where o.client_order_id = v_client;
    if found then
      if v_order.sync_fingerprint <> v_fingerprint then
        raise exception 'save_customer_order: This order was already saved as %', v_order.order_no using errcode = '23505';
      end if;
      return query select v_order.id, v_order.order_no, true;
      return;
    end if;

    v_date := private.day_of('save_customer_order', p_payload, 'order_date');
    if v_date < private.today_ist() - 366 then
      raise exception 'save_customer_order: order_date % is more than a year old', v_date using errcode = '22023';
    end if;
    if not exists (select 1 from public.customers as c where c.id = (p_payload ->> 'customer_id')::uuid) then
      raise exception 'save_customer_order: the party is not in the books' using errcode = '23503';
    end if;
    v_year := private.fiscal_year_of(v_date);
    v_order.order_seq := private.next_order_seq(v_year);
    insert into public.customer_orders as o (
      order_no, fiscal_year, order_seq, client_order_id, sync_fingerprint, order_date, customer_id,
      gross_total, discount_percent, discount_amount, cgst_percent, sgst_percent, igst_percent, cgst, sgst, igst,
      other_charges, round_off, net_amount
    ) values (
      private.format_document_no('ORD', v_year, v_order.order_seq), v_year, v_order.order_seq, v_client, v_fingerprint, v_date,
      (p_payload ->> 'customer_id')::uuid,
      (p_payload ->> 'gross_total')::numeric, (p_payload ->> 'discount_percent')::numeric, (p_payload ->> 'discount_amount')::numeric,
      (p_payload ->> 'cgst_percent')::numeric, (p_payload ->> 'sgst_percent')::numeric, (p_payload ->> 'igst_percent')::numeric,
      (p_payload ->> 'cgst')::numeric, (p_payload ->> 'sgst')::numeric, (p_payload ->> 'igst')::numeric,
      (p_payload ->> 'other_charges')::numeric, (p_payload ->> 'round_off')::numeric, (p_payload ->> 'net_amount')::numeric
    )
    returning o.* into v_order;
  end if;

  insert into public.customer_order_items (
    order_id, line_no, stud_item_id, description, hsn_sac, billing_unit, quantity, unit_rate, line_total, ref_no, ref_date
  )
  select v_order.id, x.line_no, x.stud_item_id, x.description, x.hsn_sac, x.billing_unit, x.quantity, x.unit_rate, x.line_total,
         btrim(x.ref_no), x.ref_date
    from jsonb_to_recordset(v_lines) as x(id uuid, line_no smallint, stud_item_id uuid, description text, hsn_sac text,
                                          billing_unit public.billing_unit, quantity numeric, unit_rate numeric,
                                          line_total numeric, ref_no text, ref_date date)
   where x.id is null or p_payload ->> 'order_id' is null;

  return query select v_order.id, v_order.order_no, false;
end;
$$;

create function public.delete_customer_order(p_order_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.customer_orders%rowtype;
begin
  if not private.is_staff() then
    raise exception 'delete_customer_order: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  select o.* into v_order from public.customer_orders as o where o.id = p_order_id for update;
  if not found then
    raise exception 'delete_customer_order: This order is not in the books any more' using errcode = '23503';
  end if;
  perform 1 from public.customer_order_items as t where t.order_id = v_order.id order by t.id for update;
  if exists (select 1 from public.customer_order_items as t
              where t.order_id = v_order.id
                and (exists (select 1 from public.delivery_items as d where d.order_item_id = t.id)
                     or exists (select 1 from public.invoice_items as i where i.order_item_id = t.id))) then
    raise exception 'delete_customer_order: This order is on a challan or a bill' using errcode = '23503';
  end if;
  delete from public.customer_order_items as t where t.order_id = v_order.id;
  delete from public.customer_orders as o where o.id = v_order.id;
  return v_order.order_no;
end;
$$;


-- =============================================================================
-- 7. Saving and cancelling a challan
-- =============================================================================
-- New: client_challan_id, dc_date, customer_id. Edit: delivery_id; number, date and party stay.
create function public.save_challan(p_payload jsonb)
returns table (delivery_id uuid, dc_no text, replayed boolean)
language plpgsql
volatile
security definer
set search_path = ''
set default_transaction_isolation = 'read committed'
as $$
#variable_conflict use_column
declare
  v_lines       jsonb;
  v_delivery    public.deliveries%rowtype;
  v_customer    public.customers%rowtype;
  v_supplier    jsonb;
  v_client      uuid;
  v_fingerprint text;
  v_date        date;
  v_year        text;
  v_edit        boolean;
begin
  if not private.is_staff() then
    raise exception 'save_challan: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'save_challan: payload must be a JSON object' using errcode = '22023';
  end if;
  v_edit := p_payload ->> 'delivery_id' is not null;
  v_lines := private.numbered_lines('save_challan', p_payload -> 'lines');
  if exists (select 1 from jsonb_to_recordset(v_lines) as x(order_mode text, order_item_id uuid)
              where coalesce(x.order_mode, 'DIRECT') not in ('DIRECT', 'ORDER')
                 or (coalesce(x.order_mode, 'DIRECT') = 'ORDER') is distinct from (x.order_item_id is not null)) then
    raise exception 'save_challan: the Order Mode of a line and where it comes from do not agree' using errcode = '22023';
  end if;

  if v_edit then
    select d.* into v_delivery from public.deliveries as d where d.id = (p_payload ->> 'delivery_id')::uuid for update;
    if not found then
      raise exception 'save_challan: This challan is not in the books' using errcode = '23503';
    end if;
    if v_delivery.invoice_id is not null then
      raise exception 'save_challan: This challan belongs to a bill: change the bill' using errcode = '23514';
    end if;
    if v_delivery.cancelled_at is not null then
      raise exception 'Delivery challan % is cancelled; that cannot be changed', v_delivery.dc_no using errcode = '23514';
    end if;
    v_customer.id := v_delivery.customer_id;
  else
    v_client := (p_payload ->> 'client_challan_id')::uuid;
    if v_client is null then
      raise exception 'save_challan: client_challan_id is missing' using errcode = '22023';
    end if;
    v_fingerprint := encode(sha256(convert_to(p_payload::text, 'UTF8')), 'hex');
    perform pg_advisory_xact_lock(hashtextextended('studflow.save_challan:' || v_client::text, 0));
    select d.* into v_delivery from public.deliveries as d where d.client_challan_id = v_client;
    if found then
      if v_delivery.sync_fingerprint <> v_fingerprint then
        raise exception 'save_challan: This challan was already saved as %', v_delivery.dc_no using errcode = '23505';
      end if;
      return query select v_delivery.id, v_delivery.dc_no, true;
      return;
    end if;

    v_date := private.day_of('save_challan', p_payload, 'dc_date');
    if v_date < private.today_ist() - 31 then
      raise exception 'save_challan: dc_date % is more than 31 days old', v_date using errcode = '22023';
    end if;
    select c.* into v_customer from public.customers as c where c.id = (p_payload ->> 'customer_id')::uuid;
    if not found then
      raise exception 'save_challan: the party is not in the books' using errcode = '23503';
    end if;
    select to_jsonb(p) - array['id', 'singleton', 'created_at', 'updated_at'] into v_supplier from public.company_profile as p;
    if v_supplier is null then
      raise exception 'save_challan: fill in the company profile first (GST Rule 55)' using errcode = '55000';
    end if;
  end if;

  perform private.check_sources('save_challan',
    (select jsonb_agg(jsonb_build_object('order_mode', coalesce(x.order_mode, 'DIRECT'), 'source_id', x.order_item_id,
                                         'stud_item_id', x.stud_item_id, 'billing_unit', x.billing_unit, 'quantity', x.quantity))
       from jsonb_to_recordset(v_lines) as x(order_mode text, order_item_id uuid, stud_item_id uuid,
                                             billing_unit public.billing_unit, quantity numeric)),
    v_customer.id, v_delivery.id, null);

  if v_edit then
    perform 1 from public.delivery_items as t where t.delivery_id = v_delivery.id order by t.id for update;
    if exists (select 1 from jsonb_to_recordset(v_lines) as x(id uuid)
                where x.id is not null
                  and not exists (select 1 from public.delivery_items as t where t.id = x.id and t.delivery_id = v_delivery.id)) then
      raise exception 'save_challan: A line of this challan is gone: find the challan again' using errcode = '23503';
    end if;
    if exists (
      select 1
        from public.delivery_items as t
        left join jsonb_to_recordset(v_lines) as x(id uuid, stud_item_id uuid, billing_unit public.billing_unit) on x.id = t.id
       where t.delivery_id = v_delivery.id
         and (x.id is null or (x.stud_item_id, x.billing_unit) is distinct from (t.stud_item_id, t.billing_unit))
         and exists (select 1 from public.invoice_items as i where i.delivery_item_id = t.id)
    ) then
      raise exception 'save_challan: A line that is on a bill stays on its challan' using errcode = '23514';
    end if;
    if exists (select 1 from jsonb_to_recordset(v_lines) as x(id uuid, quantity numeric)
                where x.id is not null and private.challan_line_pending(x.id, x.quantity, null) < 0) then
      raise exception 'save_challan: A bill has more of this challan already' using errcode = '23514';
    end if;
    delete from public.delivery_items as t
     where t.delivery_id = v_delivery.id
       and not exists (select 1 from jsonb_to_recordset(v_lines) as x(id uuid) where x.id = t.id);
    update public.delivery_items as t
       set line_no = x.line_no, stud_item_id = x.stud_item_id, description = x.description, hsn_sac = x.hsn_sac,
           billing_unit = x.billing_unit, quantity = x.quantity, unit_rate = x.unit_rate, line_total = x.line_total,
           ref_no = btrim(x.ref_no), ref_date = x.ref_date, order_mode = coalesce(x.order_mode, 'DIRECT'),
           order_item_id = x.order_item_id, order_no = o.order_no, order_date = o.order_date, source_qty = s.quantity
      from jsonb_to_recordset(v_lines) as x(id uuid, line_no smallint, stud_item_id uuid, description text, hsn_sac text,
                                            billing_unit public.billing_unit, quantity numeric, unit_rate numeric, line_total numeric,
                                            ref_no text, ref_date date, order_mode text, order_item_id uuid)
      left join public.customer_order_items as s on s.id = x.order_item_id
      left join public.customer_orders as o on o.id = s.order_id
     where t.id = x.id;
    perform private.mark_books(null, array[v_delivery.dc_date]);
  else
    v_year := private.fiscal_year_of(v_date);
    v_delivery.dc_seq := private.next_document_seq('DC', v_year);
    insert into public.deliveries as d (
      dc_no, fiscal_year, dc_seq, dc_date, customer_id, customer_snapshot, supplier_snapshot, client_challan_id,
      sync_fingerprint, delivery_address
    ) values (
      private.format_document_no('DC', v_year, v_delivery.dc_seq), v_year, v_delivery.dc_seq, v_date, v_customer.id,
      jsonb_build_object('name', v_customer.name, 'gstin', v_customer.gstin, 'address', v_customer.address,
                         'state_code', v_customer.state_code, 'phone', v_customer.phone, 'is_sez', v_customer.is_sez),
      v_supplier, v_client, v_fingerprint, v_customer.address
    )
    returning d.* into v_delivery;
  end if;

  insert into public.delivery_items (
    delivery_id, line_no, stud_item_id, description, hsn_sac, billing_unit, quantity, unit_rate, line_total, ref_no, ref_date,
    order_mode, order_item_id, order_no, order_date, source_qty
  )
  select v_delivery.id, x.line_no, x.stud_item_id, x.description, x.hsn_sac, x.billing_unit, x.quantity, x.unit_rate, x.line_total,
         btrim(x.ref_no), x.ref_date, coalesce(x.order_mode, 'DIRECT'), x.order_item_id, o.order_no, o.order_date, s.quantity
    from jsonb_to_recordset(v_lines) as x(id uuid, line_no smallint, stud_item_id uuid, description text, hsn_sac text,
                                          billing_unit public.billing_unit, quantity numeric, unit_rate numeric, line_total numeric,
                                          ref_no text, ref_date date, order_mode text, order_item_id uuid)
    left join public.customer_order_items as s on s.id = x.order_item_id
    left join public.customer_orders as o on o.id = s.order_id
   where x.id is null or not v_edit;

  return query select v_delivery.id, v_delivery.dc_no, false;
end;
$$;

create function public.cancel_challan(p_delivery_id uuid, p_reason text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_delivery public.deliveries%rowtype;
  v_bill     text;
begin
  if not private.is_staff() then
    raise exception 'cancel_challan: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  select d.* into v_delivery from public.deliveries as d where d.id = p_delivery_id for update;
  if not found then
    raise exception 'cancel_challan: This challan is not in the books' using errcode = '23503';
  end if;
  if v_delivery.invoice_id is not null then
    raise exception 'cancel_challan: This challan belongs to a bill: cancel the bill' using errcode = '23514';
  end if;
  if v_delivery.cancelled_at is not null then
    raise exception 'Delivery challan % is cancelled; that cannot be changed', v_delivery.dc_no using errcode = '23514';
  end if;
  perform 1 from public.delivery_items as t where t.delivery_id = v_delivery.id order by t.id for update;
  select i.invoice_no into v_bill
    from public.delivery_items as s
    join public.invoice_items as t on t.delivery_item_id = s.id
    join public.invoices as i on i.id = t.invoice_id
   where s.delivery_id = v_delivery.id and i.cancelled_at is null
   order by i.fiscal_year, i.invoice_seq
   limit 1;
  if found then
    raise exception 'cancel_challan: % bills this challan: cancel that bill first', v_bill using errcode = '23514';
  end if;
  update public.deliveries as d
     set cancelled_at = now(), cancellation_reason = btrim(p_reason)
   where d.id = v_delivery.id;
  return v_delivery.dc_no;
end;
$$;


-- =============================================================================
-- 8. What the screens read (as the caller: RLS shows staff only)
-- =============================================================================
-- Durga's Pending Details: the party's lines not yet gone out (ORDER) or not yet billed (DC), oldest first.
-- p_except: the challan or bill being edited.
create function public.pending_lines(p_customer_id uuid, p_mode text, p_except uuid)
returns table (source_id uuid, doc_no text, doc_date text, order_no text, order_date text, stud_item_id uuid, item_code text,
               description text, hsn_sac text, gst_rate_percent text, billing_unit public.billing_unit, quantity text,
               pending text, unit_rate text, ref_no text, ref_date text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_staff() then
    raise exception 'pending_lines: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('DC', 'ORDER') then
    raise exception 'pending_lines: not a list of these books' using errcode = '22023';
  end if;
  return query
    select l.id, l.doc_no, l.doc_date::text, l.order_no, l.order_date::text, l.stud_item_id, s.sku_code, l.description, l.hsn_sac,
           s.gst_rate_percent::text, l.billing_unit, trim_scale(l.quantity)::text, trim_scale(l.pending)::text,
           trim_scale(l.unit_rate)::text, l.ref_no, l.ref_date::text
      from (
        select t.id, o.order_no as doc_no, o.order_date as doc_date, o.order_no, o.order_date, t.stud_item_id, t.description, t.hsn_sac,
               t.billing_unit, t.quantity, private.order_line_pending(t.id, t.quantity, p_except, p_except) as pending,
               t.unit_rate, t.ref_no, t.ref_date, o.fiscal_year, o.order_seq as seq, t.line_no
          from public.customer_orders as o
          join public.customer_order_items as t on t.order_id = o.id
         where p_mode = 'ORDER' and o.customer_id = p_customer_id
        union all
        select t.id, d.dc_no, d.dc_date, t.order_no, t.order_date, t.stud_item_id, t.description, t.hsn_sac,
               t.billing_unit, t.quantity, private.challan_line_pending(t.id, t.quantity, p_except),
               t.unit_rate, t.ref_no, t.ref_date, d.fiscal_year, d.dc_seq, t.line_no
          from public.deliveries as d
          join public.delivery_items as t on t.delivery_id = d.id
         where p_mode = 'DC' and d.customer_id = p_customer_id and d.cancelled_at is null
      ) as l
      join public.stud_items as s on s.id = l.stud_item_id
     where l.pending > 0
     order by l.doc_date, l.fiscal_year, l.seq, l.line_no
     limit 500;
end;
$$;

create function public.customer_orders_found(p_q text, p_skip integer, p_take integer)
returns table (id uuid, order_no text, order_date text, party_code text, customer text, gross_total text, net_amount text)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.id, o.order_no, o.order_date::text, c.party_code, c.name, o.gross_total::text, o.net_amount::text
    from public.customer_orders as o
    join public.customers as c on c.id = o.customer_id
    cross join (select '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as it) as likely
   where o.order_no ilike likely.it or c.name ilike likely.it or c.party_code ilike likely.it
   order by o.order_date desc, o.fiscal_year desc, o.order_seq desc
   limit least(greatest(p_take, 0), 101) offset greatest(p_skip, 0)
$$;

-- The real challans: the numbered ones, of their own or of a job-work bill.
create function public.challans_found(p_q text, p_skip integer, p_take integer)
returns table (id uuid, dc_no text, dc_date text, party_code text, customer text, invoice_id uuid, invoice_no text,
               status public.delivery_status, cancelled boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.dc_no, d.dc_date::text, c.party_code, coalesce(d.customer_snapshot, i.customer_snapshot) ->> 'name',
         d.invoice_id, i.invoice_no, d.status, coalesce(d.cancelled_at, i.cancelled_at) is not null
    from public.deliveries as d
    left join public.invoices as i on i.id = d.invoice_id
    join public.customers as c on c.id = coalesce(d.customer_id, i.customer_id)
    cross join (select '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as it) as likely
   where d.dc_no is not null
     and (d.dc_no ilike likely.it or i.invoice_no ilike likely.it or c.party_code ilike likely.it
          or coalesce(d.customer_snapshot, i.customer_snapshot) ->> 'name' ilike likely.it)
   order by d.dc_date desc, d.fiscal_year desc, d.dc_seq desc
   limit least(greatest(p_take, 0), 101) offset greatest(p_skip, 0)
$$;

-- How many goods a bill sends itself: its charges are lines, but no goods; what came from a challan went with it.
create function private.bill_goods(p_invoice uuid)
returns bigint
language sql
stable
set search_path = ''
as $$
  select count(*)
    from public.invoice_items as t
   where t.invoice_id = p_invoice and t.order_mode <> 'DC'
     and t.description not in ('Packing charges', 'Delivery charges', 'Delivery, recovered at cost')
$$;

-- Goods that did not arrive yet (008), of challans without a bill too.
create or replace function public.goods_to_send()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'goods_to_send: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', g.id, 'dc_no', g.dc_no, 'dc_date', g.dc_date, 'status', g.status, 'transport_mode', g.transport_mode, 'vehicle_no', g.vehicle_no,
             'driver_name', g.driver_name, 'driver_phone', g.driver_phone, 'lr_number', g.lr_number, 'delivery_address', g.delivery_address,
             'invoice_id', g.invoice_id, 'invoice_no', g.invoice_no, 'customer', g.customer, 'items', g.items)
             order by g.dc_date, g.created_at), '[]'::jsonb)
      from (
        select d.*, i.invoice_no, coalesce(d.customer_snapshot, i.customer_snapshot) ->> 'name' as customer,
               private.bill_goods(i.id) + (select count(*) from public.delivery_items as t where t.delivery_id = d.id) as items
          from public.deliveries as d
          left join public.invoices as i on i.id = d.invoice_id
         where d.status <> 'delivered' and d.cancelled_at is null and i.cancelled_at is null
           -- An edit may leave a bill nothing to send.
           and (i.id is null or private.bill_goods(i.id) > 0)
         order by d.dc_date, d.created_at
         limit 200) as g);
end;
$$;


-- =============================================================================
-- 9. The bill, saved (010 with orders, challans and the discount), Home's figures and the list of bills (008)
-- =============================================================================
create function private.write_bill_lines(p_invoice uuid, p_items jsonb)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.invoice_items (
    invoice_id, line_no, stud_item_id, description, hsn_sac, qty_pieces, total_weight_kg,
    billing_unit, unit_rate, tax_rate_percent, line_total, cgst_amount, sgst_amount, igst_amount,
    discount_amount, order_mode, ref_no, ref_date, delivery_item_id, order_item_id, dc_no, dc_date, order_no, order_date, source_qty
  )
  select p_invoice, x.line_no, x.stud_item_id, x.description, x.hsn_sac, x.qty_pieces, x.total_weight_kg,
         x.billing_unit, x.unit_rate, x.tax_rate_percent, x.line_total, x.cgst_amount, x.sgst_amount, x.igst_amount,
         coalesce(x.discount_amount, 0), coalesce(x.order_mode, 'DIRECT'), nullif(btrim(x.ref_no), ''), x.ref_date,
         sent.id, wanted.id, d.dc_no, d.dc_date, coalesce(o.order_no, sent.order_no), coalesce(o.order_date, sent.order_date),
         coalesce(sent.quantity, wanted.quantity)
    from jsonb_to_recordset(p_items) as x(
           line_no smallint, stud_item_id uuid, description text, hsn_sac text, qty_pieces integer,
           total_weight_kg numeric, billing_unit public.billing_unit, unit_rate numeric,
           tax_rate_percent numeric, line_total numeric, cgst_amount numeric, sgst_amount numeric, igst_amount numeric,
           discount_amount numeric, order_mode text, source_id uuid, ref_no text, ref_date date)
    left join public.delivery_items as sent on x.order_mode = 'DC' and sent.id = x.source_id
    left join public.deliveries as d on d.id = sent.delivery_id
    left join public.customer_order_items as wanted on x.order_mode = 'ORDER' and wanted.id = x.source_id
    left join public.customer_orders as o on o.id = wanted.order_id
$$;

create or replace function public.sync_invoice(p_payload jsonb)
returns table (invoice_id uuid, invoice_no text, dc_no text, replayed boolean)
language plpgsql
volatile
security definer
set search_path = ''
set default_transaction_isolation = 'read committed'
as $$
#variable_conflict use_column
declare
  v_edit_id        uuid;
  v_client_temp_id text;
  v_fingerprint    text;
  v_existing       public.invoices%rowtype;
  v_customer       public.customers%rowtype;
  v_supplier       jsonb;
  v_bill_type      public.bill_type;
  v_items          jsonb;
  v_lines          record;
  v_delivery       jsonb;
  v_returns        jsonb;
  v_return         record;
  v_lot            public.job_work_ledger%rowtype;
  v_balance        numeric;
  v_return_no      integer := 0;
  v_today          date;
  v_invoice_date   date;
  v_po_date        date;
  v_fiscal_year    text;
  v_invoice_seq    integer;
  v_dc_seq         integer;
  v_invoice_id     uuid;
  v_invoice_no     text;
  v_delivery_id    uuid;
  v_dc_no          text;
  v_field          text;
  v_subtotal       numeric;
  v_charges        numeric;
  v_cgst           numeric;
  v_sgst           numeric;
  v_igst           numeric;
  v_charges_cgst   numeric;
  v_charges_sgst   numeric;
  v_charges_igst   numeric;
  v_charges_tax    numeric;
  v_tax            numeric;
  v_tolerance      numeric;
  v_discount       numeric;
  v_sends          boolean;
  v_amount_paid    numeric;
  v_grand_total    numeric;
  v_payment_status public.payment_status;
begin
  -- 0. Authorization and isolation (see 001).
  if not private.is_staff() then
    raise exception 'sync_invoice: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'sync_invoice must run under read committed, not %', current_setting('transaction_isolation')
      using errcode = '25001';
  end if;

  -- 1. Shape.
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'sync_invoice: payload must be a JSON object' using errcode = '22023';
  end if;

  if p_payload ? 'edit_invoice_id' and p_payload ->> 'edit_invoice_id' is not null then
    v_edit_id := (p_payload ->> 'edit_invoice_id')::uuid;
    select i.* into v_existing from public.invoices as i where i.id = v_edit_id for update;
    if not found then
      raise exception 'sync_invoice: invoice % not found', p_payload ->> 'edit_invoice_id' using errcode = '23503';
    end if;
    if v_existing.cancelled_at is not null then
      raise exception 'Invoice % is already cancelled; that cannot be changed', v_existing.invoice_no using errcode = '23514';
    end if;
    v_client_temp_id := v_existing.client_temp_id;
    v_invoice_date   := v_existing.invoice_date;
    v_bill_type      := v_existing.bill_type;
    v_fingerprint    := encode(sha256(convert_to((p_payload - 'edit_invoice_id')::text, 'UTF8')), 'hex');
  else
    v_client_temp_id := p_payload ->> 'client_temp_id';
    if v_client_temp_id is null
       or v_client_temp_id !~ '^OFFLINE-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'sync_invoice: client_temp_id must be OFFLINE-<lowercase uuid>' using errcode = '22023';
    end if;
    v_fingerprint := encode(sha256(convert_to(p_payload::text, 'UTF8')), 'hex');

    -- 2. Serialize concurrent syncs of the SAME bill.
    perform pg_advisory_xact_lock(hashtextextended('studflow.sync_invoice:' || v_client_temp_id, 0));

    -- 3. Idempotent replay, checked under the lock.
    select i.* into v_existing from public.invoices as i where i.client_temp_id = v_client_temp_id;
    if found then
      if v_existing.sync_fingerprint <> v_fingerprint then
        raise exception 'sync_invoice: this bill was already issued as % with different content', v_existing.invoice_no
          using errcode = '23505',
                hint = 'The issued invoice stands. Show it to the user; cancel it and bill again if the edit is needed.';
      end if;
      return query
        select v_existing.id,
               v_existing.invoice_no,
               (select d.dc_no from public.deliveries as d
                 where d.invoice_id = v_existing.id
                 order by d.created_at, d.dc_date, d.dc_seq limit 1),
               true;
      return;
    end if;

    -- 4. Dates.
    if coalesce(p_payload ->> 'invoice_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(p_payload ->> 'due_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'sync_invoice: invoice_date and due_date must be YYYY-MM-DD' using errcode = '22023';
    end if;
    v_invoice_date := (p_payload ->> 'invoice_date')::date;
    v_today := private.today_ist();
    if v_invoice_date > v_today then
      raise exception 'sync_invoice: invoice_date % is after today (% IST)', v_invoice_date, v_today
        using errcode = '22023';
    end if;
    if v_invoice_date < v_today - 31 then
      raise exception 'sync_invoice: invoice_date % is more than 31 days old; check the device clock or re-date the bill',
        v_invoice_date using errcode = '22023';
    end if;
    v_bill_type := (p_payload ->> 'bill_type')::public.bill_type;
  end if;

  if coalesce(p_payload ->> 'due_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'sync_invoice: invoice_date and due_date must be YYYY-MM-DD' using errcode = '22023';
  end if;
  if coalesce(p_payload ->> 'po_date', '2000-01-01') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'sync_invoice: po_date must be YYYY-MM-DD' using errcode = '22023';
  end if;
  v_po_date := (p_payload ->> 'po_date')::date;

  -- 5. Precision: the DB must never round what billing-math.ts sent.
  foreach v_field in array array['subtotal', 'packing_charge', 'delivery_charge', 'cgst', 'sgst', 'igst', 'round_off',
                                 'grand_total', 'amount_paid', 'discount_percent', 'discount_amount', 'charges_cgst', 'charges_sgst', 'charges_igst'] loop
    if (p_payload ->> v_field)::numeric <> round((p_payload ->> v_field)::numeric, 2) then
      raise exception 'sync_invoice: % has more than 2 decimal places', v_field using errcode = '22023';
    end if;
  end loop;

  v_items := p_payload -> 'items';
  if v_items is null or jsonb_typeof(v_items) <> 'array' then
    raise exception 'sync_invoice: items must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) not between 1 and 500 then
    raise exception 'sync_invoice: a bill needs 1 to 500 line items' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(v_items)
           as x(total_weight_kg numeric, unit_rate numeric, tax_rate_percent numeric, line_total numeric,
                discount_amount numeric, cgst_amount numeric, sgst_amount numeric, igst_amount numeric)
    where x.line_total       <> round(x.line_total, 2)
       or x.discount_amount  <> round(x.discount_amount, 2)
       or x.unit_rate        <> round(x.unit_rate, 6)
       or x.total_weight_kg  <> round(x.total_weight_kg, 6)
       or x.tax_rate_percent <> round(x.tax_rate_percent, 2)
       or x.cgst_amount      <> round(x.cgst_amount, 2)
       or x.sgst_amount      <> round(x.sgst_amount, 2)
       or x.igst_amount      <> round(x.igst_amount, 2)
  ) then
    raise exception 'sync_invoice: a line item has more decimal places than its column allows'
      using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(v_items) as x(cgst_amount numeric, sgst_amount numeric, igst_amount numeric)
              where x.cgst_amount is null or x.sgst_amount is null or x.igst_amount is null) then
    raise exception 'sync_invoice: every line needs its GST amounts' using errcode = '22023';
  end if;

  v_delivery := p_payload -> 'delivery';
  if v_delivery is null or jsonb_typeof(v_delivery) = 'null' then
    v_delivery := '{}'::jsonb;
  elsif jsonb_typeof(v_delivery) <> 'object' then
    raise exception 'sync_invoice: delivery must be a JSON object' using errcode = '22023';
  end if;
  if (v_delivery ->> 'freight_amount')::numeric <> round((v_delivery ->> 'freight_amount')::numeric, 2) then
    raise exception 'sync_invoice: freight_amount has more than 2 decimal places' using errcode = '22023';
  end if;

  v_returns := p_payload -> 'job_work_returns';
  if v_returns is null or jsonb_typeof(v_returns) = 'null' then
    v_returns := '[]'::jsonb;
  elsif jsonb_typeof(v_returns) <> 'array' or jsonb_array_length(v_returns) > 50 then
    raise exception 'sync_invoice: job_work_returns must be an array of at most 50 lots' using errcode = '22023';
  end if;
  if jsonb_array_length(v_returns) > 0 and v_bill_type is distinct from 'job_work' then
    raise exception 'sync_invoice: only a job-work bill can return customer material' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(v_returns)
             as x(returned_weight_kg numeric, scrap_weight_kg numeric, declared_value numeric)
     where x.returned_weight_kg <> round(x.returned_weight_kg, 3)
        or x.scrap_weight_kg    <> round(x.scrap_weight_kg, 3)
        or x.declared_value     <> round(x.declared_value, 2)
  ) then
    raise exception 'sync_invoice: a returned lot has more decimal places than its column allows' using errcode = '22023';
  end if;

  -- 6. Customer and supplier, snapshotted from the DB (never trusted from the device).
  select c.* into v_customer
    from public.customers as c
   where c.id = coalesce(v_existing.customer_id, (p_payload ->> 'customer_id')::uuid);
  if not found then
    raise exception 'sync_invoice: customer % not found', p_payload ->> 'customer_id' using errcode = '23503';
  end if;
  select to_jsonb(p) - array['id', 'singleton', 'created_at', 'updated_at'] into v_supplier
    from public.company_profile as p;
  if v_supplier is null then
    raise exception 'sync_invoice: fill in the company profile before billing (GST Rule 46)' using errcode = '55000';
  end if;

  -- 7. Cross-row identities a CHECK cannot express.
  select count(*) as n, sum(x.line_total) as total, sum(coalesce(x.discount_amount, 0)) as discount,
         sum((x.line_total - coalesce(x.discount_amount, 0)) * x.tax_rate_percent / 100) as tax,
         min(x.tax_rate_percent) as min_rate, max(x.tax_rate_percent) as max_rate,
         sum(x.cgst_amount) as cgst, sum(x.sgst_amount) as sgst, sum(x.igst_amount) as igst
    into v_lines
    from jsonb_to_recordset(v_items) as x(line_total numeric, discount_amount numeric, tax_rate_percent numeric,
                                          cgst_amount numeric, sgst_amount numeric, igst_amount numeric);

  v_subtotal := (p_payload ->> 'subtotal')::numeric;
  if v_lines.total is distinct from v_subtotal then
    raise exception 'sync_invoice: subtotal % does not equal the sum of line totals %', v_subtotal, v_lines.total
      using errcode = '23514';
  end if;

  v_discount := coalesce((p_payload ->> 'discount_amount')::numeric, 0);
  if v_lines.discount is distinct from v_discount then
    raise exception 'sync_invoice: discount % does not equal the sum of the line discounts %', v_discount, v_lines.discount
      using errcode = '23514';
  end if;

  -- Packing is always part of the taxable value; delivery only when flagged.
  v_charges := coalesce((p_payload ->> 'packing_charge')::numeric, 0)
             + case when coalesce((p_payload ->> 'delivery_taxable')::boolean, true)
                    then coalesce((p_payload ->> 'delivery_charge')::numeric, 0) else 0 end;
  v_cgst := coalesce((p_payload ->> 'cgst')::numeric, 0);
  v_sgst := coalesce((p_payload ->> 'sgst')::numeric, 0);
  v_igst := coalesce((p_payload ->> 'igst')::numeric, 0);
  v_tax  := v_cgst + v_sgst + v_igst;
  v_tolerance := 0.01 * (v_lines.n + 1);
  if v_tax < v_lines.tax + v_charges * v_lines.min_rate / 100 - v_tolerance
     or v_tax > v_lines.tax + v_charges * v_lines.max_rate / 100 + v_tolerance then
    raise exception 'sync_invoice: GST of % does not match the line rates', v_tax using errcode = '23514';
  end if;

  v_charges_cgst := coalesce((p_payload ->> 'charges_cgst')::numeric, 0);
  v_charges_sgst := coalesce((p_payload ->> 'charges_sgst')::numeric, 0);
  v_charges_igst := coalesce((p_payload ->> 'charges_igst')::numeric, 0);
  v_charges_tax  := v_charges_cgst + v_charges_sgst + v_charges_igst;
  if (v_lines.cgst + v_charges_cgst, v_lines.sgst + v_charges_sgst, v_lines.igst + v_charges_igst)
     is distinct from (v_cgst, v_sgst, v_igst) then
    raise exception 'sync_invoice: GST per line and on charges does not add up to the invoice GST' using errcode = '23514';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(v_items) as x(line_total numeric, discount_amount numeric, tax_rate_percent numeric,
                                            cgst_amount numeric, sgst_amount numeric, igst_amount numeric)
    where abs(x.cgst_amount + x.sgst_amount + x.igst_amount - (x.line_total - coalesce(x.discount_amount, 0)) * x.tax_rate_percent / 100) > 0.03
  ) or v_charges_tax < v_charges * v_lines.min_rate / 100 - 0.03
    or v_charges_tax > v_charges * v_lines.max_rate / 100 + 0.03 then
    raise exception 'sync_invoice: the GST on a line or charge does not match its rate' using errcode = '23514';
  end if;

  -- GST Rule 46(e): from Rs 50,000 an unregistered buyer's address is mandatory too.
  if coalesce(v_existing.customer_snapshot ->> 'address', v_customer.address) is null and v_subtotal - v_discount + v_charges >= 50000 then
    raise exception 'sync_invoice: add an address for % before billing Rs 50,000 or more', v_customer.name
      using errcode = '22023';
  end if;

  -- 7a. Where the lines come from (017): Durga's Order Mode.
  if exists (select 1 from jsonb_to_recordset(v_items) as x(order_mode text, source_id uuid)
              where coalesce(x.order_mode, 'DIRECT') not in ('DIRECT', 'DC', 'ORDER')
                 or (coalesce(x.order_mode, 'DIRECT') = 'DIRECT') is distinct from (x.source_id is null)) then
    raise exception 'sync_invoice: the Order Mode of a line and where it comes from do not agree' using errcode = '22023';
  end if;
  perform private.check_sources('sync_invoice',
    (select jsonb_agg(jsonb_build_object('order_mode', coalesce(x.order_mode, 'DIRECT'), 'source_id', x.source_id,
                                         'stud_item_id', x.stud_item_id, 'billing_unit', x.billing_unit,
                                         'quantity', case x.billing_unit when 'pcs' then x.qty_pieces else x.total_weight_kg end))
       from jsonb_to_recordset(v_items) as x(order_mode text, source_id uuid, stud_item_id uuid, billing_unit public.billing_unit,
                                             qty_pieces integer, total_weight_kg numeric)),
    v_customer.id, null, v_edit_id);
  -- What came from a challan went with it; a charge is no goods.
  v_sends := jsonb_array_length(v_returns) > 0
          or exists (select 1 from jsonb_to_recordset(v_items) as x(order_mode text, stud_item_id uuid, description text)
                      where coalesce(x.order_mode, 'DIRECT') <> 'DC'
                        and not (x.stud_item_id is null
                                 and x.description in ('Packing charges', 'Delivery charges', 'Delivery, recovered at cost')));

  -- 7b. In-place edit of an existing issued invoice (preserves invoice_no, invoice_date, customer, DC).
  if v_edit_id is not null then
    v_grand_total := (p_payload ->> 'grand_total')::numeric;
    if v_grand_total < v_existing.amount_paid then
      raise exception 'Invoice % already has Rs % received; the total cannot be less than what was already received',
        v_existing.invoice_no, v_existing.amount_paid using errcode = '23514';
    end if;
    if v_existing.amount_paid = 0 then
      v_payment_status := 'unpaid';
    elsif v_existing.amount_paid >= v_grand_total
       or exists (select 1 from public.payments as p where p.invoice_id = v_existing.id and p.voided_at is null and p.settles_invoice) then
      v_payment_status := 'paid';
    else
      v_payment_status := 'partial';
    end if;

    perform set_config('studflow.editing_invoice', v_existing.id::text, true);

    update public.invoices as inv
       set sync_fingerprint   = v_fingerprint,
           subtotal           = v_subtotal,
           packing_charge     = coalesce((p_payload ->> 'packing_charge')::numeric, 0),
           delivery_charge    = coalesce((p_payload ->> 'delivery_charge')::numeric, 0),
           delivery_taxable   = coalesce((p_payload ->> 'delivery_taxable')::boolean, true),
           cgst               = v_cgst,
           sgst               = v_sgst,
           igst               = v_igst,
           charges_cgst       = v_charges_cgst,
           charges_sgst       = v_charges_sgst,
           charges_igst       = v_charges_igst,
           round_off          = coalesce((p_payload ->> 'round_off')::numeric, 0),
           grand_total        = v_grand_total,
           payment_status     = v_payment_status,
           due_date           = (p_payload ->> 'due_date')::date,
           notes              = nullif(btrim(p_payload ->> 'notes'), ''),
           po_no              = nullif(btrim(p_payload ->> 'po_no'), ''),
           po_date            = case when nullif(btrim(p_payload ->> 'po_no'), '') is null then null else v_po_date end,
           discount_percent   = coalesce((p_payload ->> 'discount_percent')::numeric, 0),
           discount_amount    = v_discount,
           transport          = nullif(btrim(p_payload ->> 'transport'), ''),
           prepared_time      = (p_payload ->> 'prepared_time')::timestamp,
           dispatched_time    = (p_payload ->> 'dispatched_time')::timestamp,
           drive_sync_pending = true
     where inv.id = v_existing.id;

    update public.deliveries as d
       set freight_paid_by = coalesce((v_delivery ->> 'freight_paid_by')::public.freight_payer, d.freight_paid_by),
           freight_amount  = coalesce((v_delivery ->> 'freight_amount')::numeric, d.freight_amount)
     where d.invoice_id = v_existing.id
    returning d.id, d.dc_no into v_delivery_id, v_dc_no;
    if v_delivery_id is null and v_sends then
      insert into public.deliveries (invoice_id, dc_date, freight_paid_by, freight_amount, delivery_address)
      values (v_existing.id, v_existing.invoice_date, coalesce((v_delivery ->> 'freight_paid_by')::public.freight_payer, 'seller'),
              coalesce((v_delivery ->> 'freight_amount')::numeric, 0), v_existing.customer_snapshot ->> 'address');
    end if;

    delete from public.invoice_items where invoice_id = v_existing.id;

    perform private.write_bill_lines(v_existing.id, v_items);

    perform set_config('studflow.editing_invoice', '', true);
    perform private.mark_books(v_existing.id, array[v_existing.invoice_date]);

    return query select v_existing.id, v_existing.invoice_no, v_dc_no, false;
    return;
  end if;

  -- 8. Allocate the gapless invoice number and write the invoice.
  v_fiscal_year := private.fiscal_year_of(v_invoice_date);
  v_invoice_seq := private.next_document_seq('INV', v_fiscal_year);
  v_amount_paid := coalesce((p_payload ->> 'amount_paid')::numeric, 0);

  insert into public.invoices as inv (
    invoice_no, fiscal_year, invoice_seq, client_temp_id, sync_fingerprint, bill_type, customer_id,
    invoice_date, place_of_supply, is_sez, customer_snapshot, supplier_snapshot,
    subtotal, packing_charge, delivery_charge, delivery_taxable,
    cgst, sgst, igst, charges_cgst, charges_sgst, charges_igst, round_off, grand_total,
    amount_paid, payment_status, due_date, notes, po_no, po_date,
    discount_percent, discount_amount, transport, prepared_time, dispatched_time
  ) values (
    private.format_document_no('INV', v_fiscal_year, v_invoice_seq), v_fiscal_year, v_invoice_seq,
    v_client_temp_id, v_fingerprint, v_bill_type, v_customer.id,
    v_invoice_date, v_customer.state_code, v_customer.is_sez,
    jsonb_build_object('name', v_customer.name, 'gstin', v_customer.gstin, 'address', v_customer.address,
                       'state_code', v_customer.state_code, 'phone', v_customer.phone, 'is_sez', v_customer.is_sez),
    v_supplier,
    v_subtotal,
    coalesce((p_payload ->> 'packing_charge')::numeric, 0),
    coalesce((p_payload ->> 'delivery_charge')::numeric, 0),
    coalesce((p_payload ->> 'delivery_taxable')::boolean, true),
    v_cgst, v_sgst, v_igst, v_charges_cgst, v_charges_sgst, v_charges_igst,
    coalesce((p_payload ->> 'round_off')::numeric, 0),
    (p_payload ->> 'grand_total')::numeric,
    v_amount_paid,
    coalesce((p_payload ->> 'payment_status')::public.payment_status, 'unpaid'),
    (p_payload ->> 'due_date')::date,
    nullif(btrim(p_payload ->> 'notes'), ''),
    nullif(btrim(p_payload ->> 'po_no'), ''),
    v_po_date,
    coalesce((p_payload ->> 'discount_percent')::numeric, 0),
    v_discount,
    nullif(btrim(p_payload ->> 'transport'), ''),
    (p_payload ->> 'prepared_time')::timestamp,
    (p_payload ->> 'dispatched_time')::timestamp
  )
  returning inv.id, inv.invoice_no into v_invoice_id, v_invoice_no;

  perform private.write_bill_lines(v_invoice_id, v_items);

  -- Money taken with the bill is a receipt like any other: amount_paid = sum of receipts.
  if v_amount_paid > 0 then
    insert into public.payments (invoice_id, client_receipt_id, amount, received_on, mode, settles_invoice)
    values (v_invoice_id, substr(v_client_temp_id, 9)::uuid, v_amount_paid, v_invoice_date,
            coalesce((p_payload ->> 'payment_mode')::public.payment_mode, 'cash'),
            coalesce(p_payload ->> 'payment_status', 'unpaid') = 'paid');
  end if;

  -- 9. How the goods went, dated with the invoice. A number is only for a real challan: one that gives
  -- the customer's material back. Goods that all came from challans went with them.
  if v_sends then
  if jsonb_array_length(v_returns) > 0 then
    v_dc_seq := private.next_document_seq('DC', v_fiscal_year);
  end if;
  insert into public.deliveries as d (
    invoice_id, dc_no, fiscal_year, dc_seq, dc_date,
    transport_mode, vehicle_no, driver_name, driver_phone, lr_number,
    freight_paid_by, freight_amount, delivery_address, status
  ) values (
    v_invoice_id, private.format_document_no('DC', v_fiscal_year, v_dc_seq), case when v_dc_seq is not null then v_fiscal_year end, v_dc_seq, v_invoice_date,
    coalesce((v_delivery ->> 'transport_mode')::public.transport_mode, 'own_vehicle'),
    v_delivery ->> 'vehicle_no',
    nullif(btrim(v_delivery ->> 'driver_name'), ''),
    v_delivery ->> 'driver_phone',
    nullif(btrim(v_delivery ->> 'lr_number'), ''),
    coalesce((v_delivery ->> 'freight_paid_by')::public.freight_payer, 'seller'),
    coalesce((v_delivery ->> 'freight_amount')::numeric, 0),
    coalesce(nullif(btrim(v_delivery ->> 'delivery_address'), ''), v_customer.address),
    coalesce((v_delivery ->> 'status')::public.delivery_status, 'pending')
  )
  returning d.id, d.dc_no into v_delivery_id, v_dc_no;
  end if;

  -- 10. Job work: move the returned weight out of its lots, under their row locks.
  for v_return in
    select x.* from jsonb_to_recordset(v_returns) as x(
      lot_id uuid, goods_description text, goods_hsn text, pieces integer, returned_weight_kg numeric,
      scrap_weight_kg numeric, declared_value numeric, close boolean, close_reason text)
    order by x.lot_id
  loop
    v_return_no := v_return_no + 1;
    select l.* into v_lot from public.job_work_ledger as l where l.id = v_return.lot_id for update;
    if not found or v_lot.customer_id <> v_customer.id then
      raise exception 'sync_invoice: a returned lot does not belong to %', v_customer.name using errcode = '23503';
    end if;
    if v_lot.status = 'closed' then
      raise exception 'sync_invoice: lot % is closed', v_lot.party_dc_no using errcode = '23514';
    end if;

    update public.job_work_ledger as l
       set outward_weight_kg = l.outward_weight_kg + coalesce(v_return.returned_weight_kg, 0),
           scrap_weight_kg   = l.scrap_weight_kg + coalesce(v_return.scrap_weight_kg, 0),
           status            = case when coalesce(v_return.close, false) then 'closed' else l.status end,
           close_reason      = nullif(btrim(v_return.close_reason), '')
     where l.id = v_lot.id
    returning l.balance_weight_kg into v_balance;
    if v_balance < -0.01 * v_lot.inward_weight_kg then
      raise exception 'sync_invoice: lot % would return more than was received (balance % kg)', v_lot.party_dc_no, v_balance
        using errcode = '23514';
    end if;

    insert into public.job_work_returns (
      ledger_id, invoice_id, delivery_id, line_no, party_dc_no, party_dc_date, material_grade,
      goods_description, goods_hsn, pieces, returned_weight_kg, scrap_weight_kg, inward_weight_kg,
      balance_after_kg, declared_value
    ) values (
      v_lot.id, v_invoice_id, v_delivery_id, v_return_no, v_lot.party_dc_no, v_lot.party_dc_date, v_lot.material_grade,
      coalesce(nullif(btrim(v_return.goods_description), ''), v_lot.description, v_lot.material_grade || ' studs'),
      coalesce(v_return.goods_hsn, '7318'), v_return.pieces, coalesce(v_return.returned_weight_kg, 0),
      coalesce(v_return.scrap_weight_kg, 0), v_lot.inward_weight_kg, v_balance, v_return.declared_value
    );
  end loop;

  return query select v_invoice_id, v_invoice_no, v_dc_no, false;
end;
$$;

create or replace function public.home_figures(p_today date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_month  date;
  v_answer jsonb;
begin
  if not private.is_staff() then
    raise exception 'home_figures: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_today is null or p_today not between date '2020-01-01' and date '2100-12-31' then
    raise exception 'home_figures: not a day of these books' using errcode = '22023';
  end if;
  v_month := p_today - (extract(day from p_today)::integer - 1);

  with months as (
    select (v_month - make_interval(months => n))::date as month from generate_series(0, 5) as n
  ), sold as (
    select i.invoice_date, i.grand_total
      from public.invoices as i
     where i.cancelled_at is null
       and i.invoice_date >= (v_month - interval '5 months')::date and i.invoice_date < (v_month + interval '1 month')::date
  ), owed as (
    select i.due_date, i.grand_total - i.amount_paid as balance
      from public.invoices as i
     where i.cancelled_at is null and i.payment_status <> 'paid'
  )
  select jsonb_build_object(
    'today', (select jsonb_build_object('bills', count(*), 'total', coalesce(sum(s.grand_total), 0)::numeric(16,2)::text) from sold as s where s.invoice_date = p_today),
    'month', (select jsonb_build_object('bills', count(*), 'total', coalesce(sum(s.grand_total), 0)::numeric(16,2)::text) from sold as s where s.invoice_date >= v_month),
    'last_month', (select jsonb_build_object('bills', count(*), 'total', coalesce(sum(s.grand_total), 0)::numeric(16,2)::text)
                     from sold as s where s.invoice_date >= (v_month - interval '1 month')::date and s.invoice_date < v_month),
    'to_collect', (select jsonb_build_object('bills', count(*), 'total', coalesce(sum(o.balance), 0)::numeric(16,2)::text) from owed as o),
    'overdue', (select jsonb_build_object('bills', count(*), 'total', coalesce(sum(o.balance), 0)::numeric(16,2)::text, 'oldest', min(o.due_date))
                  from owed as o where o.due_date < p_today),
    'months', (select jsonb_agg(jsonb_build_object('month', m.month, 'total', t.total) order by m.month)
                 from months as m
                 cross join lateral (select coalesce(sum(s.grand_total), 0)::numeric(16,2)::text as total from sold as s
                                      where s.invoice_date >= m.month and s.invoice_date < (m.month + interval '1 month')::date) as t),
    'to_send', (select count(*) from public.deliveries as d left join public.invoices as i on i.id = d.invoice_id
                 where d.status in ('pending', 'packed') and d.cancelled_at is null and i.cancelled_at is null
                   and (i.id is null or private.bill_goods(i.id) > 0)),
    'not_on_drive', (select count(*) from public.invoices as i where i.drive_sync_pending and i.cancelled_at is null))
    into v_answer;
  return v_answer;
end;
$$;

-- Durga's list of saved bills: 008's, with the party's code (a bill is found by it too) and the total of the items.
create or replace function public.find_bills(p_q text, p_show text, p_month date, p_customer uuid, p_today date, p_skip integer, p_take integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_like   text := '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_by_due boolean := p_show in ('open', 'overdue');
  v_answer jsonb;
begin
  if not private.is_staff() then
    raise exception 'find_bills: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_show is null or p_show not in ('all', 'open', 'overdue', 'paid', 'cancelled') or p_today is null
     or p_skip is null or p_skip < 0 or p_take is null or p_take not between 1 and 100 then
    raise exception 'find_bills: not a list of these books' using errcode = '22023';
  end if;

  with found as (
    select i.id, i.invoice_no, i.invoice_seq, i.bill_type, i.invoice_date, i.due_date, i.subtotal, i.grand_total, i.amount_paid,
           i.payment_status, i.po_no, i.customer_snapshot, i.supplier_snapshot, p.party_code,
           i.cancelled_at is not null as cancelled,
           i.cancelled_at is null and i.payment_status = 'paid' as paid,
           i.cancelled_at is null and i.payment_status <> 'paid' as open,
           i.cancelled_at is null and i.payment_status <> 'paid' and i.due_date < p_today as overdue
      from public.invoices as i
      join public.customers as p on p.id = i.customer_id
     where (p_customer is null or i.customer_id = p_customer)
       and (p_month is null or (i.invoice_date >= p_month and i.invoice_date < (p_month + interval '1 month')::date))
       and (i.invoice_no ilike v_like or i.customer_snapshot ->> 'name' ilike v_like or i.po_no ilike v_like or p.party_code ilike v_like)
  ), chosen as (
    select f.* from found as f
     where case p_show when 'open' then f.open when 'overdue' then f.overdue when 'paid' then f.paid when 'cancelled' then f.cancelled else true end
  ), page as (
    select c.*, row_number() over (order by case when v_by_due then c.due_date end, c.invoice_date desc, c.invoice_seq desc) as place
      from chosen as c
     order by place
     offset p_skip limit p_take
  )
  select jsonb_build_object(
    'counts', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where f.open), 'overdue', count(*) filter (where f.overdue),
                                         'paid', count(*) filter (where f.paid), 'cancelled', count(*) filter (where f.cancelled)) from found as f),
    'shown', (select jsonb_build_object('bills', count(*),
                                        'total', coalesce(sum(c.grand_total), 0)::numeric(16,2)::text,
                                        'balance', coalesce(sum(c.grand_total - c.amount_paid) filter (where c.open), 0)::numeric(16,2)::text)
                from chosen as c where not c.cancelled),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id, 'invoice_no', p.invoice_no, 'bill_type', p.bill_type, 'invoice_date', p.invoice_date, 'due_date', p.due_date,
               'subtotal', p.subtotal::text, 'grand_total', p.grand_total::text, 'amount_paid', p.amount_paid::text, 'payment_status', p.payment_status, 'cancelled', p.cancelled,
               'po_no', p.po_no, 'party_code', p.party_code, 'customer', p.customer_snapshot ->> 'name', 'phone', p.customer_snapshot ->> 'phone',
               'supplier', p.supplier_snapshot ->> 'legal_name') order by p.place), '[]'::jsonb) from page as p))
    into v_answer;
  return v_answer;
end;
$$;


-- =============================================================================
-- 10. Who may do what
-- =============================================================================
alter table public.customer_orders      enable row level security;
alter table public.customer_order_items enable row level security;
alter table public.delivery_items       enable row level security;
create policy customer_orders_select on public.customer_orders for select to authenticated
  using ((select private.is_staff()));
create policy customer_order_items_select on public.customer_order_items for select to authenticated
  using ((select private.is_staff()));
create policy delivery_items_select on public.delivery_items for select to authenticated
  using ((select private.is_staff()));

-- Written only by the functions; the weekly backup reads them with the cron key.
revoke all on table public.customer_orders, public.customer_order_items, public.delivery_items
  from public, anon, authenticated, service_role;
grant select on table public.customer_orders, public.customer_order_items, public.delivery_items to authenticated, service_role;

revoke all on function private.next_order_seq(text), private.order_line_pending(uuid, numeric, uuid, uuid),
                       private.challan_line_pending(uuid, numeric, uuid), private.check_sources(text, jsonb, uuid, uuid, uuid),
                       private.numbered_lines(text, jsonb), private.day_of(text, jsonb, text), private.write_bill_lines(uuid, jsonb),
                       private.bill_goods(uuid)
  from public, anon, authenticated, service_role;
-- pending_lines, goods_to_send and home_figures run as the caller and ask these.
grant execute on function private.order_line_pending(uuid, numeric, uuid, uuid), private.challan_line_pending(uuid, numeric, uuid),
                          private.bill_goods(uuid)
  to authenticated;

revoke all on function public.save_customer_order(jsonb), public.delete_customer_order(uuid), public.save_challan(jsonb),
                       public.cancel_challan(uuid, text), public.pending_lines(uuid, text, uuid),
                       public.customer_orders_found(text, integer, integer), public.challans_found(text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.save_customer_order(jsonb), public.delete_customer_order(uuid), public.save_challan(jsonb),
                          public.cancel_challan(uuid, text), public.pending_lines(uuid, text, uuid),
                          public.customer_orders_found(text, integer, integer), public.challans_found(text, integer, integer)
  to authenticated;

notify pgrst, 'reload schema';
