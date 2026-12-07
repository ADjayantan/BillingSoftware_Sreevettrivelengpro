import { mustAffect, parse, route } from '@/lib/api/http';
import { id } from '@/lib/schemas/common';

/** A wrong rate is deleted and typed again, as in Durga; the edit log keeps the old row. */
export const DELETE = route<{ id: string }>(async ({ supabase, params }) => {
  mustAffect(await supabase.from('party_rates').delete().eq('id', parse(id, params.id)).select('id'));
  return { deleted: true };
});
