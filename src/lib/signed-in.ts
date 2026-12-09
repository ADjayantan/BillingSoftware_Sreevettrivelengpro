import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, must, parseRow } from '@/lib/api/http';
import type { SignedIn } from '@/lib/password-form';
import { signedInRows } from '@/lib/schemas/password';

/**
 * Who is signed in (migration 016), for Durga's Password Change: an active person's own user name, group and
 * e-mail. Anyone else, a former or unlisted person still signed in, may do nothing here.
 */
export async function signedIn(supabase: SupabaseClient): Promise<SignedIn> {
  const [row] = parseRow(signedInRows, must(await supabase.rpc('signed_in_as')));
  if (!row) throw new ApiError(403, 'NOT_STAFF', 'You do not have access to do this');
  return { userName: row.user_name, group: row.user_group.toUpperCase(), email: row.email };
}
