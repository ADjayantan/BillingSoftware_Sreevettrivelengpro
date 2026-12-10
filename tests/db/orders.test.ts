// 017: Durga's Customer Order (specs/durga-order-plan.md). An order is what a party asked for; what is pending
// of a line is worked out from the challans and bills that took of it, and nothing pending is ever stored.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, createTestDb, pgError, queryAs, seedMasterData, type Actor, type MasterData, type Payload } from './harness';

let db: PGlite;
let md: MasterData;
beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
});
afterAll(async () => {
  await db.close();
});

const line = (facts: Payload = {}): Payload => ({
  stud_item_id: md.studItemId, description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', billing_unit: 'pcs', quantity: '1000',
  unit_rate: '1.50', line_total: '1500.00', ref_no: 'PO-1', ref_date: '2026-11-18', ...facts,
});
const order = (facts: Payload = {}): Payload => ({
  client_order_id: randomUUID(), order_date: '2026-11-20', customer_id: md.tnCustomerId, gross_total: '1500.00',
  discount_percent: '0', discount_amount: '0.00', cgst_percent: '9', sgst_percent: '9', igst_percent: '0',
  cgst: '135.00', sgst: '135.00', igst: '0.00', other_charges: '0.00', round_off: '0.00', net_amount: '1770.00', lines: [line()], ...facts,
});

interface Saved {
  order_id: string;
  order_no: string;
  replayed: boolean;
}
const save = async (payload: Payload, actor: Actor = ACTORS.staff): Promise<Saved> =>
  (await queryAs<Saved>(db, actor, 'select * from public.save_customer_order($1::jsonb)', [JSON.stringify(payload)]))[0]!;
const linesOf = (id: string) =>
  queryAs<{ id: string; line_no: number; quantity: string; ref_no: string }>(db, ACTORS.staff, 'select id, line_no, quantity::text, ref_no from public.customer_order_items where order_id = $1 order by line_no', [id]);

describe('an order', () => {
  it('gets the next ORD number of its year, from 1 by itself, and is kept as it was typed', async () => {
    const first = await save(order());
    const second = await save(order());
    expect(first).toMatchObject({ order_no: 'ORD/26-27/0001', replayed: false });
    expect(second.order_no).toBe('ORD/26-27/0002');
    expect((await save(order({ order_date: '2026-03-31' }))).order_no).toBe('ORD/25-26/0001');
    const [row] = await queryAs(db, ACTORS.staff, 'select order_date::text, gross_total::text, cgst_percent::text, net_amount::text, created_by is not null as by_a_person from public.customer_orders where id = $1', [first.order_id]);
    expect(row).toEqual({ order_date: '2026-11-20', gross_total: '1500.00', cgst_percent: '9.000', net_amount: '1770.00', by_a_person: true });
    expect(await linesOf(first.order_id)).toMatchObject([{ line_no: 1, quantity: '1000.000000', ref_no: 'PO-1' }]);
  });

  it('is saved once: the same again answers the same number, other details are refused', async () => {
    const payload = order();
    const first = await save(payload);
    expect(await save(payload)).toEqual({ ...first, replayed: true });
    expect(await pgError(save({ ...payload, other_charges: '10.00', net_amount: '1780.00' }))).toMatchObject({ code: '23505' });
  });

  it('is refused when its figures do not add up', async () => {
    expect((await pgError(save(order({ gross_total: '1499.00', net_amount: '1769.00' })))).code).toBe('23514');
    expect((await pgError(save(order({ net_amount: '1771.00' })))).code).toBe('23514');
    expect((await pgError(save(order({ lines: [line({ line_total: '1500.50' })], gross_total: '1500.50', round_off: '-0.50' })))).code).toBe('23514');
    // 10% of 1500 is 150, not 15.
    expect((await pgError(save(order({ discount_percent: '10', discount_amount: '15.00', cgst: '133.65', sgst: '133.65', round_off: '-0.30', net_amount: '1752.00' })))).code).toBe('23514');
    // 9% of 1500 is 135.
    expect((await pgError(save(order({ cgst: '130.00', net_amount: '1765.00' })))).code).toBe('23514');
  });

  it('needs its lines, whole pieces, a Ref No and a party of these books', async () => {
    expect((await pgError(save(order({ lines: [] })))).code).toBe('22023');
    expect((await pgError(save(order({ lines: [line({ quantity: '10.5', line_total: '15.75' })], gross_total: '15.75', cgst: '1.42', sgst: '1.42', round_off: '0.41', net_amount: '19.00' })))).code).toBe('23514');
    expect((await pgError(save(order({ lines: [line({ ref_no: ' ' })] })))).code).toBe('23514');
    expect((await pgError(save(order({ customer_id: randomUUID() })))).code).toBe('23503');
  });

  it('is not dated after today, nor more than a year back', async () => {
    expect((await pgError(save(order({ order_date: '2026-11-24' })))).message).toContain('after today');
    expect((await pgError(save(order({ order_date: '2025-11-01' })))).code).toBe('22023');
  });

  it('is for staff, and only through its function', async () => {
    expect((await pgError(save(order(), ACTORS.stranger))).code).toBe('42501');
    expect((await pgError(save(order(), ACTORS.former))).code).toBe('42501');
    expect((await pgError(save(order(), ACTORS.anon))).code).toBe('42501');
    const { order_id } = await save(order());
    expect((await pgError(queryAs(db, ACTORS.staff, 'update public.customer_orders set net_amount = 1 where id = $1', [order_id]))).code).toBe('42501');
    expect((await pgError(queryAs(db, ACTORS.owner, 'delete from public.customer_order_items where order_id = $1', [order_id]))).code).toBe('42501');
    expect(await queryAs(db, ACTORS.stranger, 'select 1 from public.customer_orders')).toEqual([]);
    expect((await queryAs(db, ACTORS.service, 'select 1 from public.customer_orders')).length).toBeGreaterThan(0);
  });

  it('is edited in place: number, date and party stay, lines keep their ids', async () => {
    const { order_id, order_no } = await save(order({ lines: [line(), line({ ref_no: 'PO-2' })], gross_total: '3000.00', cgst: '270.00', sgst: '270.00', net_amount: '3540.00' }));
    const [first, second] = await linesOf(order_id);
    const edited = await save(order({ order_id, order_date: '2026-11-01', customer_id: md.kaCustomerId, lines: [line({ id: second!.id, ref_no: 'PO-2B' }), line({ ref_no: 'PO-3' })], gross_total: '3000.00', cgst: '270.00', sgst: '270.00', net_amount: '3540.00' }));
    expect(edited).toEqual({ order_id, order_no, replayed: false });
    const after = await linesOf(order_id);
    expect(after).toMatchObject([{ id: second!.id, line_no: 1, ref_no: 'PO-2B' }, { line_no: 2, ref_no: 'PO-3' }]);
    expect(after.map((row) => row.id)).not.toContain(first!.id);
    const [head] = await queryAs(db, ACTORS.staff, 'select order_date::text, customer_id from public.customer_orders where id = $1', [order_id]);
    expect(head).toEqual({ order_date: '2026-11-20', customer_id: md.tnCustomerId });
    // A line of another order is not this order's.
    const other = await save(order());
    const [foreign] = await linesOf(other.order_id);
    expect((await pgError(save(order({ order_id, lines: [line({ id: foreign!.id })] })))).code).toBe('23503');
  });

  it('is deleted when nothing went out on it, and the edit log keeps it', async () => {
    const { order_id } = await save(order());
    await queryAs(db, ACTORS.staff, 'select public.delete_customer_order($1)', [order_id]);
    expect(await queryAs(db, ACTORS.staff, 'select 1 from public.customer_orders where id = $1', [order_id])).toEqual([]);
    expect((await queryAs(db, ACTORS.sqlEditor, `select 1 from private.audit_log where table_name = 'public.customer_orders' and action = 'DELETE' and row_id = $1`, [order_id])).length).toBe(1);
    expect((await pgError(queryAs(db, ACTORS.staff, 'select public.delete_customer_order($1)', [order_id]))).code).toBe('23503');
    expect((await pgError(queryAs(db, ACTORS.stranger, 'select public.delete_customer_order($1)', [order_id]))).code).toBe('42501');
  });
});

describe('what is pending of a party', () => {
  it('lists the lines not yet sent, oldest order first, of this party only', async () => {
    const fresh = (await queryAs<{ id: string }>(db, ACTORS.sqlEditor, `insert into public.customers (name, state_code, credit_days) values ('Pending Party', '33', 0) returning id`))[0]!.id;
    const late = await save(order({ customer_id: fresh, order_date: '2026-11-21' }));
    const early = await save(order({ customer_id: fresh, order_date: '2026-11-02', lines: [line({ ref_no: 'PO-9' })] }));
    const rows = await queryAs<Payload>(db, ACTORS.staff, `select * from public.pending_lines($1, 'ORDER', null)`, [fresh]);
    expect(rows.map((row) => row.doc_no)).toEqual([early.order_no, late.order_no]);
    expect(rows[0]).toMatchObject({
      stud_item_id: md.studItemId, item_code: 'M12X150-EN8', description: 'M12 x 150 EN8 Stud', hsn_sac: '7318', billing_unit: 'pcs',
      quantity: '1000', pending: '1000', unit_rate: '1.5', ref_no: 'PO-9', gst_rate_percent: '18.00',
    });
    expect(await queryAs(db, ACTORS.staff, `select * from public.pending_lines($1, 'ORDER', null)`, [md.kaCustomerId])).toEqual([]);
    expect(await queryAs(db, ACTORS.staff, `select * from public.pending_lines($1, 'DC', null)`, [fresh])).toEqual([]);
    expect((await pgError(queryAs(db, ACTORS.staff, `select * from public.pending_lines($1, 'BOTH', null)`, [fresh]))).code).toBe('22023');
    expect((await pgError(queryAs(db, ACTORS.stranger, `select * from public.pending_lines($1, 'ORDER', null)`, [fresh]))).code).toBe('42501');
  });
});

describe('the saved orders', () => {
  it('are found by number or party, newest first', async () => {
    const { order_no } = await save(order({ customer_id: md.kaCustomerId, order_date: '2026-11-23', cgst_percent: '0', sgst_percent: '0', igst_percent: '18', cgst: '0.00', sgst: '0.00', igst: '270.00' }));
    const all = await queryAs<Payload>(db, ACTORS.staff, `select * from public.customer_orders_found('', 0, 50)`);
    expect(all[0]).toMatchObject({ order_no, customer: 'Bharat Fasteners Pvt Ltd', gross_total: '1500.00', net_amount: '1770.00' });
    const found = await queryAs<Payload>(db, ACTORS.staff, `select * from public.customer_orders_found($1, 0, 50)`, ['bharat']);
    expect(found.map((row) => row.order_no)).toEqual([order_no]);
    expect(await queryAs(db, ACTORS.staff, `select * from public.customer_orders_found($1, 0, 50)`, ['100%'])).toEqual([]);
    expect((await queryAs(db, ACTORS.staff, `select * from public.customer_orders_found('', 0, 2)`)).length).toBe(2);
    expect(await queryAs(db, ACTORS.stranger, `select * from public.customer_orders_found('', 0, 50)`)).toEqual([]);
  });
});
