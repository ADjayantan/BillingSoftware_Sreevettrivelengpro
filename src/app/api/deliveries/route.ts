import { query, route } from '@/lib/api/http';
import { findChallans } from '@/lib/data';
import { istDate } from '@/lib/india';
import { challansQuery } from '@/lib/schemas/invoices';

/** Durga's list of challans (specs/durga-dc-plan.md): by DC number, party code, or a bill's words; 50 newest. */
export const GET = route(async ({ request, supabase }) => findChallans(supabase, query(request, challansQuery).q, istDate(new Date())));
