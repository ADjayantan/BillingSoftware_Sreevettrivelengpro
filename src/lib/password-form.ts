/**
 * Durga's Password Change (specs/durga-password-plan.md): every sentence of the screen and of its route,
 * and the check of a new password. Pure: the screen checks before sending, the route checks again.
 */

/** Durga's two sentences, spelling corrected; StudFlow's own where Durga said nothing. */
export const PASS_SAY = {
  changed: 'User Password Changed Successfully',
  notMatched: 'New Password and Confirm Password Not Matched',
  empty: 'Type the New Password',
  tooShort: 'The password needs 8 or more letters, digits or signs',
  tooLong: 'The password is too long: 72 bytes at most (24 Tamil letters)',
  same: 'That is already the password. Nothing changed.',
  weak: 'The cloud finds this password too easy. Use a longer one, with letters and digits.',
  notHere: "The cloud's settings do not allow a password change here.",
  tooMany: 'Too Many Tries. Wait a few minutes, then try again.',
  needsInternet: 'Password change needs the internet. If you are not sure it changed, press Update again: it will say.',
  notChanged: 'The password did not change. Try again.',
  hint: '8 or more letters, digits or signs',
  othersOut: (who: string): string =>
    `Every other phone, PC or browser signed in as ${who} is now signed out. Sign in there with the new password.`,
} as const;

/** Who is signed in, as GET /api/signed-in answers: the group in capitals, as Durga shows it. */
export interface SignedIn {
  userName: string | null;
  group: string;
  email: string | null;
}

export const whoOf = (details: SignedIn | null): string => details?.userName ?? details?.email ?? 'this user';

export type PasswordProblem = {
  code: 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'NOT_MATCHED';
  say: string;
  focus: 'password' | 'confirm';
};

/** Counted as a person counts letters (code points), as Supabase counts its minimum. */
const MIN_LETTERS = 8;
/** Supabase keeps a bcrypt hash, which reads 72 bytes of UTF-8 at most, and refuses a longer password. */
const MAX_BYTES = 72;

/** The first thing wrong, and where the cursor goes; null when it may be sent. Nothing is trimmed: a space counts. */
export function passwordProblem(password: string, confirm: string): PasswordProblem | null {
  const at = (code: PasswordProblem['code'], say: string, focus: PasswordProblem['focus'] = 'password'): PasswordProblem => ({ code, say, focus });
  if (password === '') return at('EMPTY', PASS_SAY.empty);
  if ([...password].length < MIN_LETTERS) return at('TOO_SHORT', PASS_SAY.tooShort);
  if (new TextEncoder().encode(password).length > MAX_BYTES) return at('TOO_LONG', PASS_SAY.tooLong);
  if (password !== confirm) return at('NOT_MATCHED', PASS_SAY.notMatched, 'confirm');
  return null;
}
