// 017: a Delivery Challan made before its bill, and a bill's lines that come from challans and orders, as in
// Durga (specs/durga-order-plan.md). A DIRECT bill takes no DC number; the DC series is the real challans'.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import {
  ACTORS, createTestDb, goodsLine, intraStatePayload, outcome, pgError, queryAs, seedMasterData, syncInvoice,
  type Actor, type Line, type MasterData, type Payload, type SyncResult,
} from './harness';

let db: PGlite;
let md: MasterData;
let otherItem: string;
beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
  otherItem = (await db.query<{ id: string }>(`insert into public.stud_items (name, hsn_sac, gst_rate_percent, default_rate_per_piece) values ('Hex Nut', '7318', 18, 2) returning id`)).rows[0]!.id;
});
afterAll(async () => {
  await db.close();
});

const line = (facts: Payload = {}): Payload => ({
  stud_item_id: md.studItemId, description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', billing_unit: 'pcs', quantity: '1000',
  unit_rate: '1.50', line_total: '1500.00', ref_no: 'PO-1', ref_date: '2026-11-18', ...facts,
});
const challan = (facts: Payload = {}): Payload => ({ client_challan_id: randomUUID(), dc_date: '2026-11-20', customer_id: md.tnCustomerId, lines: [line()], ...facts });

interface Sent {
  delivery_id: string;
  dc_no: string;
  replayed: boolean;
}
const send = async (payload: Payload, actor: Actor = ACTORS.staff): Promise<Sent> =>
  (await queryAs<Sent>(db, actor, 'select * from public.save_challan($1::jsonb)', [JSON.stringify(payload)]))[0]!;
const order = async (quantity = '1000', customer = md.tnCustomerId): Promise<{ id: string; no: string; line: string }> => {
  const total = (Number(quantity) * 1.5).toFixed(2);
  const [saved] = await queryAs<{ order_id: string; order_no: string }>(db, ACTORS.staff, 'select * from public.save_customer_order($1::jsonb)', [JSON.stringify({
    client_order_id: randomUUID(), order_date: '2026-11-10', customer_id: customer, gross_total: total, discount_percent: '0', discount_amount: '0.00',
    cgst_percent: '0', sgst_percent: '0', igst_percent: '0', cgst: '0.00', sgst: '0.00', igst: '0.00', other_charges: '0.00', round_off: '0.00', net_amount: total,
    lines: [line({ quantity, line_total: total })],
  })]);
  const [row] = await queryAs<{ id: string }>(db, ACTORS.staff, 'select id from public.customer_order_items where order_id = $1', [saved!.order_id]);
  return { id: saved!.order_id, no: saved!.order_no, line: row!.id };
};
const linesOf = (id: string) =>
  queryAs<{ id: string; order_mode: string; order_no: string | null; order_date: string | null; quantity: string; source_qty: string | null }>(db, ACTORS.staff, 'select id, order_mode, order_no, order_date::text, quantity::text, source_qty::text from public.delivery_items where delivery_id = $1 order by line_no', [id]);
const pending = async (mode: 'DC' | 'ORDER', id: string, except: string | null = null, customer = md.tnCustomerId): Promise<string | null> =>
  (await queryAs<{ source_id: string; pending: string }>(db, ACTORS.staff, 'select source_id, pending from public.pending_lines($1, $2, $3)', [customer, mode, except])).find((row) => row.source_id === id)?.pending ?? null;

/** A bill of 1.50 pieces at 18%, one line a quantity. */
function billPayload(lines: Line[], facts: Payload = {}): Payload {
  const items = lines.map((part, at) => goodsLine(md, { line_no: at + 1, qty_pieces: 1000, total_weight_kg: null, line_total: ((Number(part.qty_pieces ?? 1000) * 150) / 100).toFixed(2), ...part }));
  const subtotal = items.reduce((sum, item) => sum + Number(item.line_total), 0);
  const tax = subtotal * 0.09;
  return intraStatePayload(md, { items, subtotal: subtotal.toFixed(2), cgst: tax.toFixed(2), sgst: tax.toFixed(2), grand_total: (subtotal + 2 * tax).toFixed(2), ...facts });
}
const bill = (lines: Line[], facts: Payload = {}): Promise<SyncResult> => syncInvoice(db, ACTORS.staff, billPayload(lines, facts));
/** The bill is edited in place: the new lines replace the old. */
const editBill = (id: string, lines: Line[]): Promise<SyncResult> => syncInvoice(db, ACTORS.staff, { ...billPayload(lines), edit_invoice_id: id });
const cancelBill = (id: string) => queryAs(db, ACTORS.owner, `update public.invoices set cancelled_at = now(), cancellation_reason = 'Wrong bill' where id = $1 returning id`, [id]);

describe('the DC series', () => {
  it('counts challans made on their own, not direct bills', async () => {
    const first = await send(challan());
    const direct = await bill([{}]);
    const second = await send(challan());
    expect(first).toMatchObject({ dc_no: 'DC/26-27/0001', replayed: false });
    expect(direct.dc_no).toBeNull();
    expect(second.dc_no).toBe('DC/26-27/0002');
    // The direct bill keeps its dispatch record: the vehicle, where the goods are.
    const [sent] = await queryAs(db, ACTORS.staff, 'select dc_no, dc_seq, fiscal_year, vehicle_no, dc_date::text, customer_id from public.deliveries where invoice_id = $1', [direct.invoice_id]);
    expect(sent).toEqual({ dc_no: null, dc_seq: null, fiscal_year: null, vehicle_no: 'TN38AB1234', dc_date: '2026-11-20', customer_id: null });
  });

  it('goes on with a job-work bill that gives material back', async () => {
    const [lot] = await queryAs<{ id: string }>(db, ACTORS.staff, `insert into public.job_work_ledger (customer_id, party_dc_no, party_dc_date, material_grade, inward_weight_kg) values ($1, 'PDC-7', '2026-11-02', 'EN8', 100) returning id`, [md.tnCustomerId]);
    const back = await bill([{}], { bill_type: 'job_work', job_work_returns: [{ lot_id: lot!.id, returned_weight_kg: '10' }] });
    expect(back.dc_no).toBe('DC/26-27/0003');
    const plain = await bill([{}], { bill_type: 'job_work' });
    expect(plain.dc_no).toBeNull();
  });
});

describe('a challan of its own', () => {
  it('keeps the party and the company as they are, and is saved once', async () => {
    const payload = challan();
    const first = await send(payload);
    expect(await send(payload)).toEqual({ ...first, replayed: true });
    expect((await pgError(send({ ...payload, dc_date: '2026-11-21' }))).code).toBe('23505');
    const [row] = await queryAs<{ name: string; supplier: string; invoice_id: string | null; status: string; delivery_address: string }>(db, ACTORS.staff, `select customer_snapshot ->> 'name' as name, supplier_snapshot ->> 'legal_name' as supplier, invoice_id, status, delivery_address from public.deliveries where id = $1`, [first.delivery_id]);
    expect(row).toEqual({ name: 'Murugan Engineering Works', supplier: 'Demo Stud Works', invoice_id: null, status: 'pending', delivery_address: '12 SIDCO Industrial Estate, Coimbatore 641021' });
    expect(await linesOf(first.delivery_id)).toMatchObject([{ order_mode: 'DIRECT', order_no: null, quantity: '1000.000000' }]);
  });

  it('is dated today or up to 31 days back, and has lines that add up', async () => {
    expect((await pgError(send(challan({ dc_date: '2026-11-24' })))).message).toContain('after today');
    expect((await pgError(send(challan({ dc_date: '2026-10-22' })))).code).toBe('22023');
    expect((await pgError(send(challan({ lines: [] })))).code).toBe('22023');
    expect((await pgError(send(challan({ lines: [line({ line_total: '1400.00' })] })))).code).toBe('23514');
    expect((await pgError(send(challan({ customer_id: randomUUID() })))).code).toBe('23503');
    expect((await pgError(send(challan({ lines: [line({ order_mode: 'DC', order_item_id: randomUUID() })] })))).code).toBe('22023');
  });

  it('is for staff, only through its function; what the driver needs stays open to change', async () => {
    expect((await pgError(send(challan(), ACTORS.stranger))).code).toBe('42501');
    const { delivery_id } = await send(challan());
    expect(await outcome(queryAs(db, ACTORS.staff, `update public.deliveries set vehicle_no = 'TN37CD5678', status = 'dispatched' where id = $1 returning id`, [delivery_id]))).toMatch(/^accepted/);
    for (const change of [`customer_id = '${md.kaCustomerId}'`, `customer_snapshot = '{}'`, `dc_date = date '2026-11-19'`, `cancelled_at = now(), cancellation_reason = 'Not needed'`, 'client_challan_id = gen_random_uuid()']) {
      expect((await pgError(queryAs(db, ACTORS.owner, `update public.deliveries set ${change} where id = $1`, [delivery_id]))).code, change).toBe('23514');
    }
    expect((await pgError(queryAs(db, ACTORS.staff, 'delete from public.delivery_items where delivery_id = $1', [delivery_id]))).code).toBe('42501');
    expect((await pgError(queryAs(db, ACTORS.sqlEditor, 'delete from public.deliveries where id = $1', [delivery_id]))).code).toBe('42501');
  });
});

describe('a challan against an order', () => {
  it('takes of what is pending, and no more', async () => {
    const wanted = await order('1000');
    const { delivery_id } = await send(challan({ lines: [line({ order_mode: 'ORDER', order_item_id: wanted.line, quantity: '600', line_total: '900.00' })] }));
    expect(await pending('ORDER', wanted.line)).toBe('400');
    expect(await linesOf(delivery_id)).toMatchObject([{ order_mode: 'ORDER', order_no: wanted.no, order_date: '2026-11-10', source_qty: '1000.000000' }]);
    const more = (quantity: string) => send(challan({ lines: [line({ order_mode: 'ORDER', order_item_id: wanted.line, quantity, line_total: (Number(quantity) * 1.5).toFixed(2) })] }));
    expect(await pgError(more('401'))).toMatchObject({ code: '23514', message: 'save_challan: Quantity is Higher than Pending Quantity' });
    // Two lines of one challan are counted together.
    const half = line({ order_mode: 'ORDER', order_item_id: wanted.line, quantity: '300', line_total: '450.00' });
    expect((await pgError(send(challan({ lines: [half, half] })))).message).toContain('Quantity is Higher');
    await more('400');
    expect(await pending('ORDER', wanted.line)).toBeNull();
  });

  it("takes no other party's order, and no other product or unit", async () => {
    const theirs = await order('100', md.kaCustomerId);
    const mine = await order('100');
    const take = (facts: Payload) => pgError(send(challan({ lines: [line({ order_mode: 'ORDER', quantity: '10', line_total: '15.00', ...facts })] })));
    expect((await take({ order_item_id: theirs.line })).message).toBe('save_challan: No Order for this Entry');
    expect((await take({ order_item_id: randomUUID() })).message).toBe('save_challan: No Order for this Entry');
    expect((await take({ order_item_id: mine.line, stud_item_id: otherItem })).message).toBe('save_challan: Check Item Code for this Order');
    expect((await take({ order_item_id: mine.line, billing_unit: 'kg' })).message).toBe('save_challan: Check Item Code for this Order');
  });

  it('is edited in place: its own quantity does not count against it', async () => {
    const wanted = await order('1000');
    const of = (quantity: string, facts: Payload = {}) => line({ order_mode: 'ORDER', order_item_id: wanted.line, quantity, line_total: (Number(quantity) * 1.5).toFixed(2), ...facts });
    const sent = await send(challan({ lines: [of('600'), line({ ref_no: 'PO-2' })] }));
    const [first, second] = await linesOf(sent.delivery_id);
    const edit = (lines: Payload[]) => send(challan({ delivery_id: sent.delivery_id, dc_date: '2026-11-01', customer_id: md.kaCustomerId, lines }));
    expect(await pending('ORDER', wanted.line, sent.delivery_id)).toBe('1000');
    expect(await edit([of('1000', { id: first!.id })])).toEqual({ delivery_id: sent.delivery_id, dc_no: sent.dc_no, replayed: false });
    expect(await pending('ORDER', wanted.line)).toBeNull();
    expect((await linesOf(sent.delivery_id)).map((row) => row.id)).toEqual([first!.id]);
    expect((await pgError(edit([of('1001', { id: first!.id })]))).message).toContain('Quantity is Higher');
    expect((await pgError(edit([line({ id: second!.id })]))).code).toBe('23503');
    const [head] = await queryAs(db, ACTORS.staff, 'select dc_date::text, customer_id from public.deliveries where id = $1', [sent.delivery_id]);
    expect(head).toEqual({ dc_date: '2026-11-20', customer_id: md.tnCustomerId });
  });

  it('keeps an order line from being cut or taken out under it', async () => {
    const wanted = await order('1000');
    await send(challan({ lines: [line({ order_mode: 'ORDER', order_item_id: wanted.line, quantity: '600', line_total: '900.00' })] }));
    const edit = (lines: Payload[], total: string) => pgError(queryAs(db, ACTORS.staff, 'select * from public.save_customer_order($1::jsonb)', [JSON.stringify({
      order_id: wanted.id, gross_total: total, discount_percent: '0', discount_amount: '0.00', cgst_percent: '0', sgst_percent: '0', igst_percent: '0', cgst: '0.00', sgst: '0.00', igst: '0.00', other_charges: '0.00', round_off: '0.00', net_amount: total, lines,
    })]));
    expect((await edit([line({ id: wanted.line, quantity: '500', line_total: '750.00' })], '750.00')).message).toBe('save_customer_order: This order has more on challans and bills already');
    expect((await edit([line({ ref_no: 'NEW' })], '1500.00')).message).toBe('save_customer_order: A line that is on a challan or a bill stays on its order');
    expect((await edit([line({ id: wanted.line, stud_item_id: otherItem })], '1500.00')).message).toBe('save_customer_order: A line that is on a challan or a bill stays on its order');
    expect(await pgError(queryAs(db, ACTORS.staff, 'select public.delete_customer_order($1)', [wanted.id]))).toMatchObject({ code: '23503', message: 'delete_customer_order: This order is on a challan or a bill' });
  });
});

describe('a bill of what was sent', () => {
  it('in DC mode carries the challan, adds no dispatch of its own, and takes of what is pending', async () => {
    const wanted = await order('1000');
    const sent = await send(challan({ lines: [line({ order_mode: 'ORDER', order_item_id: wanted.line })] }));
    const [from] = await linesOf(sent.delivery_id);
    expect(await pending('DC', from!.id)).toBe('1000');
    const issued = await bill([{ order_mode: 'DC', source_id: from!.id, ref_no: 'PO-1', ref_date: '2026-11-18' }]);
    expect(issued.dc_no).toBeNull();
    expect(await queryAs(db, ACTORS.staff, 'select 1 from public.deliveries where invoice_id = $1', [issued.invoice_id])).toEqual([]);
    const [billed] = await queryAs(db, ACTORS.staff, 'select order_mode, ref_no, ref_date::text, delivery_item_id, order_item_id, dc_no, dc_date::text, order_no, order_date::text, source_qty::text from public.invoice_items where invoice_id = $1', [issued.invoice_id]);
    expect(billed).toEqual({ order_mode: 'DC', ref_no: 'PO-1', ref_date: '2026-11-18', delivery_item_id: from!.id, order_item_id: null, dc_no: sent.dc_no, dc_date: '2026-11-20', order_no: wanted.no, order_date: '2026-11-10', source_qty: '1000.000000' });
    expect(await pending('DC', from!.id)).toBeNull();
    // The order is not taken twice: the challan took it.
    expect(await pending('ORDER', wanted.line)).toBeNull();
    expect(await pgError(bill([{ order_mode: 'DC', source_id: from!.id, qty_pieces: 1 }]))).toMatchObject({ code: '23514', message: 'sync_invoice: Quantity is Higher than Pending Quantity' });
    await cancelBill(issued.invoice_id);
    expect(await pending('DC', from!.id)).toBe('1000');
  });

  it('in ORDER mode takes of the order, and sends the goods itself', async () => {
    const wanted = await order('500');
    const issued = await bill([{ order_mode: 'ORDER', source_id: wanted.line, qty_pieces: 200 }]);
    expect(await pending('ORDER', wanted.line)).toBe('300');
    expect((await queryAs(db, ACTORS.staff, 'select 1 from public.deliveries where invoice_id = $1', [issued.invoice_id])).length).toBe(1);
    // Edited in place, its own 200 do not count against it.
    expect(await pending('ORDER', wanted.line, issued.invoice_id)).toBe('500');
    await editBill(issued.invoice_id, [{ order_mode: 'ORDER', source_id: wanted.line, qty_pieces: 500 }]);
    expect(await pending('ORDER', wanted.line)).toBeNull();
    expect((await pgError(editBill(issued.invoice_id, [{ order_mode: 'ORDER', source_id: wanted.line, qty_pieces: 501 }]))).message).toContain('Quantity is Higher');
    // Taken back to DIRECT, the order is pending again.
    await editBill(issued.invoice_id, [{}]);
    expect(await pending('ORDER', wanted.line)).toBe('500');
  });

  it('says where each line comes from, and that must be true', async () => {
    const theirs = await order('100', md.kaCustomerId);
    const mine = await order('100');
    const refused = (facts: Line) => pgError(bill([{ qty_pieces: 10, ...facts }]));
    expect((await refused({ order_mode: 'DC' })).code).toBe('22023');
    expect((await refused({ source_id: mine.line })).code).toBe('22023');
    expect((await refused({ order_mode: 'LATER', source_id: mine.line })).code).toBe('22023');
    expect((await refused({ order_mode: 'ORDER', source_id: theirs.line })).message).toBe('sync_invoice: No Order for this Entry');
    expect((await refused({ order_mode: 'DC', source_id: mine.line })).message).toBe('sync_invoice: No Pending Details For this Party');
    expect((await refused({ order_mode: 'ORDER', source_id: mine.line, stud_item_id: null })).message).toBe('sync_invoice: Check Item Code for this Order');
  });

  it('gets its dispatch record when an edit brings in goods that no challan sent', async () => {
    const sent = await send(challan());
    const [from] = await linesOf(sent.delivery_id);
    const issued = await bill([{ order_mode: 'DC', source_id: from!.id }]);
    await editBill(issued.invoice_id, [{ order_mode: 'DC', source_id: from!.id }, {}]);
    expect(await queryAs(db, ACTORS.staff, 'select dc_no, dc_date::text from public.deliveries where invoice_id = $1', [issued.invoice_id])).toEqual([{ dc_no: null, dc_date: '2026-11-20' }]);
  });
});

describe('a challan deleted', () => {
  const cancel = (id: string, actor: Actor = ACTORS.staff) => queryAs(db, actor, `select public.cancel_challan($1, 'Deleted in Delivery Challan')`, [id]);

  it('keeps its number, gives the order its quantity back, and never changes again', async () => {
    const wanted = await order('1000');
    const sent = await send(challan({ lines: [line({ order_mode: 'ORDER', order_item_id: wanted.line })] }));
    await cancel(sent.delivery_id);
    expect(await pending('ORDER', wanted.line)).toBe('1000');
    const [row] = await queryAs(db, ACTORS.staff, 'select dc_no, cancelled_at is not null as gone, cancellation_reason from public.deliveries where id = $1', [sent.delivery_id]);
    expect(row).toEqual({ dc_no: sent.dc_no, gone: true, cancellation_reason: 'Deleted in Delivery Challan' });
    expect((await pgError(cancel(sent.delivery_id))).code).toBe('23514');
    expect((await pgError(send(challan({ delivery_id: sent.delivery_id })))).code).toBe('23514');
    expect((await pgError(queryAs(db, ACTORS.staff, `update public.deliveries set vehicle_no = 'TN01AA0001' where id = $1`, [sent.delivery_id]))).code).toBe('23514');
    expect((await pgError(cancel(sent.delivery_id, ACTORS.stranger))).code).toBe('42501');
  });

  it('is refused while a live bill has its lines, and for a bill that is its own challan', async () => {
    const sent = await send(challan());
    const [from] = await linesOf(sent.delivery_id);
    const issued = await bill([{ order_mode: 'DC', source_id: from!.id, qty_pieces: 400 }]);
    expect(await pgError(cancel(sent.delivery_id))).toMatchObject({ code: '23514', message: `cancel_challan: ${issued.invoice_no} bills this challan: cancel that bill first` });
    // Nor can what was billed be cut or taken out of it.
    const edit = (lines: Payload[]) => pgError(send(challan({ delivery_id: sent.delivery_id, lines })));
    expect((await edit([line({ id: from!.id, quantity: '300', line_total: '450.00' })])).message).toBe('save_challan: A bill has more of this challan already');
    expect((await edit([line()])).message).toBe('save_challan: A line that is on a bill stays on its challan');
    await cancelBill(issued.invoice_id);
    await cancel(sent.delivery_id);
    expect(await pending('DC', from!.id)).toBeNull();
    const [own] = await queryAs<{ id: string }>(db, ACTORS.staff, 'select d.id from public.deliveries d join public.invoices i on i.id = d.invoice_id where i.cancelled_at is null limit 1');
    expect((await pgError(cancel(own!.id))).message).toContain('belongs to a bill');
    expect((await pgError(send(challan({ delivery_id: own!.id })))).message).toContain('belongs to a bill');
  });
});

describe('Home and the lists', () => {
  beforeEach(async () => {
    await queryAs(db, ACTORS.staff, `update public.deliveries set status = 'delivered' where cancelled_at is null`);
  });
  const toSend = async (): Promise<number> => (await queryAs<{ home_figures: { to_send: number } }>(db, ACTORS.staff, `select public.home_figures('2026-11-23')`))[0]!.home_figures.to_send;

  it('count the goods of a challan that has no bill yet', async () => {
    expect(await toSend()).toBe(0);
    const sent = await send(challan({ lines: [line(), line({ stud_item_id: otherItem, description: 'Hex Nut' })] }));
    const direct = await bill([{}]);
    const gone = await send(challan());
    await queryAs(db, ACTORS.staff, `select public.cancel_challan($1, 'Not sent')`, [gone.delivery_id]);
    expect(await toSend()).toBe(2);
    const rows = (await queryAs<{ goods_to_send: Payload[] }>(db, ACTORS.staff, 'select public.goods_to_send()'))[0]!.goods_to_send;
    expect(rows.find((row) => row.id === sent.delivery_id)).toMatchObject({ dc_no: sent.dc_no, invoice_id: null, invoice_no: null, customer: 'Murugan Engineering Works', items: 2 });
    expect(rows.find((row) => row.invoice_id === direct.invoice_id)).toMatchObject({ dc_no: null, invoice_no: direct.invoice_no, items: 1 });
    expect(rows).toHaveLength(2);
  });

  it('leave out a bill whose goods, after an edit, all went with a challan', async () => {
    const sent = await send(challan());
    const [from] = await linesOf(sent.delivery_id);
    const issued = await bill([{}]);
    expect(await toSend()).toBe(2);
    await editBill(issued.invoice_id, [{ order_mode: 'DC', source_id: from!.id }]);
    expect(await toSend()).toBe(1);
    const rows = (await queryAs<{ goods_to_send: Payload[] }>(db, ACTORS.staff, 'select public.goods_to_send()'))[0]!.goods_to_send;
    expect(rows.map((row) => row.id)).toEqual([sent.delivery_id]);
  });

  it('show the real challans, newest first, with the party and the bill of their own', async () => {
    const sent = await send(challan({ dc_date: '2026-11-23' }));
    const rows = await queryAs<Payload>(db, ACTORS.staff, `select * from public.challans_found('', 0, 50)`);
    expect(rows[0]).toMatchObject({ id: sent.delivery_id, dc_no: sent.dc_no, customer: 'Murugan Engineering Works', invoice_id: null, invoice_no: null, cancelled: false });
    expect(rows.every((row) => row.dc_no !== null)).toBe(true);
    expect(rows.some((row) => row.invoice_no !== null)).toBe(true);
    expect((await queryAs<Payload>(db, ACTORS.staff, `select * from public.challans_found($1, 0, 50)`, [sent.dc_no])).map((row) => row.id)).toEqual([sent.delivery_id]);
    expect(await queryAs(db, ACTORS.stranger, `select * from public.challans_found('', 0, 50)`)).toEqual([]);
  });
});

describe('the discount of a bill', () => {
  // 10% off 1500.00 is 150.00; 18% of 1350.00 is 243.00.
  const discounted = (facts: Payload = {}, part: Line = {}) => billPayload([{ discount_amount: '150.00', cgst_amount: '121.50', sgst_amount: '121.50', igst_amount: '0.00', ...part }], {
    discount_percent: '10', discount_amount: '150.00', subtotal: '1500.00', cgst: '121.50', sgst: '121.50', charges_cgst: '0.00', charges_sgst: '0.00', charges_igst: '0.00', grand_total: '1593.00', ...facts,
  });
  const issue = (payload: Payload) => syncInvoice(db, ACTORS.staff, payload);

  it('comes off before GST, and each line keeps its share', async () => {
    const issued = await issue(discounted({ transport: 'KPN Parcel', prepared_time: '2026-11-20T10:05', dispatched_time: '2026-11-20T18:30' }));
    const [row] = await queryAs(db, ACTORS.staff, 'select subtotal::text, discount_percent::text, discount_amount::text, grand_total::text, transport, prepared_time::text, dispatched_time::text from public.invoices where id = $1', [issued.invoice_id]);
    expect(row).toEqual({ subtotal: '1500.00', discount_percent: '10.00', discount_amount: '150.00', grand_total: '1593.00', transport: 'KPN Parcel', prepared_time: '2026-11-20 10:05:00', dispatched_time: '2026-11-20 18:30:00' });
    const [item] = await queryAs(db, ACTORS.staff, 'select line_total::text, discount_amount::text from public.invoice_items where invoice_id = $1', [issued.invoice_id]);
    expect(item).toEqual({ line_total: '1500.00', discount_amount: '150.00' });
    // An edit may take it off again.
    await editBill(issued.invoice_id, [{}]);
    const [after] = await queryAs(db, ACTORS.staff, 'select discount_amount::text, grand_total::text, transport from public.invoices where id = $1', [issued.invoice_id]);
    expect(after).toEqual({ discount_amount: '0.00', grand_total: '1770.00', transport: null });
  });

  it('is refused when it does not add up', async () => {
    expect((await pgError(issue(discounted({}, { discount_amount: '149.00' })))).message).toContain('discount');
    expect((await pgError(issue(discounted({ discount_percent: '5' })))).code).toBe('23514');
    // The GST of the whole 1500.00 is not the GST of 1350.00.
    expect((await pgError(issue(discounted({ cgst: '135.00', sgst: '135.00', grand_total: '1620.00' }, { cgst_amount: '135.00', sgst_amount: '135.00' })))).message).toContain('GST');
    expect((await pgError(issue(discounted({ grand_total: '1743.00' })))).code).toBe('23514');
    expect((await pgError(issue(discounted({ discount_amount: '150.005' })))).code).toBe('22023');
  });

  it('takes a long list of P.O. numbers, up to 200 letters', async () => {
    const many = Array.from({ length: 20 }, (_, at) => `PO-${100 + at}`).join(', ');
    const issued = await issue(billPayload([{}], { po_no: many }));
    expect((await queryAs<{ po_no: string }>(db, ACTORS.staff, 'select po_no from public.invoices where id = $1', [issued.invoice_id]))[0]!.po_no).toBe(many);
    expect((await pgError(issue(billPayload([{}], { po_no: 'x'.repeat(201) })))).code).toBe('23514');
  });
});
