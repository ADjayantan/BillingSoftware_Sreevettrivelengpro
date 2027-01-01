// Durga's boxes on a bill being typed (specs/durga-order-plan.md, task 6): the Order Mode, the buyer's Ref No,
// the tax box. Pure.
import { describe, expect, it } from 'vitest';
import * as f from '@/lib/bill-form';
import * as e from '@/lib/classic-entry';
import { buildSyncPayload, composeBill } from '@/lib/bill-draft';
import { NO_PARTY_DETAILS } from '@/lib/party-details';
import { billDraft } from '@/lib/schemas/invoices';
import type { Customer, StudItem } from '@/lib/schemas/masters';
import type { PendingRow } from '@/lib/schemas/orders';

const TODAY = '2026-12-10';
const TEMP = 'OFFLINE-00000000-0000-4000-8000-000000000000';
const BILL = { type: 'supply', today: TODAY } as const;
const id = (last: string): string => `00000000-0000-4000-8000-0000000000${last}`;

const customer: Customer = { id: id('0d'), name: 'Murugan', gstin: null, phone: null, state_code: '33', is_sez: false, credit_days: 0, address: null, opening_balance: '0.00', is_active: true, ...NO_PARTY_DETAILS };
const stud: StudItem = {
  id: id('0b'), product_no: 12, name: null, sku_code: 'P0012', search_text: 'P0012 M12 X 100 EN8', diameter_mm: '12.000', length_mm: '100.00', thread_type: null, material_grade: 'EN8',
  hsn_sac: '731815', gst_rate_percent: '18.00', unit_weight_kg: '0.088779', unit_weight_is_manual: false, default_rate_per_piece: '18.500000', default_rate_per_kg: '90.000000', is_active: true,
};
const pending: PendingRow = {
  source_id: id('c1'), doc_no: 'DC/26-27/0014', doc_date: '2026-12-08', order_no: 'ORD/26-27/0009', order_date: '2026-12-02', stud_item_id: stud.id, item_code: 'P0012',
  description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', gst_rate_percent: '18.00', billing_unit: 'pcs', quantity: '500', pending: '480', unit_rate: '18.5', ref_no: 'po/1187', ref_date: '2026-12-01',
};

const blank = (key = 1, type: f.BillType = 'supply'): f.FormLine => f.blankLine(key, type);
const bill = (lines: f.FormLine[], change: Partial<f.BillForm> = {}): f.BillForm => ({ ...f.newBill(TEMP, TODAY), customer, lines, ...change });
const full = (key: number, over: Partial<f.FormLine> = {}): f.FormLine =>
  ({ ...blank(key), text: 'Special bolt', quantity: '10', rate: '5', gst: '18', gstFrom: 'hand', refNo: 'BY PHONE', refDate: TODAY, refFrom: 'hand', ...over });
const taken = (over: Partial<f.FormLine> = {}): f.FormLine => ({ ...e.takePending({ ...blank(), mode: 'DC' }, pending, customer.id, 'supply'), ...over });
/** As the screen does it: one line changed, an empty one kept at the end. */
const change = (lines: f.FormLine[], key: number, how: (line: f.FormLine) => f.FormLine): f.FormLine[] =>
  f.withTrailingBlank(lines.map((line) => (line.key === key ? how(line) : line)), 'supply');
const draftOf = (form: f.BillForm, now: string | null = null) => {
  const preview = f.previewBill(form);
  if ('problem' in preview) throw new Error(preview.problem);
  return f.toDraft(form, preview.bill, now);
};
const sentLines = (form: f.BillForm) => draftOf(form).lines;

describe('the buyer’s Ref No on every line', () => {
  it('is empty on a new bill, and so is its date', () => {
    expect(f.newBill(TEMP, TODAY).lines[0]).toMatchObject({ mode: 'DIRECT', source: null, code: '', refNo: '', refDate: '', refFrom: '' });
  });

  it('takes today when its number is typed, and the date can be changed', () => {
    const typed = e.typeRefNo(blank(), 'PO/1187', BILL);
    expect(typed).toMatchObject({ refNo: 'PO/1187', refDate: TODAY, refFrom: 'hand' });
    expect(e.typeRefNo(e.typeRefDate(typed, '2026-12-01'), 'PO/1188', BILL)).toMatchObject({ refNo: 'PO/1188', refDate: '2026-12-01' });
    expect(e.typeRefDate(blank(), '2026-12-01')).toMatchObject({ refNo: '', refDate: '2026-12-01', refFrom: 'hand' });
  });

  it('goes down to the empty line below with its date and Order Mode, while that one is untouched', () => {
    let lines = change([blank()], 1, (line) => ({ ...line, text: 'Bolt' }));
    expect(lines[1]).toMatchObject({ mode: 'DIRECT', refNo: '', refDate: '', refFrom: '' });
    lines = change(lines, 1, (line) => e.typeRefNo(e.typeMode(line, 'DC', 'supply'), 'PO/1', BILL));
    lines = change(lines, 1, (line) => ({ ...line, text: 'Bolt' }));
    expect(lines[1]).toMatchObject({ mode: 'DC', source: null, refNo: 'PO/1', refDate: TODAY, refFrom: 'above' });
    expect(f.isBlank(lines[1]!)).toBe(true);
    lines = change(lines, 1, (line) => e.typeRefNo(line, 'PO/2', BILL));
    expect(lines[1]?.refNo).toBe('PO/2');
    lines = change(lines, 2, (line) => e.typeRefNo(line, 'PO/3', BILL));
    lines = change(lines, 1, (line) => e.typeRefNo(line, 'PO/4', BILL));
    expect(lines.map((line) => line.refNo)).toEqual(['PO/4', 'PO/3']);
  });

  it('a mode chosen on the empty line is not taken back', () => {
    let lines = change([blank()], 1, (line) => ({ ...e.typeRefNo(e.typeMode(line, 'DC', 'supply'), 'PO/1', BILL), text: 'Bolt' }));
    lines = change(lines, 2, (line) => e.typeMode(line, 'DIRECT', 'supply'));
    lines = change(lines, 1, (line) => ({ ...line, quantity: '5' }));
    expect(lines[1]).toMatchObject({ mode: 'DIRECT', refNo: 'PO/1' });
  });

  it('is sent in capitals with its date; a line without one sends neither', () => {
    expect(sentLines(bill([full(1, { refNo: ' po/1187 ', refDate: '2026-12-01' }), blank(2)]))[0]).toMatchObject({ ref_no: 'PO/1187', ref_date: '2026-12-01' });
    const none = sentLines(bill([full(1, { refNo: '  ' })]))[0];
    expect(Object.keys(none ?? {})).not.toContain('ref_no');
    expect(Object.keys(none ?? {})).not.toContain('ref_date');
  });

  it('becomes the P.O. No. of the bill', () => {
    const draft = billDraft.parse(draftOf(bill([full(1, { refNo: 'PO/1' }), full(2, { refNo: 'PO/2' })])));
    expect(buildSyncPayload(draft, composeBill(draft, customer))).toMatchObject({ po_no: 'PO/1, PO/2' });
  });

  it('stays on the empty line when the type of the bill changes', () => {
    const form = f.changeType(bill([full(1), { ...blank(2), mode: 'DC', refNo: 'PO/1', refDate: TODAY, refFrom: 'hand' }]), 'job_work');
    expect(form.lines[1]).toMatchObject({ hsn: '998873', mode: 'DC', refNo: 'PO/1', refDate: TODAY });
  });

  it('a draft from before has its P.O. number on its lines', () => {
    const { code, mode, source, refNo, refDate, refFrom, ...old } = full(1);
    expect([code, mode, source, refNo, refDate, refFrom]).toHaveLength(6);
    const revived = f.reviveForm({ ...bill([]), lines: [old], poNo: '4500012/A', poDate: '2026-12-01' }, TODAY);
    expect(revived).toMatchObject({ poNo: '', poDate: '', lines: [{ refNo: '4500012/A', refDate: '2026-12-01' }, { refNo: '4500012/A', refFrom: 'above' }] });
    expect(f.reviveForm({ ...bill([]), lines: [old], poNo: 'A', poDate: '' }, TODAY)?.lines[0]).toMatchObject({ refNo: 'A', refDate: TODAY });
    expect(f.reviveForm({ ...bill([]), lines: [full(1)], poNo: 'A', poDate: '' }, TODAY)?.lines[0]?.refNo).toBe('BY PHONE');
  });
});

describe('the Order Mode', () => {
  it('what was chosen in one mode is nothing in the other, but the Ref No stays', () => {
    const line = { ...f.pickStud(e.typeRefNo(blank(), 'PO/1', BILL), stud, 'supply'), quantity: '10' };
    expect(e.typeMode(line, 'DC', 'supply')).toEqual({ ...blank(), mode: 'DC', refNo: 'PO/1', refDate: TODAY, refFrom: 'hand' });
    expect(e.typeMode(line, 'DIRECT', 'supply')).toBe(line);
    expect(e.typeMode(taken(), 'ORDER', 'supply')).toMatchObject({ source: null, text: '', quantity: '', rate: '', gst: '', refNo: 'PO/1187' });
  });

  it('a pending line fills the row, with all that is left of it', () => {
    expect(taken()).toEqual({
      ...blank(), code: 'P0012', text: 'M12 x 100 Stud, EN8', quantity: '480', rate: '18.50', unit: 'pcs', hsn: '731815', gst: '18', gstFrom: 'product', mode: 'DC', refNo: 'PO/1187', refDate: '2026-12-01',
      refFrom: 'hand', savedStudId: stud.id,
      source: { id: pending.source_id, party: customer.id, no: 'DC/26-27/0014', date: '2026-12-08', quantity: '500', orderNo: 'ORD/26-27/0009', orderDate: '2026-12-02' },
    });
  });

  it('on a LABOUR bill it brings no HSN and no GST of the goods', () => {
    const line = e.takePending({ ...blank(1, 'job_work'), mode: 'ORDER' }, pending, customer.id, 'job_work');
    expect(line).toMatchObject({ text: 'M12 x 100 Stud, EN8', quantity: '480', rate: '18.50', hsn: '998873', gst: '', gstFrom: '' });
    const labour = e.takePending({ ...blank(1, 'job_work'), mode: 'ORDER' }, { ...pending, hsn_sac: '998873', gst_rate_percent: '12.00' }, customer.id, 'job_work');
    expect(labour).toMatchObject({ hsn: '998873', gst: '12', gstFrom: 'product' });
  });

  it('is sent with the pending line it came from; a DIRECT line has neither', () => {
    const lines = sentLines(bill([taken(), full(2)]));
    expect(lines[0]).toMatchObject({ order_mode: 'DC', source_id: pending.source_id, stud_item_id: stud.id, quantity: '480', ref_no: 'PO/1187' });
    expect(Object.keys(lines[1] ?? {})).not.toContain('order_mode');
    expect(billDraft.safeParse(draftOf(bill([taken(), full(2)]))).success).toBe(true);
  });

  it('cannot be saved without its pending line', () => {
    expect(f.previewBill(bill([full(1, { mode: 'ORDER' })]))).toEqual({ problem: 'Line 1: pick the pending line again' });
    expect(f.firstUnfinished(bill([full(1), full(2, { mode: 'DC' })]))).toEqual({ place: 'line', key: 2, box: 'text' });
  });

  it('typed over, it is that line no more', () => {
    const typed = f.typeText(taken(), 'M12 x 100 Stud, EN', 'supply');
    expect(typed).toEqual({ ...blank(), mode: 'DC', refNo: 'PO/1187', refDate: '2026-12-01', refFrom: 'hand', text: 'M12 x 100 Stud, EN' });
    expect(e.typeCode(taken(), 'P00', 'supply')).toEqual({ ...blank(), mode: 'DC', refNo: 'PO/1187', refDate: '2026-12-01', refFrom: 'hand', code: 'P00' });
    expect(e.typeRefNo(taken(), 'PO/9', BILL)).toMatchObject({ source: null, text: '', refNo: 'PO/9' });
    expect(e.typeRefNo(taken(), 'po/1187', BILL).source).not.toBeNull();
  });

  it('keeps its unit and, when the type of the bill changes, its rate', () => {
    expect(f.changeUnit(taken(), 'kg', 'supply')).toEqual(taken());
    expect(f.changeType(bill([taken({ stud })]), 'job_work').lines[0]).toMatchObject({ rate: '18.50', unit: 'pcs' });
  });

  it('is of its party only: another party’s bill loses it', () => {
    const form = bill([taken(), full(2), blank(3)]);
    expect(f.takeCustomer(form, customer).lines.map((line) => line.key)).toEqual([1, 2, 3]);
    expect(f.takeCustomer(form, { ...customer, id: id('0e') }).lines.map((line) => line.key)).toEqual([2, 3]);
    expect(f.previewBill({ ...form, customer: { ...customer, id: id('0e') } })).toEqual({ problem: 'Line 1: pick the pending line again' });
  });
});

describe('the Item Code box', () => {
  it('has the code of the product picked', () => {
    expect(f.pickStud(blank(), stud, 'supply').code).toBe('P0012');
  });

  it('typed over takes the product off the line; without one it changes nothing else', () => {
    const picked = { ...f.pickStud(e.typeRefNo(blank(), 'PO/1', BILL), stud, 'supply'), quantity: '10' };
    expect(e.typeCode(picked, 'P001', 'supply')).toEqual({ ...blank(), code: 'P001', quantity: '10', refNo: 'PO/1', refDate: TODAY, refFrom: 'hand' });
    expect(e.typeCode(full(1), 'P', 'supply')).toEqual(full(1, { code: 'P' }));
    // A line of a bill found, whose product was not picked here.
    expect(e.typeCode(full(1, { code: 'P0012', savedStudId: stud.id }), '', 'supply')).toMatchObject({ code: '', text: '' });
    expect(f.typeText(picked, 'Washer', 'supply').code).toBe('');
  });

  it('a draft from before has its products’ codes', () => {
    const { code, ...old } = { ...f.pickStud(blank(), stud, 'supply'), quantity: '10' };
    expect(code).toBe('P0012');
    expect(f.reviveForm({ ...bill([]), lines: [old] }, TODAY)?.lines.map((line) => line.code)).toEqual(['P0012', '']);
  });
});

describe('the check before the grid, in Durga’s words', () => {
  const look = (line: f.FormLine, lines: f.FormLine[] = [], rows: PendingRow[] | null = null) => e.entryProblem(line, lines, rows);

  it.each([
    ['no Ref No', { refNo: ' ' }, 'refNo', 'Enter Reference Details'],
    ['no Ref Date', { refDate: '' }, 'refDate', 'Enter the Ref Date'],
    ['a year typed short', { refDate: '0026-12-10' }, 'refDate', 'Enter the Ref Date'],
    ['no item', { text: '' }, 'code', 'Check Item Code or Item Description'],
    ['an item code that is nobody’s', { text: '', code: 'P0099' }, 'code', 'Check Item Code or Item Description'],
    ['an item code that is nobody’s, with words typed beside it', { code: 'P0099' }, 'code', 'Check Item Code or Item Description'],
    ['no quantity', { quantity: '' }, 'quantity', 'Enter Order Quantity'],
    ['a quantity of 0', { quantity: '0' }, 'quantity', 'Enter Order Quantity'],
    ['half a piece', { quantity: '1.5' }, 'quantity', 'Pieces must be whole'],
    ['no rate', { rate: '' }, 'rate', 'Enter Rate'],
    ['a rate of half a paisa', { rate: '4.505' }, 'rate', 'A rate has at most 2 decimals, like 42.50'],
  ])('%s', (_name, over, box, say) => {
    expect(look(full(1, over))).toEqual({ box, say });
  });

  it('nothing when the line is complete: its GST % is in the tax box below', () => {
    expect(look(full(1, { gst: '', gstFrom: '' }))).toBeNull();
    expect(look(full(1, { unit: 'kg', quantity: '1.5' }))).toBeNull();
  });

  it('the same product twice on one Ref No', () => {
    const one = full(1, { savedStudId: stud.id });
    expect(look({ ...one, key: 2 }, [one])).toEqual({ box: 'code', say: 'Selected Item Already added' });
    expect(look({ ...one, key: 2, refNo: 'by phone ' }, [one])).toEqual({ box: 'code', say: 'Selected Item Already added' });
    expect(look(one, [one])).toBeNull();
    expect(look({ ...one, key: 2, refNo: 'PO/2' }, [one])).toBeNull();
    expect(look(full(2), [full(1)])).toBeNull(); // typed by hand: two kinds of cutting
    expect(look(taken({ key: 2 }), [one, taken()])).toEqual({ box: 'code', say: 'Selected Item Already added' });
    expect(look(taken({ key: 2 }), [one])).toBeNull();
  });

  it('in DC and ORDER mode: first the pending line', () => {
    const empty = { ...blank(), mode: 'DC' as const };
    expect(look(empty, [], [])).toEqual({ box: 'mode', say: 'No Pending Details For this Party' });
    expect(look({ ...empty, mode: 'ORDER' }, [], [])).toEqual({ box: 'mode', say: 'No Order for this Entry' });
    expect(look(empty, [], [pending])).toEqual({ box: 'refNo', say: 'Enter Reference Details' });
    expect(look({ ...empty, refNo: 'PO/9' }, [], [pending])).toEqual({ box: 'refNo', say: 'Ref No not found in Pending Order list' });
    expect(look({ ...empty, refNo: 'PO/1187' }, [], [pending])).toEqual({ box: 'code', say: 'Check Item Code for this Order' });
    expect(look({ ...empty, refNo: 'PO/1187' }, [], null)).toEqual({ box: 'code', say: 'Check Item Code for this Order' });
  });

  it('no more than is pending', () => {
    expect(look(taken({ quantity: '481' }), [], [pending])).toEqual({ box: 'quantity', say: 'Quantity is Higher than Pending Quantity' });
    expect(look(taken({ quantity: '480' }), [], [pending])).toBeNull();
    expect(look(taken({ quantity: '481' }), [], null)).toBeNull(); // not here: the database has the last word
  });

  it('a bill restored from before: the first line without a Ref No', () => {
    expect(e.lineWithoutRef(bill([full(1), full(2, { refNo: '' }), blank(3)]))).toBe(2);
    expect(e.lineWithoutRef(bill([full(1), blank(2)]))).toBeNull();
  });
});

describe('the check before Save, in Durga’s words', () => {
  const look = (lines: f.FormLine[], over: Partial<f.BillForm> = {}, dates = { isNew: true, lastIssued: null as string | null }) => e.saveProblem(bill(lines, over), dates);

  it('nothing when the bill is complete', () => {
    expect(look([full(1), taken({ key: 2 }), blank(3)])).toBeNull();
  });

  it('its date: not before the last bill, not after today, not too old', () => {
    const at = { at: 'date' };
    expect(look([full(1)], {}, { isNew: true, lastIssued: TODAY })).toBeNull();
    expect(look([full(1)], { invoiceDate: '2026-12-08' }, { isNew: true, lastIssued: '2026-12-09' })).toEqual({ place: at, say: 'Check Last Invoice Date' });
    expect(look([full(1)], { invoiceDate: '2026-12-11' })).toEqual({ place: at, say: 'The Invoice Date cannot be after today' });
    expect(look([full(1)], { invoiceDate: '2026-11-09' })).toBeNull();
    expect(look([full(1)], { invoiceDate: '2026-11-08' })).toEqual({ place: at, say: 'A bill is dated today or up to 31 days back' });
    // A bill in the books keeps its date, whatever came after it.
    expect(look([full(1)], { invoiceDate: '2026-04-01' }, { isNew: false, lastIssued: TODAY })).toBeNull();
  });

  it('first the party, or the new one that is being typed', () => {
    expect(look([full(1)], { customer: null })).toEqual({ place: { at: 'party' }, say: 'Choose the party' });
    expect(look([full(1)], { customer: null, newCustomer: { id: 'x' } as f.BillForm['newCustomer'] })).toEqual({ place: { at: 'newParty' }, say: 'Finish the new customer first: Save and use in this bill' });
  });

  it('then the items, each with its Ref No', () => {
    expect(look([blank(1)])).toEqual({ place: { at: 'line', key: 1, box: 'code' }, say: 'Check Item Code or Item Description' });
    expect(look([full(1), full(2, { refNo: '' }), blank(3)])).toEqual({ place: { at: 'line', key: 2, box: 'refNo' }, say: 'Enter Reference Details' });
    expect(look([full(1), full(2, { quantity: '' }), blank(3)])).toEqual({ place: { at: 'line', key: 2, box: 'quantity' }, say: 'Line 2 needs a description, quantity and rate' });
    expect(look([full(1, { mode: 'DC' })])).toEqual({ place: { at: 'line', key: 1, box: 'code' }, say: 'Line 1: pick the pending line again' });
  });

  it('then the tax', () => {
    const tax = { place: { at: 'tax' }, say: 'Check Tax Details Before Update this Entry' };
    expect(look([full(1, { gst: '', gstFrom: '' })])).toEqual(tax);
    expect(look([full(1, { gst: '9x' })])).toEqual(tax);
    expect(look([full(1)], { discount: 'x' })).toEqual({ place: { at: 'discount' }, say: 'Discount is a % below 100, with at most 2 decimals' });
    expect(look([full(1)], { freight: 'x' })).toMatchObject({ place: { at: 'discount' } });
  });

  it('and the address on a bill of ₹50,000', () => {
    expect(look([full(1, { quantity: '10000' })])).toEqual({ place: { at: 'address' }, say: 'A bill of ₹50,000 or more needs the customer’s address' });
  });
});

describe('after Save', () => {
  it('says the number, short', () => {
    expect(e.saidBill('INV/26-27/0014', TODAY)).toBe('Sales Invoice Saved successfully. Invoice No. 0014');
    expect(e.saidBill('INV/25-26/0014', TODAY)).toBe('Sales Invoice Saved successfully. Invoice No. 25-26/0014');
  });

  it('prints the three copies on A4, with the challan when the bill has one of its own', () => {
    expect(e.printAddress('x', null)).toBe('/invoices/x/print?paper=a4&copies=all&docs=invoice');
    expect(e.printAddress('x', 'DC/26-27/0001')).toBe('/invoices/x/print?paper=a4&copies=all');
  });
});

describe('what is behind the small button of the tax box', () => {
  it('is in sight when something is there that is not on a new bill', () => {
    expect(e.hasExtras(bill([full(1)]))).toBe(false);
    for (const typed of [{ packing: '50' }, { paid: '100' }, { notes: 'Urgent' }, { freightPaidBy: 'buyer_to_pay' as const }, { deliveryTaxable: false }, { transport: { ...f.newBill(TEMP, TODAY).transport, vehicle_no: 'TN38' } }]) {
      expect(e.hasExtras(bill([full(1)], typed)), JSON.stringify(typed)).toBe(true);
    }
  });
});

describe('Pending Details', () => {
  it('leaves out what the grid has already, but not the line being changed', () => {
    const lines = [taken(), full(2), taken({ key: 3, source: { ...taken().source!, id: 'other' } })];
    expect(e.heldSources(bill(lines), 1)).toEqual([undefined, undefined, 'other']);
    expect(e.heldSources(bill(lines), 2)).toEqual([pending.source_id, undefined, 'other']);
  });
});

describe('the list of saved bills', () => {
  it('has Durga’s seven columns', () => {
    const row = { invoice_no: 'INV/26-27/0014', bill_type: 'supply' as const, invoice_date: '2026-12-10', party_code: 'K001', customer: 'Kongu Pump Works', subtotal: '24890.00', grand_total: '29078.00' };
    expect(e.billRowCells(row, TODAY)).toEqual(['REGULAR', '0014', '10-12-2026', 'K001', 'KONGU PUMP WORKS', '24,890.00', '29,078.00']);
    expect(e.billRowCells({ ...row, bill_type: 'job_work', invoice_no: 'INV/25-26/0014', party_code: null }, TODAY).slice(0, 4)).toEqual(['LABOUR', '25-26/0014', '10-12-2026', '']);
  });
});

describe('the grid', () => {
  it('has Durga’s fifteen columns', () => {
    expect(e.gridCells(taken(), '8,880.00', TODAY)).toEqual([
      'P0012', 'M12 x 100 Stud, EN8', '480', '18.50', '8,880.00', 'NOS', 'PO/1187', '01-12-2026', 'DC', '731815', '0014', '08-12-2026', '500', '0009', '02-12-2026',
    ]);
    expect(e.gridCells({ ...taken(), mode: 'ORDER', source: { id: 'x', party: customer.id, no: 'ORD/25-26/0009', date: '2026-03-02', quantity: '500', orderNo: null, orderDate: null } }, '', TODAY).slice(8)).toEqual([
      'ORDER', '731815', '', '', '', '25-26/0009', '02-03-2026',
    ]);
    expect(e.gridCells(full(1, { unit: 'kg', quantity: '1.500', rate: '3.1', refNo: 'by phone', refDate: TODAY }), '4.65', TODAY)).toEqual([
      '', 'Special bolt', '1.5', '3.10', '4.65', 'KGS', 'BY PHONE', '10-12-2026', 'DIRECT', '731815', '', '', '', '', '',
    ]);
    expect(e.gridCells(full(1, { refNo: '', refDate: TODAY }), '', TODAY).slice(6, 8)).toEqual(['', '']);
  });

  it('keeps a price that needs review blank, but shows a deliberate zero', () => {
    expect(e.gridCells(full(1, { rate: '' }), '', TODAY)[3]).toBe('');
    expect(e.gridCells(full(1, { rate: '0' }), '0.00', TODAY)[3]).toBe('0.00');
  });

  it('what a row comes to, before its tax is typed', () => {
    expect(e.lineValue(full(1, { gst: '' }))).toBe(5000);
    expect(e.lineValue(full(1, { rate: '' }))).toBeNull();
    expect(e.lineValue(full(1, { quantity: '1.5' }))).toBeNull();
    expect(e.grossOf(bill([full(1), full(2, { rate: '' }), full(3), blank(4)]))).toBe(10000);
    expect(e.grossOf(bill([blank(1)]))).toBeNull();
  });
});

describe('the tax box', () => {
  it('shows the one GST % of the bill, half and half in Tamil Nadu', () => {
    expect(e.taxBoxes(bill([full(1), full(2), blank(3)]))).toEqual({ home: true, cgst: '9', sgst: '9', igst: '', mixed: [] });
    const away = { ...customer, state_code: '29' };
    expect(e.taxBoxes(bill([full(1)], { customer: away }))).toEqual({ home: false, cgst: '', sgst: '', igst: '18', mixed: [] });
    expect(e.taxBoxes(bill([full(1)], { customer: { ...customer, is_sez: true } }))).toMatchObject({ home: false, igst: '18' });
    expect(e.taxBoxes(bill([full(1, { gst: '5.00' }), full(2, { gst: '5' })]))).toMatchObject({ cgst: '2.5' });
    expect(e.taxBoxes(bill([blank(1)], { customer: null }))).toEqual({ home: true, cgst: '', sgst: '', igst: '', mixed: [] });
  });

  it('is empty when the items differ, and says which there are', () => {
    expect(e.taxBoxes(bill([full(1), full(2, { gst: '12' })]))).toEqual({ home: true, cgst: '', sgst: '', igst: '', mixed: ['18', '12'] });
    expect(e.taxBoxes(bill([full(1), full(2, { gst: '', gstFrom: '' })]))).toEqual({ home: true, cgst: '', sgst: '', igst: '', mixed: [] });
    expect(e.taxBoxes(bill([full(1, { gst: 'x' })]))).toMatchObject({ cgst: '' });
  });

  it('typed there it is every line’s, by hand, and the next line’s too', () => {
    const form = e.typeTax(bill([full(1, { gst: '', gstFrom: '' }), full(2, { gst: '12', gstFrom: 'product' }), blank(3)]), 'cgst', '9');
    expect(form.lines.map((line) => [line.gst, line.gstFrom])).toEqual([['18', 'hand'], ['18', 'hand'], ['18', 'above']]);
    expect(e.typeTax(form, 'sgst', '2.5').lines[0]?.gst).toBe('5');
    expect(e.typeTax(form, 'igst', '18').lines[0]?.gst).toBe('18');
    expect(e.typeTax(form, 'cgst', '').lines.map((line) => [line.gst, line.gstFrom])).toEqual([['', ''], ['', ''], ['', '']]);
    expect(e.typeTax(form, 'cgst', '0.125').lines[0]?.gst).toBe('0.25');
    expect(e.typeTax(form, 'cgst', '9%').lines[0]?.gst).toBe('18');
  });

  it('what is no percent is kept as typed, so that the bill cannot be saved with it', () => {
    const typed = e.typeTax(bill([full(1)]), 'cgst', '9x');
    expect(f.previewBill(typed)).toEqual({ problem: 'Line 1: GST % is a number from 0 to 100' });
    expect('problem' in f.previewBill(e.typeTax(bill([full(1)]), 'cgst', '55'))).toBe(true);
    expect('problem' in f.previewBill(e.typeTax(bill([full(1)]), 'cgst', '0.0001'))).toBe(true);
  });

  it('on a bill without items it waits for the first', () => {
    const form = e.typeTax(bill([blank(1)]), 'cgst', '9');
    expect(form.lines).toMatchObject([{ gst: '18', gstFrom: 'hand' }]);
  });
});

describe('Discount, Transport and the two times', () => {
  it('go with the bill, and the discount comes off the goods', () => {
    const form = bill([full(1)], { discount: ' 2.5 ', carrier: ' KMB Transport ', preparedAt: '2026-12-10T10:30', dispatchedAt: '2026-12-10T16:15' });
    const draft = draftOf(form, '2026-12-10T18:00');
    expect(draft).toMatchObject({ discount_percent: '2.5', transport: 'KMB Transport', prepared_time: '2026-12-10T10:30', dispatched_time: '2026-12-10T16:15', expected_total_paise: 5800 });
    expect(billDraft.safeParse(draft).success).toBe(true);
    const preview = f.previewBill(form);
    expect('bill' in preview && preview.bill?.detail.discount_paise).toBe(125);
  });

  it('the times not typed are the PC’s clock at Save, or none', () => {
    expect(draftOf(bill([full(1)]), '2026-12-10T18:00')).toMatchObject({ prepared_time: '2026-12-10T18:00', dispatched_time: '2026-12-10T18:00' });
    expect(draftOf(bill([full(1)], { preparedAt: '', dispatchedAt: '2026-12-10T16:15' }), '2026-12-10T18:00')).toMatchObject({ prepared_time: null, dispatched_time: '2026-12-10T16:15' });
    expect(draftOf(bill([full(1)]))).toMatchObject({ prepared_time: null, dispatched_time: null, transport: '' });
  });

  it('a discount that is none stops the bill in words', () => {
    expect(f.previewBill(bill([full(1)], { discount: '101' }))).toEqual({ problem: 'Discount is a % below 100, with at most 2 decimals' });
    expect(f.previewBill(bill([full(1)], { discount: '2.555' }))).toEqual({ problem: 'Discount is a % below 100, with at most 2 decimals' });
    expect(f.previewBill(bill([full(1)], { discount: 'x' }))).toEqual({ problem: 'Discount is a % below 100, with at most 2 decimals' });
    expect('bill' in f.previewBill(bill([full(1)], { discount: '' }))).toBe(true);
  });

  it('a change to a bill in the books sends them as they stand', () => {
    const form = bill([taken(), full(2)], { discount: '2', carrier: 'KMB', preparedAt: '2026-12-10T10:30', dispatchedAt: '' });
    const preview = f.previewBill(form);
    if (!('bill' in preview) || !preview.bill) throw new Error('no bill');
    expect(f.toEditDraft(form, preview.bill)).toMatchObject({
      discount_percent: '2', transport: 'KMB', prepared_time: '2026-12-10T10:30', dispatched_time: null, lines: [{ order_mode: 'DC', source_id: pending.source_id, ref_no: 'PO/1187' }, { ref_no: 'BY PHONE' }],
    });
  });

  it('alone make the draft worth keeping', () => {
    const empty = f.newBill(TEMP, TODAY);
    expect(f.isEmptyForm(empty)).toBe(true);
    for (const typed of [{ discount: '2' }, { carrier: 'KMB' }, { preparedAt: '2026-12-10T10:30' }, { dispatchedAt: '' }, { lines: [e.typeRefNo(blank(), 'PO/1', BILL)] }]) {
      expect(f.isEmptyForm({ ...empty, ...typed }), JSON.stringify(typed)).toBe(false);
    }
    expect(f.reviveForm(JSON.parse(JSON.stringify({ ...empty, discount: '2', carrier: 'KMB', preparedAt: '2026-12-10T10:30' })), TODAY)).toMatchObject({ discount: '2', carrier: 'KMB', preparedAt: '2026-12-10T10:30', dispatchedAt: null });
  });
});
