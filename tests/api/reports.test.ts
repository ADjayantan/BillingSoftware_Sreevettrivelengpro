// Step 8, Durga's reports (specs/durga-report-plan.md, task 5): the two report routes end to end, on
// real Zod, supabase-js, SQL and RLS (PGlite). Bills, challans and payments are made by the database's
// own functions; every report's figures are then held against the database's own sums, and Payment
// Pending against customer_balances, party by party.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createClient as createSupabase } from '@supabase/supabase-js';
import { decimalToPaise } from '@/lib/money';
import type { ReportDoc } from '@/lib/report-doc';
import { reportPath, type ReportForm } from '@/lib/report-form';
import { REPORT_SAY, type Choice, type ListName, type ReportName } from '@/lib/report-words';
import { ACTORS, createTestDb, goodsLine, intraStatePayload, queryAs, seedMasterData, syncInvoice, type Actor, type MasterData, type Payload } from '../db/harness';
import { pgliteFetch } from '../support/postgrest';

const TODAY = '2026-11-23';
let db: PGlite;
let md: MasterData;
let actor: Actor = ACTORS.staff;
let maxRows = 1000;

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const client = createSupabase('http://localhost', 'sb_publishable_test', {
      global: { fetch: pgliteFetch(db, () => actor, maxRows) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    client.auth.getClaims = (async () => ({ data: { claims: {} }, error: null })) as unknown as typeof client.auth.getClaims;
    return client;
  },
}));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** GET an address of the report routes, as `as`. */
async function get(path: string, as: Actor = ACTORS.staff): Promise<Response> {
  const [, name = '', search = ''] = /^\/api\/reports\/([a-z-]+)(\?.*)?$/.exec(path) ?? [];
  const { GET } = name === 'choices' ? await import('@/app/api/reports/choices/route') : await import('@/app/api/reports/[name]/route');
  actor = as;
  try {
    const params: Record<string, string> = name === 'choices' ? {} : { name };
    return await (GET as Handler)(new Request(`http://localhost/api/reports/${name}${search}`), { params: Promise.resolve(params) });
  } finally {
    actor = ACTORS.staff;
  }
}
interface Reply<T> {
  status: number;
  data: T;
  error: { code: string; message: string };
}
async function answer<T>(path: string, as?: Actor): Promise<Reply<T>> {
  const response = await get(path, as);
  return { status: response.status, ...((await response.json()) as Omit<Reply<T>, 'status'>) };
}
async function report(name: ReportName, form: ReportForm, as?: Actor): Promise<ReportDoc> {
  const reply = await answer<{ doc: ReportDoc }>(reportPath(name, form), as);
  expect(reply.status, reply.error?.message).toBe(200);
  return reply.data.doc;
}
const choices = async (list: ListName, as?: Actor): Promise<Choice[]> => (await answer<{ choices: Choice[] }>(`/api/reports/choices?list=${list}`, as)).data.choices;

const inMonth = (label: string): ReportForm => ({ kind: 'range', for: label, from: '2026-11-01', to: TODAY });
/** '1,23,456.78' as paise. */
const paise = (text: string | undefined): number => decimalToPaise((text ?? '').replaceAll(',', ''));
/** The Grand Total row. */
const grand = (doc: ReportDoc): readonly string[] => doc.rows.at(-1)?.cells ?? [];
const groups = (doc: ReportDoc): (string | undefined)[] => doc.rows.filter((row) => row.tone === 'group').map((row) => row.cells[0]);
/** A sum of the database, read past RLS, in paise. */
async function dbPaise(sql: string): Promise<number> {
  const { rows } = await db.query<{ sum: string | null }>(sql);
  return decimalToPaise(rows[0]?.sum ?? '0');
}

let annai = '';
let kavin = '';
let sakthi = '';
const bills: Record<string, string> = {};

async function party(name: string, opening = '0.00', mobile: string | null = null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.customers (name, state_code, address, opening_balance, mobile)
     values ($1, '33', '4 Test Street, Coimbatore 641001', $2, $3) returning id`,
    [name, opening, mobile],
  );
  return rows[0]!.id;
}

/** A supply bill of 1000 pieces at `rate` a piece: 1 -> 1180.00, 1.5 -> 1770.00, 2 -> 2360.00. */
async function bill(customer: string, date: string, rate: number, over: Payload = {}): Promise<string> {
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

/** A job-work bill (LABOUR) of 1770.00, for material of the party's own lot. */
async function jobWork(customer: string, date: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.job_work_ledger (customer_id, party_dc_no, party_dc_date, material_grade, inward_weight_kg)
     values ($1, 'PDC-1', '2026-11-02', 'EN8', 100) returning id`,
    [customer],
  );
  return bill(customer, date, 1.5, { bill_type: 'job_work', job_work_returns: [{ lot_id: rows[0]!.id, returned_weight_kg: '40', scrap_weight_kg: '0' }] });
}

/** A payment through record_receipt, with the posting the screen would have shown. */
async function receive(customer: string, amount: string, mode: string, reference: string | null, lines: { due: string; adjusted: string }[], kept: string): Promise<string> {
  const payload = {
    client_receipt_id: randomUUID(),
    customer_id: customer,
    amount,
    received_on: TODAY,
    mode,
    reference,
    shown: { lines: lines.map(({ due, adjusted }) => ({ due, from_advance: '0.00', adjusted })), kept },
  };
  const rows = await queryAs<{ receipt_id: string }>(db, ACTORS.staff, 'select * from public.record_receipt($1::jsonb)', [JSON.stringify(payload)]);
  return rows[0]!.receipt_id;
}

/** A challan of some pieces at 1.50, before any bill. */
async function challan(customer: string, date: string, quantity: string): Promise<string> {
  const payload = {
    client_challan_id: randomUUID(), dc_date: date, customer_id: customer,
    lines: [{ stud_item_id: md.studItemId, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity, unit_rate: '1.50', line_total: (Number(quantity) * 1.5).toFixed(2), ref_no: 'PO-7', ref_date: date }],
  };
  return (await queryAs<{ delivery_id: string }>(db, ACTORS.staff, 'select delivery_id from public.save_challan($1::jsonb)', [JSON.stringify(payload)]))[0]!.delivery_id;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-23T06:00:00Z') });
  db = await createTestDb();
  md = await seedMasterData(db);
  // Murugan Engineering Works (M001) brings 750.00 from the old books; Bharat Fasteners (B001) nothing.
  await db.query('update public.customers set opening_balance = 750 where id = $1', [md.tnCustomerId]);
  annai = await party('Annai Steels', '500.00', '9876500001');
  kavin = await party('Kavin Forge');
  sakthi = await party('Sakthi Auto');

  bills.b1 = await bill(annai, '2026-11-10', 1);
  bills.b2 = await bill(kavin, '2026-11-12', 1.5);
  bills.b3 = await bill(annai, '2026-11-15', 2);
  await queryAs(db, ACTORS.staff, `update public.invoices set cancelled_at = now(), cancellation_reason = 'wrong party' where id = $1`, [bills.b3]);
  bills.b4 = await jobWork(kavin, '2026-11-18');
  bills.b5 = await bill(annai, '2026-11-20', 1);
  bills.b6 = await bill(sakthi, '2026-11-21', 1);

  // Annai: the opening 500.00, then b1 in full, then 320.00 of b5 (860.00 still owed).
  await receive(annai, '1000.00', 'cash', null, [{ due: 'opening', adjusted: '500.00' }, { due: bills.b1, adjusted: '500.00' }], '0.00');
  await receive(annai, '1000.00', 'upi', 'UPI-77', [{ due: bills.b1, adjusted: '680.00' }, { due: bills.b5, adjusted: '320.00' }], '0.00');
  // Kavin: b2 in full and 230.00 of the job-work bill b4; a second payment was deleted.
  await receive(kavin, '2000.00', 'cheque', 'CHQ 1', [{ due: bills.b2, adjusted: '1770.00' }, { due: bills.b4, adjusted: '230.00' }], '0.00');
  const bounced = await receive(kavin, '300.00', 'cash', null, [{ due: bills.b4, adjusted: '300.00' }], '0.00');
  await queryAs(db, ACTORS.owner, 'select * from public.void_receipt($1, $2)', [bounced, 'cheque bounced']);
  // Sakthi: b6 in full and 320.00 kept as advance; a later bill b7 is owed whole.
  await receive(sakthi, '1500.00', 'bank_transfer', 'UTR 9', [{ due: bills.b6, adjusted: '1180.00' }], '320.00');
  await receive(md.tnCustomerId, '250.00', 'cash', null, [{ due: 'opening', adjusted: '250.00' }], '0.00');
  bills.b7 = await bill(sakthi, '2026-11-22', 1);
  // Challans made before any bill (017): Annai's, and one of Sakthi's that was cancelled.
  await challan(annai, '2026-11-19', '500');
  await queryAs(db, ACTORS.staff, 'select public.cancel_challan($1, $2)', [await challan(sakthi, '2026-11-20', '70'), 'wrong party']);
});
afterAll(async () => {
  vi.useRealTimers();
  await db.close();
});

describe('the drop-downs', () => {
  it('give the bills of the year in number order, the parties by code and by name, the products', async () => {
    expect((await choices('bills')).map((choice) => choice.code)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `INV/26-27/000${n}`));
    // The job-work bill's, and those made alone; a bill of goods has none of its own.
    expect((await choices('challans')).map((choice) => choice.code)).toEqual([1, 2, 3].map((n) => `DC/26-27/000${n}`));
    expect((await choices('parties-code')).map((choice) => choice.code)).toEqual(['A001', 'B001', 'K001', 'M001', 'S001']);
    expect((await choices('parties-name')).map((choice) => choice.name)).toEqual([
      'Annai Steels', 'Bharat Fasteners Pvt Ltd', 'Kavin Forge', 'Murugan Engineering Works', 'Sakthi Auto',
    ]);
    expect((await choices('receipts')).map((choice) => choice.code)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `REC/26-27/000${n}`));
    expect((await choices('items-code')).map((choice) => choice.code)).toEqual(['M12X150-EN8']);
  });
});

describe('the sales reports agree with the database', () => {
  const live = `from public.invoices where cancelled_at is null and invoice_date between '2026-11-01' and '${TODAY}'`;

  it('Sales Register by INVOICE DATE: every figure, the cancelled bill listed and not counted', async () => {
    const doc = await report('sales-register', inMonth('INVOICE DATE'));
    expect(grand(doc).slice(5).map(paise)).toEqual([
      await dbPaise(`select sum(subtotal - discount_amount + packing_charge + delivery_charge)::text as sum ${live}`),
      await dbPaise(`select sum(cgst)::text as sum ${live}`),
      await dbPaise(`select sum(sgst)::text as sum ${live}`),
      await dbPaise(`select sum(igst)::text as sum ${live}`),
      await dbPaise(`select sum(round_off)::text as sum ${live}`),
      await dbPaise(`select sum(grand_total)::text as sum ${live}`),
    ]);
    expect(doc.rows.filter((row) => row.mark === 'CANCELLED').map((row) => row.cells[1])).toEqual(['INV/26-27/0003']);
    expect(doc.notes).toEqual(['Bills: 6. Cancelled, not counted: 1']);
    expect([doc.title, doc.scope, doc.printed, doc.company.name]).toEqual([
      'SALES REGISTER REPORT (BILL STATEMENT)', 'INVOICE DATE From 01/11/2026 To 23/11/2026', '23/11/2026', 'Demo Stud Works',
    ]);
  });

  it('Sales Register by INVOICE NO and by PARTY NAME: the range of the year, both ends kept', async () => {
    const numbers = await choices('bills');
    const some = await report('sales-register', { kind: 'range', for: 'INVOICE NO', from: numbers[1]!.id, to: numbers[3]!.id });
    expect(some.rows.slice(0, -1).map((row) => row.cells[1])).toEqual(['INV/26-27/0002', 'INV/26-27/0003', 'INV/26-27/0004']);
    expect(some.scope).toBe('INVOICE NO INV/26-27/0002 To INV/26-27/0004 (2026-27)');

    const names = await choices('parties-name');
    const byName = await report('sales-register', { kind: 'range', for: 'PARTY NAME', from: names[0]!.id, to: names[2]!.id });
    expect(groups(byName)).toEqual(['Annai Steels (A001)', 'Kavin Forge (K001)']);
    expect(byName.scope).toBe('PARTY NAME Annai Steels To Kavin Forge (2026-27)');
  });

  it('Sales Report and DC Register: the goods of the live bills', async () => {
    const goods = await report('sales-report', inMonth('INV DATE'));
    expect(paise(grand(goods)[8])).toBe(
      await dbPaise(`select sum(it.line_total)::text as sum from public.invoice_items as it join public.invoices as i on i.id = it.invoice_id
                      where i.cancelled_at is null and i.invoice_date between '2026-11-01' and '${TODAY}'`),
    );
    const items = await choices('items-code');
    const byItem = await report('sales-report', { kind: 'range', for: 'ITEM CODE', from: items[0]!.id, to: items.at(-1)!.id });
    expect(grand(byItem).slice(5, 7)).toEqual(['6,000', '799.014']);

    const challans = await report('dc-register', inMonth('DC DATE'));
    expect(challans.rows.slice(0, -1).map((row) => [...row.cells.slice(1, 6), ...row.cells.slice(8), row.mark ?? ''])).toEqual([
      ['DC/26-27/0001', '18/11/2026', 'K001', 'Kavin Forge', 'INV/26-27/0004', '1,000', '133.169', ''],
      ['DC/26-27/0002', '19/11/2026', 'A001', 'Annai Steels', '', '500', '', ''],
      ['DC/26-27/0003', '20/11/2026', 'S001', 'Sakthi Auto', '', '', '', 'CANCELLED'],
    ]);
    expect(grand(challans).slice(8)).toEqual(['1,500', '133.169']);
    const names = await choices('parties-name');
    const byName = await report('dc-register', { kind: 'range', for: 'PARTY NAME', from: names[0]!.id, to: names[2]!.id });
    expect(groups(byName)).toEqual(['Annai Steels (A001)', 'Kavin Forge (K001)']);
    expect(grand(byName).slice(8)).toEqual(['1,500', '133.169']);
  });
});

describe('the payment reports agree with the database', () => {
  it('Payment Register by PAYMENT DATE: what came in, what went on bills, what is advance', async () => {
    const doc = await report('payment-register', { kind: 'range', for: 'PAYMENT DATE', from: TODAY, to: TODAY });
    const [adjusted, advance, amount] = grand(doc).slice(7).map(paise);
    expect(amount).toBe(await dbPaise('select sum(amount)::text as sum from public.receipts where voided_at is null'));
    expect(adjusted).toBe(await dbPaise('select sum(amount)::text as sum from public.payments where voided_at is null'));
    expect(advance).toBe(32_000);
    expect(doc.rows.filter((row) => row.mark === 'DELETED')).toHaveLength(1);
    expect(doc.notes).toEqual(['Payments: 5. Deleted, not counted: 1']);
  });

  it('Payment Register SALES, LABOUR and ADVANCE', async () => {
    const day = { kind: 'range', from: TODAY, to: TODAY } as const;
    const sales = await report('payment-register', { ...day, for: 'SALES' });
    expect(paise(grand(sales)[8])).toBe(
      await dbPaise(`select sum(p.amount)::text as sum from public.payments as p join public.invoices as i on i.id = p.invoice_id
                      where p.voided_at is null and i.bill_type = 'supply'`),
    );
    const labour = await report('payment-register', { ...day, for: 'LABOUR' });
    expect(labour.rows.slice(0, -1).map((row) => [row.cells[5], row.cells[8]])).toEqual([['INV/26-27/0004', '230.00']]);
    const advance = await report('payment-register', { ...day, for: 'ADVANCE' });
    expect(advance.rows.slice(0, -1).map((row) => row.cells.slice(6))).toEqual([['1,500.00', '1,180.00', '320.00']]);
  });

  it('Payment Pending agrees with customer_balances for every party', async () => {
    const pending = (mode: 'sales' | 'labour'): Promise<ReportDoc> => report('payment-pending', { kind: 'pending', mode, on: TODAY, parties: 'all' });
    const sales = await pending('sales');
    expect(groups(sales)).toEqual(['Annai Steels (A001)', 'Murugan Engineering Works (M001)', 'Sakthi Auto (S001)']);
    expect(sales.rows.filter((row) => row.tone === undefined).map((row) => [row.cells[1], ...row.cells.slice(5)])).toEqual([
      ['INV/26-27/0005', '1,180.00', '320.00', '860.00'],
      ['Opening Balance', '750.00', '250.00', '500.00'],
      ['INV/26-27/0007', '1,180.00', '0.00', '1,180.00'],
    ]);
    expect(grand(sales).slice(5)).toEqual(['3,110.00', '570.00', '2,540.00']);
    expect(sales.notes).toEqual(['Advances not on any bill: 320.00']);
    expect(sales.scope).toBe('SALES, bills up to 23/11/2026, Selected Parties : All');

    // Opening still owed + what is owed on bills of both kinds - advance = the balance Payment Entry shows.
    const owing = (doc: ReportDoc): Map<string, { due: number; advance: number }> => {
      const found = new Map<string, { due: number; advance: number }>();
      let party = { due: 0, advance: 0 };
      for (const row of doc.rows) {
        if (row.tone === 'group') found.set(row.cells[0] ?? '', (party = { due: 0, advance: 0 }));
        else if (row.tone === undefined) party.due += paise(row.cells[7]);
        else if (row.tone === 'note') party.advance = paise(row.cells[0]?.split(': ')[1]);
      }
      return found;
    };
    const [supply, labour] = [owing(sales), owing(await pending('labour'))];
    const [answer] = await queryAs<{ b: { rows: { id: string; name: string; balance: string }[] } }>(
      db, ACTORS.staff, `select public.customer_balances(null, 'name', $1, 0, 100) as b`, [TODAY],
    );
    const { rows: codes } = await db.query<{ id: string; party_code: string }>('select id, party_code from public.customers');
    const codeOf = new Map(codes.map((row) => [row.id, row.party_code]));
    expect(answer!.b.rows).toHaveLength(5);
    for (const row of answer!.b.rows) {
      const heading = `${row.name} (${codeOf.get(row.id)})`;
      const [s, l] = [supply.get(heading), labour.get(heading)];
      const advance = Math.max(s?.advance ?? 0, l?.advance ?? 0);
      expect((s?.due ?? 0) + (l?.due ?? 0) - advance, row.name).toBe(decimalToPaise(row.balance));
    }
  });

  it('Payment Pending for ticked parties, as a PDF', async () => {
    const form: ReportForm = { kind: 'pending', mode: 'sales', on: TODAY, parties: ['A001', 'S001'] };
    const doc = await report('payment-pending', form);
    expect(groups(doc)).toEqual(['Annai Steels (A001)', 'Sakthi Auto (S001)']);
    expect(doc.scope).toBe('SALES, bills up to 23/11/2026, Selected Parties : 2');
    const response = await get(reportPath('payment-pending', form, 'pdf'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="Payment Pending 23-11-2026.pdf"');
    expect(new TextDecoder().decode((await response.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });

  it('Payment Register Invoice Wise: billed, received and balance of the live supply bills', async () => {
    const doc = await report('payment-invoice', { kind: 'invoice', for: 'sales', selection: 'all', party: '', from: '2026-11-01', to: TODAY });
    const supply = `from public.invoices where bill_type = 'supply' and cancelled_at is null and invoice_date between '2026-11-01' and '${TODAY}'`;
    expect([3, 8, 9].map((at) => paise(grand(doc)[at]))).toEqual([
      await dbPaise(`select sum(grand_total)::text as sum ${supply}`),
      await dbPaise(`select sum(p.amount)::text as sum from public.payments as p join public.invoices as i on i.id = p.invoice_id
                      where p.voided_at is null and i.bill_type = 'supply' and i.cancelled_at is null`),
      await dbPaise(`select sum(grand_total - amount_paid)::text as sum ${supply}`),
    ]);
    const one = await report('payment-invoice', { kind: 'invoice', for: 'labour', selection: 'selection', party: kavin, from: '2026-11-01', to: TODAY });
    expect(groups(one)).toEqual(['Kavin Forge (K001)']);
    expect(grand(one).slice(8)).toEqual(['230.00', '1,540.00']);
  });
});

describe('the master reports', () => {
  it('Party Master by PARTY CODE and by MOBILE NO, Item Master by ITEM CODE', async () => {
    const codes = await choices('parties-code');
    const doc = await report('party-master', { kind: 'range', for: 'PARTY CODE', from: codes[0]!.id, to: codes.at(-1)!.id });
    expect(doc.rows.map((row) => row.cells[1])).toEqual(['A001', 'B001', 'K001', 'M001', 'S001']);
    expect(doc.columns.map((col) => col.head)).toEqual(['S.No', 'Party Code', 'Party Name', 'GST No', 'Address', 'Phone']);
    const mobiles = await report('party-master', { kind: 'range', for: 'MOBILE NO', from: '', to: '' });
    expect(mobiles.rows.map((row) => row.cells[2])).toEqual(['Annai Steels']);
    expect(mobiles.scope).toBe('Every party with a MOBILE NO');

    const items = await choices('items-code');
    await db.exec('update public.stud_items set opening_stock = 12.125, stock_unit = \'KGS\'');
    const products = await report('item-master', { kind: 'range', for: 'ITEM CODE', from: items[0]!.id, to: items.at(-1)!.id });
    expect(products.rows.map((row) => row.cells[0])).toEqual(['M12X150-EN8']);
    expect(products.rows[0]?.cells[2]).toBe('12.125 KGS');
  });
});

describe('a challan that was billed', () => {
  it('has the number of its bill in the DC Register', async () => {
    const { rows } = await db.query<{ id: string }>('select t.id from public.delivery_items as t join public.deliveries as d on d.id = t.delivery_id where d.customer_id = $1', [annai]);
    const line = goodsLine(md, { qty_pieces: 500, total_weight_kg: null, unit_rate: '1.5000', line_total: '750.00', cgst_amount: '67.50', sgst_amount: '67.50', igst_amount: '0.00', order_mode: 'DC', source_id: rows[0]!.id, ref_no: 'PO-7', ref_date: '2026-11-19' });
    await bill(annai, '2026-11-23', 0.75, { items: [line] });
    const doc = await report('dc-register', inMonth('DC DATE'));
    expect(doc.rows.find((row) => row.cells[1] === 'DC/26-27/0002')?.cells.slice(5)).toEqual(['INV/26-27/0008', '', 'Own vehicle', '500', '']);
  });
});

describe('orders, mixed challans and partial billing', () => {
  const goods = (over: Payload = {}) => ({
    stud_item_id: md.studItemId, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs',
    quantity: '1000', unit_rate: '1.50', line_total: '1500.00', ref_no: 'PO-1', ref_date: '2026-11-18', ...over,
  });
  async function order(customer: string) {
    const payload = {
      client_order_id: randomUUID(), order_date: '2026-11-20', customer_id: customer, gross_total: '1500.00',
      discount_percent: '10', discount_amount: '150.00', cgst_percent: '9', sgst_percent: '9', igst_percent: '0',
      cgst: '121.50', sgst: '121.50', igst: '0.00', other_charges: '0.00', round_off: '0.00', net_amount: '1593.00', lines: [goods()],
    };
    return (await queryAs<{ order_id: string; order_no: string }>(db, ACTORS.staff, 'select * from public.save_customer_order($1::jsonb)', [JSON.stringify(payload)]))[0]!;
  }
  const range = (label: string, from: string, to = from): ReportForm => ({ kind: 'range', for: label, from, to });
  const pending = async (mode: string, source: string) =>
    (await queryAs<{ pending: string }>(db, ACTORS.staff, 'select pending from public.pending_lines($1, $2, null) where source_id = $3', [annai, mode, source]))[0]?.pending;

  it('pages past a one-row server limit and totals the order values for the chosen date, number or party', async () => {
    const a = await order(annai);
    const b = await order(kavin);
    maxRows = 1;
    try {
      expect((await choices('orders')).map((row) => row.id)).toEqual([a.order_id, b.order_id]);
      const doc = await report('order-register', inMonth('ORDER DATE'));
      expect(grand(doc).slice(5)).toEqual(['3,000.00', '300.00', '243.00', '243.00', '0.00', '0.00', '0.00', '3,186.00']);
      const one = await report('order-register', range('ORDER NO', b.order_id));
      expect(one.rows[0]?.cells[1]).toBe(b.order_no);
      expect(grand(one).at(-1)).toBe('1,593.00');
      expect(groups(await report('order-register', range('PARTY NAME', annai)))).toEqual(['Annai Steels (A001)']);
      expect((await report('order-pending', range('PARTY CODE', kavin))).notes[0]).toBe('Pending now: 1000 NOS, 0 KGS');
      expect((await report('order-pending', inMonth('ORDER DATE'), ACTORS.stranger)).rows).toEqual([]);
      expect(await choices('orders', ACTORS.stranger)).toEqual([]);
      const pdf = await get(reportPath('order-register', inMonth('ORDER DATE'), 'pdf'));
      expect(pdf.headers.get('content-type')).toBe('application/pdf');
    } finally {
      maxRows = 1000;
    }
  });

  it('deducts a DC once, keeps units separate and restores each balance on cancellation', async () => {
    const a = await order(annai);
    const item = (await db.query<{ id: string }>('select id from public.customer_order_items where order_id = $1', [a.order_id])).rows[0]!.id;
    const payload = {
      client_challan_id: randomUUID(), dc_date: '2026-11-22', customer_id: annai,
      lines: [goods({ order_mode: 'ORDER', order_item_id: item, quantity: '400', line_total: '600.00' }),
        goods({ billing_unit: 'kg', quantity: '0.230001', unit_rate: '100', line_total: '23.00' })],
    };
    const dc = (await queryAs<{ delivery_id: string; dc_no: string }>(db, ACTORS.staff, 'select * from public.save_challan($1::jsonb)', [JSON.stringify(payload)]))[0]!;
    const sent = (await db.query<{ id: string }>('select id from public.delivery_items where delivery_id = $1 and order_item_id is not null', [dc.delivery_id])).rows[0]!.id;
    const take = (mode: string, id: string) => bill(annai, TODAY, 0.15, { items: [goodsLine(md, {
      qty_pieces: 100, total_weight_kg: null, unit_rate: '1.50', line_total: '150.00', cgst_amount: '13.50', sgst_amount: '13.50',
      igst_amount: '0.00', order_mode: mode, source_id: id, ref_no: 'PO-1', ref_date: '2026-11-18',
    })] });
    await take('ORDER', item);
    const invoice = await take('DC', sent);
    const orderPending = async () => (await report('order-pending', range('ORDER NO', a.order_id))).rows[0]?.cells.slice(-3);
    const dcPending = () => report('sales-invoice-pending', range('DC DATE', '2026-11-22'));
    expect(await orderPending()).toEqual(['1000', '500', await pending('ORDER', item)]);
    expect((await dcPending()).rows[0]?.cells.slice(-3)).toEqual(['400', '100', await pending('DC', sent)]);
    expect((await dcPending()).notes[0]).toBe('Pending now: 300 NOS, 0.230001 KGS');
    expect((await choices('order-modes')).map((x) => x.id)).toEqual(['DIRECT', 'ORDER']);
    const filtered = async (mode: string) => (await report('dc-register', range('ORDER MODE', mode))).rows.find((row) => row.cells[1] === dc.dc_no)?.cells;
    const fromOrder = await filtered('ORDER');
    expect(fromOrder?.slice(-2)).toEqual(['400', '']);
    expect(fromOrder?.[5]).toContain('INV/');
    const direct = await filtered('DIRECT');
    expect(direct?.[5]).toBe('');
    expect(direct?.[8]).toBe('');
    expect(direct?.[9]).toMatch(/^0\.23/);
    expect((await get(reportPath('dc-register', range('ORDER MODE', 'ORDER', 'DIRECT')))).status).toBe(400);
    await queryAs(db, ACTORS.staff, "update public.invoices set cancelled_at = now(), cancellation_reason = 'wrong entry' where id = $1", [invoice]);
    expect((await dcPending()).notes[0]).toBe('Pending now: 400 NOS, 0.230001 KGS');
    expect((await filtered('ORDER'))?.[5]).toBe('');
    await queryAs(db, ACTORS.staff, 'select public.cancel_challan($1, $2)', [dc.delivery_id, 'wrong entry']);
    expect((await dcPending()).rows).toEqual([]);
    expect(await orderPending()).toEqual(['1000', '100', '900']);
  });
});

describe('what the routes refuse', () => {
  const refused = async (path: string): Promise<[number, string | undefined]> => {
    const reply = await answer<unknown>(path);
    return [reply.status, reply.error?.message];
  };

  it('a signed-in outsider gets nothing', async () => {
    const doc = await report('sales-register', inMonth('INVOICE DATE'), ACTORS.stranger);
    expect([doc.rows, doc.notes, doc.company.name]).toEqual([[], [], '']);
    expect(await choices('bills', ACTORS.stranger)).toEqual([]);
  });

  it('wrong boxes, in Durga\'s words', async () => {
    expect((await refused('/api/reports/sales-register?for=PURCHASE&from=2026-11-01&to=2026-11-23'))[0]).toBe(400);
    expect(await refused(reportPath('sales-register', { kind: 'range', for: 'INVOICE DATE', from: TODAY, to: '2026-11-01' }))).toEqual([400, REPORT_SAY.order]);
    expect(await refused(reportPath('sales-register', { kind: 'range', for: 'PARTY CODE', from: randomUUID(), to: kavin }))).toEqual([400, REPORT_SAY.details]);
    const names = await choices('parties-name');
    expect(await refused(reportPath('sales-register', { kind: 'range', for: 'PARTY NAME', from: names[3]!.id, to: names[1]!.id }))).toEqual([400, REPORT_SAY.order]);
    expect(await refused(reportPath('payment-invoice', { kind: 'invoice', for: 'sales', selection: 'selection', party: '', from: '2026-11-01', to: TODAY })))
      .toEqual([400, REPORT_SAY.party]);
    expect(await refused(reportPath('payment-invoice', { kind: 'invoice', for: 'sales', selection: 'selection', party: randomUUID(), from: '2026-11-01', to: TODAY })))
      .toEqual([400, REPORT_SAY.party]);
    expect(await refused(reportPath('payment-pending', { kind: 'pending', mode: 'sales', on: TODAY, parties: ['Z999'] }))).toEqual([400, REPORT_SAY.parties]);
    expect((await refused('/api/reports/stock-ledger?for=ITEM'))[0]).toBe(404);
    expect((await refused('/api/reports/choices?list=suppliers'))[0]).toBe(400);
  });

  it('a report of more than 4000 rows, after reading every page of them', async () => {
    // Typed codes: the trigger only checks them, so 4000 parties go in at once.
    await db.query(`insert into public.customers (name, state_code, party_code) select 'Zeta ' || g, '33', 'Z' || g from generate_series(1, 4000) as g`);
    const codes = await choices('parties-code');
    expect(codes).toHaveLength(4005);
    const reply = await answer<unknown>(reportPath('party-master', { kind: 'range', for: 'PARTY CODE', from: codes[0]!.id, to: codes.at(-1)!.id }));
    expect([reply.status, reply.error.code, reply.error.message]).toEqual([422, 'TOO_MANY', REPORT_SAY.many]);
  });
});

describe('master ranges', () => {
  it('keeps every office sharing an endpoint and prints a PDF for that same range', async () => {
    await db.exec(`insert into public.pin_codes (pincode,post_office,taluk,district) values
      ('644001','WEST','ONE','FIRST'), ('644001','EAST','ONE','FIRST'), ('644002','SOUTH','TWO','SECOND')`);
    expect((await choices('pincode')).map((c) => c.id)).toEqual(['644001', '644002']);
    for (const [label, word] of [['PIN CODE', '644001'], ['TALUK', 'ONE'], ['DISTRICT', 'FIRST']] as const) {
      const doc = await report('pin-code', { kind: 'range', for: label, from: word, to: word });
      expect(doc.rows.map((row) => row.cells[2])).toEqual(['EAST', 'WEST']);
    }
    const form = { kind: 'range', for: 'POST OFFICE', from: 'EAST', to: 'SOUTH' } as const;
    expect((await report('pin-code', form)).rows.map((row) => row.cells[2])).toEqual(['EAST', 'SOUTH']);
    const pdf = await get(reportPath('pin-code', form, 'pdf'));
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('groups products by location without including unassigned items', async () => {
    await db.exec(`insert into public.stud_items (name,hsn_sac,gst_rate_percent,location) values
      ('Practice pin','7318',18,'A1'), ('Practice ring','7318',18,'A1'), ('Practice nut','7318',18,'B2')`);
    expect((await choices('locations')).map((c) => c.id)).toEqual(['A1', 'B2']);
    const doc = await report('item-master', { kind: 'range', for: 'LOCATION', from: 'A1', to: 'A1' });
    expect(doc.rows.map((row) => row.cells.at(-1))).toEqual(['A1', 'A1']);
  });
});
