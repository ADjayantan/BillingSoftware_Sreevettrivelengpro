// 014: Durga's Rate Master end to end: real Zod, real supabase-js, real SQL and RLS (PGlite). A rate
// saved, refused, listed and deleted; and the products and the glance a bill asks for, priced with the
// party's newest rate dated on or before the bill's date (specs/durga-rate-plan.md, task 3).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createClient as createSupabase } from '@supabase/supabase-js';
import { ACTORS, createTestDb, intraStatePayload, seedMasterData, syncInvoice, type Actor, type MasterData } from '../db/harness';
import { pgliteFetch } from '../support/postgrest';

let db: PGlite;
let md: MasterData;
let actor: Actor = ACTORS.staff;

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const client = createSupabase('http://localhost', 'sb_publishable_test', {
      global: { fetch: pgliteFetch(db, () => actor) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    client.auth.getClaims = (async () => ({ data: { claims: {} }, error: null })) as unknown as typeof client.auth.getClaims;
    return client;
  },
}));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
interface Reply {
  status: number;
  data: Record<string, unknown> & { rows?: Record<string, unknown>[] };
  error: { code: string; message: string };
}
async function call(handler: unknown, options: { params?: Record<string, string>; search?: string; json?: unknown; method?: string; as?: Actor } = {}): Promise<Reply> {
  actor = options.as ?? ACTORS.staff;
  try {
    const request = new Request(`http://localhost/api/x${options.search ?? ''}`, {
      method: options.method ?? (options.json === undefined ? 'GET' : 'POST'),
      ...(options.json === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(options.json) }),
    });
    const response = await (handler as Handler)(request, { params: Promise.resolve(options.params ?? {}) });
    return { status: response.status, ...((await response.json()) as Omit<Reply, 'status'>) };
  } finally {
    actor = ACTORS.staff;
  }
}

beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
});
afterAll(async () => {
  await db.close();
});

const routes = {
  rates: () => import('@/app/api/party-rates/route'),
  rate: () => import('@/app/api/party-rates/[id]/route'),
  products: () => import('@/app/api/stud-items/route'),
  product: () => import('@/app/api/stud-items/[id]/route'),
  glance: () => import('@/app/api/customers/[id]/glance/route'),
};

/** The seeded stud, M12X150-EN8, is 1.50 a piece of its own. */
const rate = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  customer_id: md.tnCustomerId,
  stud_item_id: md.studItemId,
  unit: 'pcs',
  rate: '42.50',
  rate_date: '2026-12-01',
  discount_percent: '2.5',
  cgst_percent: '9',
  sgst_percent: '9',
  igst_percent: '0',
  packing: '0',
  transport: '0',
  purchase_unit: null,
  conversion_factor: null,
  ...over,
});
const clear = (): Promise<unknown> => db.exec('delete from public.party_rates');

describe('the Rate Master routes', () => {
  it('saves a rate and answers with it and its party', async () => {
    await clear();
    const { POST } = await routes.rates();
    const saved = await call(POST, { json: rate({ purchase_unit: 'kgs', conversion_factor: '0.0666' }) });
    expect(saved.status).toBe(201);
    expect(saved.data).toMatchObject({
      customer_id: md.tnCustomerId, stud_item_id: md.studItemId, unit: 'pcs', rate: '42.50', rate_date: '2026-12-01', discount_percent: '2.50',
      cgst_percent: '9.000', sgst_percent: '9.000', igst_percent: '0.000', packing: '0.00', transport: '0.00', purchase_unit: 'KGS', conversion_factor: '0.0666',
      party: { id: md.tnCustomerId, name: 'Murugan Engineering Works', party_code: 'M001', state_code: '33', is_sez: false },
    });
  });

  it("refuses the same party, item, unit and date in Durga's words", async () => {
    const { POST } = await routes.rates();
    const twice = await call(POST, { json: rate({ rate: '43.00' }) });
    expect(twice).toMatchObject({ status: 409, error: { code: 'CONFLICT', message: 'Rate for this Item with This Date already Entered' } });
  });

  it('refuses a box the screen would refuse, naming it', async () => {
    const { POST } = await routes.rates();
    expect(await call(POST, { json: rate({ cgst_percent: '9.1234', rate_date: '2026-12-02' }) })).toMatchObject({
      status: 400, error: { code: 'INVALID', message: 'cgst_percent: A tax % is between 0 and 100, with at most 3 decimals' },
    });
    expect(await call(POST, { json: rate({ rate: '0.01', discount_percent: '99.99', rate_date: '2026-12-02' }) })).toMatchObject({
      status: 400, error: { code: 'INVALID', message: 'discount_percent: The rate less the discount must be more than 0' },
    });
    expect((await call(POST, { json: rate({ rate_date: '2026-12-02' }), as: ACTORS.stranger })).status).toBe(403);
  });

  it("lists the item's rates for every party, by party code, newest date first, 50 a page", async () => {
    const { POST, GET } = await routes.rates();
    await call(POST, { json: rate({ rate: '40.00', rate_date: '2026-11-01' }) });
    await call(POST, { json: rate({ customer_id: md.kaCustomerId, rate: '39.00', cgst_percent: '0', sgst_percent: '0', igst_percent: '18' }) });
    const list = await call(GET, { search: `?item=${md.studItemId}` });
    expect(list.status).toBe(200);
    expect(list.data).toMatchObject({ page: 1, hasMore: false });
    expect(list.data.rows?.map((row) => [(row.party as { party_code: string }).party_code, row.rate_date, row.rate])).toEqual([
      ['B001', '2026-12-01', '39.00'],
      ['M001', '2026-12-01', '42.50'],
      ['M001', '2026-11-01', '40.00'],
    ]);
    expect((await call(GET, { search: '?item=nothing' })).status).toBe(400);
  });

  it('deletes a rate once', async () => {
    const { GET } = await routes.rates();
    const { DELETE } = await routes.rate();
    const [first] = (await call(GET, { search: `?item=${md.studItemId}` })).data.rows ?? [];
    const id = String(first?.id);
    expect(await call(DELETE, { params: { id }, method: 'DELETE' })).toMatchObject({ status: 200, data: { deleted: true } });
    expect((await call(DELETE, { params: { id }, method: 'DELETE' })).status).toBe(404);
  });
});

describe('a bill takes the party’s rate', () => {
  const party = (on: string): string => `&party=${md.tnCustomerId}&on=${on}`;
  const perPiece = (reply: Reply): unknown => reply.data.rows?.find((row) => row.id === md.studItemId)?.default_rate_per_piece;

  beforeAll(async () => {
    await clear();
    const { POST } = await routes.rates();
    await call(POST, { json: rate({ rate: '40.00', rate_date: '2026-11-01', discount_percent: '0' }) });
    await call(POST, { json: rate() });
    // A rise typed in advance.
    await call(POST, { json: rate({ rate: '45.00', rate_date: '2099-01-01', discount_percent: '0' }) });
  });

  it('prices the products found for the party on the bill’s date', async () => {
    const { GET } = await routes.products();
    // 42.50 less 2.5% is 41.4375: the bill takes 41.44.
    expect(perPiece(await call(GET, { search: `?q=M12X150${party('2026-12-06')}` }))).toBe('41.44');
    expect(perPiece(await call(GET, { search: `?q=M12X150${party('2026-11-20')}` }))).toBe('40.00');
    expect(perPiece(await call(GET, { search: `?q=M12X150${party('2026-10-31')}` }))).toBe('1.500000');
    expect(perPiece(await call(GET, { search: '?q=M12X150' }))).toBe('1.500000');
    expect(perPiece(await call(GET, { search: `?q=M12X150&party=${md.kaCustomerId}&on=2026-12-06` }))).toBe('1.500000');
    expect((await call(GET, { search: `?q=M12X150&party=${md.tnCustomerId}&on=06-12-2026` })).status).toBe(400);
  });

  it('prices one product the same way, for AI fill', async () => {
    const { GET } = await routes.product();
    expect((await call(GET, { params: { id: md.studItemId }, search: `?party=${md.tnCustomerId}&on=2026-12-06` })).data.default_rate_per_piece).toBe('41.44');
    expect((await call(GET, { params: { id: md.studItemId } })).data.default_rate_per_piece).toBe('1.500000');
  });

  it("gives \"Same items again\" the party's rate of the bill's date", async () => {
    // The harness's bill: 1000 pieces at 1.50, dated 2026-11-20.
    await syncInvoice(db, ACTORS.staff, intraStatePayload(md));
    const { GET } = await routes.glance();
    const at = async (on: string): Promise<{ rate: string; stud: { default_rate_per_piece: string | null } | null } | undefined> => {
      const reply = await call(GET, { params: { id: md.tnCustomerId }, search: `?type=supply&on=${on}` });
      return (reply.data.last as { lines: { rate: string; stud: { default_rate_per_piece: string | null } | null }[] }).lines[0];
    };
    expect(await at('2026-12-06')).toMatchObject({ rate: '41.44', stud: { default_rate_per_piece: '41.44' } });
    // Before the party's first rate: the earlier bill's rate, as before 014.
    expect(await at('2026-10-31')).toMatchObject({ rate: '1.5', stud: { default_rate_per_piece: '1.500000' } });
  });
});
