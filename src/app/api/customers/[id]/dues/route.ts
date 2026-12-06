import { ApiError, parse, route } from '@/lib/api/http';
import { partyDues } from '@/lib/data';
import { id } from '@/lib/schemas/common';

/** What a party owes, in the order a payment clears it, and what is left of its payments. */
export const GET = route<{ id: string }>(async ({ supabase, params }) => {
  const dues = await partyDues(supabase, parse(id, params.id));
  if (!dues) throw new ApiError(404, 'NOT_FOUND', 'Party not found');
  return dues;
});
