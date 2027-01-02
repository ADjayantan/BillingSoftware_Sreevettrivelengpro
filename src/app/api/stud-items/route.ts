import { body, must, parseRow, query, route } from '@/lib/api/http';
import { STUD_COLUMNS, listStudItems, ratesOn, studRecord } from '@/lib/data';
import { istDate } from '@/lib/india';
import { pricedFor } from '@/lib/party-rates';
import { studItemInput, studItemRow } from '@/lib/schemas/masters';
import { pricedQuery } from '@/lib/schemas/rates';

export const GET = route(async ({ request, supabase }) => {
  const { q, page, party, on, group, active, exact } = query(request, pricedQuery);
  const found = await listStudItems(supabase, q, page, group, active === '1', exact === '1');
  if (!party) return found;
  // A bill's products, as its party buys them on the bill's date (014, Durga's Rate Master).
  const rates = await ratesOn(supabase, party, on ?? istDate(new Date()), found.rows.map((row) => row.id));
  return { ...found, rows: found.rows.map((row) => pricedFor(row, rates)) };
});

export const POST = route(async ({ request, supabase }) => {
  const record = studRecord(await body(request, studItemInput));
  return parseRow(studItemRow, must(await supabase.from('stud_items').insert(record).select(STUD_COLUMNS).single()));
});
