import { body, must, mustAffect, parse, parseRow, query, route } from '@/lib/api/http';
import { STUD_COLUMNS, ratesOn, studRecord } from '@/lib/data';
import { istDate } from '@/lib/india';
import { pricedFor } from '@/lib/party-rates';
import { id } from '@/lib/schemas/common';
import { studItemInput, studItemRow } from '@/lib/schemas/masters';
import { partyOn } from '@/lib/schemas/rates';

export const GET = route<{ id: string }>(async ({ request, supabase, params }) => {
  const stud = parseRow(studItemRow, must(await supabase.from('stud_items').select(STUD_COLUMNS).eq('id', parse(id, params.id)).single()));
  // AI fill picks a product for a bill: priced as the bill's party buys it on the bill's date (014).
  const { party, on } = query(request, partyOn);
  return party ? pricedFor(stud, await ratesOn(supabase, party, on ?? istDate(new Date()), [stud.id])) : stud;
});

export const PUT = route<{ id: string }>(async ({ request, supabase, params }) => {
  const record = studRecord(await body(request, studItemInput));
  return parseRow(studItemRow, mustAffect(await supabase.from('stud_items').update(record).eq('id', parse(id, params.id)).select(STUD_COLUMNS)));
});

export const DELETE = route<{ id: string }>(async ({ supabase, params }) => {
  mustAffect(await supabase.from('stud_items').delete().eq('id', parse(id, params.id)).select('id'));
  return { deleted: true };
});
