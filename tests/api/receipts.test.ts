// 013: the routes of Payment Entry end to end: real Zod, real supabase-js, real SQL and RLS (PGlite).
// What a party owes, a payment saved as the screen showed it, Advance Post, finding a payment and the
// owner's delete. Every figure is counted by hand.
import { randomUUID } from 'node:crypto';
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
  data: Record<string, unknown>;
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

const TODAY = '2026-11-23';
const party = { name: 'Ranga Hydraulics', phone: '98940 11111', state_code: '33', credit_days: 30, address: '7 Pump Street, Coimbatore', opening_balance: '1000.00' };
/** A bill of 1770.00 for the party. */
const bill = async (customer: string, date: string): Promise<{ invoice_id: string; invoice_no: string }> =>
  syncInvoice(db, ACTORS.staff, intraStatePayload(md, { customer_id: customer, invoice_date: date, due_date: '2026-12-31' }));

const routes = {
  receipts: () => import('@/app/api/receipts/route'),
  receipt: () => import('@/app/api/receipts/[id]/route'),
  remove: () => import('@/app/api/receipts/[id]/void/route'),
  dues: () => import('@/app/api/customers/[id]/dues/route'),
  post: () => import('@/app/api/customers/[id]/advance-post/route'),
};

describe('Payment Entry, end to end', () => {
  let customer = '';
  let first = { invoice_id: '', invoice_no: '' };
  let second = { invoice_id: '', invoice_no: '' };
  let receiptId = '';
  const payment = {
    client_receipt_id: randomUUID(),
    customer_id: '',
    amount: '3000',
    received_on: TODAY,
    mode: 'upi',
    reference: 'UTR 9',
    shown: { lines: [] as { due: string; from_advance: string; adjusted: string }[], kept: '230' },
  };

  it('a party owes its opening balance, then its bills oldest first', async () => {
    const { POST } = await import('@/app/api/customers/route');
    customer = (await call(POST, { json: party })).data.id as string;
    first = await bill(customer, '2026-11-20');
    const dues = (await routes.dues()).GET;
    expect(await call(dues, { params: { id: customer } })).toMatchObject({
      status: 200,
      data: {
        customer: { id: customer, name: 'Ranga Hydraulics' },
        opening: { amount: '1000.00', cleared: '0.00', due: '1000.00' },
        bills: [{ id: first.invoice_id, invoice_no: first.invoice_no, bill_type: 'supply', grand_total: '1770.00', amount_paid: '0.00', due: '1770.00' }],
        leftovers: [],
        advance: '0.00',
        due: '2770.00',
      },
    });
    expect(await call(dues, { params: { id: randomUUID() } })).toMatchObject({ status: 404 });
    expect(await call(dues, { params: { id: 'nope' } })).toMatchObject({ status: 400 });
    expect(await call(dues, { params: { id: customer }, as: ACTORS.stranger })).toMatchObject({ status: 403 });
  });

  it('saves a payment as it was shown, numbers it, keeps the rest, and gives a retry the same answer', async () => {
    payment.customer_id = customer;
    payment.shown.lines = [
      { due: 'opening', from_advance: '0', adjusted: '1000' },
      { due: first.invoice_id, from_advance: '0.00', adjusted: '1770.00' },
    ];
    const { POST } = await routes.receipts();
    const saved = await call(POST, { json: payment });
    expect(saved).toMatchObject({ status: 201, data: { receipt_no: 'REC/26-27/0001', kept: '230.00', advance: '230.00', replayed: false } });
    receiptId = saved.data.receipt_id as string;
    expect((await call(POST, { json: payment })).data).toEqual({ ...saved.data, replayed: true });
    expect(await call(POST, { json: { ...payment, amount: '3001' } })).toMatchObject({
      status: 409,
      error: { message: 'this payment was already saved with different details' },
    });
    expect((await call((await routes.dues()).GET, { params: { id: customer } })).data).toMatchObject({
      opening: { cleared: '1000.00', due: '0.00' },
      bills: [],
      leftovers: [{ receipt_id: receiptId, receipt_no: 'REC/26-27/0001', received_on: TODAY, left: '230.00' }],
      advance: '230.00',
      due: '0.00',
    });
  });

  it('needs the payment number in every mode but cash, and refuses one used before by the party', async () => {
    const { POST } = await routes.receipts();
    const more = { ...payment, amount: '10', shown: { lines: [], kept: '10' } };
    expect(await call(POST, { json: { ...more, client_receipt_id: randomUUID(), reference: '' } })).toMatchObject({
      status: 400,
      error: { code: 'INVALID', message: 'reference: Enter Payment Reference or Payment Type Details.' },
    });
    expect(await call(POST, { json: { ...more, client_receipt_id: randomUUID(), mode: 'cheque', reference: ' utr  9' } })).toMatchObject({
      status: 409,
      error: { message: 'Payment Reference already Entered in Old Entry. Check Payment Ref.' },
    });
    expect(await call(POST, { json: { ...more, client_receipt_id: randomUUID(), mode: 'cash', reference: null } })).toMatchObject({
      status: 201,
      data: { receipt_no: 'REC/26-27/0002', kept: '10.00', advance: '240.00' },
    });
    // The bill page's own payment follows the same rule.
    const { POST: pay } = await import('@/app/api/invoices/[id]/payments/route');
    expect(await call(pay, { params: { id: first.invoice_id }, json: { client_receipt_id: randomUUID(), amount: '1', received_on: TODAY, mode: 'upi' } })).toMatchObject({
      status: 400,
      error: { message: 'reference: Enter Payment Reference or Payment Type Details.' },
    });
  });

  it('refuses a posting that is no longer true, and a shown posting that is not money', async () => {
    second = await bill(customer, '2026-11-21');
    const { POST } = await routes.receipts();
    const stale = { ...payment, client_receipt_id: randomUUID(), reference: 'UTR 10', amount: '100', shown: { lines: [], kept: '100' } };
    expect(await call(POST, { json: stale })).toMatchObject({ status: 422, error: { code: 'RULE_BROKEN', message: 'The bills of this party changed. Look at them again' } });
    expect(await call(POST, { json: { ...stale, shown: { lines: [{ due: 'opening', from_advance: '1e3', adjusted: '0' }], kept: '0' } } })).toMatchObject({ status: 400 });
    expect(await call(POST, { json: { ...stale, shown: { lines: [{ due: 'somewhere', from_advance: '0', adjusted: '0' }], kept: '0' } } })).toMatchObject({ status: 400 });
  });

  it('Advance Post uses the advance on what is due, and says when there is nothing to do', async () => {
    const { POST } = await routes.post();
    const post = (id: string) => call(POST, { method: 'POST', params: { id } });
    expect(await post(customer)).toMatchObject({ status: 201, data: { used: '240.00', items: 1, advance: '0.00' } });
    expect(await post(customer)).toMatchObject({ status: 422, error: { message: 'No Advance Payment' } });
    expect(await post('nope')).toMatchObject({ status: 400 });
    expect((await call((await routes.dues()).GET, { params: { id: customer } })).data).toMatchObject({
      bills: [{ id: second.invoice_id, amount_paid: '240.00', due: '1530.00' }],
      advance: '0.00',
    });
  });

  it('the bill page names each payment, and money from an advance as such', async () => {
    const { GET } = await import('@/app/api/invoices/[id]/route');
    const paid = async (id: string) =>
      ((await call(GET, { params: { id } })).data.payments as { receipt_no: string | null; amount: string; from_advance: boolean }[])
        .map(({ receipt_no, amount, from_advance }) => ({ receipt_no, amount, from_advance }))
        .sort((a, b) => String(a.receipt_no).localeCompare(String(b.receipt_no)));
    expect(await paid(first.invoice_id)).toEqual([{ receipt_no: 'REC/26-27/0001', amount: '1770.00', from_advance: false }]);
    // Advance Post put what payments 0001 and 0002 had left on the second bill.
    expect(await paid(second.invoice_id)).toEqual([
      { receipt_no: 'REC/26-27/0001', amount: '230.00', from_advance: true },
      { receipt_no: 'REC/26-27/0002', amount: '10.00', from_advance: true },
    ]);
  });

  it('finds payments by number, party or reference, and shows where one payment went', async () => {
    const { GET } = await routes.receipts();
    const all = await call(GET);
    expect(all.data).toMatchObject({ receipts: 2, total: '3010.00', page: 1, hasMore: false });
    expect((all.data.rows as { receipt_no: string }[]).map((row) => row.receipt_no)).toEqual(['REC/26-27/0002', 'REC/26-27/0001']);
    expect((await call(GET, { search: '?q=utr 9' })).data.rows).toMatchObject([
      { id: receiptId, receipt_no: 'REC/26-27/0001', customer: 'Ranga Hydraulics', mode: 'upi', opening: true, kept: '0.00',
        bills: [{ id: first.invoice_id, invoice_no: first.invoice_no }, { id: second.invoice_id, invoice_no: second.invoice_no }] },
    ]);
    expect((await call(GET, { search: '?month=2026-10' })).data.rows).toEqual([]);
    expect(await call(GET, { search: '?month=2026-13' })).toMatchObject({ status: 400 });

    const one = (await routes.receipt()).GET;
    expect(await call(one, { params: { id: receiptId } })).toMatchObject({
      status: 200,
      data: {
        receipt_no: 'REC/26-27/0001',
        amount: '3000.00',
        reference: 'UTR 9',
        voided: false,
        kept: '0.00',
        uses: [
          { invoice_id: null, amount: '1000.00', from_advance: false },
          { invoice_id: first.invoice_id, invoice_no: first.invoice_no, amount: '1770.00', from_advance: false },
          { invoice_id: second.invoice_id, amount: '230.00', from_advance: true, received_on: TODAY },
        ],
      },
    });
    expect(await call(one, { params: { id: randomUUID() } })).toMatchObject({ status: 404 });
    expect(await call(one, { params: { id: 'nope' } })).toMatchObject({ status: 400 });
  });

  it('the opening balance cannot go below what payments cleared of it', async () => {
    const { PUT } = await import('@/app/api/customers/[id]/route');
    expect(await call(PUT, { method: 'PUT', params: { id: customer }, json: { ...party, opening_balance: '999.99' } })).toMatchObject({
      status: 422,
      error: { message: 'Opening Balance cannot be less than 1000.00: payments already cleared that much of it' },
    });
  });

  it('only the owner deletes a payment, with a reason, and its bills owe again', async () => {
    const { POST } = await routes.remove();
    const why = { reason: 'Cheque bounced' };
    expect(await call(POST, { params: { id: receiptId }, json: why })).toMatchObject({ status: 403, error: { message: 'only the owner can delete a payment' } });
    expect(await call(POST, { params: { id: receiptId }, json: { reason: 'x' }, as: ACTORS.owner })).toMatchObject({ status: 400 });
    expect(await call(POST, { params: { id: receiptId }, json: why, as: ACTORS.owner })).toMatchObject({
      status: 201,
      // REC/26-27/0002's 10.00 went on the second bill by Advance Post: that stays.
      data: { receipt_id: receiptId, receipt_no: 'REC/26-27/0001', bills: 2, advance: '0.00' },
    });
    expect(await call(POST, { params: { id: receiptId }, json: why, as: ACTORS.owner })).toMatchObject({ status: 422, error: { message: 'this payment is already deleted' } });
    expect((await call((await routes.dues()).GET, { params: { id: customer } })).data).toMatchObject({
      opening: { due: '1000.00' },
      bills: [{ id: first.invoice_id, due: '1770.00' }, { id: second.invoice_id, amount_paid: '10.00', due: '1760.00' }],
      advance: '0.00',
      due: '4530.00',
    });
  });
});
