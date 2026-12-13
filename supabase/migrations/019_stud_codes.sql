-- Shop codes are opt-in. Existing SKUs and product numbers stay unchanged.
alter table public.stud_items drop constraint stud_items_sku_code_check;
alter table public.stud_items add constraint stud_items_sku_code_check check (
  sku_code ~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$'
  or (length(sku_code) <= 40 and sku_code ~ '^[A-Z]+[|][0-9]+([.][0-9]+)?X[0-9]+([.][0-9]+)?[|][0-9]{3,}$')
);

-- Keep allocations even if an unused item is deleted. Never recycle a familiar code.
create table private.stud_code_register (
  metal_no integer not null check (metal_no > 0),
  grade text not null,
  serial_no integer not null check (serial_no > 0),
  code text not null unique,
  issued_at timestamptz not null default now(),
  primary key (grade, serial_no)
);
create index stud_code_metal_idx on private.stud_code_register (metal_no);
alter table private.stud_code_register enable row level security;
revoke all on private.stud_code_register from public, anon, authenticated, service_role;

create function private.metal_letter(n integer) returns text
language plpgsql immutable strict set search_path = '' as $$
declare
  letters text := '';
begin
  while n > 0 loop
    n := n - 1;
    letters := chr(65 + n % 26) || letters;
    n := n / 26;
  end loop;
  return letters;
end;
$$;
revoke all on function private.metal_letter(integer) from public, anon, authenticated, service_role;

-- Reading the list or cancelling a form consumes no numbers.
create function public.stud_code_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise insufficient_privilege; end if;
  return (
    with grades as (
      select distinct regexp_replace(trim(material_grade), ' +', ' ', 'g') as grade
        from public.stud_items where material_grade is not null
      union select grade from private.stud_code_register
    ), items as (
      select * from public.stud_items where diameter_mm is not null and is_active
    ), choices as (
      select g.grade, coalesce(private.metal_letter(max(r.metal_no)), '') as letter,
             coalesce(max(r.serial_no), 0) + 1 as serial
      from grades g left join private.stud_code_register r using (grade) group by g.grade
    )
    select jsonb_build_object(
      'metals', coalesce((select jsonb_agg(to_jsonb(c) order by grade) from choices c), '[]'::jsonb),
      'sizes', coalesce((select jsonb_agg(jsonb_build_array(trim_scale(length_mm)::text, trim_scale(diameter_mm)::text)
                        order by length_mm, diameter_mm) from (select distinct length_mm, diameter_mm from items) sizes), '[]'::jsonb),
      'names', (select array(select distinct name from items where name is not null order by name)),
      'threads', (select array(select distinct thread_type from items order by thread_type)),
      'hsn', (select array(select distinct hsn_sac from items order by hsn_sac)),
      'gst', (select array(select trim_scale(n)::text from (select distinct gst_rate_percent n from items) g order by n)),
      'piece', (select array(select trim_scale(n)::text from (select distinct default_rate_per_piece n from items where default_rate_per_piece is not null) p order by n)),
      'kg', (select array(select trim_scale(n)::text from (select distinct default_rate_per_kg n from items where default_rate_per_kg is not null) k order by n)),
      'next', private.metal_letter((select coalesce(max(metal_no), 0) + 1 from private.stud_code_register))
    )
  );
end;
$$;
revoke all on function public.stud_code_options() from public, anon, authenticated, service_role;
grant execute on function public.stud_code_options() to authenticated;

create function private.issue_stud_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  metal integer;
  seq integer;
  expected text;
begin
  if tg_op = 'UPDATE' and strpos(old.sku_code, '|') > 0 then
    if (new.sku_code, new.material_grade, new.length_mm, new.diameter_mm)
      is distinct from (old.sku_code, old.material_grade, old.length_mm, old.diameter_mm) then
      raise exception 'stud_code: Use New for a different metal or size. This item already has a code.' using errcode = '23514';
    end if;
    return new;
  end if;
  if coalesce(strpos(new.sku_code, '|'), 0) = 0 then return new; end if;
  if not private.is_staff() then raise insufficient_privilege; end if;
  new.material_grade := regexp_replace(upper(trim(new.material_grade)), ' +', ' ', 'g');
  -- Validate the preview and reserve both numbers in the item transaction.
  -- A stale preview must never silently change the code the operator confirmed.
  perform pg_advisory_xact_lock(19019, 1);
  select max(metal_no), coalesce(max(serial_no), 0) + 1 into metal, seq
    from private.stud_code_register where grade = new.material_grade;
  if metal is null then
    select coalesce(max(metal_no), 0) + 1 into metal from private.stud_code_register;
  end if;
  expected := private.metal_letter(metal) || '|' || trim_scale(new.length_mm)::text
    || 'X' || trim_scale(new.diameter_mm)::text || '|' || lpad(seq::text, greatest(3, length(seq::text)), '0');
  if expected is null or new.sku_code <> expected then
    raise exception 'stud_code: The code is out of date. Choose Build code again before saving.' using errcode = '23514';
  end if;
  insert into private.stud_code_register (metal_no, grade, serial_no, code)
    values (metal, new.material_grade, seq, expected);
  return new;
end;
$$;
revoke all on function private.issue_stud_code() from public, anon, authenticated, service_role;
create trigger stud_items_issue_code before insert or update on public.stud_items
  for each row execute function private.issue_stud_code();

notify pgrst, 'reload schema';
