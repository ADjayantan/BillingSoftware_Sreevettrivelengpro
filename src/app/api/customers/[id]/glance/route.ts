import { z } from 'zod';
import { parse, query, route } from '@/lib/api/http';
import { customerGlance } from '@/lib/customer-glance';
import { istDate } from '@/lib/india';
import { id, isoDate } from '@/lib/schemas/common';

// `on`: the bill's date, whose Rate Master rates "Same items again" takes (014).
const kind = z.object({ type: z.enum(['supply', 'job_work']).default('supply'), on: isoDate.optional() });

export const GET = route<{ id: string }>(async ({ request, supabase, params }) => {
  const { type, on } = query(request, kind);
  const today = istDate(new Date());
  return customerGlance(supabase, parse(id, params.id), type, today, on ?? today);
});
