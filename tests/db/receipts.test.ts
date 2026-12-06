// 013: Durga's Payment Entry (specs/durga-payment-plan.md). A payment from a party is numbered
// REC/<FY>/<seq> by the database, clears the opening balance and then the bills oldest first, and
// keeps the rest as the party's advance; the next payment and Advance Post use that advance first.
// Every expected figure here is counted by hand.
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { PAY_SAY } from '@/lib/payment-screen';
import {
  ACTORS,
  createTestDb,
  goodsLine,
  intraStatePayload,
  migrationFiles,
  pgError,
  queryAs,
  recordPayment,
  seedMasterData,
  syncInvoice,
  type Actor,
  type MasterData,
  type Payload,
} from './harness';

const TODAY = '2026-11-23';
// The screens know these sentences (payment-screen.ts): the new look says them in easy English.
const CHANGED = `record_receipt: ${PAY_SAY.billsChanged}`;
const AGAIN = PAY_SAY.referenceUsed;

let main: PGlite;
let mainMd: MasterData;
/** The database the helpers below work on: `main`, or one a describe block makes for itself. */
let db: PGlite;
let md: MasterData;

beforeAll(async () => {
  main = await createTestDb();
  mainMd = await seedMasterData(main);
  db = main;
  md = mainMd;
});
afterAll(async () => {
  await main.close();
});

let made = 0;
/** A party of its own for each test: no test sees another test's money. */
async function party(opening = '0.00', name?: string): Promise<string> {
  made += 1;
  const { rows } = await db.query<{ id: string }>(
    `insert into public.customers (name, state_code, address, opening_balance)
     values ($1, '33', '4 Test Street, Coimbatore 641001', $2) returning id`,
    [name ?? `Test Party ${made}`, opening],
  );
  return rows[0]!.id;
}

/** A supply bill of 1000 pieces at `rate` a piece: 1.5 -> 1770.00, 1 -> 1180.00, 2 -> 2360.00. */
async function bill(customer: string, date: string, rate = 1.5, over: Payload = {}): Promise<string> {
  const subtotal = 1000 * rate;
  const half = subtotal * 0.09;
  const payload = intraStatePayload(md, {
    customer_id: customer,
    invoice_date: date,
    due_date: '2026-12-31',
    items: [goodsLine(md, { unit_rate: rate.toFixed(4), line_total: subtotal.toFixed(2) })],
    subtotal: subtotal.toFixed(2),
    cgst: half.toFixed(2),
    sgst: half.toFixed(2),
    grand_total: (subtotal + 2 * half).toFixed(2),
    ...over,
  });
  return (await syncInvoice(db, ACTORS.staff, payload)).invoice_id;
}

/** A job-work bill (Type LABOUR on Durga's screen) of 1770.00, for material of the party's own lot. */
async function jobWorkBill(customer: string, date: string): Promise<string> {
  made += 1;
  const { rows } = await db.query<{ id: string }>(
    `insert into public.job_work_ledger (customer_id, party_dc_no, party_dc_date, material_grade, inward_weight_kg)
     values ($1, $2, '2026-11-02', 'EN8', 100) returning id`,
    [customer, `PDC-${made}`],
  );
  return bill(customer, date, 1.5, {
    bill_type: 'job_work',
    job_work_returns: [{ lot_id: rows[0]!.id, returned_weight_kg: '40', scrap_weight_kg: '0' }],
  });
}

/** One row of the posting the screen showed: `due` is 'opening' or a bill's id. */
interface Line {
  due: string;
  from_advance?: string;
  adjusted?: string;
}
interface Answer {
  receipt_id: string;
  receipt_no: string;
  kept: string;
  advance: string;
  replayed: boolean;
}

let refs = 0;
function payment(customer: string, amount: string, lines: Line[], kept: string, over: Payload = {}): Payload {
  refs += 1;
  return {
    client_receipt_id: randomUUID(),
    customer_id: customer,
    amount,
    received_on: TODAY,
    mode: 'bank_transfer',
    reference: `UTR ${refs}`,
    shown: { lines: lines.map(({ due, from_advance = '0.00', adjusted = '0.00' }) => ({ due, from_advance, adjusted })), kept },
    ...over,
  };
}
async function save(payload: Payload, actor: Actor = ACTORS.staff): Promise<Answer> {
  const rows = await queryAs<Answer>(db, actor, 'select * from public.record_receipt($1::jsonb)', [JSON.stringify(payload)]);
  return rows[0]!;
}
const receive = (customer: string, amount: string, lines: Line[], kept: string, over: Payload = {}): Promise<Answer> =>
  save(payment(customer, amount, lines, kept, over));

async function advancePost(customer: string, actor: Actor = ACTORS.staff): Promise<{ used: string; items: number; advance: string }> {
  const rows = await queryAs<{ used: string; items: number; advance: string }>(db, actor, 'select * from public.advance_post($1)', [customer]);
  return rows[0]!;
}
async function remove(
  receiptId: string,
  reason = 'cheque bounced',
  actor: Actor = ACTORS.owner,
): Promise<{ receipt_id: string; receipt_no: string; bills: number; advance: string }> {
  const rows = await queryAs<{ receipt_id: string; receipt_no: string; bills: number; advance: string }>(
    db,
    actor,
    'select * from public.void_receipt($1, $2)',
    [receiptId, reason],
  );
  return rows[0]!;
}

/** '1770.00 paid': what the bill has received, and its state. */
async function state(invoiceId: string): Promise<string> {
  const { rows } = await db.query<{ s: string }>(
    `select amount_paid::text || ' ' || payment_status::text as s from public.invoices where id = $1`,
    [invoiceId],
  );
  return rows[0]!.s;
}
async function invoiceNo(invoiceId: string): Promise<string> {
  const { rows } = await db.query<{ n: string }>('select invoice_no as n from public.invoices where id = $1', [invoiceId]);
  return rows[0]!.n;
}
/** Where a payment's money went: the bill's id or 'opening', the amount, A when from its advance later, void. */
async function uses(receiptId: string): Promise<string[]> {
  const { rows } = await db.query<{ u: string }>(
    `select coalesce(invoice_id::text, 'opening') || ' ' || amount::text
            || case when from_advance then ' A' else '' end
            || case when voided_at is not null then ' void' else '' end as u
       from public.payments where receipt_id = $1`,
    [receiptId],
  );
  return rows.map((row) => row.u).sort();
}
const sorted = (list: string[]): string[] => [...list].sort();

async function call<T>(fn: string, args: unknown[], actor: Actor = ACTORS.staff): Promise<T> {
  const [row] = await queryAs<{ r: T }>(db, actor, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args);
  return row!.r;
}
interface PartyDues {
  customer: { id: string; name: string; party_code: string };
  opening: { amount: string; cleared: string; due: string };
  bills: { id: string; invoice_no: string; invoice_date: string; bill_type: string; grand_total: string; amount_paid: string; due: string }[];
  leftovers: { receipt_id: string; receipt_no: string; received_on: string; left: string }[];
  advance: string;
  due: string;
}
const dues = (customer: string, actor: Actor = ACTORS.staff): Promise<PartyDues> => call<PartyDues>('party_dues', [customer], actor);

/** What must hold after anything: a bill has exactly its live money, a payment never gives more than it is. */
async function broken(): Promise<string[]> {
  const { rows } = await db.query<{ problem: string }>(`
    select 'bill ' || i.invoice_no as problem
      from public.invoices as i
     where i.amount_paid <> coalesce((select sum(p.amount) from public.payments as p where p.invoice_id = i.id and p.voided_at is null), 0)
        or (i.amount_paid > i.grand_total)
    union all
    select 'payment ' || r.receipt_no
      from public.receipts as r
     where coalesce((select sum(p.amount) from public.payments as p where p.receipt_id = r.id and p.voided_at is null), 0) > r.amount
        or (r.voided_at is not null and exists (select 1 from public.payments as p where p.receipt_id = r.id and p.voided_at is null))
    union all
    select 'money of nobody ' || p.id from public.payments as p where p.receipt_id is null`);
  return rows.map((row) => row.problem);
}
afterEach(async () => {
  expect(await broken()).toEqual([]);
});


describe('payment numbers', () => {
  beforeAll(async () => {
    db = await createTestDb();
    md = await seedMasterData(db);
  });
  afterAll(async () => {
    await db.close();
    db = main;
    md = mainMd;
  });

  it('are REC/<FY>/<seq> from 0001 in each financial year by itself, by the date of the money, for every way money comes in', async () => {
    const p = await party();
    // A refused payment hands its number back.
    expect((await pgError(receive(p, '100.00', [], '90.00'))).message).toBe(CHANGED);
    expect((await receive(p, '100.00', [], '100.00')).receipt_no).toBe('REC/26-27/0001');
    expect((await receive(p, '100.00', [], '100.00', { received_on: '2026-03-31' })).receipt_no).toBe('REC/25-26/0001');
    expect((await receive(p, '100.00', [], '100.00', { received_on: '2026-04-01' })).receipt_no).toBe('REC/26-27/0002');

    // Money taken with the bill, and money recorded on the bill page, are payments like any other.
    const withBill = await syncInvoice(
      db,
      ACTORS.staff,
      intraStatePayload(md, { amount_paid: '1770.00', payment_status: 'paid', payment_mode: 'upi' }),
    );
    const later = await bill(md.tnCustomerId, '2026-11-21');
    const onPage = await recordPayment(db, ACTORS.staff, later, '500.00', { mode: 'cash', reference: null });
    const { rows } = await db.query<Record<string, unknown>>(
      `select r.receipt_no, r.customer_id, r.amount::text as amount, r.mode::text as mode, r.received_on::text as received_on,
              p.invoice_id, p.amount::text as used, p.from_advance, r.client_receipt_id = p.client_receipt_id as same_id
         from public.receipts as r join public.payments as p on p.receipt_id = r.id
        where p.invoice_id in ($1, $2) order by r.receipt_seq`,
      [withBill.invoice_id, later],
    );
    expect(rows).toEqual([
      { receipt_no: 'REC/26-27/0003', customer_id: md.tnCustomerId, amount: '1770.00', mode: 'upi', received_on: '2026-11-20',
        invoice_id: withBill.invoice_id, used: '1770.00', from_advance: false, same_id: true },
      { receipt_no: 'REC/26-27/0004', customer_id: md.tnCustomerId, amount: '500.00', mode: 'cash', received_on: '2026-11-21',
        invoice_id: later, used: '500.00', from_advance: false, same_id: true },
    ]);
    expect(await state(later)).toBe('500.00 partial');

    // The bill page's retry gives its payment back, numbered once.
    const again = (await db.query<{ id: string }>('select client_receipt_id as id from public.payments where id = $1', [onPage.payment_id])).rows[0]!.id;
    const retry = await recordPayment(db, ACTORS.staff, later, '500.00', { mode: 'cash', reference: null, client_receipt_id: again });
    expect(retry).toEqual({ ...onPage, replayed: true });
    expect((await db.query('select id from public.receipts')).rows).toHaveLength(5);
  });
});


describe('where the money goes', () => {
  it('clears the opening balance first, then the bills oldest first, job work too; cancelled and settled bills are left out', async () => {
    const p = await party('1000.00');
    const c = await bill(p, '2026-11-10', 2); // 2360.00
    const a = await bill(p, '2026-11-01'); // 1770.00
    const a2 = await bill(p, '2026-11-01', 1); // 1180.00, the same day as a but a later number
    const b = await jobWorkBill(p, '2026-11-05'); // 1770.00
    const gone = await bill(p, '2026-10-28');
    await queryAs(db, ACTORS.staff, `update public.invoices set cancelled_at = now(), cancellation_reason = 'wrong party' where id = $1`, [gone]);
    const settled = await bill(p, '2026-10-30');
    await recordPayment(db, ACTORS.staff, settled, '1700.00', { settles_invoice: true, reference: 'TDS 1' });

    const before = await dues(p);
    expect(before.opening).toEqual({ amount: '1000.00', cleared: '0.00', due: '1000.00' });
    expect(before.bills.map((x) => [x.id, x.bill_type, x.grand_total, x.amount_paid, x.due])).toEqual([
      [a, 'supply', '1770.00', '0.00', '1770.00'],
      [a2, 'supply', '1180.00', '0.00', '1180.00'],
      [b, 'job_work', '1770.00', '0.00', '1770.00'],
      [c, 'supply', '2360.00', '0.00', '2360.00'],
    ]);
    expect([before.due, before.advance, before.leftovers]).toEqual(['8080.00', '0.00', []]);

    const r = await receive(
      p,
      '5000.00',
      [
        { due: 'opening', adjusted: '1000.00' },
        { due: a, adjusted: '1770.00' },
        { due: a2, adjusted: '1180.00' },
        { due: b, adjusted: '1050.00' },
      ],
      '0.00',
    );
    expect(r).toMatchObject({ kept: '0.00', advance: '0.00', replayed: false });
    expect([await state(a), await state(a2), await state(b), await state(c)]).toEqual([
      '1770.00 paid',
      '1180.00 paid',
      '1050.00 partial',
      '0.00 unpaid',
    ]);
    expect(await uses(r.receipt_id)).toEqual(sorted(['opening 1000.00', `${a} 1770.00`, `${a2} 1180.00`, `${b} 1050.00`]));

    const after = await dues(p);
    expect(after.opening).toEqual({ amount: '1000.00', cleared: '1000.00', due: '0.00' });
    expect(after.bills.map((x) => [x.id, x.due])).toEqual([
      [b, '720.00'],
      [c, '2360.00'],
    ]);
    expect(after.due).toBe('3080.00');
  });

  it('keeps what is left as the advance, and the next payment of the party uses that advance first', async () => {
    const p = await party();
    const a = await bill(p, '2026-11-01'); // 1770.00
    const first = await receive(p, '2000.00', [{ due: a, adjusted: '1770.00' }], '230.00');
    expect(first).toMatchObject({ kept: '230.00', advance: '230.00' });
    expect((await dues(p)).leftovers).toEqual([
      { receipt_id: first.receipt_id, receipt_no: first.receipt_no, received_on: TODAY, left: '230.00' },
    ]);
    expect((await dues(p)).advance).toBe('230.00');

    const b = await bill(p, '2026-11-10', 2); // 2360.00
    const second = await receive(p, '1000.00', [{ due: b, from_advance: '230.00', adjusted: '1000.00' }], '0.00');
    expect(second).toMatchObject({ kept: '0.00', advance: '0.00' });
    expect(await state(b)).toBe('1230.00 partial');
    expect(await uses(first.receipt_id)).toEqual(sorted([`${a} 1770.00`, `${b} 230.00 A`]));
    expect(await uses(second.receipt_id)).toEqual([`${b} 1000.00`]);
    expect((await dues(p)).leftovers).toEqual([]);
  });

  it('takes the oldest advance first by the date of its money, and keeps the new money when the advance is enough', async () => {
    const p = await party();
    const later = await receive(p, '1000.00', [], '1000.00', { received_on: '2026-11-21' });
    const older = await receive(p, '500.00', [], '500.00', { received_on: '2026-11-20' });
    expect((await dues(p)).leftovers.map((x) => [x.receipt_id, x.left])).toEqual([
      [older.receipt_id, '500.00'],
      [later.receipt_id, '1000.00'],
    ]);
    const a = await bill(p, '2026-11-12', 1); // 1180.00
    const third = await receive(p, '200.00', [{ due: a, from_advance: '1180.00' }], '200.00');
    expect(third).toMatchObject({ kept: '200.00', advance: '520.00' });
    expect(await state(a)).toBe('1180.00 paid');
    expect(await uses(older.receipt_id)).toEqual([`${a} 500.00 A`]);
    expect(await uses(later.receipt_id)).toEqual([`${a} 680.00 A`]);
    expect(await uses(third.receipt_id)).toEqual([]);
  });

  it('Advance Post puts the advance on what is due without new money, dated today', async () => {
    const p = await party();
    const a = await bill(p, '2026-11-01');
    const pay = payment(p, '3000.00', [{ due: a, adjusted: '1770.00' }], '1230.00', { received_on: '2026-11-20', mode: 'cheque' });
    const first = await save(pay);
    const b = await bill(p, '2026-11-10', 2); // 2360.00
    expect(await advancePost(p)).toEqual({ used: '1230.00', items: 1, advance: '0.00' });
    expect(await state(b)).toBe('1230.00 partial');
    const { rows } = await db.query(
      `select receipt_id, received_on::text as received_on, from_advance, mode::text as mode, reference
         from public.payments where invoice_id = $1`,
      [b],
    );
    expect(rows).toEqual([{ receipt_id: first.receipt_id, received_on: TODAY, from_advance: true, mode: 'cheque', reference: pay.reference }]);
    expect(await pgError(advancePost(p))).toEqual({ code: '23514', message: 'advance_post: No Advance Payment' });
  });

  it('Advance Post with nothing due says so and keeps the advance', async () => {
    const p = await party();
    await receive(p, '500.00', [], '500.00');
    expect(await pgError(advancePost(p))).toEqual({ code: '23514', message: 'advance_post: Nothing is due' });
    expect((await dues(p)).advance).toBe('500.00');
    expect((await pgError(advancePost(p, ACTORS.stranger))).code).toBe('42501');
  });
});


describe('deleting a payment', () => {
  it('takes back all its money: the opening balance and its bills owe again, those paid later from its advance too', async () => {
    const p = await party('500.00');
    const a = await bill(p, '2026-11-01'); // 1770.00
    const first = await receive(p, '3000.00', [{ due: 'opening', adjusted: '500.00' }, { due: a, adjusted: '1770.00' }], '730.00');
    const b = await bill(p, '2026-11-10', 2); // 2360.00
    expect(await advancePost(p)).toEqual({ used: '730.00', items: 1, advance: '0.00' });
    const c = await bill(p, '2026-11-12', 1); // 1180.00
    const second = await receive(p, '500.00', [{ due: b, adjusted: '500.00' }], '0.00');

    expect(await remove(first.receipt_id)).toEqual({ receipt_id: first.receipt_id, receipt_no: first.receipt_no, bills: 2, advance: '0.00' });
    expect([await state(a), await state(b), await state(c)]).toEqual(['0.00 unpaid', '500.00 partial', '0.00 unpaid']);
    expect(await uses(first.receipt_id)).toEqual(sorted(['opening 500.00 void', `${a} 1770.00 void`, `${b} 730.00 A void`]));
    expect(await uses(second.receipt_id)).toEqual([`${b} 500.00`]);
    const now = await dues(p);
    expect(now.opening).toEqual({ amount: '500.00', cleared: '0.00', due: '500.00' });
    expect(now.bills.map((x) => [x.id, x.due])).toEqual([
      [a, '1770.00'],
      [b, '1860.00'],
      [c, '1180.00'],
    ]);
    expect(now.advance).toBe('0.00');
    const { rows } = await db.query('select void_reason, voided_at is not null as voided from public.receipts where id = $1', [first.receipt_id]);
    expect(rows).toEqual([{ void_reason: 'cheque bounced', voided: true }]);
  });

  it('is the owner’s, once, with a reason', async () => {
    const p = await party();
    const r = await receive(p, '100.00', [], '100.00');
    expect((await pgError(remove(r.receipt_id, 'typed twice', ACTORS.staff))).code).toBe('42501');
    expect((await pgError(remove(r.receipt_id, 'no'))).code).toBe('23514');
    await remove(r.receipt_id, 'typed twice');
    expect(await pgError(remove(r.receipt_id, 'typed twice'))).toEqual({ code: '23514', message: 'void_receipt: this payment is already deleted' });
    expect((await pgError(remove(randomUUID()))).code).toBe('23503');
    expect((await dues(p)).advance).toBe('0.00');
  });

  it('from the bill page deletes the whole payment; money from an advance goes only with its own payment', async () => {
    const p = await party();
    const a = await bill(p, '2026-11-01');
    const b = await bill(p, '2026-11-02');
    const both = await receive(p, '3000.00', [{ due: a, adjusted: '1770.00' }, { due: b, adjusted: '1230.00' }], '0.00');
    const onA = (await db.query<{ id: string }>('select id from public.payments where receipt_id = $1 and invoice_id = $2', [both.receipt_id, a])).rows[0]!.id;
    expect(await queryAs(db, ACTORS.owner, 'select * from public.void_payment($1, $2)', [onA, 'typed twice'])).toEqual([
      { payment_id: onA, amount_paid: '0.00', payment_status: 'unpaid' },
    ]);
    expect([await state(a), await state(b)]).toEqual(['0.00 unpaid', '0.00 unpaid']);

    const kept = await receive(p, '4000.00', [{ due: a, adjusted: '1770.00' }, { due: b, adjusted: '1770.00' }], '460.00');
    const c = await bill(p, '2026-11-12', 1);
    await advancePost(p);
    const onC = (await db.query<{ id: string }>('select id from public.payments where invoice_id = $1', [c])).rows[0]!.id;
    expect(await pgError(queryAs(db, ACTORS.owner, 'select * from public.void_payment($1, $2)', [onC, 'typed twice']))).toEqual({
      code: '23514',
      message: `void_payment: this money came from the advance of payment ${kept.receipt_no}; delete that payment`,
    });
    expect(await state(c)).toBe('460.00 partial');
  });

  it('comes before cancelling a bill it paid, even when it also paid other bills', async () => {
    const p = await party();
    const a = await bill(p, '2026-11-01'); // 1770.00
    const b = await bill(p, '2026-11-02'); // 1770.00
    const both = await receive(p, '3000.00', [{ due: a, adjusted: '1770.00' }, { due: b, adjusted: '1230.00' }], '0.00');
    const cancel = (id: string) =>
      queryAs(db, ACTORS.owner, `update public.invoices set cancelled_at = now(), cancellation_reason = 'Order cancelled' where id = $1 returning id`, [id]);
    expect((await pgError(cancel(b))).message).toMatch(/has receipts; void them before cancelling/);
    expect(await state(b)).toBe('1230.00 partial');

    await remove(both.receipt_id, 'bill cancelled');
    expect(await cancel(b)).toEqual([{ id: b }]);
    const now = await dues(p);
    expect(now.bills.map((x) => [x.id, x.due])).toEqual([[a, '1770.00']]);
    expect(now.advance).toBe('0.00');
  });
});


describe('the payment reference', () => {
  it('is refused a second time for the same party, in Durga’s words; another party, cash or a deleted payment do not count', async () => {
    const p = await party();
    const q = await party();
    const first = await receive(p, '100.00', [], '100.00', { reference: 'UTR-77' });
    expect(await pgError(receive(p, '100.00', [], '100.00', { reference: ' utr-77 ', mode: 'upi' }))).toEqual({
      code: '23505',
      message: `record_receipt: ${AGAIN}`,
    });
    // Spaces inside do not make it another number either.
    expect((await pgError(receive(p, '100.00', [], '100.00', { reference: 'UTR - 77', mode: 'cheque' }))).code).toBe('23505');
    await receive(q, '100.00', [], '100.00', { reference: 'UTR-77' });
    await receive(p, '100.00', [], '100.00', { reference: 'UTR-77', mode: 'cash' });
    await remove(first.receipt_id);
    await receive(p, '100.00', [], '100.00', { reference: 'UTR-77' });

    // The bill page asks the same.
    const x = await bill(p, '2026-11-20');
    expect(await pgError(recordPayment(db, ACTORS.staff, x, '100.00', { reference: 'utr-77' }))).toEqual({
      code: '23505',
      message: `record_payment: ${AGAIN}`,
    });
    expect(await state(x)).toBe('0.00 unpaid');
  });
});


describe('saving what the screen showed', () => {
  it('refuses a posting other than the one shown, and saves nothing', async () => {
    const p = await party();
    const a = await bill(p, '2026-11-01');
    const count = async (): Promise<number> =>
      (await db.query<{ n: number }>('select count(*)::int as n from public.receipts where customer_id = $1', [p])).rows[0]!.n;
    for (const [lines, kept] of [
      [[{ due: a, adjusted: '900.00' }], '100.00'],
      [[], '1000.00'],
      [[{ due: a, from_advance: '1000.00' }], '0.00'],
      [[{ due: a, adjusted: '1000.00' }], '0.01'],
      [[{ due: a, adjusted: '1000.00' }, { due: 'opening', adjusted: '1.00' }], '0.00'],
    ] as [Line[], string][]) {
      expect(await pgError(receive(p, '1000.00', lines, kept))).toEqual({ code: '23514', message: CHANGED });
    }
    expect((await pgError(save({ ...payment(p, '1000.00', [], '0.00'), shown: null }))).code).toBe('22023');
    expect(await count()).toBe(0);
    expect(await state(a)).toBe('0.00 unpaid');

    // A line of nothing is no difference.
    await receive(p, '1000.00', [{ due: a, adjusted: '1000.00' }, { due: 'opening' }], '0.00');
    expect(await state(a)).toBe('1000.00 partial');
  });

  it('gives the same payment back to a retry, and refuses a retry with other details', async () => {
    const p = await party();
    const a = await bill(p, '2026-11-01');
    const pay = payment(p, '1000.00', [{ due: a, adjusted: '1000.00' }], '0.00');
    const first = await save(pay);
    expect(await save(pay)).toEqual({ ...first, replayed: true }); // the reply was lost; the screen sent it again
    expect(await state(a)).toBe('1000.00 partial');
    for (const change of [{ amount: '1001.00' }, { received_on: '2026-11-22' }, { mode: 'upi' }, { reference: 'UTR other' }, { customer_id: await party() }]) {
      expect(await pgError(save({ ...pay, ...change }))).toEqual({
        code: '23505',
        message: 'record_receipt: this payment was already saved with different details',
      });
    }
  });

  it('refuses what is not a payment', async () => {
    const p = await party();
    const refused = async (over: Payload, actor: Actor = ACTORS.staff): Promise<string | undefined> =>
      (await pgError(save(payment(p, '10.00', [], '10.00', over), actor))).code;
    expect(await refused({ customer_id: randomUUID() })).toBe('23503');
    expect(await refused({ received_on: '2026-11-24' })).toBe('22023');
    expect(await refused({ received_on: '23-11-2026' })).toBe('22023');
    expect(await refused({ amount: '0.00', shown: { lines: [], kept: '0.00' } })).toBe('22023');
    expect(await refused({ amount: '1.234', shown: { lines: [], kept: '1.234' } })).toBe('22023');
    expect(await refused({ client_receipt_id: null })).toBe('22023');
    expect(await refused({}, ACTORS.stranger)).toBe('42501');
    expect(await refused({}, ACTORS.anon)).toBe('42501');
  });
});


describe('the opening balance', () => {
  it('cannot be lowered below what payments already cleared of it', async () => {
    const p = await party('1000.00');
    const r = await receive(p, '600.00', [{ due: 'opening', adjusted: '600.00' }], '0.00');
    const set = (amount: string): Promise<unknown> =>
      queryAs(db, ACTORS.staff, 'update public.customers set opening_balance = $2 where id = $1', [p, amount]);
    expect(await pgError(set('599.99'))).toEqual({
      code: '23514',
      message: 'Opening Balance cannot be less than 600.00: payments already cleared that much of it',
    });
    await set('600.00');
    expect((await dues(p)).opening).toEqual({ amount: '600.00', cleared: '600.00', due: '0.00' });
    await set('2000.00');
    await remove(r.receipt_id);
    await set('0.00');
    expect((await dues(p)).opening).toEqual({ amount: '0.00', cleared: '0.00', due: '0.00' });
  });
});


describe('reads', () => {
  it('party_dues: only for StudFlow users, and nothing for a party that is not there', async () => {
    const p = await party();
    expect((await pgError(dues(p, ACTORS.stranger))).code).toBe('42501');
    expect((await pgError(dues(p, ACTORS.anon))).code).toBe('42501');
    expect(await dues(randomUUID())).toBeNull();
    expect((await dues(p)).customer).toMatchObject({ id: p, name: expect.stringMatching(/^Test Party /), party_code: expect.stringMatching(/^T\d{3,}$/) });
  });

  it('receipt_found: a payment and where its money went', async () => {
    const p = await party('300.00');
    const a = await bill(p, '2026-11-01');
    const r = await receive(p, '2500.00', [{ due: 'opening', adjusted: '300.00' }, { due: a, adjusted: '1770.00' }], '430.00', {
      mode: 'cheque',
      reference: 'CHQ 1001',
    });
    const b = await bill(p, '2026-11-10', 1); // 1180.00
    await advancePost(p);
    const found = await call<Record<string, unknown>>('receipt_found', [r.receipt_id]);
    expect(found).toMatchObject({
      id: r.receipt_id,
      receipt_no: r.receipt_no,
      received_on: TODAY,
      customer_id: p,
      amount: '2500.00',
      mode: 'cheque',
      reference: 'CHQ 1001',
      voided: false,
      void_reason: null,
      kept: '0.00',
    });
    expect(found.uses).toEqual([
      { invoice_id: null, invoice_no: null, invoice_date: null, bill_type: null, total: '300.00', paid: '300.00', amount: '300.00', from_advance: false, received_on: TODAY },
      { invoice_id: a, invoice_no: await invoiceNo(a), invoice_date: '2026-11-01', bill_type: 'supply', total: '1770.00', paid: '1770.00', amount: '1770.00', from_advance: false, received_on: TODAY },
      { invoice_id: b, invoice_no: await invoiceNo(b), invoice_date: '2026-11-10', bill_type: 'supply', total: '1180.00', paid: '430.00', amount: '430.00', from_advance: true, received_on: TODAY },
    ]);
    expect(await call('receipt_found', [randomUUID()])).toBeNull();
    expect((await pgError(call('receipt_found', [r.receipt_id], ACTORS.stranger))).code).toBe('42501');
  });

  it('receipts_found: payments newest first, found by party, number, reference or bill; deleted ones are not added up', async () => {
    const p = await party('500.00', 'Selvam Traders');
    const a = await bill(p, '2026-11-01');
    const r1 = await receive(p, '2000.00', [{ due: 'opening', adjusted: '500.00' }, { due: a, adjusted: '1500.00' }], '0.00', {
      received_on: '2026-11-20',
      reference: 'NEFT 555',
    });
    const r2 = await receive(p, '300.00', [{ due: a, adjusted: '270.00' }], '30.00', { received_on: '2026-11-21', mode: 'cash', reference: null });
    const r3 = await receive(p, '50.00', [], '50.00', { received_on: '2026-11-22', mode: 'upi', reference: 'UPI 9' });
    await remove(r3.receipt_id, 'typed twice');

    interface Found {
      receipts: number;
      total: string;
      rows: Record<string, unknown>[];
    }
    const find = (q: string, month: string | null = null): Promise<Found> => call<Found>('receipts_found', [q, month, 0, 50]);
    const found = await find('selvam');
    expect([found.receipts, found.total]).toEqual([2, '2300.00']);
    const bill_no = await invoiceNo(a);
    const paid = [{ id: a, invoice_no: bill_no }];
    expect(found.rows.map((row) => [row.id, row.amount, row.voided, row.kept, row.bills, row.opening])).toEqual([
      [r3.receipt_id, '50.00', true, '0.00', [], false],
      [r2.receipt_id, '300.00', false, '30.00', paid, false],
      [r1.receipt_id, '2000.00', false, '0.00', paid, true],
    ]);
    expect(found.rows[0]).toMatchObject({
      receipt_no: r3.receipt_no,
      customer_id: p,
      customer: 'Selvam Traders',
      party_code: expect.stringMatching(/^S\d{3,}$/),
      mode: 'upi',
      reference: 'UPI 9',
      received_on: '2026-11-22',
    });
    expect((await find(r2.receipt_no)).rows.map((row) => row.id)).toEqual([r2.receipt_id]);
    expect((await find('neft 555')).rows.map((row) => row.id)).toEqual([r1.receipt_id]);
    expect((await find(bill_no)).rows.map((row) => row.id)).toEqual([r2.receipt_id, r1.receipt_id]);
    expect((await find('selvam', '2026-10-01')).rows).toEqual([]);
    expect((await pgError(call('receipts_found', ['selvam', null, 0, 50], ACTORS.stranger))).code).toBe('42501');
  });

  it('customer_balances: what was owed before, plus the bills, less the advance', async () => {
    const p = await party('1000.00', 'Kumaran Steels');
    const a = await bill(p, '2026-11-01'); // 1770.00
    await receive(p, '3000.00', [{ due: 'opening', adjusted: '1000.00' }, { due: a, adjusted: '1770.00' }], '230.00');
    await bill(p, '2026-11-10', 1); // 1180.00
    const found = await call<{ rows: Record<string, unknown>[] }>('customer_balances', ['Kumaran', 'name', TODAY, 0, 50]);
    expect(found.rows).toHaveLength(1);
    // The opening balance is still 1000.00 on the customer, and nothing of it is owed any more.
    expect(found.rows[0]).toMatchObject({ id: p, opening_balance: '1000.00', opening_due: '0.00', bills: 1, on_bills: '1180.00', advance: '230.00', balance: '950.00' });
  });
});


describe('nobody writes a payment but the database', () => {
  it('refuses direct writes, and lets only StudFlow users read', async () => {
    const p = await party();
    const r = await receive(p, '100.00', [], '100.00');
    for (const actor of [ACTORS.staff, ACTORS.owner, ACTORS.service]) {
      expect((await pgError(queryAs(db, actor, 'update public.receipts set amount = 1 where id = $1', [r.receipt_id]))).code).toBe('42501');
      expect((await pgError(queryAs(db, actor, 'delete from public.receipts where id = $1', [r.receipt_id]))).code).toBe('42501');
      expect(
        (
          await pgError(
            queryAs(
              db,
              actor,
              `insert into public.receipts (receipt_no, fiscal_year, receipt_seq, customer_id, received_on, amount, mode, client_receipt_id)
               values ('REC/26-27/9999', '26-27', 9999, $1, '2026-11-23', 1, 'cash', gen_random_uuid())`,
              [p],
            ),
          )
        ).code,
      ).toBe('42501');
    }
    // Even the SQL editor, which owns the table, changes a payment only by deleting it whole.
    expect((await pgError(queryAs(db, ACTORS.sqlEditor, 'update public.receipts set amount = 1 where id = $1', [r.receipt_id]))).code).toBe('23514');
    expect((await pgError(queryAs(db, ACTORS.sqlEditor, 'delete from public.receipts where id = $1', [r.receipt_id]))).code).toBe('42501');
    expect(await queryAs(db, ACTORS.stranger, 'select id from public.receipts')).toEqual([]);
    expect((await pgError(queryAs(db, ACTORS.anon, 'select id from public.receipts'))).code).toBe('42501');
    expect(await queryAs(db, ACTORS.service, 'select id from public.receipts where id = $1', [r.receipt_id])).toHaveLength(1);
  });
});


describe('the month books', () => {
  const marked = async (): Promise<[string, string | null][]> =>
    (await db.query<{ m: string; i: string | null }>('select distinct month::text as m, invoice_id::text as i from private.book_changes order by 1, 2'))
      .rows.map((row) => [row.m, row.i]);

  it('a payment marks its month; money from an advance marks its own month, its bill’s and its payment’s', async () => {
    const p = await party();
    await db.exec('delete from private.book_changes');
    await receive(p, '500.00', [], '500.00', { received_on: '2026-10-30' });
    expect(await marked()).toEqual([['2026-10-01', null]]);

    const a = await bill(p, '2026-11-01');
    await db.exec('delete from private.book_changes');
    await advancePost(p);
    expect(await marked()).toEqual([
      ['2026-10-01', a],
      ['2026-11-01', a],
    ]);
  });
});


describe('payments made before 013', () => {
  it('each become a payment of their own, numbered by date in their financial year', async () => {
    const old = await createTestDb({ upTo: '012' });
    try {
      const oldMd = await seedMasterData(old);
      const issue = async (over: Payload): Promise<string> =>
        (await syncInvoice(old, ACTORS.staff, intraStatePayload(oldMd, over))).invoice_id;
      const a = await issue({ invoice_date: '2026-11-01' });
      const b = await issue({ invoice_date: '2026-11-02' });
      const paidAtBilling = await issue({ invoice_date: '2026-11-03', amount_paid: '1770.00', payment_status: 'paid', payment_mode: 'upi' });
      const pa = await recordPayment(old, ACTORS.staff, a, '500.00', { received_on: '2026-11-21', reference: 'UTR 1' });
      const pb = await recordPayment(old, ACTORS.staff, b, '300.00', { received_on: '2026-11-20' });
      const pv = await recordPayment(old, ACTORS.staff, a, '200.00', { received_on: '2026-11-22' });
      await queryAs(old, ACTORS.owner, `select public.void_payment($1, 'typed twice')`, [pv.payment_id]);
      const pOld = await recordPayment(old, ACTORS.staff, b, '100.00', { received_on: '2026-03-31' });
      const pBill = (await old.query<{ id: string }>('select id from public.payments where invoice_id = $1', [paidAtBilling])).rows[0]!.id;

      const m013 = migrationFiles().find(({ name }) => name.startsWith('013'));
      expect(m013).toBeDefined();
      await old.exec(`set role supabase_postgres; ${m013?.sql ?? ''}; reset role;`);

      const { rows } = await old.query(
        `select r.receipt_no, r.received_on::text as received_on, r.amount::text as amount, r.mode::text as mode, r.reference,
                r.void_reason, r.customer_id, p.id as payment_id, p.from_advance, r.client_receipt_id = p.client_receipt_id as same_id
           from public.receipts as r join public.payments as p on p.receipt_id = r.id
          order by r.fiscal_year, r.receipt_seq`,
      );
      const row = (receipt_no: string, received_on: string, amount: string, mode: string, reference: string | null, void_reason: string | null, payment_id: string) =>
        ({ receipt_no, received_on, amount, mode, reference, void_reason, customer_id: oldMd.tnCustomerId, payment_id, from_advance: false, same_id: true });
      expect(rows).toEqual([
        row('REC/25-26/0001', '2026-03-31', '100.00', 'bank_transfer', null, null, pOld.payment_id),
        row('REC/26-27/0001', '2026-11-03', '1770.00', 'upi', null, null, pBill),
        row('REC/26-27/0002', '2026-11-20', '300.00', 'bank_transfer', null, null, pb.payment_id),
        row('REC/26-27/0003', '2026-11-21', '500.00', 'bank_transfer', 'UTR 1', null, pa.payment_id),
        row('REC/26-27/0004', '2026-11-22', '200.00', 'bank_transfer', null, 'typed twice', pv.payment_id),
      ]);

      // The next payment follows on.
      const p = (await old.query<{ id: string }>(`insert into public.customers (name, state_code) values ('Next Party', '33') returning id`)).rows[0]!.id;
      const [next] = await queryAs<Answer>(old, ACTORS.staff, 'select * from public.record_receipt($1::jsonb)', [
        JSON.stringify(payment(p, '10.00', [], '10.00')),
      ]);
      expect(next?.receipt_no).toBe('REC/26-27/0005');
    } finally {
      await old.close();
    }
  });
});
