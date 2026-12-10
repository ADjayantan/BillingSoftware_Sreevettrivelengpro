// A bill in the books, in the boxes of Durga's Sales Invoice again (specs/durga-order-plan.md, task 6). Pure.
import { describe, expect, it } from 'vitest';
import * as f from '@/lib/bill-form';
import { composeBill } from '@/lib/bill-draft';
import { direct, formFromInvoice, refsOnLines } from '@/lib/bill-reopen';
import { editBillInput, type FoundBill } from '@/lib/schemas/invoices';

const id = (last: string): string => `00000000-0000-4000-8000-0000000000${last}`;
const PARTY = id('0d');
const STUD = id('0b');

type Item = FoundBill['items'][number];
const item = (line_no: number, over: Partial<Item> = {}): Item => ({
  line_no, stud_item_id: null, description: 'Special bolt', hsn_sac: '731815', qty_pieces: 100, total_weight_kg: null, billing_unit: 'pcs', unit_rate: '42.500000', tax_rate_percent: '18.00', line_total: '4250.00',
  cgst_amount: '374.85', sgst_amount: '374.85', igst_amount: '0.00', discount_amount: '85.00',
  order_mode: 'DIRECT', ref_no: 'BY PHONE', ref_date: '2026-12-09', delivery_item_id: null, order_item_id: null, dc_no: null, dc_date: null, order_no: null, order_date: null, source_qty: null, ...over,
});
const found = (items: Item[], invoice: Partial<FoundBill['invoice']> = {}): FoundBill => ({
  invoice: {
    id: id('aa'), invoice_no: 'INV/26-27/0014', client_temp_id: `OFFLINE-${id('01')}`, bill_type: 'supply', customer_id: PARTY, invoice_date: '2026-12-10', due_date: '2027-01-09', place_of_supply: '33', is_sez: false,
    customer_snapshot: { name: 'Kongu Pump Works', gstin: null, address: 'Street and town', state_code: '33', phone: null, is_sez: false },
    supplier_snapshot: { legal_name: 'Demo' } as FoundBill['invoice']['supplier_snapshot'],
    subtotal: '4250.00', discount_percent: '2.00', discount_amount: '85.00', packing_charge: '0.00', delivery_charge: '0.00', delivery_taxable: true, cgst: '374.85', sgst: '374.85', igst: '0.00', charges_cgst: '0.00', charges_sgst: '0.00', charges_igst: '0.00',
    round_off: '0.30', grand_total: '4915.00', amount_paid: '0.00', payment_status: 'unpaid', po_no: 'PO/1187, BY PHONE', po_date: null, transport: 'KMB Transport', prepared_time: '2026-12-10T10:30:00', dispatched_time: null,
    notes: null, cancelled_at: null, cancellation_reason: null, ...invoice,
  },
  items, delivery: null, returns: [], payments: [], party_code: 'K001', item_codes: { [STUD]: 'P0012' },
});
const fromChallan: Partial<Item> = { stud_item_id: STUD, order_mode: 'DC', ref_no: 'PO/1187', ref_date: '2026-12-01', delivery_item_id: id('c1'), dc_no: 'DC/26-27/0014', dc_date: '2026-12-08', order_no: 'ORD/26-27/0009', order_date: '2026-12-02', source_qty: '500.000000' };
const fromOrder: Partial<Item> = { stud_item_id: STUD, order_mode: 'ORDER', ref_no: 'PO/1203', ref_date: '2026-12-06', order_item_id: id('c2'), order_no: 'ORD/26-27/0011', order_date: '2026-12-06', source_qty: '250' };
// A bill from before 017 has none of the new columns filled.
const old: Partial<Item> = { ref_no: null, ref_date: null };

describe('a bill found on the Sales Invoice', () => {
  const form = formFromInvoice(found([item(1, fromChallan), item(2, fromOrder), item(3)]));

  it('has each line’s Order Mode, Ref No and Item Code, and the challan or order it came from', () => {
    expect(form.lines).toMatchObject([
      {
        mode: 'DC', code: 'P0012', savedStudId: STUD, refNo: 'PO/1187', refDate: '2026-12-01', refFrom: 'hand',
        source: { id: id('c1'), party: PARTY, no: 'DC/26-27/0014', date: '2026-12-08', quantity: '500', orderNo: 'ORD/26-27/0009', orderDate: '2026-12-02' },
      },
      { mode: 'ORDER', refNo: 'PO/1203', source: { id: id('c2'), party: PARTY, no: 'ORD/26-27/0011', date: '2026-12-06', quantity: '250', orderNo: 'ORD/26-27/0011', orderDate: '2026-12-06' } },
      { mode: 'DIRECT', code: '', refNo: 'BY PHONE', refDate: '2026-12-09', source: null },
      { text: '' },
    ]);
  });

  it('has its tax box: the discount, the transport and the times as they were saved', () => {
    expect(form).toMatchObject({ discount: '2', carrier: 'KMB Transport', preparedAt: '2026-12-10T10:30', dispatchedAt: '' });
    expect(formFromInvoice(found([item(1)], { discount_percent: '0.00', transport: null })).discount).toBe('');
    expect(formFromInvoice(found([item(1)], { discount_percent: '2.50' })).discount).toBe('2.5');
  });

  it('has its party with the code, and no P.O. number of its own: the lines have it', () => {
    expect(form.customer).toMatchObject({ id: PARTY, party_code: 'K001' });
    expect(form).toMatchObject({ poNo: '', poDate: '' });
  });

  it('changed, it is sent whole: nothing of it is lost', () => {
    const preview = f.previewBill(form);
    if (!('bill' in preview) || !preview.bill) throw new Error('problem' in preview ? preview.problem : '');
    const sent = editBillInput.parse(f.toEditDraft(form, preview.bill));
    expect(sent).toMatchObject({
      po_no: null, discount_percent: '2', transport: 'KMB Transport', prepared_time: '2026-12-10T10:30', dispatched_time: null,
      lines: [{ order_mode: 'DC', source_id: id('c1'), stud_item_id: STUD, ref_no: 'PO/1187' }, { order_mode: 'ORDER', source_id: id('c2'), ref_no: 'PO/1203' }, { order_mode: 'DIRECT', source_id: null, ref_no: 'BY PHONE' }],
    });
    expect(composeBill({ bill_type: 'supply', ...sent }, { state_code: '33', is_sez: false }).detail.discount_paise).toBe(25500);
  });

  it('the empty line below takes the mode and Ref No of the last', () => {
    expect(formFromInvoice(found([item(1, fromOrder)])).lines[1]).toMatchObject({ mode: 'ORDER', source: null, refNo: 'PO/1203', refFrom: 'above' });
  });
});

describe('a bill from before the Ref Nos', () => {
  const before = found([item(1, old), item(2, { ...old, description: 'Nut' })], { po_no: '4500012/A', po_date: '2026-12-01', discount_percent: '0.00' });

  it('keeps its one P.O. number on its page', () => {
    expect(formFromInvoice(before)).toMatchObject({ poNo: '4500012/A', poDate: '2026-12-01', lines: [{ refNo: '', refDate: '' }, { refNo: '' }, { refNo: '' }] });
  });

  it('has it on every line on the Sales Invoice', () => {
    const form = refsOnLines(formFromInvoice(before));
    expect(form).toMatchObject({ poNo: '', poDate: '' });
    expect(form.lines.map((line) => [line.refNo, line.refDate, line.refFrom])).toEqual([['4500012/A', '2026-12-01', 'hand'], ['4500012/A', '2026-12-01', 'hand'], ['4500012/A', '2026-12-01', 'above']]);
    const undated = refsOnLines(formFromInvoice(found([item(1, old)], { po_no: 'Phone', po_date: null })));
    expect(undated.lines[0]).toMatchObject({ refNo: 'Phone', refDate: '2026-12-10' });
  });

  it('without one nothing changes', () => {
    const form = formFromInvoice(found([item(1, old)], { po_no: null }));
    expect(refsOnLines(form)).toBe(form);
  });
});

describe('the bill’s own page, which has no Order Mode', () => {
  it('a line typed there is DIRECT; one of a challan or an order stays', () => {
    const form = direct(formFromInvoice(found([item(1, fromChallan), item(2, fromOrder)])));
    expect(form.lines.map((line) => line.mode)).toEqual(['DC', 'ORDER', 'DIRECT']);
    const typed = direct({ ...form, lines: form.lines.map((line) => (line.key === 1 ? f.typeText(line, 'Washer', 'supply') : line)) });
    expect(typed.lines[0]).toMatchObject({ mode: 'DIRECT', source: null, text: 'Washer', refNo: 'PO/1187' });
  });
});
