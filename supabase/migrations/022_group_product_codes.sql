-- Existing single digits retain their category meaning. New codes can include
-- letters and leading zeroes, without changing group IDs or the items linked to them.
alter table public.item_groups
  drop constraint item_groups_product_code_check,
  alter column product_code drop default;
alter table public.item_groups
  alter column product_code type text using product_code::text,
  alter column product_code set default '2',
  add constraint item_groups_product_code_check
    check (product_code ~ '^[A-Z0-9][A-Z0-9._/| -]{0,39}$' and product_code = btrim(product_code));

notify pgrst, 'reload schema';
