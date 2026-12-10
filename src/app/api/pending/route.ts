import { query, route } from '@/lib/api/http';
import { pendingLines } from '@/lib/data';
import { pendingQuery } from '@/lib/schemas/orders';

/** Durga's Pending Details: what a party's challans (DC) or orders (ORDER) have left. Staff only. */
export const GET = route(async ({ request, supabase }) => ({ rows: await pendingLines(supabase, query(request, pendingQuery)) }));
