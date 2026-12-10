// 017: what a bill tells the database (specs/durga-order-plan.md): Durga's Order Mode, Ref No, discount,
// transport and times. Whatever is not there is left out, so that a bill sent before 017, and asked for
// again after it, is still the same bill to the books (they know it by the print of its whole payload).
import { describe, expect, it } from 'vitest';
import { buildSyncPayload, composeBill, PO_LETTERS } from '@/lib/bill-draft';
import { billDraft, editBillInput, type BillDraftInput } from '@/lib/schemas/invoices';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
type Line = BillDraftInput['lines'][number];
const line = (over: Partial<Line> = {}): Line => ({ stud_item_id: A, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity: '10', rate: '100', gst_rate: '18', ...over });
const draft = (over: Partial<BillDraftInput> = {}): BillDraftInput => ({
  client_temp_id: 'OFFLINE-11111111-1111-4111-8111-111111111111', bill_type: 'supply', customer_id: B, invoice_date: '2026-11-20', due_date: '2026-12-20',
  lines: [line()], delivery: {}, expected_total_paise: 0, ...over,
});
const TN = { state_code: '33', is_sez: false };
const payload = (over: Partial<BillDraftInput> = {}) => {
  const read = billDraft.parse(draft(over));
  const sent = buildSyncPayload(read, composeBill(read, TN));
  return { sent, items: sent.items as Record<string, unknown>[] };
};
const refused = (over: Partial<BillDraftInput>) => billDraft.safeParse(draft(over)).success === false;

describe('a bill with nothing of Durga’s on it', () => {
  it('is sent as it was before 017, key by key', () => {
    const { sent, items } = payload();
    expect(Object.keys(sent)).toEqual([
      'client_temp_id', 'bill_type', 'customer_id', 'invoice_date', 'due_date', 'notes', 'subtotal', 'packing_charge', 'delivery_charge', 'delivery_taxable',
      'cgst', 'sgst', 'igst', 'charges_cgst', 'charges_sgst', 'charges_igst', 'round_off', 'grand_total', 'amount_paid', 'payment_status', 'payment_mode',
      'items', 'delivery', 'job_work_returns',
    ]);
    expect(Object.keys(items[0]!)).toEqual([
      'line_no', 'stud_item_id', 'description', 'hsn_sac', 'billing_unit', 'qty_pieces', 'total_weight_kg', 'unit_rate', 'tax_rate_percent', 'line_total',
      'cgst_amount', 'sgst_amount', 'igst_amount',
    ]);
  });

  it('is the same when the boxes are there and empty', () => {
    expect(payload({ discount_percent: '0', transport: '  ', prepared_time: null, dispatched_time: null, lines: [line({ order_mode: 'DIRECT', source_id: null, ref_no: '', ref_date: null })] }).sent).toEqual(payload().sent);
    expect(payload({ discount_percent: '0.00' }).sent).toEqual(payload().sent);
  });
});

describe('the discount', () => {
  it('goes with the bill, and its share with each line', () => {
    const { sent, items } = payload({ discount_percent: '10', lines: [line(), line({ quantity: '5' })] });
    expect(sent).toMatchObject({ subtotal: '1500.00', discount_percent: '10', discount_amount: '150.00', cgst: '121.50', sgst: '121.50', grand_total: '1593.00' });
    expect(items.map((item) => [item.line_total, item.discount_amount])).toEqual([['1000.00', '100.00'], ['500.00', '50.00']]);
  });

  it('is not on packing or delivery that are lines of their own', () => {
    // Two GST rates: the packing must be a line.
    const { sent, items } = payload({ discount_percent: '10', packing: '50', lines: [line(), line({ gst_rate: '5' })] });
    expect(items.at(-1)).toMatchObject({ description: 'Packing charges', line_total: '50.00' });
    expect(items.at(-1)).not.toHaveProperty('discount_amount');
    expect(sent).toMatchObject({ subtotal: '2050.00', discount_amount: '200.00' });
  });

  it.each(['100', '-1', '1.005', 'ten'])('of %j is refused', (discount_percent) => expect(refused({ discount_percent })).toBe(true));
});

describe('the lines’ Order Mode', () => {
  it('names the pending line of a challan or an order', () => {
    const { items } = payload({ lines: [line({ order_mode: 'DC', source_id: B, ref_no: 'PO-7', ref_date: '2026-11-18' }), line({ order_mode: 'ORDER', source_id: A }), line()] });
    expect(items[0]).toMatchObject({ order_mode: 'DC', source_id: B, ref_no: 'PO-7', ref_date: '2026-11-18' });
    expect(items[1]).toMatchObject({ order_mode: 'ORDER', source_id: A });
    expect(items[1]).not.toHaveProperty('ref_no');
    expect(items[2]).not.toHaveProperty('order_mode');
  });

  it('and where it comes from must agree, and it must be a product', () => {
    expect(refused({ lines: [line({ order_mode: 'DC' })] })).toBe(true);
    expect(refused({ lines: [line({ source_id: B })] })).toBe(true);
    expect(refused({ lines: [line({ order_mode: 'ORDER', source_id: B, stud_item_id: null })] })).toBe(true);
    expect(refused({ lines: [line({ order_mode: 'BILL' as 'DC', source_id: B })] })).toBe(true);
  });

  it('reads the same on a bill that is changed', () => {
    const edit = editBillInput.parse({ due_date: '2026-12-20', lines: [line({ order_mode: 'DC', source_id: B })], discount_percent: '2.5', transport: 'KPN', prepared_time: '2026-11-20T10:05', expected_total_paise: 1 });
    expect(edit).toMatchObject({ discount_percent: '2.5', transport: 'KPN', prepared_time: '2026-11-20T10:05', dispatched_time: null });
    expect(edit.lines[0]).toMatchObject({ order_mode: 'DC', source_id: B, ref_no: null });
    expect(editBillInput.safeParse({ due_date: '2026-12-20', lines: [line({ order_mode: 'DC' })], expected_total_paise: 1 }).success).toBe(false);
  });
});

describe('the bill’s P.O. number', () => {
  const po = (...refs: [string, string | null][]) => {
    const { sent } = payload({ lines: refs.map(([ref_no, ref_date]) => line({ ref_no, ref_date })) });
    return { po_no: sent.po_no, po_date: sent.po_date };
  };

  it('is the Ref No of its lines, with the date when there is only one', () => {
    expect(po(['PO-7', '2026-11-18'])).toEqual({ po_no: 'PO-7', po_date: '2026-11-18' });
    expect(po(['PO-7', '2026-11-18'], ['PO-7', '2026-11-18'])).toEqual({ po_no: 'PO-7', po_date: '2026-11-18' });
    expect(po(['PO-7', '2026-11-18'], ['po-9', '2026-11-19'], ['PO-7', '2026-11-18'])).toEqual({ po_no: 'PO-7, po-9', po_date: null });
    expect(po(['PO-7', '2026-11-18'], ['PO-7', '2026-11-19'])).toEqual({ po_no: 'PO-7', po_date: null });
    expect(po(['PO-7', null], ['', null])).toEqual({ po_no: 'PO-7', po_date: null });
  });

  it('stays the one that was typed for the whole bill', () => {
    const { sent } = payload({ po_no: 'WHOLE', po_date: '2026-11-01', lines: [line({ ref_no: 'PO-7', ref_date: '2026-11-18' })] });
    expect(sent).toMatchObject({ po_no: 'WHOLE', po_date: '2026-11-01' });
  });

  it('holds as many as the books take, each of them whole', () => {
    const refs = Array.from({ length: 60 }, (_, i): [string, string] => [`PURCHASE-ORDER-${i + 1}`, '2026-11-18']);
    const { po_no } = po(...refs);
    expect(String(po_no).length).toBeLessThanOrEqual(PO_LETTERS);
    expect(String(po_no).split(', ').every((ref) => refs.some(([known]) => known === ref))).toBe(true);
    expect(po_no).toContain('PURCHASE-ORDER-10');
  });
});

describe('transport and the times', () => {
  it('go with the bill as typed', () => {
    expect(payload({ transport: ' KPN Parcel ', prepared_time: '2026-11-20T10:05', dispatched_time: '2026-11-20T18:30' }).sent).toMatchObject({ transport: 'KPN Parcel', prepared_time: '2026-11-20T10:05', dispatched_time: '2026-11-20T18:30' });
  });

  it.each(['2026-11-20', '2026-11-20T25:00', '2026-13-20T10:05', '20-11-2026 10:05', '2026-11-20T10:05Z'])('%j is no time', (prepared_time) => expect(refused({ prepared_time })).toBe(true));
});
