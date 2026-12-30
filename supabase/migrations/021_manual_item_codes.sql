-- Keep existing codes and their history, and retire the automatic shop-code builder.
drop trigger stud_items_issue_code on public.stud_items;
drop function private.issue_stud_code();
drop function public.stud_code_options();
drop function private.metal_letter(integer);

create table private.item_code_history (
  code text primary key check (code = upper(btrim(code)) and char_length(code) between 1 and 40),
  -- No FK: an unused item may be deleted while its code remains reserved.
  item_id uuid,
  first_used_at timestamptz not null default now()
);
alter table private.item_code_history enable row level security;
revoke all on private.item_code_history from public, anon, authenticated, service_role;

-- Refuse ambiguous historical data rather than silently merging two products.
do $$ begin
  if exists (select 1 from public.stud_items group by upper(btrim(sku_code)) having count(*) > 1) then
    raise exception 'Reconcile duplicate item codes before applying this migration';
  end if;
end $$;

insert into private.item_code_history (code, item_id)
select upper(btrim(sku_code)), id from public.stud_items;
insert into private.item_code_history (code, first_used_at)
select upper(btrim(code)), issued_at from private.stud_code_register
on conflict (code) do nothing;

-- Codes removed or renamed before this upgrade can also be recovered from the edit log.
insert into private.item_code_history (code, item_id, first_used_at)
select upper(btrim(snapshot ->> 'sku_code')), row_id, logged_at
from private.audit_log
cross join lateral (values (old_row), (new_row)) snapshots(snapshot)
where table_name = 'public.stud_items'
  and char_length(btrim(snapshot ->> 'sku_code')) between 1 and 40
order by logged_at desc
on conflict (code) do nothing;

-- Keep the format and 40-character limit already enforced by migration 019.

create function private.reserve_item_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('anon', 'authenticated', 'service_role') and not private.is_staff() then
    raise exception 'new row violates row-level security policy for table "stud_items"' using errcode = '42501';
  end if;
  new.sku_code := upper(btrim(new.sku_code));
  -- The earlier identify trigger supplies the internal Product ID for legacy clients.
  -- History's primary key serializes competing saves for the same code across devices.
  insert into private.item_code_history (code, item_id) values (new.sku_code, new.id)
  on conflict (code) do nothing;
  -- An upsert first runs INSERT triggers even for an existing product. Only an
  -- item still present can keep its own reservation, never a recreated row.
  if not found and not exists (
    select 1 from private.item_code_history h
    join public.stud_items i on i.id = h.item_id
    where h.code = new.sku_code and h.item_id = new.id
  ) then
    raise exception 'duplicate key value violates unique constraint "stud_items_sku_code_key"'
      using errcode = '23505', constraint = 'stud_items_sku_code_key';
  end if;
  return new;
end;
$$;
revoke all on function private.reserve_item_code() from public, anon, authenticated, service_role;
create trigger stud_items_reserve_code before insert or update of sku_code on public.stud_items
  for each row execute function private.reserve_item_code();

notify pgrst, 'reload schema';
