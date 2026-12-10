import { z } from 'zod';
import { body, must, parseRow, query, route } from '@/lib/api/http';
import { findChallans } from '@/lib/data';
import { istDate } from '@/lib/india';
import { booksLater } from '@/lib/month-books';
import { challanPayload } from '@/lib/order-draft';
import { challanInput, challanSaved, findQuery } from '@/lib/schemas/orders';

/** Durga's Delivery Challan (017): the 50 newest challans, and a new one, made before its bill. Staff only. */
export const GET = route(async ({ request, supabase }) => ({ rows: await findChallans(supabase, query(request, findQuery).q, istDate(new Date())) }));

export const POST = route(async ({ request, supabase }) => {
  const { lines, ...head } = await body(request, challanInput);
  const rows = must(await supabase.rpc('save_challan', { p_payload: { ...head, lines: challanPayload(lines) } }));
  const saved = parseRow(z.array(challanSaved).length(1), rows)[0];
  booksLater();
  return saved;
});
