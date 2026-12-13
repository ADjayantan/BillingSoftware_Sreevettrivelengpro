import { z } from 'zod';
import { body, must, parseRow, query, route } from '@/lib/api/http';
import { ITEM_GROUP_COLUMNS, listItemGroups } from '@/lib/data';
import { itemGroupInput, itemGroupRow } from '@/lib/schemas/masters';

const groupQuery = z.object({ q: z.string().trim().max(40).default('') });

export const GET = route(async ({ request, supabase }) => {
  const { q } = query(request, groupQuery);
  return { rows: await listItemGroups(supabase, q) };
});

export const POST = route(async ({ request, supabase }) => {
  const input = await body(request, itemGroupInput);
  return parseRow(itemGroupRow, must(await supabase.from('item_groups').insert(input).select(ITEM_GROUP_COLUMNS).single()));
});
