// Durga's Login (specs/durga-login-plan.md): its words, and how what was typed in User Name is
// read. Pure, with no secret: the window and the server's sign-in both use it.

/** Durga's sentence for every refusal, and StudFlow's own words where Durga said nothing. */
export const LOGIN_SAY = {
  check: 'Check Username or Password for Sign in',
  needsInternet: 'Login needs the internet',
  tooMany: 'Too Many Tries. Wait a Few Minutes and Try Again',
  exitInBrowser: 'Close the browser tab to leave',
} as const;

/**
 * Durga's User Name box turns letters to capitals as they are typed. Only a to z: the text keeps
 * its length, so the cursor stays where it was (toUpperCase would turn 'ß' into 'SS').
 */
export function capitals(typed: string): string {
  return typed.replace(/[a-z]+/g, (letters) => letters.toUpperCase());
}

export type LoginKind = { kind: 'email'; email: string } | { kind: 'name'; name: string } | { kind: 'none' };

/** One @ with text on both sides, no spaces. Supabase decides whether the address is real. */
const EMAIL = /^[^\s@]+@[^\s@]+$/;
/** The shape migration 015 keeps: capitals and digits, single spaces, at most 15. */
const NAME = /^[A-Z0-9]+( [A-Z0-9]+)*$/;
const NAME_MOST = 15;

/** User Name takes a name, or the e-mail of someone who has no name yet. */
export function loginKind(typed: string): LoginKind {
  const text = typed.trim();
  if (EMAIL.test(text)) return { kind: 'email', email: text.toLowerCase() };
  const name = capitals(text.replace(/\s+/g, ' '));
  return NAME.test(name) && name.length <= NAME_MOST ? { kind: 'name', name } : { kind: 'none' };
}
