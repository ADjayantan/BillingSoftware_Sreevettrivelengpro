import { z } from 'zod';
import { ApiError, body, must, mustAffect, parse, parseRow, route } from '@/lib/api/http';
import { DELIVERY_COLUMNS, challanOfCancelledBill, getChallan } from '@/lib/data';
import { booksLater } from '@/lib/month-books';
import { challanPayload } from '@/lib/order-draft';
import { id } from '@/lib/schemas/common';
import { cancelInput, deliveryRow, deliveryUpdate } from '@/lib/schemas/invoices';
import { challanEdit, challanSaved } from '@/lib/schemas/orders';

/** One challan for Durga's DC screen. */
export const GET = route<{ id: string }>(async ({ supabase, params }) => getChallan(supabase, parse(id, params.id)));

/** A challan's goods; its number, date and party stay. */
export const PUT = route<{ id: string }>(async ({ request, supabase, params }) => {
  const delivery_id = parse(id, params.id);
  const { lines } = await body(request, challanEdit);
  const rows = must(await supabase.rpc('save_challan', { p_payload: { delivery_id, lines: challanPayload(lines) } }));
  const saved = parseRow(z.array(challanSaved).length(1), rows)[0];
  booksLater();
  return saved;
});

/** How goods go and where they are: of a challan, or of a bill without one. */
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

/** Durga's Delete: cancelled, its number kept (GST). Refused while a bill has its lines. */
export const DELETE = route<{ id: string }>(async ({ request, supabase, params }) => {
  const { reason } = await body(request, cancelInput);
  const dc_no = parseRow(z.string(), must(await supabase.rpc('cancel_challan', { p_delivery_id: parse(id, params.id), p_reason: reason })));
  booksLater();
  return { dc_no };
});
