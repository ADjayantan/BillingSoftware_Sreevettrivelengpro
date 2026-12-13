// 017: Durga's chain through the routes (specs/durga-order-plan.md): Customer Order, Delivery Challan, the
// bill whose lines come from them, and what is pending. Real Zod, real supabase-js, real SQL and RLS (PGlite).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createClient as createSupabase } from '@supabase/supabase-js';
import { ACTORS, createTestDb, newTempId, seedMasterData, type Actor, type MasterData } from '../db/harness';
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
type Row = Record<string, unknown>;
interface Reply {
  status: number;
  data: Row & { rows?: Row[]; lines?: Row[] };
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

const orders = () => import('@/app/api/orders/route');
const order = () => import('@/app/api/orders/[id]/route');
const challans = () => import('@/app/api/deliveries/route');
const challan = () => import('@/app/api/deliveries/[id]/route');
const bills = () => import('@/app/api/invoices/sync/route');
const bill = () => import('@/app/api/invoices/[id]/route');

const line = (over: Row = {}): Row => ({ stud_item_id: md.studItemId, description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', billing_unit: 'pcs', quantity: '1000', rate: '1.5', ref_no: 'PO-7', ref_date: '2026-11-18', ...over });
/** 1000 x 1.50 less 10%, 9% and 9%, and 5.00: 1598.00. */
const orderBody = (over: Row = {}): Row => ({
  client_order_id: randomUUID(), order_date: '2026-11-20', customer_id: md.tnCustomerId, lines: [line()], discount_percent: '10', cgst_percent: '9', sgst_percent: '9', igst_percent: '0', other_charges: '5', expected_net_paise: 159_800, ...over,
});
const plain = (over: Row = {}): Row => orderBody({ discount_percent: '0', cgst_percent: '0', sgst_percent: '0', other_charges: '0', expected_net_paise: 150_000, ...over });
const editFacts = (over: Row): Row => {
  const facts = plain(over);
  for (const field of ['client_order_id', 'order_date', 'customer_id']) delete facts[field];
  return facts;
};
const saveOrder = async (json: Row, as?: Actor) => call((await orders()).POST, { json, ...(as ? { as } : {}) });
const openOrder = async (id: unknown, as?: Actor) => call((await order()).GET, { params: { id: String(id) }, ...(as ? { as } : {}) });
const findOrders = async (q: string, as?: Actor) => call((await orders()).GET, { search: `?q=${encodeURIComponent(q)}`, ...(as ? { as } : {}) });

const challanBody = (over: Row = {}): Row => ({ client_challan_id: randomUUID(), dc_date: '2026-11-20', customer_id: md.tnCustomerId, lines: [line()], ...over });
const saveChallan = async (json: Row, as?: Actor) => call((await challans()).POST, { json, ...(as ? { as } : {}) });
const openChallan = async (id: unknown, as?: Actor) => call((await challan()).GET, { params: { id: String(id) }, ...(as ? { as } : {}) });
const findChallans = async (q: string, as?: Actor) => call((await challans()).GET, { search: `?q=${encodeURIComponent(q)}`, ...(as ? { as } : {}) });
const pending = async (mode: string, except?: unknown, as?: Actor) =>
  call((await import('@/app/api/pending/route')).GET, { search: `?party=${md.tnCustomerId}&mode=${mode}${except ? `&except=${String(except)}` : ''}`, ...(as ? { as } : {}) });

const billLine = (over: Row = {}): Row => ({ stud_item_id: md.studItemId, description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', billing_unit: 'pcs', quantity: '1000', rate: '1.5', gst_rate: '18', ref_no: 'PO-7', ref_date: '2026-11-18', ...over });
const billBody = (over: Row = {}): Row => ({
  client_temp_id: newTempId(), bill_type: 'supply', customer_id: md.tnCustomerId, invoice_date: '2026-11-20', due_date: '2026-12-20', lines: [billLine()], delivery: {}, expected_total_paise: 177_000, ...over,
});
const issue = async (json: Row) => call((await bills()).POST, { json });

describe('Customer Order', () => {
  it('is saved with the figures worked out by the server, and gets its number', async () => {
    const json = orderBody();
    const saved = await saveOrder(json);
    expect(saved).toMatchObject({ status: 201, data: { order_no: expect.stringMatching(/^ORD\/26-27\/\d{4}$/), replayed: false } });
    expect(await openOrder(saved.data.order_id)).toMatchObject({
      status: 200,
      data: {
        id: saved.data.order_id, order_no: saved.data.order_no, order_date: '2026-11-20',
        party: { id: md.tnCustomerId, name: 'Murugan Engineering Works', party_code: 'M001', state_code: '33', is_sez: false },
        gross_total: '1500.00', discount_percent: '10.00', discount_amount: '150.00', cgst_percent: '9.000', cgst: '121.50', sgst: '121.50', igst: '0.00', other_charges: '5.00', round_off: '0.00', net_amount: '1598.00',
        lines: [{ id: expect.any(String), stud_item_id: md.studItemId, item_code: 'M12X150-EN8', description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', billing_unit: 'pcs', quantity: '1000', rate: '1.5', line_total: '1500.00', ref_no: 'PO-7', ref_date: '2026-11-18' }],
      },
    });
    // The same order again, its reply lost; and another under the same id.
    expect((await saveOrder(json)).data).toEqual({ ...saved.data, replayed: true });
    expect(await saveOrder({ ...json, other_charges: '6', expected_net_paise: 159_900 })).toMatchObject({ status: 409, error: { message: `This order was already saved as ${String(saved.data.order_no)}` } });
  });

  it('is not saved with another total than the one shown', async () => {
    expect(await saveOrder(orderBody({ expected_net_paise: 159_700 }))).toMatchObject({ status: 409, error: { code: 'TOTAL_CHANGED', message: expect.stringContaining('1,598.00') } });
  });

  it('is found by its number, party and party code, newest first', async () => {
    const first = await saveOrder(plain({ order_date: '2026-11-21' }));
    const second = await saveOrder(plain({ order_date: '2026-11-21', customer_id: md.kaCustomerId }));
    const rows = (await findOrders('')).data.rows!;
    expect(rows.slice(0, 2).map((row) => row.order_no)).toEqual([second.data.order_no, first.data.order_no]);
    expect(rows[1]).toEqual({ id: first.data.order_id, order_no: first.data.order_no, order_date: '2026-11-21', party_code: 'M001', customer: 'Murugan Engineering Works', gross_total: '1500.00', net_amount: '1500.00' });
    // A bare number is this year's order of that number.
    const bare = String(Number(String(first.data.order_no).split('/')[2]));
    expect((await findOrders(bare)).data.rows!.map((row) => row.order_no)).toEqual([first.data.order_no]);
    expect((await findOrders(String(first.data.order_no).toLowerCase())).data.rows!.map((row) => row.order_no)).toEqual([first.data.order_no]);
    expect((await findOrders('bharat')).data.rows!.map((row) => row.order_no)).toEqual([second.data.order_no]);
    expect((await findOrders('%')).data.rows).toEqual([]);
  });

  it('is changed: lines kept, new and gone', async () => {
    const saved = await saveOrder(plain({ lines: [line(), line({ quantity: '10', ref_no: 'PO-8' })], expected_net_paise: 151_500 }));
    const lines = (await openOrder(saved.data.order_id)).data.lines!;
    const { PUT } = await order();
    const facts = editFacts({ lines: [line({ id: lines[1]!.id, quantity: '20' }), line({ rate: '2' })], expected_net_paise: 203_000 });
    expect(await call(PUT, { method: 'PUT', params: { id: String(saved.data.order_id) }, json: facts })).toMatchObject({ status: 200, data: { order_id: saved.data.order_id, order_no: saved.data.order_no } });
    const after = (await openOrder(saved.data.order_id)).data;
    expect(after.lines!.map((row) => [row.quantity, row.rate])).toEqual([['20', '1.5'], ['1000', '2']]);
    expect(after.lines![0]!.id).toBe(lines[1]!.id);
    expect(after).toMatchObject({ order_date: '2026-11-20', net_amount: '2030.00' });
    expect(await call(PUT, { method: 'PUT', params: { id: randomUUID() }, json: facts })).toMatchObject({ status: 409, error: { message: 'This order is not in the books any more' } });
  });

  it('is deleted, unless something went out on it', async () => {
    const { DELETE } = await order();
    const gone = await saveOrder(plain());
    expect(await call(DELETE, { method: 'DELETE', params: { id: String(gone.data.order_id) } })).toMatchObject({ status: 200, data: { order_no: gone.data.order_no } });
    expect((await openOrder(gone.data.order_id)).status).toBe(404);

    const kept = await saveOrder(plain());
    const [source] = (await openOrder(kept.data.order_id)).data.lines!;
    await saveChallan(challanBody({ lines: [line({ order_mode: 'ORDER', order_item_id: source!.id, quantity: '400' })] }));
    expect(await call(DELETE, { method: 'DELETE', params: { id: String(kept.data.order_id) } })).toMatchObject({ status: 409, error: { message: 'This order is on a challan or a bill' } });
    // Below what went out.
    const { PUT } = await order();
    const facts = editFacts({ lines: [line({ id: source!.id, quantity: '399' })], expected_net_paise: 59_900 });
    expect(await call(PUT, { method: 'PUT', params: { id: String(kept.data.order_id) }, json: facts })).toMatchObject({ status: 422, error: { message: 'This order has more on challans and bills already' } });
  });

  it('is nobody else’s business', async () => {
    const saved = await saveOrder(plain());
    expect((await saveOrder(plain(), ACTORS.stranger)).status).toBe(403);
    expect((await findOrders('', ACTORS.stranger)).data.rows).toEqual([]);
    expect((await openOrder(saved.data.order_id, ACTORS.stranger)).status).toBe(404);
    expect((await openOrder('nope')).status).toBe(400);
  });
});

describe('Delivery Challan', () => {
  it('is saved before any bill, and gets its number', async () => {
    const json = challanBody();
    const saved = await saveChallan(json);
    expect(saved).toMatchObject({ status: 201, data: { dc_no: expect.stringMatching(/^DC\/26-27\/\d{4}$/), replayed: false } });
    expect(await openChallan(saved.data.delivery_id)).toMatchObject({
      status: 200,
      data: {
        delivery: { id: saved.data.delivery_id, dc_no: saved.data.dc_no, dc_date: '2026-11-20', status: 'pending', vehicle_no: null },
        party: { id: md.tnCustomerId, name: 'Murugan Engineering Works', party_code: 'M001' }, bill: null, cancelled: false,
        lines: [{ id: expect.any(String), stud_item_id: md.studItemId, item_code: 'M12X150-EN8', billing_unit: 'pcs', quantity: '1000', rate: '1.5', line_total: '1500.00', ref_no: 'PO-7', ref_date: '2026-11-18', order_mode: 'DIRECT', order_item_id: null, order_no: null, order_date: null, source_qty: null }],
      },
    });
    expect((await saveChallan(json)).data).toEqual({ ...saved.data, replayed: true });
  });

  it('is found by its number, party and party code, newest first; a direct bill is none', async () => {
    const first = await saveChallan(challanBody({ dc_date: '2026-11-22' }));
    const direct = await issue(billBody());
    expect(direct).toMatchObject({ status: 201, data: { dc_no: null } });
    const second = await saveChallan(challanBody({ dc_date: '2026-11-22', customer_id: md.kaCustomerId }));
    const rows = (await findChallans('')).data.rows!;
    expect(rows.slice(0, 2).map((row) => row.dc_no)).toEqual([second.data.dc_no, first.data.dc_no]);
    expect(rows.every((row) => row.dc_no !== null)).toBe(true);
    expect(rows[1]).toEqual({ id: first.data.delivery_id, dc_no: first.data.dc_no, dc_date: '2026-11-22', party_code: 'M001', customer: 'Murugan Engineering Works', invoice_id: null, invoice_no: null, status: 'pending', cancelled: false });
    const bare = String(Number(String(first.data.dc_no).split('/')[2]));
    expect((await findChallans(bare)).data.rows!.map((row) => row.dc_no)).toEqual([first.data.dc_no]);
    expect((await findChallans('b001')).data.rows!.map((row) => row.dc_no)).toEqual([second.data.dc_no]);
    expect((await findChallans('DC/26-27/9999')).data.rows).toEqual([]);
  });

  it('takes of an order what is pending, and no more', async () => {
    const wanted = await saveOrder(plain({ lines: [line({ quantity: '500', ref_no: 'ORD-REF' })], expected_net_paise: 75_000 }));
    const [source] = (await openOrder(wanted.data.order_id)).data.lines!;
    const before = (await pending('ORDER')).data.rows!.find((row) => row.source_id === source!.id);
    expect(before).toEqual({
      source_id: source!.id, doc_no: wanted.data.order_no, doc_date: '2026-11-20', order_no: wanted.data.order_no, order_date: '2026-11-20', stud_item_id: md.studItemId, item_code: 'M12X150-EN8',
      description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', gst_rate_percent: '18.00', billing_unit: 'pcs', quantity: '500', pending: '500', unit_rate: '1.5', ref_no: 'ORD-REF', ref_date: '2026-11-18',
    });
    const saved = await saveChallan(challanBody({ lines: [line({ order_mode: 'ORDER', order_item_id: source!.id, quantity: '200' })] }));
    expect((await openChallan(saved.data.delivery_id)).data.lines![0]).toMatchObject({ order_mode: 'ORDER', order_item_id: source!.id, order_no: wanted.data.order_no, order_date: '2026-11-20', source_qty: '500' });
    expect((await pending('ORDER')).data.rows!.find((row) => row.source_id === source!.id)).toMatchObject({ pending: '300' });
    // The challan being changed does not count against itself.
    expect((await pending('ORDER', saved.data.delivery_id)).data.rows!.find((row) => row.source_id === source!.id)).toMatchObject({ pending: '500' });
    expect(await saveChallan(challanBody({ lines: [line({ order_mode: 'ORDER', order_item_id: source!.id, quantity: '301' })] }))).toMatchObject({ status: 422, error: { message: 'Quantity is Higher than Pending Quantity' } });
    expect(await saveChallan(challanBody({ customer_id: md.kaCustomerId, lines: [line({ order_mode: 'ORDER', order_item_id: source!.id, quantity: '1' })] }))).toMatchObject({ status: 422, error: { message: 'No Order for this Entry' } });
  });

  it('is changed, and its vehicle and where it is', async () => {
    const saved = await saveChallan(challanBody());
    const [first] = (await openChallan(saved.data.delivery_id)).data.lines!;
    const { PUT, PATCH } = await challan();
    const params = { id: String(saved.data.delivery_id) };
    expect(await call(PUT, { method: 'PUT', params, json: { lines: [line({ id: first!.id, quantity: '900' }), line({ quantity: '5' })] } })).toMatchObject({ status: 200, data: { dc_no: saved.data.dc_no } });
    expect((await openChallan(saved.data.delivery_id)).data.lines!.map((row) => [row.id === first!.id, row.quantity])).toEqual([[true, '900'], [false, '5']]);
    expect(await call(PATCH, { method: 'PATCH', params, json: { vehicle_no: 'tn 38 ab 1234', status: 'dispatched' } })).toMatchObject({ status: 200, data: { vehicle_no: 'TN38AB1234', status: 'dispatched' } });
  });

  it('is deleted with a reason, and keeps its number; not while a bill has it', async () => {
    const { DELETE, PUT, PATCH } = await challan();
    const saved = await saveChallan(challanBody());
    const params = { id: String(saved.data.delivery_id) };
    const [source] = (await openChallan(saved.data.delivery_id)).data.lines!;
    const issued = await issue(billBody({ lines: [billLine({ order_mode: 'DC', source_id: source!.id })] }));
    expect(issued.status).toBe(201);
    expect(await call(DELETE, { method: 'DELETE', params, json: { reason: 'Wrong party' } })).toMatchObject({ status: 422, error: { message: `${String(issued.data.invoice_no)} bills this challan: cancel that bill first` } });

    const other = await saveChallan(challanBody());
    const its = { id: String(other.data.delivery_id) };
    expect((await call(DELETE, { method: 'DELETE', params: its, json: { reason: ' ' } })).status).toBe(400);
    expect(await call(DELETE, { method: 'DELETE', params: its, json: { reason: 'Wrong party' } })).toMatchObject({ status: 200, data: { dc_no: other.data.dc_no } });
    expect((await openChallan(other.data.delivery_id)).data).toMatchObject({ cancelled: true, delivery: { dc_no: other.data.dc_no } });
    expect((await findChallans(String(other.data.dc_no))).data.rows).toMatchObject([{ cancelled: true }]);
    expect(await call(PUT, { method: 'PUT', params: its, json: { lines: [line()] } })).toMatchObject({ status: 422, error: { message: expect.stringContaining('is cancelled') } });
    expect(await call(PATCH, { method: 'PATCH', params: its, json: { status: 'delivered' } })).toMatchObject({ status: 422 });
  });

  it('of a job-work bill that gives material back is the bill’s: found and opened here, changed there', async () => {
    const lots = await import('@/app/api/job-work/route');
    const lot = await call(lots.POST, { json: { customer_id: md.tnCustomerId, party_dc_no: 'PDC-1', party_dc_date: '2026-11-05', material_grade: 'EN8', inward_weight_kg: '500' } });
    const issued = await issue(billBody({
      bill_type: 'job_work', lines: [{ stud_item_id: null, description: 'Threading labour', hsn_sac: '998873', billing_unit: 'kg', quantity: '100', rate: '5', gst_rate: '18' }],
      returns: [{ lot_id: lot.data.id, returned_weight_kg: '100' }], expected_total_paise: 59_000,
    }));
    expect(issued).toMatchObject({ status: 201, data: { dc_no: expect.stringMatching(/^DC\//) } });
    const [row] = (await findChallans(String(issued.data.dc_no))).data.rows!;
    expect(row).toMatchObject({ dc_no: issued.data.dc_no, invoice_id: issued.data.invoice_id, invoice_no: issued.data.invoice_no, customer: 'Murugan Engineering Works', cancelled: false });
    const opened = await openChallan(row!.id);
    expect(opened.data).toMatchObject({
      bill: { id: issued.data.invoice_id, invoice_no: issued.data.invoice_no }, cancelled: false, party: { party_code: 'M001' },
      lines: [{ id: null, stud_item_id: null, item_code: '', description: 'Threading labour', quantity: '100', billing_unit: 'kg', rate: '5', order_mode: 'DIRECT', ref_no: null }],
    });
    const { PUT, PATCH, DELETE } = await challan();
    const params = { id: String(row!.id) };
    expect(await call(PUT, { method: 'PUT', params, json: { lines: [line()] } })).toMatchObject({ status: 422, error: { message: 'This challan belongs to a bill: change the bill' } });
    expect(await call(DELETE, { method: 'DELETE', params, json: { reason: 'Wrong party' } })).toMatchObject({ status: 422, error: { message: 'This challan belongs to a bill: cancel the bill' } });
    // Cancelled with its bill, it stays as it is.
    const { POST: cancel } = await import('@/app/api/invoices/[id]/cancel/route');
    expect((await call(cancel, { params: { id: String(issued.data.invoice_id) }, json: { reason: 'Wrong party' } })).status).toBe(201);
    expect(await call(PATCH, { method: 'PATCH', params, json: { status: 'delivered' } })).toMatchObject({ status: 422, error: { message: 'Delivery challan of a cancelled bill stays as it is' } });
    expect((await openChallan(row!.id)).data).toMatchObject({ cancelled: true, delivery: { status: 'pending' } });
  });

  it('is nobody else’s business', async () => {
    const saved = await saveChallan(challanBody());
    expect((await saveChallan(challanBody(), ACTORS.stranger)).status).toBe(403);
    expect((await findChallans('', ACTORS.stranger)).data.rows).toEqual([]);
    expect(await openChallan(saved.data.delivery_id, ACTORS.stranger)).toMatchObject({ status: 404, error: { message: 'Delivery challan not found' } });
    expect((await openChallan(randomUUID())).status).toBe(404);
    expect((await openChallan('nope')).status).toBe(400);
    expect((await pending('ORDER', undefined, ACTORS.stranger)).status).toBe(403);
  });

  it('asks for the two lists there are', async () => {
    expect((await pending('BILL')).status).toBe(400);
    expect((await call((await import('@/app/api/pending/route')).GET, { search: '?mode=DC' })).status).toBe(400);
  });
});

describe('a bill of what went out on challans', () => {
  it('takes its lines from them, with the order they came from, and the challan is done', async () => {
    const wanted = await saveOrder(plain({ lines: [line({ ref_no: 'PO-77' })] }));
    const [ordered] = (await openOrder(wanted.data.order_id)).data.lines!;
    const sent = await saveChallan(challanBody({ lines: [line({ ref_no: 'PO-77', order_mode: 'ORDER', order_item_id: ordered!.id })] }));
    const [source] = (await openChallan(sent.data.delivery_id)).data.lines!;
    expect((await pending('DC')).data.rows!.find((row) => row.source_id === source!.id)).toMatchObject({ doc_no: sent.data.dc_no, order_no: wanted.data.order_no, pending: '1000' });

    const issued = await issue(billBody({ lines: [billLine({ order_mode: 'DC', source_id: source!.id, ref_no: 'PO-77' })], discount_percent: '10', transport: 'KPN Parcel', prepared_time: '2026-11-20T10:05', expected_total_paise: 159_300 }));
    expect(issued).toMatchObject({ status: 201, data: { dc_no: null } });
    expect((await pending('DC')).data.rows!.some((row) => row.source_id === source!.id)).toBe(false);
    const opened = await call((await bill()).GET, { params: { id: String(issued.data.invoice_id) } });
    expect(opened.data).toMatchObject({
      invoice: { po_no: 'PO-77', po_date: '2026-11-18', subtotal: '1500.00', discount_percent: '10.00', discount_amount: '150.00', grand_total: '1593.00', transport: 'KPN Parcel', prepared_time: '2026-11-20T10:05:00', dispatched_time: null },
      items: [{ order_mode: 'DC', delivery_item_id: source!.id, dc_no: sent.data.dc_no, dc_date: '2026-11-20', order_no: wanted.data.order_no, source_qty: '1000.000000', ref_no: 'PO-77', discount_amount: '150.00' }],
      delivery: null, party_code: 'M001', item_codes: { [md.studItemId]: 'M12X150-EN8' },
    });
    expect(await issue(billBody({ lines: [billLine({ order_mode: 'DC', source_id: source!.id, quantity: '1' })], expected_total_paise: 200 }))).toMatchObject({ status: 422, error: { message: 'Quantity is Higher than Pending Quantity' } });

    // The bill being changed does not count against itself, and takes the discount off again.
    const { PUT } = await bill();
    const edit = { due_date: '2026-12-20', lines: [billLine({ order_mode: 'DC', source_id: source!.id, ref_no: 'PO-77', quantity: '800' })], transport: 'By hand', expected_total_paise: 141_600 };
    expect((await pending('DC', issued.data.invoice_id)).data.rows!.find((row) => row.source_id === source!.id)).toMatchObject({ pending: '1000' });
    expect(await call(PUT, { method: 'PUT', params: { id: String(issued.data.invoice_id) }, json: edit })).toMatchObject({ status: 200, data: { invoice_no: issued.data.invoice_no, dc_no: null } });
    expect((await call((await bill()).GET, { params: { id: String(issued.data.invoice_id) } })).data).toMatchObject({ invoice: { discount_amount: '0.00', transport: 'By hand', prepared_time: null, po_no: 'PO-77' }, items: [{ qty_pieces: 800 }] });
    expect((await pending('DC')).data.rows!.find((row) => row.source_id === source!.id)).toMatchObject({ pending: '200' });
  });
});
