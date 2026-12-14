// Durga's Password Change on the server (specs/durga-password-plan.md, task 3): who is signed in, and a
// new password for that person. Real Zod, real supabase-js and real SQL (PGlite) for who is signed in;
// Supabase's own password change is played, as tests/login-names.test.ts plays its sign-in, with
// supabase-js's own error classes. Its HTTP side is played by the practice copy (local-check.mjs).
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  AuthWeakPasswordError,
  createClient as createSupabase,
  type AuthError,
} from '@supabase/supabase-js';
import { PASS_SAY } from '@/lib/password-form';
import { ACTORS, USERS, createTestDb, queryAs, type Actor } from '../db/harness';
import { pgliteFetch } from '../support/postgrest';

let db: PGlite;
let actor: Actor = ACTORS.owner;

/** What Supabase's password change was given, and what it answers this time. */
let given: unknown[] = [];
let refusal: AuthError | null = null;

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const client = createSupabase('http://localhost', 'sb_publishable_test', {
      global: { fetch: pgliteFetch(db, () => actor) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    client.auth.getClaims = (async () => ({ data: { claims: {} }, error: null })) as unknown as typeof client.auth.getClaims;
    client.auth.updateUser = (async (attributes: unknown) => {
      given.push(attributes);
      return refusal ? { data: { user: null }, error: refusal } : { data: { user: { id: 'someone' } }, error: null };
    }) as unknown as typeof client.auth.updateUser;
    return client;
  },
}));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
interface Reply {
  status: number;
  raw: string;
  data?: unknown;
  error?: { code: string; message: string };
}
async function call(handler: unknown, options: { json?: unknown; body?: string; type?: string; as?: Actor } = {}): Promise<Reply> {
  actor = options.as ?? ACTORS.owner;
  const sent = options.json === undefined ? options.body : JSON.stringify(options.json);
  const request = new Request('http://localhost/api/x', {
    method: sent === undefined ? 'GET' : 'POST',
    ...(sent === undefined ? {} : { headers: { 'content-type': options.type ?? 'application/json' }, body: sent }),
  });
  const response = await (handler as Handler)(request, { params: Promise.resolve({}) });
  const raw = await response.text();
  return { status: response.status, raw, ...(JSON.parse(raw) as Omit<Reply, 'status' | 'raw'>) };
}

const signedInRoute = async () => (await import('@/app/api/signed-in/route')).GET;
const passwordRoute = async () => (await import('@/app/api/password/route')).POST;

/** What the go-live line does in the SQL editor. */
const giveName = (whom: keyof typeof USERS, name: string | null): Promise<unknown> =>
  queryAs(db, ACTORS.sqlEditor, 'update private.app_users set user_name = $1 where user_id = $2', [name, USERS[whom].id]);

const SECRET = 'Durga 2026 secret';
/** Supabase's own message: it never reaches a reply. */
const OWN = 'SUPABASE OWN WORDS';

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe('who is signed in (GET /api/signed-in)', () => {
  it('tells an active person who they are, the group in capitals', async () => {
    const get = await signedInRoute();
    expect(await call(get, { as: ACTORS.owner })).toMatchObject({ status: 200, data: { userName: 'OWNER', group: 'OWNER', email: 'owner@studflow.test' } });
    expect(await call(get, { as: ACTORS.staff })).toMatchObject({ status: 200, data: { userName: 'OFFICE', group: 'STAFF', email: 'staff@studflow.test' } });
  });

  it('gives no user name for a person without one', async () => {
    await giveName('staff', null);
    try {
      expect((await call(await signedInRoute(), { as: ACTORS.staff })).data).toEqual({ userName: null, group: 'STAFF', email: 'staff@studflow.test' });
    } finally {
      await giveName('staff', 'OFFICE');
    }
  });

  it('tells nobody else', async () => {
    for (const as of [ACTORS.former, ACTORS.stranger]) {
      expect(await call(await signedInRoute(), { as })).toMatchObject({ status: 403, error: { code: 'NOT_STAFF', message: 'You do not have access to do this' } });
    }
  });
});

describe('a new password (POST /api/password)', () => {
  let spies: MockInstance[] = [];
  beforeEach(() => {
    given = [];
    refusal = null;
    spies = (['log', 'info', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level));
  });
  afterEach(() => {
    // Whatever a test did, the password reached no log.
    const logged = spies.flatMap((spy) => spy.mock.calls.flat()).map((part) => (part instanceof Error ? `${part.name} ${part.message}` : typeof part === 'string' ? part : JSON.stringify(part)));
    expect(logged.join(' ')).not.toContain(SECRET);
    for (const spy of spies) spy.mockRestore();
  });

  it('changes the password of the person signed in', async () => {
    const reply = await call(await passwordRoute(), { json: { password: SECRET, confirm: SECRET } });
    expect(reply).toMatchObject({ status: 201, data: { changed: true } });
    expect(given).toEqual([{ password: SECRET }]);
    expect(reply.raw).not.toContain(SECRET);
  });

  it('sends the password exactly as typed', async () => {
    const typed = '  பாஸ்வேர்டு 1 ';
    expect((await call(await passwordRoute(), { json: { password: typed, confirm: typed }, as: ACTORS.staff })).status).toBe(201);
    expect(given).toEqual([{ password: typed }]);
  });

  it.each([
    ['nothing typed', '', '', 'EMPTY', 'Type the New Password'],
    ['7 letters', 'Durga26', 'Durga26', 'TOO_SHORT', 'The password needs 8 or more letters, digits or signs'],
    ['73 bytes', 'a'.repeat(73), 'a'.repeat(73), 'TOO_LONG', 'The password is too long: 72 bytes at most (24 Tamil letters)'],
    ['two passwords', SECRET, `${SECRET}!`, 'NOT_MATCHED', 'New Password and Confirm Password Not Matched'],
  ])('checks the boxes before asking Supabase: %s', async (_, password, confirm, code, message) => {
    const reply = await call(await passwordRoute(), { json: { password, confirm } });
    expect(reply).toMatchObject({ status: 400, error: { code, message } });
    expect(given).toEqual([]);
    expect(reply.raw).not.toContain(SECRET);
  });

  it('asks Supabase only for an active person', async () => {
    for (const as of [ACTORS.former, ACTORS.stranger]) {
      expect(await call(await passwordRoute(), { json: { password: SECRET, confirm: SECRET }, as })).toMatchObject({ status: 403, error: { code: 'NOT_STAFF' } });
    }
    expect(given).toEqual([]);
  });

  it.each([
    ['the same password', () => new AuthApiError(OWN, 422, 'same_password'), 422, 'SAME_PASSWORD', PASS_SAY.same],
    ['a weak password', () => new AuthWeakPasswordError(OWN, 422, ['pwned']), 422, 'WEAK_PASSWORD', PASS_SAY.weak],
    ['Secure password change switched on', () => new AuthApiError(OWN, 400, 'reauthentication_needed'), 403, 'NOT_ALLOWED_HERE', PASS_SAY.notHere],
    ['Require current password switched on', () => new AuthApiError(OWN, 400, 'current_password_required'), 403, 'NOT_ALLOWED_HERE', PASS_SAY.notHere],
    ['a wrong current password', () => new AuthApiError(OWN, 400, 'current_password_invalid'), 403, 'NOT_ALLOWED_HERE', PASS_SAY.notHere],
    ['too many tries', () => new AuthApiError(OWN, 429, 'over_request_rate_limit'), 429, 'TOO_MANY', PASS_SAY.tooMany],
    ['no internet', () => new AuthRetryableFetchError(OWN, 0), 503, 'UNAVAILABLE', PASS_SAY.needsInternet],
    ['a gateway not answering', () => new AuthRetryableFetchError(OWN, 503), 503, 'UNAVAILABLE', PASS_SAY.needsInternet],
    ['the cloud failing', () => new AuthApiError(OWN, 500, 'unexpected_failure'), 503, 'UNAVAILABLE', PASS_SAY.needsInternet],
    ['a session ended elsewhere', () => new AuthSessionMissingError(), 401, 'UNAUTHENTICATED', 'Sign in again'],
    ['a session ended, found at its refresh', () => new AuthApiError(OWN, 400, 'refresh_token_not_found'), 401, 'UNAUTHENTICATED', 'Sign in again'],
    ['anything else', () => new AuthApiError(OWN, 403, 'insufficient_aal'), 400, 'NOT_CHANGED', PASS_SAY.notChanged],
  ])("puts Supabase's refusal in our words: %s", async (_, make, status, code, message) => {
    refusal = make();
    const reply = await call(await passwordRoute(), { json: { password: SECRET, confirm: SECRET } });
    expect(reply).toMatchObject({ status, error: { code, message } });
    expect(given).toEqual([{ password: SECRET }]);
    expect(reply.raw).not.toContain(SECRET);
    expect(reply.raw).not.toContain(OWN);
  });

  it.each([
    ['numbers for words', { json: { password: 1, confirm: 1 } }, 400, 'INVALID'],
    ['a password of 201 letters', { json: { password: 'a'.repeat(201), confirm: 'a'.repeat(201) } }, 400, 'INVALID'],
    ['plain text', { body: SECRET, type: 'text/plain' }, 415, 'UNSUPPORTED'],
    ['JSON that does not parse', { body: `{"password": "${SECRET}"` }, 400, 'INVALID'],
  ])('refuses a body that is not two short strings: %s', async (_, options, status, code) => {
    const reply = await call(await passwordRoute(), options);
    expect(reply).toMatchObject({ status, error: { code } });
    expect(given).toEqual([]);
    expect(reply.raw).not.toContain(SECRET);
  });

  it('never holds the secret key', () => {
    for (const file of ['src/app/api/password/route.ts', 'src/app/api/signed-in/route.ts', 'src/lib/signed-in.ts']) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/supabase\/admin|SUPABASE_SECRET_KEY/);
    }
  });
});
