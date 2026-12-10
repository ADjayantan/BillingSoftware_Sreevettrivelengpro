import { z } from 'zod';
import { body, must, parse, parseRow, route } from '@/lib/api/http';
import { getOrder } from '@/lib/data';
import { checkedOrder } from '@/lib/api/orders';
import { id } from '@/lib/schemas/common';
import { orderEdit, orderSaved } from '@/lib/schemas/orders';

export const GET = route<{ id: string }>(async ({ supabase, params }) => getOrder(supabase, parse(id, params.id)));

/** Its number, date and party stay. */
export const PUT = route<{ id: string }>(async ({ request, supabase, params }) => {
  const order_id = parse(id, params.id);
  const rows = must(await supabase.rpc('save_customer_order', { p_payload: { order_id, ...checkedOrder(await body(request, orderEdit)) } }));
  return parseRow(z.array(orderSaved).length(1), rows)[0];
});

/** Gone, not cancelled: an order is no GST document. Refused once something went out on it. */
export const DELETE = route<{ id: string }>(async ({ supabase, params }) => ({
  order_no: parseRow(z.string(), must(await supabase.rpc('delete_customer_order', { p_order_id: parse(id, params.id) }))),
}));
