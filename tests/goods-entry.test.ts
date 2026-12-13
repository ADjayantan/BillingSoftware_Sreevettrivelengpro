// What Durga's Customer Order and Delivery Challan share (specs/durga-order-plan.md, tasks 4 and 5): the
// entry row, the grid under it, and the checks between the two.
import { describe, expect, it } from 'vitest';
import {
  blankEntry, entryOf, entryProblem, goodsCells, isBlankEntry, nextEntry, putLine, sentGoods, takeLine, takeStud, typeCode, typeDescription,
  type GoodsEntry, type GoodsLine,
} from '@/lib/goods-entry';
import { challanInput, orderInput } from '@/lib/schemas/orders';
import type { StudItem } from '@/lib/schemas/masters';

const TODAY = '2026-12-10';
const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000002', product_no: 2, name: 'M12 x 100 Stud, EN8', sku_code: 'P0002', search_text: 'M12 X 100 STUD, EN8 P0002',
  diameter_mm: '12.000', length_mm: '100.00', thread_type: 'ISO metric RH', material_grade: 'EN8', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.088779', unit_weight_is_manual: false, default_rate_per_piece: '18.500000', default_rate_per_kg: null, is_active: true,
};
const bar: StudItem = { ...stud, id: '00000000-0000-4000-8000-000000000009', product_no: 9, sku_code: 'ROD-12', name: 'MS Round Bar 12', default_rate_per_piece: null, default_rate_per_kg: '96.000000' };
const unpriced: StudItem = { ...stud, id: '00000000-0000-4000-8000-000000000010', product_no: 10, sku_code: 'P0010', name: 'Nut M12', default_rate_per_piece: null };

const typed = (over: Partial<GoodsEntry> = {}): GoodsEntry => ({ ...takeStud(blankEntry(TODAY), stud), quantity: '500', refNo: 'PO/1203', ...over });
const WORDS = {
  refNo: 'Enter Refno For this Entry', refDate: 'Enter the Ref Date', item: 'Check Item Code or Item Description', quantity: 'Enter Order Quantity',
  pieces: 'Pieces must be whole', rate: 'Enter Rate', rateDecimals: 'A rate has at most 2 decimals, like 42.50', twice: 'Selected Item Already added',
};
const problem = (entry: GoodsEntry, lines: readonly GoodsLine[] = []) => entryProblem(entry, lines, WORDS);

describe('the entry row', () => {
  it('starts empty, its Ref Date today', () => {
    const entry = blankEntry(TODAY);
    expect(entry).toMatchObject({ key: null, mode: 'DIRECT', source: null, item: null, code: '', description: '', quantity: '', rate: '', refNo: '', refDate: TODAY });
    expect(isBlankEntry(entry)).toBe(true);
    // The Ref No stays from line to line, so it alone is nothing typed.
    expect(isBlankEntry({ ...entry, refNo: 'PO/1203' })).toBe(true);
    expect(isBlankEntry({ ...entry, quantity: '5' })).toBe(false);
    expect(isBlankEntry({ ...entry, description: 'M12' })).toBe(false);
  });

  it("takes the item's code, name, HSN, GST %, unit and rate", () => {
    expect(takeStud(blankEntry(TODAY), stud)).toMatchObject({
      item: { id: stud.id, code: 'P0002', hsn: '731815', gst: '18', unit: 'pcs' }, code: 'P0002', description: 'M12 x 100 Stud, EN8 · ISO metric RH', rate: '18.50',
    });
    expect(takeStud(blankEntry(TODAY), bar)).toMatchObject({ item: { code: 'ROD-12', unit: 'kg' }, rate: '96.00' });
  });

  it("never keeps the last item's rate for another, and keeps the quantity", () => {
    expect(takeStud(typed(), unpriced)).toMatchObject({ code: 'P0010', rate: '', quantity: '500' });
  });

  it('drops the item as soon as its code or name is typed over', () => {
    expect(typeCode(typed(), 'P00')).toMatchObject({ item: null, code: 'P00', description: '', rate: '', quantity: '500', refNo: 'PO/1203' });
    expect(typeDescription(typed(), 'M16')).toMatchObject({ item: null, code: '', description: 'M16', rate: '', quantity: '500' });
    // Still being looked for: nothing else is touched.
    expect(typeCode({ ...typed({ item: null, rate: '20' }), description: '' }, 'P0')).toMatchObject({ code: 'P0', rate: '20' });
  });
});

describe('the checks before a line goes to the grid', () => {
  it('lets a whole line go', () => {
    expect(problem(typed())).toBeNull();
    expect(problem({ ...takeStud(blankEntry(TODAY), bar), refNo: 'BY PHONE', quantity: '12.5' })).toBeNull();
  });

  it.each<[string, Partial<GoodsEntry>, string, string]>([
    ['no Ref No', { refNo: '  ' }, 'refNo', WORDS.refNo],
    ['no Ref Date', { refDate: '' }, 'refDate', WORDS.refDate],
    ['a Ref Date that is no date of ours', { refDate: '0026-12-10' }, 'refDate', WORDS.refDate],
    ['no item', { item: null, code: 'P00' }, 'code', WORDS.item],
    ['no quantity', { quantity: '' }, 'quantity', WORDS.quantity],
    ['a quantity of nothing', { quantity: '0' }, 'quantity', WORDS.quantity],
    ['a quantity that is no number', { quantity: '5 nos' }, 'quantity', WORDS.quantity],
    ['a part of a piece', { quantity: '2.5' }, 'quantity', WORDS.pieces],
    ['no rate', { rate: '' }, 'rate', WORDS.rate],
    ['a rate of nothing', { rate: '0.00' }, 'rate', WORDS.rate],
    ['a rate that is no number', { rate: 'x' }, 'rate', WORDS.rate],
    ['a rate with three decimals', { rate: '18.505' }, 'rate', WORDS.rateDecimals],
  ])('refuses %s', (_, over, box, say) => {
    expect(problem(typed(over))).toEqual({ box, say });
  });

  it('refuses the same item twice on the same Ref No, and lets the line being changed stay', () => {
    const lines = putLine([], typed());
    expect(problem(typed(), lines)).toEqual({ box: 'code', say: WORDS.twice });
    expect(problem(typed({ refNo: 'po/1203 ' }), lines)).toEqual({ box: 'code', say: WORDS.twice });
    expect(problem(typed({ refNo: 'PO/1204' }), lines)).toBeNull();
    const [first] = lines;
    expect(problem({ ...entryOf(first as GoodsLine), quantity: '600' }, lines)).toBeNull();
  });
});

describe('the grid', () => {
  it('takes the line, and the entry row keeps the Ref No and its date for the next', () => {
    const lines = putLine([], typed({ refNo: ' po/1203 ', quantity: ' 500 ', refDate: '2026-12-06' }));
    expect(lines).toEqual([{ key: 1, id: null, source: null, item: typed().item, description: 'M12 x 100 Stud, EN8 · ISO metric RH', quantity: '500', rate: '18.50', refNo: 'PO/1203', refDate: '2026-12-06' }]);
    expect(nextEntry(typed({ refNo: ' po/1203 ', refDate: '2026-12-06' }))).toEqual({ ...blankEntry('2026-12-06'), refNo: 'PO/1203' });
  });

  it('gives each line a key of its own, also after one has gone', () => {
    let lines = putLine(putLine([], typed()), typed({ refNo: 'PO/1204' }));
    lines = putLine(takeLine(lines, 1), typed({ refNo: 'PO/1205' }));
    expect(lines.map(({ key, refNo }) => [key, refNo])).toEqual([[2, 'PO/1204'], [3, 'PO/1205']]);
  });

  it('brings a line back to the entry row and puts it back in its place, the same line of the order', () => {
    const saved: GoodsLine[] = putLine(putLine([], typed()), typed({ refNo: 'PO/1204' })).map((line, i) => ({ ...line, id: `line-${i}` }));
    const entry = entryOf(saved[0] as GoodsLine);
    expect(entry).toMatchObject({ key: 1, code: 'P0002', description: 'M12 x 100 Stud, EN8 · ISO metric RH', quantity: '500', rate: '18.50', refNo: 'PO/1203' });
    const changed = putLine(saved, { ...entry, quantity: '650', rate: '19' });
    expect(changed).toHaveLength(2);
    expect(changed[0]).toMatchObject({ key: 1, id: 'line-0', quantity: '650', rate: '19' });
    expect(changed[1]).toEqual(saved[1]);
  });

  it("shows Durga's columns: code, description, quantity, rate, value, unit, Ref.No and its date", () => {
    const [line] = putLine([], typed({ refDate: '2026-12-06' }));
    expect(goodsCells(line as GoodsLine)).toEqual(['P0002', 'M12 x 100 Stud, EN8 · ISO metric RH', '500', '18.50', '9,250.00', 'NOS', 'PO/1203', '06-12-2026']);
    const [kg] = putLine([], { ...takeStud(blankEntry(TODAY), bar), refNo: 'BY PHONE', quantity: '12.50', rate: '96' });
    expect(goodsCells(kg as GoodsLine)).toEqual(['ROD-12', 'MS Round Bar 12 · M12 × 100 mm · EN8 · ISO metric RH', '12.5', '96.00', '1,200.00', 'KGS', 'BY PHONE', '10-12-2026']);
  });

  it('is sent as the routes take it', () => {
    const lines = putLine([], typed({ refDate: '2026-12-06' })).map((line) => ({ ...line, id: '33333333-3333-4333-8333-333333333333' }));
    const sent = sentGoods(lines);
    expect(sent).toEqual([{
      id: '33333333-3333-4333-8333-333333333333', stud_item_id: stud.id, description: 'M12 x 100 Stud, EN8 · ISO metric RH', hsn_sac: '731815', billing_unit: 'pcs', quantity: '500', rate: '18.50',
      ref_no: 'PO/1203', ref_date: '2026-12-06',
    }]);
    const id = '44444444-4444-4444-8444-444444444444';
    expect(orderInput.safeParse({ client_order_id: id, order_date: TODAY, customer_id: id, lines: sent, cgst_percent: '9', sgst_percent: '9', igst_percent: '0', expected_net_paise: 1 }).success).toBe(true);
    expect(challanInput.safeParse({ client_challan_id: id, dc_date: TODAY, customer_id: id, lines: sent }).success).toBe(true);
  });
});
