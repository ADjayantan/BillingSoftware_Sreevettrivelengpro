'use server';

import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { LOGIN_SAY, loginKind } from '@/lib/login-form';
import { emailOfName } from '@/lib/login-names';
import { safeNext } from '@/lib/safe-next';
import { createClient } from '@/lib/supabase/server';

const credentials = z.object({
  email: z.email().max(200),
  password: z.string().min(1).max(200),
  next: z.string().default(''),
});

export async function signIn(_previous: string | null, form: FormData): Promise<string | null> {
  const input = credentials.safeParse(Object.fromEntries(form));
  if (!input.success) return 'Enter your email and password';
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: input.data.email, password: input.data.password });
  if (isAuthRetryableFetchError(error)) return 'The cloud is not answering. Try again in a minute.';
  if (error) return 'That email or password is not right';
  redirect(safeNext(input.data.next));
}

const byName = z.object({
  user: z.string().max(200).default(''),
  password: z.string().max(200).default(''),
  next: z.string().max(2000).default(''),
});

/**
 * Where the cursor goes after words: User Name, Password (emptied first, as after Durga's refusal),
 * or the Login button, with both boxes kept for another press.
 */
export type LoginAnswer = { say: string; focus: 'user' | 'password' | 'login' } | { go: string };

/**
 * Asked of Supabase for a name no one active has: the .invalid domain can never be an address. So
 * Supabase answers every name alike, also while it holds back tries, and a stranger cannot tell
 * which names exist.
 */
const NO_ONE = 'no-such-name@studflow.invalid';

/**
 * Durga's Login: a user name, or an e-mail, and the password. It answers where to go instead of
 * redirecting, so the window can also catch a press that never reached the server.
 */
export async function signInByName(form: FormData): Promise<LoginAnswer> {
  const refused: LoginAnswer = { say: LOGIN_SAY.check, focus: 'password' };
  const offline: LoginAnswer = { say: LOGIN_SAY.needsInternet, focus: 'login' };
  const input = byName.safeParse(Object.fromEntries(form));
  if (!input.success) return refused;
  const { user, password, next } = input.data;
  if (!user.trim()) return { say: LOGIN_SAY.check, focus: 'user' };
  if (!password) return refused;
  try {
    const typed = loginKind(user);
    let email = typed.kind === 'email' ? typed.email : NO_ONE;
    if (typed.kind === 'name') {
      const found = await emailOfName(typed.name);
      if ('unreachable' in found) return offline;
      email = found.email ?? NO_ONE;
    }
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (isAuthRetryableFetchError(error) || (error?.status ?? 0) >= 500) return offline;
    if (error?.status === 429) return { say: LOGIN_SAY.tooMany, focus: 'login' };
    if (error) return refused;
  } catch {
    return offline;
  }
  return { go: safeNext(next) };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}
