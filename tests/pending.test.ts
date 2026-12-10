// Durga's Pending Details (specs/durga-order-plan.md): what a party's orders or challans have left, as her
// Delivery Challan and Sales Invoice offer it.
import { describe, expect, it } from 'vitest';
import { pendingCells, pendingLeft, pendingMatches, pendingOption, pendingRefs, tooMany } from '@/lib/pending';
import type { PendingRow } from '@/lib/schemas/orders';

const TODAY = '2026-12-10';
const row = (n: number, over: Partial<PendingRow> = {}): PendingRow => ({
  source_id: `00000000-0000-4000-8000-00000000000${n}`, doc_no: 'ORD/26-27/0014', doc_date: '2026-12-03', order_no: 'ORD/26-27/0014', order_date: '2026-12-03',
  stud_item_id: `11111111-1111-4111-8111-11111111111${n}`, item_code: 'P0012', description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', gst_rate_percent: '18.00',
  billing_unit: 'pcs', quantity: '500', pending: '350', unit_rate: '18.5', ref_no: 'PO/1187', ref_date: '2026-12-02', ...over,
});
const ROWS = [
  row(1), row(2, { item_code: 'P0015', description: 'M16 x 150 Stud, EN8', unit_rate: '42' }),
  row(3, { ref_no: 'po/1203', item_code: 'ROD-12', description: 'MS Round Bar 12', billing_unit: 'kg', quantity: '100.5', pending: '20.25', unit_rate: '96' }),
];

describe('Pending Details', () => {
  it("shows Durga's columns: the party's Ref No and date, the item, what was ordered, what is left, rate, unit and the order", () => {
    expect(pendingCells(row(1), TODAY)).toEqual(['PO/1187', '02-12-2026', 'P0012', 'M12 x 100 Stud, EN8', '500', '350', '18.50', 'NOS', '0014']);
    expect(pendingCells(row(3, { ...ROWS[2], doc_no: 'ORD/25-26/0007' }), TODAY)).toEqual(['po/1203', '02-12-2026', 'ROD-12', 'MS Round Bar 12', '100.5', '20.25', '96.00', 'KGS', '25-26/0007']);
  });

  it('leaves out the lines the grid already has', () => {
    expect(pendingLeft(ROWS, [null, ROWS[0]?.source_id ?? null, undefined])).toEqual(ROWS.slice(1));
    expect(pendingLeft(ROWS, [])).toEqual(ROWS);
  });

  it("offers each of the party's Ref Nos once", () => {
    expect(pendingRefs([...ROWS, row(4)])).toEqual(['PO/1187', 'PO/1203']);
  });

  it('offers a line in the Item Code box: its code, then what tells it from another of the same item', () => {
    expect(pendingOption(row(1))).toEqual({ key: row(1).source_id, label: 'P0012', detail: 'M12 x 100 Stud, EN8 · PO/1187 · 350 NOS', value: row(1) });
  });

  it('finds a line by what is typed of its code or description, on that Ref No when one is typed', () => {
    expect(pendingMatches(ROWS, '', '')).toEqual(ROWS);
    expect(pendingMatches(ROWS, ' po/1187 ', '')).toEqual(ROWS.slice(0, 2));
    expect(pendingMatches(ROWS, '', 'm16')).toEqual([ROWS[1]]);
    expect(pendingMatches(ROWS, 'PO/1187', 'rod')).toEqual([]);
    expect(pendingMatches(ROWS, 'PO/1203', 'rod-')).toEqual([ROWS[2]]);
  });

  it('knows a quantity higher than what is left', () => {
    expect(['350', '1', '349.5', '0350'].map((quantity) => tooMany(quantity, row(1)))).toEqual([false, false, false, false]);
    expect(['351', '350.000001', '1000'].map((quantity) => tooMany(quantity, row(1)))).toEqual([true, true, true]);
    expect(tooMany('20.250001', row(3, { ...ROWS[2] }))).toBe(true);
    expect(tooMany('20.25', row(3, { ...ROWS[2] }))).toBe(false);
  });
});
