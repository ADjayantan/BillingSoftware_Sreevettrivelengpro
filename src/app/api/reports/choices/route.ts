import { query, route } from '@/lib/api/http';
import { istDate } from '@/lib/india';
import { reportChoices } from '@/lib/reports';
import { choicesQuery } from '@/lib/schemas/reports';

/** One of Durga's drop-downs for From and To: the year's numbers, or every party or product, in order. */
export const GET = route(async ({ request, supabase }) => {
  const { list } = query(request, choicesQuery);
  return { choices: await reportChoices(supabase, list, istDate(new Date())) };
});
