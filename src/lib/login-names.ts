import 'server-only';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';

// Durga's Login (specs/durga-login-plan.md): the e-mail of a user name, found by migration 015's
// login_email. The only use of the secret key at sign-in; the e-mail never leaves the server.

export type NameLookup = { email: string } | { email: null } | { unreachable: true };

/** Null, or an address as Supabase keeps it. Not a strict pattern: that could refuse an address Supabase took. */
const reply = z.string().max(320).includes('@').nullable();

/** The e-mail of an active user's name, null when no one active has it. */
export async function emailOfName(name: string): Promise<NameLookup> {
  try {
    const { data, error } = await createAdminClient().rpc('login_email', { p_user_name: name });
    if (error) return { unreachable: true };
    const email = reply.safeParse(data);
    return email.success ? { email: email.data } : { unreachable: true };
  } catch {
    return { unreachable: true };
  }
}
