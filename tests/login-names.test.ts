// Durga's Login on the server (specs/durga-login-plan.md): a user name becomes its e-mail through
// migration 015's login_email, asked with the secret key, then Supabase signs in. Real supabase-js
// and real SQL for the lookup; only Supabase's own sign-in is played, by a stand-in.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { AuthApiError, AuthRetryableFetchError, createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js';
import { signInByName, type LoginAnswer } from '@/app/login/actions';
import { LOGIN_SAY } from '@/lib/login-form';
import { emailOfName } from '@/lib/login-names';
import { ACTORS, USERS, createTestDb } from './db/harness';
import { pgliteFetch } from './support/postgrest';

let db: PGlite;

/** Supabase's sign-in, played: the seeded people with the password 'pw' get in, no one else. */
type Credentials = { email: string; password: string };
let tries: Credentials[] = [];
const invalid = () => ({ data: { user: null, session: null }, error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials') });
let answer: (credentials: Credentials) => { data: unknown; error: unknown };
const supabaseAnswers = (credentials: Credentials) =>
  [USERS.owner.email, USERS.staff.email].includes(credentials.email as never) && credentials.password === 'pw'
    ? { data: { user: { id: 'someone' }, session: {} }, error: null }
    : invalid();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const supabase = createSupabase('http://localhost', 'sb_publishable_test', { auth: { persistSession: false, autoRefreshToken: false } });
    supabase.auth.signInWithPassword = (async (credentials: Credentials) => {
      tries.push(credentials);
      return answer(credentials);
    }) as unknown as typeof supabase.auth.signInWithPassword;
    return supabase;
  },
}));

/** The secret-key client: the server's own role on the test database, unless a test breaks it. */
const serverClient = (): SupabaseClient =>
  createSupabase('http://localhost', 'sb_secret_test', {
    global: { fetch: pgliteFetch(db, () => ACTORS.service) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
let admin: () => SupabaseClient;
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin() }));

const form = (user: string, password = 'pw', next = ''): FormData => {
  const data = new FormData();
  data.set('user', user);
  data.set('password', password);
  data.set('next', next);
  return data;
};

/** Every answer of this file, to prove that none of them carries an e-mail. */
const answers: LoginAnswer[] = [];
async function signIn(user: string, password = 'pw', next = ''): Promise<LoginAnswer> {
  const result = await signInByName(form(user, password, next));
  answers.push(result);
  return result;
}

const REFUSED = { say: LOGIN_SAY.check, focus: 'password' };

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

beforeEach(() => {
  tries = [];
  answer = supabaseAnswers;
  admin = serverClient;
});

describe('the e-mail of a user name', () => {
  it('is found with the secret key, for an active name only', async () => {
    expect(await emailOfName('OFFICE')).toEqual({ email: USERS.staff.email });
    expect(await emailOfName('NOBODY')).toEqual({ email: null });
    expect(await emailOfName('FORMER')).toEqual({ email: null });
  });

  it('is not reachable when the database refuses or answers something else', async () => {
    admin = () => createSupabase('http://localhost', 'sb_publishable_test', {
      global: { fetch: pgliteFetch(db, () => ACTORS.anon) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    expect(await emailOfName('OFFICE')).toEqual({ unreachable: true });
    for (const data of [42, 'no at sign', `${'x'.repeat(320)}@a.b`]) {
      admin = () => ({ rpc: async () => ({ data, error: null }) }) as unknown as SupabaseClient;
      expect(await emailOfName('OFFICE')).toEqual({ unreachable: true });
    }
    admin = () => ({ rpc: async () => { throw new TypeError('fetch failed'); } }) as unknown as SupabaseClient;
    expect(await emailOfName('OFFICE')).toEqual({ unreachable: true });
  });
});

describe("Durga's Login", () => {
  it('signs a name in with its e-mail, and goes on', async () => {
    expect(await signIn('office', 'pw', '/billing')).toEqual({ go: '/billing' });
    expect(tries).toEqual([{ email: USERS.staff.email, password: 'pw' }]);
  });

  it('signs in an e-mail typed in capitals as itself', async () => {
    expect(await signIn('OWNER@STUDFLOW.TEST')).toEqual({ go: '/home' });
    expect(tries).toEqual([{ email: USERS.owner.email, password: 'pw' }]);
  });

  it('refuses an unknown, inactive or misshapen name exactly as a wrong password', async () => {
    for (const user of ['NOBODY', 'former', 'O-NER']) expect(await signIn(user)).toEqual(REFUSED);
    expect(await signIn('OWNER', 'not-it')).toEqual(REFUSED);
    // Each was put to Supabase, the unknown ones as an address that can never exist.
    expect(tries.map((t) => t.email)).toEqual([...Array(3).fill('no-such-name@studflow.invalid'), USERS.owner.email]);
  });

  it('says the same for every name while Supabase holds back tries', async () => {
    answer = () => ({ data: { user: null, session: null }, error: new AuthApiError('Request rate limit reached', 429, 'over_request_rate_limit') });
    const limited = { say: LOGIN_SAY.tooMany, focus: 'login' };
    for (const user of ['OWNER', 'NOBODY', 'O-NER', 'owner@studflow.test']) expect(await signIn(user)).toEqual(limited);
  });

  it('asks for an empty box, without asking Supabase', async () => {
    expect(await signIn('')).toEqual({ say: LOGIN_SAY.check, focus: 'user' });
    expect(await signIn('   ')).toEqual({ say: LOGIN_SAY.check, focus: 'user' });
    expect(await signIn('OWNER', '')).toEqual({ say: LOGIN_SAY.check, focus: 'password' });
    expect(tries).toEqual([]);
  });

  it('refuses a box too long to be typed', async () => {
    expect(await signIn('A'.repeat(201))).toEqual(REFUSED);
    expect(await signIn('OWNER', 'p'.repeat(201))).toEqual(REFUSED);
    expect(tries).toEqual([]);
  });

  it('needs the internet when the cloud does not answer, and keeps what was typed', async () => {
    const offline = { say: LOGIN_SAY.needsInternet, focus: 'login' };
    answer = () => ({ data: { user: null, session: null }, error: new AuthRetryableFetchError('fetch failed', 0) });
    expect(await signIn('OWNER')).toEqual(offline);
    answer = () => ({ data: { user: null, session: null }, error: new AuthApiError('Internal Server Error', 500, 'unexpected_failure') });
    expect(await signIn('OWNER')).toEqual(offline);
    answer = () => { throw new TypeError('fetch failed'); };
    expect(await signIn('OWNER')).toEqual(offline);
    tries = [];
    admin = () => ({ rpc: async () => ({ data: null, error: { message: 'down', code: '' } }) }) as unknown as SupabaseClient;
    expect(await signIn('OWNER')).toEqual(offline);
    expect(tries).toEqual([]);
  });

  it('goes only to a page of this site', async () => {
    expect(await signIn('OWNER', 'pw', '//evil.example')).toEqual({ go: '/home' });
    expect(await signIn('OWNER', 'pw', 'https://evil.example/home')).toEqual({ go: '/home' });
    expect(await signIn('OWNER', 'pw', '/billing?bill=7')).toEqual({ go: '/billing?bill=7' });
  });

  it('never sends an e-mail back to the browser', () => {
    expect(answers.length).toBeGreaterThan(15);
    for (const result of answers) expect(JSON.stringify(result)).not.toContain('@');
  });
});
