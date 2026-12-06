import { ApiError, parse, route } from '@/lib/api/http';
import { getReceipt } from '@/lib/data';
import { id } from '@/lib/schemas/common';

/** One payment and where its money went (Durga's Find). */
export const GET = route<{ id: string }>(async ({ supabase, params }) => {
  const receipt = await getReceipt(supabase, parse(id, params.id));
  if (!receipt) throw new ApiError(404, 'NOT_FOUND', 'Payment not found');
  return receipt;
});
