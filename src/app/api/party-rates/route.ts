import { body, must, parseRow, query, route } from '@/lib/api/http';
import { RATE_COLUMNS, RATE_PARTY_COLUMNS, listPartyRates } from '@/lib/data';
import { partyRateInput, partyRateRow, rateListQuery, rateParty } from '@/lib/schemas/rates';

/** Durga's Rate Master (014): an item's rates, and a new rate. Staff only (RLS); rates are never changed. */
export const GET = route(async ({ request, supabase }) => {
  const { item, page } = query(request, rateListQuery);
  return listPartyRates(supabase, item, page);
});

const savedColumns = partyRateRow.omit({ party: true });

/** The rate as the list shows it, so the screen can show it as found whatever page it falls on. */
export const POST = route(async ({ request, supabase }) => {
  const input = await body(request, partyRateInput);
  const saved = parseRow(savedColumns, must(await supabase.from('party_rates').insert(input).select(RATE_COLUMNS).single()));
  const party = parseRow(rateParty, must(await supabase.from('customers').select(RATE_PARTY_COLUMNS).eq('id', input.customer_id).single()));
  return { ...saved, party };
});
