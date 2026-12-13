import { body, must, mustAffect, parse, parseRow, route } from '@/lib/api/http';
import { ITEM_GROUP_COLUMNS } from '@/lib/data';
import { id } from '@/lib/schemas/common';
import { itemGroupInput, itemGroupRow } from '@/lib/schemas/masters';

export const GET = route<{ id: string }>(async ({ supabase, params }) =>
  parseRow(itemGroupRow, must(await supabase.from('item_groups').select(ITEM_GROUP_COLUMNS).eq('id', parse(id, params.id)).single())),
);

export const PUT = route<{ id: string }>(async ({ request, supabase, params }) => {
  const input = await body(request, itemGroupInput);
  return parseRow(itemGroupRow, mustAffect(await supabase.from('item_groups').update(input).eq('id', parse(id, params.id)).select(ITEM_GROUP_COLUMNS)));
});

export const DELETE = route<{ id: string }>(async ({ supabase, params }) => {
  mustAffect(await supabase.from('item_groups').delete().eq('id', parse(id, params.id)).select('id'));
  return { deleted: true };
});
