-- =============================================================================
-- StudFlow AI · 013_payment_entry.sql
-- -----------------------------------------------------------------------------
-- Durga's Payment Entry (specs/durga-payment-plan.md, approved 5 Dec 2026: "Way 2, all
-- recommended"). A payment that comes in from a party is a receipt, numbered REC/<FY>/<seq> by the
-- database, 0001 in each financial year by itself. Its money clears the party's opening balance
-- first, then the party's bills oldest first; what is left stays with the party as advance and is
-- used first by the party's next payment, or by Advance Post.
-- A row of payments is now money of one receipt put on one bill, or on the party's opening balance
-- (invoice_id null). Money taken with a bill (sync_invoice) and money recorded on the bill page
-- (record_payment) get their receipt too.
-- The screens show the posting first (billing-math.ts spreadMoney); record_receipt refuses a save
-- whose posting is not the one shown. Money is moved as it is: nothing here rounds.
-- =============================================================================


-- =============================================================================
-- 1. Receipts
-- =============================================================================
alter table private.document_sequences drop constraint document_sequences_series_check;
alter table private.document_sequences
  add constraint document_sequences_series_check check (series in ('INV', 'DC', 'REC'));

create table public.receipts (
  id                uuid primary key default gen_random_uuid(),
  receipt_no        text not null unique,
  fiscal_year       text not null,
  receipt_seq       integer not null check (receipt_seq > 0),
  customer_id       uuid not null references public.customers (id),
  received_on       date not null,
  amount            numeric(14,2) not null check (amount > 0 and amount < 'Infinity'),
  mode              public.payment_mode not null,
  reference         text check (char_length(reference) <= 80),
  client_receipt_id uuid not null unique,   -- minted by the device: a retry cannot post twice
  voided_at         timestamptz,
  void_reason       text check (char_length(btrim(void_reason)) between 3 and 300),
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint receipts_fy_matches_date check (fiscal_year = private.fiscal_year_of(received_on)),
  constraint receipts_number          check (receipt_no = private.format_document_no('REC', fiscal_year, receipt_seq)),
  constraint receipts_seq_key         unique (fiscal_year, receipt_seq),
  constraint receipts_void_pair       check ((voided_at is null) = (void_reason is null))
);
create index receipts_customer_idx on public.receipts (customer_id, received_on);
create index receipts_received_idx on public.receipts (received_on desc, created_at desc);
comment on table public.receipts is
  'A payment that came in from a party (Durga''s Payment Entry), REC/<FY>/<seq>. Where its money went is in payments; what is not there yet is the party''s advance. Written only by record_receipt, record_payment, sync_invoice and void_receipt.';

alter table public.payments
  add column receipt_id   uuid references public.receipts (id),
  add column from_advance boolean not null default false,
  alter column invoice_id drop not null,
  add constraint payments_settles_a_bill check (invoice_id is not null or not settles_invoice);
create index payments_receipt_idx on public.payments (receipt_id);
comment on column public.payments.invoice_id is
  'The bill this money is on; null: the party''s opening balance (customers.opening_balance).';
comment on column public.payments.receipt_id is 'The payment (receipt) this money came in with.';
comment on column public.payments.from_advance is
  'Put on the bill later, from what was left of its receipt (the next payment of the party, or Advance Post).';

-- Every payment made before this one becomes a payment of its own, numbered by date in its FY.
-- Before the triggers below exist, so that who made it and when stay as they were.
insert into public.receipts (receipt_no, fiscal_year, receipt_seq, customer_id, received_on, amount, mode, reference,
                             client_receipt_id, voided_at, void_reason, created_by, created_at, updated_at)
select private.format_document_no('REC', n.fiscal_year, n.seq), n.fiscal_year, n.seq, n.customer_id, n.received_on, n.amount,
       n.mode, n.reference, n.client_receipt_id, n.voided_at, n.void_reason, n.created_by, n.created_at, n.created_at
  from (select p.*, i.customer_id, private.fiscal_year_of(p.received_on) as fiscal_year,
               (row_number() over (partition by private.fiscal_year_of(p.received_on)
                                   order by p.received_on, p.created_at, p.id))::integer as seq
          from public.payments as p
          join public.invoices as i on i.id = p.invoice_id) as n;

update public.payments as p set receipt_id = r.id
  from public.receipts as r
 where r.client_receipt_id = p.client_receipt_id;
alter table public.payments alter column receipt_id set not null;

insert into private.document_sequences (series, fiscal_year, last_value)
select 'REC', r.fiscal_year, max(r.receipt_seq) from public.receipts as r group by r.fiscal_year;


-- =============================================================================
-- 2. Helpers (run inside the functions below, as their owner)
-- =============================================================================
-- One party's money at a time: payments, Advance Post, deletes and a lower opening balance of one
-- party queue behind each other; two parties never wait for each other. Always taken first,
-- before any bill of the party is locked.
create function private.lock_party_money(p_customer_id uuid)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('studflow.party_money.' || p_customer_id::text));
end;
$$;

-- Gapless like INV and DC, but every financial year starts at 1 by itself: Durga's payment
-- numbers are not carried over (owner, 5 Dec 2026).
create function private.next_receipt_seq(p_fiscal_year text)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_next integer;
begin
  insert into private.document_sequences as s (series, fiscal_year, last_value)
  values ('REC', p_fiscal_year, 1)
  on conflict (series, fiscal_year)
  do update set last_value = s.last_value + 1,
                updated_at = now()
  returning s.last_value into v_next;
  return v_next;
end;
$$;

create function private.new_receipt(p_customer_id uuid, p_received_on date, p_amount numeric, p_mode public.payment_mode,
                                    p_reference text, p_client_receipt_id uuid)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_fiscal_year text := private.fiscal_year_of(p_received_on);
  v_seq         integer;
  v_id          uuid;
begin
  v_seq := private.next_receipt_seq(v_fiscal_year);
  insert into public.receipts (receipt_no, fiscal_year, receipt_seq, customer_id, received_on, amount, mode, reference,
                               client_receipt_id)
  values (private.format_document_no('REC', v_fiscal_year, v_seq), v_fiscal_year, v_seq, p_customer_id, p_received_on,
          p_amount, p_mode, p_reference, p_client_receipt_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- Durga's rule: the number of a payment (UTR, cheque, ...) is entered once for a party, whatever its
-- case or spaces. Cash has none.
create function private.reference_used(p_customer_id uuid, p_mode public.payment_mode, p_reference text)
returns boolean
language sql
volatile
set search_path = ''
as $$
  select p_mode <> 'cash'
     and coalesce(btrim(p_reference), '') <> ''
     and exists (select 1 from public.receipts as r
                  where r.customer_id = p_customer_id and r.voided_at is null and r.mode <> 'cash'
                    and regexp_replace(lower(r.reference), '\s+', '', 'g') = regexp_replace(lower(p_reference), '\s+', '', 'g'))
$$;

-- What the party owes, in the order money clears it: the opening balance still owed, then the
-- bills not paid yet (cancelled ones are owed by nobody), oldest first. The bills are locked, by
-- id: what is read here cannot change before this transaction ends.
create function private.party_due_items(p_customer_id uuid)
returns table (place integer, bill uuid, due numeric)
language plpgsql
volatile
set search_path = ''
as $$
begin
  return query
  with bills as (
    select i.id, i.invoice_date, i.fiscal_year, i.invoice_seq, i.grand_total - i.amount_paid as owed
      from public.invoices as i
     where i.customer_id = p_customer_id and i.cancelled_at is null and i.payment_status <> 'paid'
     order by i.id
       for update
  ), opening as (
    select c.opening_balance - coalesce((select sum(p.amount)
                                           from public.payments as p
                                           join public.receipts as r on r.id = p.receipt_id
                                          where r.customer_id = c.id and p.invoice_id is null and p.voided_at is null), 0) as owed
      from public.customers as c
     where c.id = p_customer_id
  )
  select 0, null::uuid, o.owed from opening as o where o.owed > 0
  union all
  select (row_number() over (order by b.invoice_date, b.fiscal_year, b.invoice_seq))::integer, b.id, b.owed
    from bills as b
   where b.owed > 0;
end;
$$;

-- What is left of the party's payments, oldest money first.
create function private.party_leftovers(p_customer_id uuid)
returns table (place integer, receipt uuid, money_left numeric)
language sql
stable
set search_path = ''
as $$
  select (row_number() over (order by r.received_on, r.fiscal_year, r.receipt_seq))::integer, r.id, x.money_left
    from public.receipts as r
   cross join lateral (
     select r.amount - coalesce((select sum(p.amount) from public.payments as p
                                  where p.receipt_id = r.id and p.voided_at is null), 0) as money_left) as x
   where r.customer_id = p_customer_id and r.voided_at is null and x.money_left > 0
$$;

create function private.party_advance(p_customer_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(l.money_left), 0)::numeric(14,2) from private.party_leftovers(p_customer_id) as l
$$;

create function private.receipt_left(p_receipt_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select (case when r.voided_at is not null then 0
               else r.amount - coalesce((select sum(p.amount) from public.payments as p
                                          where p.receipt_id = r.id and p.voided_at is null), 0)
          end)::numeric(14,2)
    from public.receipts as r
   where r.id = p_receipt_id
$$;

-- The posting (billing-math.ts spreadMoney does the same on the screen): each thing owed, in
-- order, takes all it can from each money in turn: first what is left of the party's older
-- payments, oldest first, then p_new_amount (source null). What the new money does not place
-- stays with its payment. The caller holds the party's lock.
create function private.plan_party_money(p_customer_id uuid, p_new_amount numeric)
returns table (place integer, bill uuid, source uuid, amount numeric)
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_sources uuid[];
  v_money   numeric[];
  v_at      integer := 1;
  v_item    record;
  v_need    numeric;
  v_take    numeric;
begin
  select coalesce(array_agg(l.receipt order by l.place), '{}'::uuid[]),
         coalesce(array_agg(l.money_left order by l.place), '{}'::numeric[])
    into v_sources, v_money
    from private.party_leftovers(p_customer_id) as l;
  v_sources := array_append(v_sources, null::uuid);
  v_money   := array_append(v_money, coalesce(p_new_amount, 0));

  for v_item in select d.place, d.bill, d.due from private.party_due_items(p_customer_id) as d order by d.place loop
    v_need := v_item.due;
    while v_need > 0 and v_at <= cardinality(v_money) loop
      v_take := least(v_need, v_money[v_at]);
      if v_take > 0 then
        place  := v_item.place;
        bill   := v_item.bill;
        source := v_sources[v_at];
        amount := v_take;
        return next;
        v_need := v_need - v_take;
        v_money[v_at] := v_money[v_at] - v_take;
      end if;
      if v_money[v_at] <= 0 then
        v_at := v_at + 1;
      end if;
    end loop;
  end loop;
end;
$$;

-- Writes a posting: each use carries the mode and number of the payment its money came with.
create function private.write_party_money(p_plan jsonb, p_new_receipt uuid, p_on date)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  insert into public.payments (receipt_id, invoice_id, client_receipt_id, amount, received_on, mode, reference, from_advance)
  select r.id, (x.u ->> 'bill')::uuid, gen_random_uuid(), (x.u ->> 'amount')::numeric, p_on, r.mode, r.reference,
         x.u ->> 'source' is not null
    from jsonb_array_elements(p_plan) with ordinality as x(u, n)
    join public.receipts as r on r.id = coalesce((x.u ->> 'source')::uuid, p_new_receipt)
   order by x.n;

  update public.invoices as i
     set amount_paid = i.amount_paid + t.amount,
         payment_status = case when i.amount_paid + t.amount >= i.grand_total then 'paid' else 'partial' end::public.payment_status
    from (select (u ->> 'bill')::uuid as bill, sum((u ->> 'amount')::numeric) as amount
            from jsonb_array_elements(p_plan) as u
           where u ->> 'bill' is not null
           group by 1) as t
   where i.id = t.bill;
end;
$$;

-- Deletes a payment and all its money, the money used later from its advance too; each bill it
-- was on owes again. Returns how many bills changed.
create function private.void_receipt_money(p_receipt_id uuid, p_reason text, p_who text)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_customer uuid;
  v_voided   timestamptz;
  v_bills    integer;
begin
  select r.customer_id into v_customer from public.receipts as r where r.id = p_receipt_id;
  if not found then
    raise exception '%: payment not found', p_who using errcode = '23503';
  end if;
  perform private.lock_party_money(v_customer);
  perform 1 from public.invoices as i
   where i.id in (select p.invoice_id from public.payments as p where p.receipt_id = p_receipt_id and p.voided_at is null)
   order by i.id
     for update;
  select r.voided_at into v_voided from public.receipts as r where r.id = p_receipt_id for update;
  if v_voided is not null then
    raise exception '%: this payment is already deleted', p_who using errcode = '23514';
  end if;

  update public.receipts as r set voided_at = now(), void_reason = p_reason where r.id = p_receipt_id;
  update public.payments as p set voided_at = now(), void_reason = p_reason
   where p.receipt_id = p_receipt_id and p.voided_at is null;

  with touched as (
    select distinct p.invoice_id from public.payments as p where p.receipt_id = p_receipt_id and p.invoice_id is not null
  ), money as (
    select t.invoice_id,
           coalesce(sum(p.amount) filter (where p.voided_at is null), 0) as paid,
           coalesce(bool_or(p.settles_invoice) filter (where p.voided_at is null), false) as settled
      from touched as t
      join public.payments as p on p.invoice_id = t.invoice_id
     group by t.invoice_id
  ), changed as (
    update public.invoices as i
       set amount_paid = m.paid,
           payment_status = case when m.paid = 0 then 'unpaid'
                                 when m.paid >= i.grand_total or m.settled then 'paid'
                                 else 'partial' end::public.payment_status
      from money as m
     where i.id = m.invoice_id
    returning i.id
  )
  select count(*)::integer into v_bills from changed;
  return v_bills;
end;
$$;


-- =============================================================================
-- 3. Taking money in
-- =============================================================================
-- p_payload: client_receipt_id, customer_id, amount, received_on, mode, reference, and shown: the
-- posting the screen showed ({lines: [{due: 'opening' | bill id, from_advance, adjusted}], kept}).
create function public.record_receipt(p_payload jsonb)
returns table (receipt_id uuid, receipt_no text, kept text, advance text, replayed boolean)
language plpgsql
volatile
security definer
set search_path = ''
set default_transaction_isolation = 'read committed'
as $$
#variable_conflict use_column
declare
  v_client   uuid;
  v_customer uuid;
  v_amount   numeric;
  v_date     date;
  v_mode     public.payment_mode;
  v_ref      text;
  v_existing public.receipts%rowtype;
  v_plan     jsonb;
  v_kept     numeric;
  v_wrong    integer;
  v_receipt  uuid;
begin
  if not private.is_staff() then
    raise exception 'record_receipt: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'record_receipt must run under read committed' using errcode = '25001';
  end if;

  v_client   := (p_payload ->> 'client_receipt_id')::uuid;
  v_customer := (p_payload ->> 'customer_id')::uuid;
  v_amount   := (p_payload ->> 'amount')::numeric;
  v_mode     := (p_payload ->> 'mode')::public.payment_mode;
  v_ref      := nullif(btrim(p_payload ->> 'reference'), '');
  if v_client is null or v_customer is null or v_mode is null or v_amount is null
     or not (v_amount > 0 and v_amount < 1000000000000) or v_amount <> round(v_amount, 2) then
    raise exception 'record_receipt: a payment needs its id, its party, its mode and an amount above 0 with at most 2 decimals'
      using errcode = '22023';
  end if;
  if coalesce(p_payload ->> 'received_on', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'record_receipt: received_on must be YYYY-MM-DD' using errcode = '22023';
  end if;
  v_date := (p_payload ->> 'received_on')::date;
  if v_date > private.today_ist() then
    raise exception 'record_receipt: received_on cannot be in the future' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload -> 'shown') is distinct from 'object'
     or jsonb_typeof(p_payload -> 'shown' -> 'lines') is distinct from 'array'
     or coalesce(p_payload -> 'shown' ->> 'kept', '') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
    raise exception 'record_receipt: the posting shown on the screen is missing' using errcode = '22023';
  end if;
  if not exists (select 1 from public.customers as c where c.id = v_customer) then
    raise exception 'record_receipt: party not found' using errcode = '23503';
  end if;

  perform private.lock_party_money(v_customer);

  -- The retry of a payment already saved (its reply was lost) gets the same payment back.
  select r.* into v_existing from public.receipts as r where r.client_receipt_id = v_client;
  if found then
    if (v_existing.customer_id, v_existing.amount, v_existing.received_on, v_existing.mode, v_existing.reference)
       is distinct from (v_customer, v_amount, v_date, v_mode, v_ref) then
      raise exception 'record_receipt: this payment was already saved with different details' using errcode = '23505';
    end if;
    return query select v_existing.id, v_existing.receipt_no, private.receipt_left(v_existing.id)::text,
                        private.party_advance(v_customer)::text, true;
    return;
  end if;

  if private.reference_used(v_customer, v_mode, v_ref) then
    raise exception 'record_receipt: Payment Reference already Entered in Old Entry. Check Payment Ref.' using errcode = '23505';
  end if;

  -- Where the money goes, and whether that is what the screen showed: lines of nothing do not count.
  select coalesce(jsonb_agg(jsonb_build_object('place', m.place, 'bill', m.bill, 'source', m.source, 'amount', m.amount)
                            order by m.place), '[]'::jsonb)
    into v_plan
    from private.plan_party_money(v_customer, v_amount) as m;
  v_kept := v_amount - coalesce((select sum((u ->> 'amount')::numeric) from jsonb_array_elements(v_plan) as u
                                  where u ->> 'source' is null), 0);

  with posted as (
    select coalesce(u ->> 'bill', 'opening') as due,
           coalesce(sum((u ->> 'amount')::numeric) filter (where u ->> 'source' is not null), 0) as from_advance,
           coalesce(sum((u ->> 'amount')::numeric) filter (where u ->> 'source' is null), 0) as adjusted
      from jsonb_array_elements(v_plan) as u
     group by 1
  ), shown as (
    select s ->> 'due' as due,
           sum(coalesce((s ->> 'from_advance')::numeric, 0)) as from_advance,
           sum(coalesce((s ->> 'adjusted')::numeric, 0)) as adjusted
      from jsonb_array_elements(p_payload -> 'shown' -> 'lines') as s
     group by 1
  )
  select count(*)::integer into v_wrong
    from (select * from posted as x where x.from_advance <> 0 or x.adjusted <> 0) as a
    full join (select * from shown as y where y.from_advance <> 0 or y.adjusted <> 0) as b on b.due = a.due
   where a.due is null or b.due is null or a.from_advance <> b.from_advance or a.adjusted <> b.adjusted;
  if v_wrong > 0 or v_kept <> (p_payload -> 'shown' ->> 'kept')::numeric then
    raise exception 'record_receipt: The bills of this party changed. Look at them again' using errcode = '23514';
  end if;

  v_receipt := private.new_receipt(v_customer, v_date, v_amount, v_mode, v_ref, v_client);
  perform private.write_party_money(v_plan, v_receipt, v_date);

  return query select r.id, r.receipt_no, private.receipt_left(r.id)::text, private.party_advance(v_customer)::text, false
                 from public.receipts as r where r.id = v_receipt;
end;
$$;

-- Durga's Advance Post: what is left of the party's payments goes on what the party owes, today,
-- without new money.
create function public.advance_post(p_customer_id uuid)
returns table (used text, items integer, advance text)
language plpgsql
volatile
security definer
set search_path = ''
set default_transaction_isolation = 'read committed'
as $$
#variable_conflict use_column
declare
  v_plan jsonb;
begin
  if not private.is_staff() then
    raise exception 'advance_post: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'advance_post must run under read committed' using errcode = '25001';
  end if;
  if p_customer_id is null or not exists (select 1 from public.customers as c where c.id = p_customer_id) then
    raise exception 'advance_post: party not found' using errcode = '23503';
  end if;

  perform private.lock_party_money(p_customer_id);
  if private.party_advance(p_customer_id) <= 0 then
    raise exception 'advance_post: No Advance Payment' using errcode = '23514';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('place', m.place, 'bill', m.bill, 'source', m.source, 'amount', m.amount)
                            order by m.place), '[]'::jsonb)
    into v_plan
    from private.plan_party_money(p_customer_id, 0) as m;
  if jsonb_array_length(v_plan) = 0 then
    raise exception 'advance_post: Nothing is due' using errcode = '23514';
  end if;

  perform private.write_party_money(v_plan, null, private.today_ist());
  return query
    select (select sum((u ->> 'amount')::numeric) from jsonb_array_elements(v_plan) as u)::numeric(14,2)::text,
           (select count(distinct coalesce(u ->> 'bill', 'opening')) from jsonb_array_elements(v_plan) as u)::integer,
           private.party_advance(p_customer_id)::text;
end;
$$;

-- The owner deletes a payment, with a reason: all its money goes, the money used later from its
-- advance too, and every bill it was on owes again.
create function public.void_receipt(p_receipt_id uuid, p_reason text)
returns table (receipt_id uuid, receipt_no text, bills integer, advance text)
language plpgsql
volatile
security definer
set search_path = ''
set default_transaction_isolation = 'read committed'
as $$
#variable_conflict use_column
declare
  v_bills integer;
begin
  if not private.is_owner() then
    raise exception 'void_receipt: only the owner can delete a payment' using errcode = '42501';
  end if;
  v_bills := private.void_receipt_money(p_receipt_id, p_reason, 'void_receipt');
  return query select r.id, r.receipt_no, v_bills, private.party_advance(r.customer_id)::text
                 from public.receipts as r where r.id = p_receipt_id;
end;
$$;

-- The bill page records money for its own bill only: a payment of one bill, never more than it
-- owes, which may settle it short; no advance is used. Same signature as before 013.
create or replace function public.record_payment(p_payload jsonb)
returns table (payment_id uuid, amount_paid text, payment_status public.payment_status, replayed boolean)
language plpgsql
volatile
security definer
set search_path = ''
set default_transaction_isolation = 'read committed'
as $$
#variable_conflict use_column
declare
  v_invoice  public.invoices%rowtype;
  v_customer uuid;
  v_existing public.receipts%rowtype;
  v_use      public.payments%rowtype;
  v_uses     integer;
  v_client   uuid;
  v_amount   numeric;
  v_date     date;
  v_mode     public.payment_mode;
  v_ref      text;
  v_settles  boolean;
  v_receipt  uuid;
  v_payment  uuid;
begin
  if not private.is_staff() then
    raise exception 'record_payment: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'record_payment must run under read committed' using errcode = '25001';
  end if;

  v_client  := (p_payload ->> 'client_receipt_id')::uuid;
  v_amount  := (p_payload ->> 'amount')::numeric;
  v_settles := coalesce((p_payload ->> 'settles_invoice')::boolean, false);
  v_mode    := (p_payload ->> 'mode')::public.payment_mode;
  v_ref     := nullif(btrim(p_payload ->> 'reference'), '');
  if v_client is null or v_amount is null or v_amount <> round(v_amount, 2) then
    raise exception 'record_payment: a receipt needs an id and an amount with at most 2 decimals' using errcode = '22023';
  end if;
  if coalesce(p_payload ->> 'received_on', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'record_payment: received_on must be YYYY-MM-DD' using errcode = '22023';
  end if;
  v_date := (p_payload ->> 'received_on')::date;
  if v_date > private.today_ist() then
    raise exception 'record_payment: received_on cannot be in the future' using errcode = '22023';
  end if;

  -- The party first, then the bill: the order every writer of a party's money keeps.
  select i.customer_id into v_customer from public.invoices as i where i.id = (p_payload ->> 'invoice_id')::uuid;
  if not found then
    raise exception 'record_payment: invoice not found' using errcode = '23503';
  end if;
  perform private.lock_party_money(v_customer);
  select i.* into v_invoice from public.invoices as i where i.id = (p_payload ->> 'invoice_id')::uuid for update;

  select r.* into v_existing from public.receipts as r where r.client_receipt_id = v_client;
  if found then
    select p.* into v_use from public.payments as p
     where p.receipt_id = v_existing.id and not p.from_advance order by p.created_at limit 1;
    select count(*)::integer into v_uses from public.payments as p where p.receipt_id = v_existing.id and not p.from_advance;
    if v_uses <> 1
       or (v_use.invoice_id, v_existing.amount, v_existing.received_on, v_existing.mode, v_use.settles_invoice)
          is distinct from (v_invoice.id, v_amount, v_date, v_mode, v_settles) then
      raise exception 'record_payment: this receipt was already recorded with different details' using errcode = '23505';
    end if;
    return query select v_use.id, v_invoice.amount_paid::text, v_invoice.payment_status, true;
    return;
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'record_payment: invoice % is cancelled', v_invoice.invoice_no using errcode = '23514';
  end if;
  if v_invoice.amount_paid + v_amount > v_invoice.grand_total then
    raise exception 'record_payment: only % is due on %', v_invoice.grand_total - v_invoice.amount_paid,
      v_invoice.invoice_no using errcode = '23514';
  end if;
  if private.reference_used(v_customer, v_mode, v_ref) then
    raise exception 'record_payment: Payment Reference already Entered in Old Entry. Check Payment Ref.' using errcode = '23505';
  end if;

  v_receipt := private.new_receipt(v_customer, v_date, v_amount, v_mode, v_ref, v_client);
  insert into public.payments as p (receipt_id, invoice_id, client_receipt_id, amount, received_on, mode, reference, settles_invoice)
  values (v_receipt, v_invoice.id, v_client, v_amount, v_date, v_mode, v_ref, v_settles)
  returning p.id into v_payment;

  return query
    update public.invoices as i
       set amount_paid = i.amount_paid + v_amount,
           payment_status = case when v_settles or i.amount_paid + v_amount = i.grand_total
                                 then 'paid' else 'partial' end::public.payment_status
     where i.id = v_invoice.id
    returning v_payment, i.amount_paid::text, i.payment_status, false;
end;
$$;

-- Undo on the bill page: deletes the whole payment the money came with (it may be on other bills
-- too). Money put there from an advance goes only with the payment it came from.
create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns table (payment_id uuid, amount_paid text, payment_status public.payment_status)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_payment public.payments%rowtype;
  v_source  text;
begin
  if not private.is_owner() then
    raise exception 'void_payment: only the owner can void a receipt' using errcode = '42501';
  end if;
  select p.* into v_payment from public.payments as p where p.id = p_payment_id;
  if not found then
    raise exception 'void_payment: receipt not found' using errcode = '23503';
  end if;
  if v_payment.from_advance then
    select r.receipt_no into v_source from public.receipts as r where r.id = v_payment.receipt_id;
    raise exception 'void_payment: this money came from the advance of payment %; delete that payment', v_source
      using errcode = '23514';
  end if;
  perform private.void_receipt_money(v_payment.receipt_id, p_reason, 'void_payment');
  return query select p_payment_id, i.amount_paid::text, i.payment_status from public.invoices as i where i.id = v_payment.invoice_id;
end;
$$;


-- =============================================================================
-- 4. Triggers
-- =============================================================================
-- Money written without its payment (sync_invoice: money taken with the bill) gets one here.
create function private.payments_make_receipt()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_customer uuid;
begin
  if new.receipt_id is null then
    select i.customer_id into v_customer from public.invoices as i where i.id = new.invoice_id;
    if v_customer is null then
      raise exception 'Money on no bill must come with its payment' using errcode = '23502';
    end if;
    new.receipt_id := private.new_receipt(v_customer, new.received_on, new.amount, new.mode, new.reference, new.client_receipt_id);
  end if;
  return new;
end;
$$;

-- A payment never changes: it is deleted whole, once, and entered again.
create function private.receipts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.voided_at is not null
     or to_jsonb(new) - array['voided_at', 'void_reason', 'updated_at'] is distinct from to_jsonb(old) - array['voided_at', 'void_reason', 'updated_at'] then
    raise exception 'Payment % cannot be changed; delete it and enter it again', old.receipt_no using errcode = '23514';
  end if;
  return new;
end;
$$;

-- The Party Master's opening balance cannot go below what payments already cleared of it. As the
-- owner: a person editing the party reaches neither the lock nor the money of other screens.
create function private.customers_opening_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cleared numeric;
begin
  if new.opening_balance < old.opening_balance then
    perform private.lock_party_money(new.id);
    select coalesce(sum(p.amount), 0) into v_cleared
      from public.payments as p
      join public.receipts as r on r.id = p.receipt_id
     where r.customer_id = new.id and p.invoice_id is null and p.voided_at is null;
    if new.opening_balance < v_cleared then
      raise exception 'Opening Balance cannot be less than %: payments already cleared that much of it', v_cleared
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- The month of a payment; for money put on a bill or the opening balance also the month of the
-- bill and of the payment it came with (what is left of that payment changed).
create function private.receipts_mark_books()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.mark_books(null, array[new.received_on]);
  return null;
end;
$$;

create or replace function private.payments_mark_books()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.mark_books(new.invoice_id, array[
    new.received_on,
    (select i.invoice_date from public.invoices as i where i.id = new.invoice_id),
    (select r.received_on from public.receipts as r where r.id = new.receipt_id)]);
  return null;
end;
$$;

create trigger payments_make_receipt   before insert on public.payments for each row execute function private.payments_make_receipt();
create trigger receipts_guard          before update on public.receipts for each row execute function private.receipts_guard();
create trigger receipts_stamp          before insert or update on public.receipts for each row execute function private.stamp_row();
create trigger receipts_stamp_creator  before insert or update on public.receipts for each row execute function private.stamp_creator();
create trigger receipts_log            after update or delete on public.receipts for each row execute function private.log_change();
create trigger receipts_permanent      before delete or truncate on public.receipts for each statement execute function private.reject_change();
create trigger receipts_mark_books     after insert or update on public.receipts for each row execute function private.receipts_mark_books();
create trigger customers_opening_guard before update of opening_balance on public.customers
  for each row execute function private.customers_opening_guard();


-- =============================================================================
-- 5. What the screens read (as the caller, StudFlow users only; amounts as text)
-- =============================================================================
-- What a party owes, in the order money clears it, and what is left of its payments.
create function public.party_dues(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_answer jsonb;
begin
  if not private.is_staff() then
    raise exception 'party_dues: caller is not an active StudFlow user' using errcode = '42501';
  end if;

  with party as (
    select c.id, c.name, c.party_code, c.opening_balance,
           coalesce((select sum(p.amount)
                       from public.payments as p
                       join public.receipts as r on r.id = p.receipt_id
                      where r.customer_id = c.id and p.invoice_id is null and p.voided_at is null), 0) as cleared
      from public.customers as c
     where c.id = p_customer_id
  ), bills as (
    select i.id, i.invoice_no, i.invoice_date, i.bill_type, i.grand_total, i.amount_paid, i.grand_total - i.amount_paid as owed,
           row_number() over (order by i.invoice_date, i.fiscal_year, i.invoice_seq) as place
      from public.invoices as i
     where i.customer_id = p_customer_id and i.cancelled_at is null and i.payment_status <> 'paid'
       and i.grand_total > i.amount_paid
  ), leftovers as (
    select r.id, r.receipt_no, r.received_on, x.money_left,
           row_number() over (order by r.received_on, r.fiscal_year, r.receipt_seq) as place
      from public.receipts as r
     cross join lateral (
       select r.amount - coalesce((select sum(p.amount) from public.payments as p
                                    where p.receipt_id = r.id and p.voided_at is null), 0) as money_left) as x
     where r.customer_id = p_customer_id and r.voided_at is null and x.money_left > 0
  )
  select jsonb_build_object(
    'customer', jsonb_build_object('id', y.id, 'name', y.name, 'party_code', y.party_code),
    'opening', jsonb_build_object('amount', y.opening_balance::text,
                                  'cleared', y.cleared::numeric(14,2)::text,
                                  'due', greatest(y.opening_balance - y.cleared, 0)::numeric(14,2)::text),
    'bills', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', b.id, 'invoice_no', b.invoice_no, 'invoice_date', b.invoice_date, 'bill_type', b.bill_type,
                'grand_total', b.grand_total::text, 'amount_paid', b.amount_paid::text, 'due', b.owed::text)
                order by b.place), '[]'::jsonb) from bills as b),
    'leftovers', (select coalesce(jsonb_agg(jsonb_build_object(
                    'receipt_id', l.id, 'receipt_no', l.receipt_no, 'received_on', l.received_on, 'left', l.money_left::text)
                    order by l.place), '[]'::jsonb) from leftovers as l),
    'advance', (select coalesce(sum(l.money_left), 0)::numeric(14,2)::text from leftovers as l),
    'due', (greatest(y.opening_balance - y.cleared, 0) + coalesce((select sum(b.owed) from bills as b), 0))::numeric(14,2)::text)
    into v_answer
    from party as y;
  return v_answer;
end;
$$;

-- One payment and where its money went (Durga's Find).
create function public.receipt_found(p_receipt_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_answer jsonb;
begin
  if not private.is_staff() then
    raise exception 'receipt_found: caller is not an active StudFlow user' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', r.id, 'receipt_no', r.receipt_no, 'received_on', r.received_on, 'customer_id', r.customer_id,
    'customer', c.name, 'party_code', c.party_code, 'amount', r.amount::text, 'mode', r.mode, 'reference', r.reference,
    'voided', r.voided_at is not null, 'voided_at', r.voided_at, 'void_reason', r.void_reason,
    'kept', (case when r.voided_at is not null then 0
                  else r.amount - coalesce((select sum(p.amount) from public.payments as p
                                             where p.receipt_id = r.id and p.voided_at is null), 0)
             end)::numeric(14,2)::text,
    'uses', (select coalesce(jsonb_agg(jsonb_build_object(
               'invoice_id', u.invoice_id, 'invoice_no', i.invoice_no, 'invoice_date', i.invoice_date, 'bill_type', i.bill_type,
               'total', coalesce(i.grand_total, c.opening_balance)::text,
               'paid', coalesce(i.amount_paid, o.cleared)::numeric(14,2)::text,
               'amount', u.amount::text, 'from_advance', u.from_advance, 'received_on', u.received_on)
               order by u.invoice_id is not null, i.invoice_date, i.fiscal_year, i.invoice_seq, u.created_at), '[]'::jsonb)
               from public.payments as u
               left join public.invoices as i on i.id = u.invoice_id
              where u.receipt_id = r.id))
    into v_answer
    from public.receipts as r
    join public.customers as c on c.id = r.customer_id
   cross join lateral (
     select coalesce(sum(p.amount), 0) as cleared
       from public.payments as p
       join public.receipts as s on s.id = p.receipt_id
      where s.customer_id = c.id and p.invoice_id is null and p.voided_at is null) as o
   where r.id = p_receipt_id;
  return v_answer;
end;
$$;

-- "What came in": payments, found by number, party, reference or a bill they paid. The figures on
-- top leave deleted payments out.
create or replace function public.receipts_found(p_q text, p_month date, p_skip integer, p_take integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_like   text := '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_answer jsonb;
begin
  if not private.is_staff() then
    raise exception 'receipts_found: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_skip is null or p_skip < 0 or p_take is null or p_take not between 1 and 100 then
    raise exception 'receipts_found: not a list of these books' using errcode = '22023';
  end if;

  with found as (
    select r.id, r.receipt_no, r.fiscal_year, r.receipt_seq, r.received_on, r.customer_id, c.name as customer, c.party_code,
           r.amount, r.mode, r.reference, r.voided_at is not null as voided, r.created_at,
           case when r.voided_at is not null then 0
                else r.amount - coalesce((select sum(p.amount) from public.payments as p
                                           where p.receipt_id = r.id and p.voided_at is null), 0)
           end as kept
      from public.receipts as r
      join public.customers as c on c.id = r.customer_id
     where (p_month is null or (r.received_on >= p_month and r.received_on < (p_month + interval '1 month')::date))
       and (r.receipt_no ilike v_like or c.name ilike v_like or c.party_code ilike v_like or r.reference ilike v_like
            or exists (select 1 from public.payments as p join public.invoices as i on i.id = p.invoice_id
                        where p.receipt_id = r.id and i.invoice_no ilike v_like))
  ), page as (
    select f.*, row_number() over (order by f.received_on desc, f.created_at desc, f.fiscal_year desc, f.receipt_seq desc) as place
      from found as f
     order by place
     offset p_skip limit p_take
  )
  select jsonb_build_object(
    'receipts', (select count(*) from found as f where not f.voided),
    'total', (select coalesce(sum(f.amount) filter (where not f.voided), 0)::numeric(16,2)::text from found as f),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id, 'receipt_no', p.receipt_no, 'received_on', p.received_on, 'customer_id', p.customer_id,
               'customer', p.customer, 'party_code', p.party_code, 'amount', p.amount::text, 'mode', p.mode,
               'reference', p.reference, 'voided', p.voided, 'kept', p.kept::numeric(14,2)::text,
               'opening', exists (select 1 from public.payments as q where q.receipt_id = p.id and q.invoice_id is null),
               'bills', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'invoice_no', b.invoice_no)
                                                   order by b.invoice_date, b.fiscal_year, b.invoice_seq), '[]'::jsonb)
                           from (select distinct i.id, i.invoice_no, i.invoice_date, i.fiscal_year, i.invoice_seq
                                   from public.payments as q
                                   join public.invoices as i on i.id = q.invoice_id
                                  where q.receipt_id = p.id) as b))
               order by p.place), '[]'::jsonb) from page as p))
    into v_answer;
  return v_answer;
end;
$$;

-- balance = what was owed before this software and is not cleared yet (minus is what we owe them)
-- + what is left on bills that are not settled - what is left of the party's payments (advance).
create or replace function public.customer_balances(p_q text, p_sort text, p_today date, p_skip integer, p_take integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_like   text := '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_answer jsonb;
begin
  if not private.is_staff() then
    raise exception 'customer_balances: caller is not an active StudFlow user' using errcode = '42501';
  end if;
  if p_sort is null or p_sort not in ('name', 'owes') or p_today is null
     or p_skip is null or p_skip < 0 or p_take is null or p_take not between 1 and 100 then
    raise exception 'customer_balances: not a list of these books' using errcode = '22023';
  end if;

  with owed as (
    select i.customer_id, count(*) as bills, sum(i.grand_total - i.amount_paid) as on_bills,
           coalesce(sum(i.grand_total - i.amount_paid) filter (where i.due_date < p_today), 0) as overdue,
           min(i.due_date) filter (where i.due_date < p_today) as oldest
      from public.invoices as i
     where i.cancelled_at is null and i.payment_status <> 'paid'
     group by i.customer_id
  ), money as (
    select r.customer_id,
           coalesce(sum(u.on_opening), 0) as cleared,
           coalesce(sum(r.amount - coalesce(u.used, 0)) filter (where r.voided_at is null), 0) as advance
      from public.receipts as r
      left join (select p.receipt_id, sum(p.amount) as used, sum(p.amount) filter (where p.invoice_id is null) as on_opening
                   from public.payments as p
                  where p.voided_at is null
                  group by p.receipt_id) as u on u.receipt_id = r.id
     group by r.customer_id
  ), found as (
    select c.id, c.name, c.gstin, c.phone, c.state_code, c.is_sez, c.credit_days, c.address, c.opening_balance, c.is_active,
           coalesce(o.bills, 0) as bills, coalesce(o.on_bills, 0) as on_bills, coalesce(o.overdue, 0) as overdue, o.oldest,
           coalesce(m.advance, 0) as advance,
           c.opening_balance - coalesce(m.cleared, 0) as opening_due,
           c.opening_balance - coalesce(m.cleared, 0) + coalesce(o.on_bills, 0) - coalesce(m.advance, 0) as balance
      from public.customers as c
      left join owed as o on o.customer_id = c.id
      left join money as m on m.customer_id = c.id
     where c.search_text ilike v_like
  ), page as (
    select f.*, row_number() over (order by case when p_sort = 'owes' then f.balance end desc, f.name, f.id) as place
      from found as f
     order by place
     offset p_skip limit p_take
  )
  select jsonb_build_object(
    'customers', (select count(*) from found),
    'owing', (select count(*) filter (where f.balance > 0) from found as f),
    'balance', (select coalesce(sum(f.balance) filter (where f.balance > 0), 0)::numeric(16,2)::text from found as f),
    'overdue', (select coalesce(sum(f.overdue), 0)::numeric(16,2)::text from found as f),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'gstin', p.gstin, 'phone', p.phone, 'state_code', p.state_code, 'is_sez', p.is_sez,
               'credit_days', p.credit_days, 'address', p.address, 'opening_balance', p.opening_balance::text, 'is_active', p.is_active,
               'bills', p.bills, 'on_bills', p.on_bills::numeric(16,2)::text, 'overdue', p.overdue::numeric(16,2)::text,
               'oldest', p.oldest, 'opening_due', p.opening_due::numeric(16,2)::text, 'advance', p.advance::numeric(16,2)::text,
               'balance', p.balance::numeric(16,2)::text)
               order by p.place), '[]'::jsonb) from page as p))
    into v_answer;
  return v_answer;
end;
$$;


-- =============================================================================
-- 6. RLS and privileges (CLAUDE.md checklist)
-- =============================================================================
alter table public.receipts enable row level security;
create policy receipts_select on public.receipts for select to authenticated
  using ((select private.is_staff()));

revoke all on table public.receipts from anon, authenticated, service_role;
grant select on table public.receipts to authenticated, service_role;

revoke all on function private.lock_party_money(uuid), private.next_receipt_seq(text),
                       private.new_receipt(uuid, date, numeric, public.payment_mode, text, uuid),
                       private.reference_used(uuid, public.payment_mode, text), private.party_due_items(uuid),
                       private.party_leftovers(uuid), private.party_advance(uuid), private.receipt_left(uuid),
                       private.plan_party_money(uuid, numeric), private.write_party_money(jsonb, uuid, date),
                       private.void_receipt_money(uuid, text, text), private.payments_make_receipt(), private.receipts_guard(),
                       private.customers_opening_guard(), private.receipts_mark_books()
  from public, anon, authenticated, service_role;

revoke all on function public.record_receipt(jsonb), public.advance_post(uuid), public.void_receipt(uuid, text),
                       public.party_dues(uuid), public.receipt_found(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.record_receipt(jsonb), public.advance_post(uuid), public.void_receipt(uuid, text),
                          public.party_dues(uuid), public.receipt_found(uuid)
  to authenticated;

notify pgrst, 'reload schema';
