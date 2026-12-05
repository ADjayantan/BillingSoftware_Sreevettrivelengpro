import { z } from 'zod';
import { ApiError, body, mustAffect, parse, parseRow, route } from '@/lib/api/http';
import { DELIVERY_COLUMNS, challanOfCancelledBill, getChallan } from '@/lib/data';
import { booksLater } from '@/lib/month-books';
import { id } from '@/lib/schemas/common';
import { deliveryRow, deliveryUpdate } from '@/lib/schemas/invoices';

/** One challan for Durga's DC screen (specs/durga-dc-plan.md). */
export const GET = route<{ id: string }>(async ({ supabase, params }) => getChallan(supabase, parse(id, params.id)));

export const PATCH = route<{ id: string }>(async ({ request, supabase, params }) => {
  const sent = await body(request, z.record(z.string(), z.unknown()));
  // Only the keys that were sent: the schema's defaults must not overwrite the rest.
  const change = Object.fromEntries(Object.entries(parse(deliveryUpdate, sent)).filter(([key]) => key in sent));
  const challan = parse(id, params.id);
  // A screen may still show a challan whose bill was cancelled elsewhere since it opened.
  if (await challanOfCancelledBill(supabase, challan)) throw new ApiError(422, 'RULE_BROKEN', 'Delivery challan of a cancelled bill stays as it is');
  const changed = mustAffect(await supabase.from('deliveries').update(change).eq('id', challan).select(DELIVERY_COLUMNS));
  booksLater();
  return parseRow(deliveryRow, changed);
});
