// Verify & Add's own route (specs/gst-verify.md): POST /api/gst-check. Real Zod, real supabase-js and real SQL
// (PGlite) for who may ask; the GST service is played (tests/gst-lookup.test.ts has its answers one by one).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createClient as createSupabase } from '@supabase/supabase-js';
import { GST_SAY } from '@/lib/gst-check';
import { ACTORS, createTestDb, type Actor } from '../db/harness';
import { pgliteFetch } from '../support/postgrest';

const GSTIN = '33AAAFK0000A1ZP';
const KEY = 'sample-gst-key-0001';

let db: PGlite;
let actor: Actor = ACTORS.staff;
let signedIn = true;

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const client = createSupabase('http://localhost', 'sb_publishable_test', {
      global: { fetch: pgliteFetch(db, () => actor) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    client.auth.getClaims = (async () => ({ data: signedIn ? { claims: {} } : null, error: null })) as unknown as typeof client.auth.getClaims;
    return client;
  },
}));

const service = vi.fn<typeof fetch>();

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
async function check(json: unknown, as: Actor = ACTORS.staff): Promise<{ status: number; raw: string; data?: unknown; error?: { code: string; message: string } }> {
  actor = as;
  const { POST } = await import('@/app/api/gst-check/route');
  const request = new Request('http://localhost/api/gst-check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) });
  const response = await (POST as unknown as Handler)(request, { params: Promise.resolve({}) });
  const raw = await response.text();
  return { status: response.status, raw, ...(JSON.parse(raw) as object) };
}

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});
beforeEach(() => {
  signedIn = true;
  vi.stubEnv('GSTIN_API_KEY', KEY);
  vi.stubGlobal('fetch', service);
  service.mockReset();
  service.mockImplementation(async () => Response.json({
    success: true, gstin: GSTIN, credits_remaining: 9,
    data: { gstin: GSTIN, legal_name: 'SAMPLE RAMASAMY', trade_name: 'KAVERI PUMP INDUSTRIES', status: 'Active', taxpayer_type: 'Regular', registration_date: '2018-07-01', address: '12/3, Sample Road, Coimbatore', pincode: '641004' },
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('a GST No checked for a person signed in', () => {
  it.each([['the owner', ACTORS.owner], ['the staff', ACTORS.staff]])('gives %s the facts, and nothing of the service', async (_, as) => {
    const reply = await check({ gstin: ' 33aaafk0000a1zp ' }, as);
    expect(reply).toMatchObject({ status: 201, data: { gstin: GSTIN, name: 'KAVERI PUMP INDUSTRIES', address: '12/3, Sample Road, Coimbatore - 641004', state: '33', sez: false, since: '2018-07-01', status: 'Active' } });
    expect(Object.keys(reply.data as object).sort()).toEqual(['address', 'gstin', 'name', 'sez', 'since', 'state', 'status']);
    expect(service).toHaveBeenCalledTimes(1);
    expect(reply.raw).not.toContain(KEY);
  });

  it('is not done for anyone else: each check is paid for', async () => {
    for (const as of [ACTORS.former, ACTORS.stranger]) {
      expect(await check({ gstin: GSTIN }, as)).toMatchObject({ status: 403, error: { code: 'NOT_STAFF' } });
    }
    signedIn = false;
    expect(await check({ gstin: GSTIN })).toMatchObject({ status: 401 });
    expect(service).not.toHaveBeenCalled();
  });

  it.each([{ gstin: '' }, { gstin: '33AAAFK0000A1ZQ' }, { gstin: `${GSTIN}/../../x` }, { gstin: 15 }, {}])('asks the service only about a number that can be one: %j', async (json) => {
    expect(await check(json)).toMatchObject({ status: 400, error: { code: 'INVALID' } });
    expect(service).not.toHaveBeenCalled();
  });

  it("says it in our words when there is no answer, never in the service's", async () => {
    service.mockImplementation(async () => Response.json({ success: false, error: 'THE SERVICE SAYS', fix: 'DO THIS' }, { status: 502 }));
    const reply = await check({ gstin: GSTIN });
    expect(reply).toMatchObject({ status: 424, error: { code: 'GST_SILENT', message: GST_SAY.silent } });
    expect(reply.raw).not.toMatch(/SERVICE|DO THIS/);
    expect(reply.raw).not.toContain(KEY);
  });
});
