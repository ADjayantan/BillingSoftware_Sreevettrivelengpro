import { z } from 'zod';
import { body, must, parseRow, query, route } from '@/lib/api/http';
import { findOrders } from '@/lib/data';
import { istDate } from '@/lib/india';
import { checkedOrder } from '@/lib/api/orders';
import { findQuery, orderInput, orderSaved } from '@/lib/schemas/orders';

/** Durga's Customer Order (017): the 50 newest orders, and a new one. Staff only. */
export const GET = route(async ({ request, supabase }) => ({ rows: await findOrders(supabase, query(request, findQuery).q, istDate(new Date())) }));

export const POST = route(async ({ request, supabase }) => {
  const input = await body(request, orderInput);
  const { client_order_id, order_date, customer_id } = input;
  const rows = must(await supabase.rpc('save_customer_order', { p_payload: { client_order_id, order_date, customer_id, ...checkedOrder(input) } }));
  return parseRow(z.array(orderSaved).length(1), rows)[0];
});
