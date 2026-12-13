// Durga's Delivery Challan before its bill (specs/durga-order-plan.md, task 5): the entry row in both
// Order Modes, the checks, what goes to the cloud and what Find opens. Practice names only.
import { describe, expect, it } from 'vitest';
import {
  DC_SAY, blankChallan, challanCells, challanEditBody, challanFoundWords, challanNewBody, challanNumberOf, challanProblem, challanRowCells, chooseParty,
  entryProblem, foundChallan, isBlankChallan, saidChallan, takePending, typeMode, type ChallanForm,
} from '@/lib/challan-form';
import { blankEntry, entryOf, nextEntry, putLine, takeLine, takeStud, typeRefNo, type GoodsEntry, type GoodsLine } from '@/lib/goods-entry';
import type { StudItem } from '@/lib/schemas/masters';
import { challanEdit, challanInput, type ChallanFound, type ChallanRow, type PendingRow } from '@/lib/schemas/orders';
import type { RateParty } from '@/lib/schemas/rates';

const TODAY = '2026-12-10';
const CLIENT = '99999999-9999-4999-8999-999999999999';
const kongu: RateParty = { id: '00000000-0000-4000-8000-00000000000a', name: 'Kongu Pump Works', party_code: 'K001', state_code: '33', is_sez: false };
const annai: RateParty = { ...kongu, id: '00000000-0000-4000-8000-00000000000b', name: 'Annai Tools', party_code: 'A001' };
const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000002', product_no: 2, name: 'M12 x 100 Stud, EN8', sku_code: 'P0012', search_text: 'M12 X 100 STUD, EN8 P0012',
  diameter_mm: '12.000', length_mm: '100.00', thread_type: 'ISO metric RH', material_grade: 'EN8', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.088779', unit_weight_is_manual: false, default_rate_per_piece: '18.500000', default_rate_per_kg: null, is_active: true,
};
const row = (n: number, over: Partial<PendingRow> = {}): PendingRow => ({
  source_id: `00000000-0000-4000-8000-00000000000${n}`, doc_no: 'ORD/26-27/0014', doc_date: '2026-12-03', order_no: 'ORD/26-27/0014', order_date: '2026-12-03',
  stud_item_id: stud.id, item_code: 'P0012', description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', gst_rate_percent: '18.00',
  billing_unit: 'pcs', quantity: '500', pending: '350', unit_rate: '18.5', ref_no: 'PO/1187', ref_date: '2026-12-02', ...over,
});
const PENDING = [row(1), row(2, { item_code: 'P0015', description: 'M16 x 150 Stud, EN8', unit_rate: '42', quantity: '200', pending: '120' }), row(3, { ref_no: 'PO/1203', doc_no: 'ORD/26-27/0017' })];

const direct = (over: Partial<GoodsEntry> = {}): GoodsEntry => ({ ...takeStud(blankEntry(TODAY), stud), quantity: '300', refNo: 'PO/1250', ...over });
const order = (over: Partial<GoodsEntry> = {}): GoodsEntry => ({ ...takePending(typeMode(blankEntry(TODAY), 'ORDER'), PENDING[0] as PendingRow, kongu.id), ...over });
const form = (lines: GoodsLine[], over: Partial<ChallanForm> = {}): ChallanForm => ({ ...blankChallan(CLIENT, TODAY), party: kongu, lines, ...over });
const problem = (entry: GoodsEntry, lines: readonly GoodsLine[] = [], pending: readonly PendingRow[] | null = PENDING) => entryProblem(entry, lines, pending);

describe('the entry row of a challan', () => {
  it('starts in DIRECT, as in Durga, and an order is chosen with the Order Mode', () => {
    expect(blankEntry(TODAY)).toMatchObject({ mode: 'DIRECT', source: null });
    expect(typeMode(blankEntry(TODAY), 'ORDER')).toEqual({ ...blankEntry(TODAY), mode: 'ORDER' });
  });

  it("takes a pending line of the party's order: its Ref No and date, item, what is left, and rate", () => {
    expect(order()).toEqual({
      key: null, mode: 'ORDER', refNo: 'PO/1187', refDate: '2026-12-02', code: 'P0012', description: 'M12 x 100 Stud, EN8', quantity: '350', rate: '18.50',
      item: { id: stud.id, code: 'P0012', hsn: '731815', gst: null, unit: 'pcs' },
      source: { id: row(1).source_id, party: kongu.id, no: 'ORD/26-27/0014', date: '2026-12-03', quantity: '500' },
    });
  });

  it("is no longer that order's line once its Ref No, its item or the Order Mode is changed", () => {
    expect(typeRefNo(order(), 'po/12')).toMatchObject({ refNo: 'PO/12', source: null, item: null, code: '', quantity: '', rate: '', mode: 'ORDER' });
    // The same Ref No typed again, and a DIRECT line's: nothing else changes.
    expect(typeRefNo(order(), 'po/1187')).toEqual(order());
    expect(typeRefNo(direct(), 'po/12')).toEqual(direct({ refNo: 'PO/12' }));
    expect(typeMode(order(), 'DIRECT')).toEqual({ ...blankEntry('2026-12-02'), refNo: 'PO/1187' });
    expect(typeMode(direct(), 'ORDER')).toEqual({ ...blankEntry(TODAY), mode: 'ORDER', refNo: 'PO/1250' });
    expect(typeMode(direct(), 'DIRECT')).toEqual(direct());
    // A line of the grid being changed stays that line.
    expect(typeMode(direct({ key: 4 }), 'ORDER').key).toBe(4);
    expect(takeStud(order(), stud).source).toBeNull();
  });

  it('keeps the Order Mode for the next line', () => {
    expect(nextEntry(order())).toEqual({ ...blankEntry('2026-12-02'), mode: 'ORDER', refNo: 'PO/1187' });
  });
});

describe('the checks before a line goes to the grid', () => {
  it('lets a DIRECT line and an ORDER line go', () => {
    expect(problem(direct())).toBeNull();
    expect(problem(order())).toBeNull();
    expect(problem(order({ quantity: '100' }))).toBeNull();
  });

  it.each<[string, GoodsEntry, string, string]>([
    ['no Ref No', direct({ refNo: '' }), 'refNo', 'Enter Ref Number for this Entry'],
    ['no item', direct({ item: null }), 'code', 'Check Item Code or Item Description'],
    ['no quantity', direct({ quantity: '' }), 'quantity', 'Enter Order Quantity'],
    ['no rate', direct({ rate: '' }), 'rate', 'Enter Rate'],
    ['ORDER: no Ref No', typeMode(blankEntry(TODAY), 'ORDER'), 'refNo', 'Enter Ref Number for this Entry'],
    ['ORDER: a Ref No of no order', { ...typeMode(blankEntry(TODAY), 'ORDER'), refNo: 'PO/9' }, 'refNo', 'Ref No not found in Pending Customer Order list'],
    ['ORDER: no line of the order chosen', { ...typeMode(blankEntry(TODAY), 'ORDER'), refNo: 'po/1187' }, 'code', 'Check Item Code for this Order'],
    ['ORDER: more than is left', order({ quantity: '351' }), 'quantity', 'Quantity is Higher than Pending Quantity'],
    ['ORDER: no quantity', order({ quantity: '' }), 'quantity', 'Enter Order Quantity'],
    ['ORDER: no rate', order({ rate: '' }), 'rate', 'Enter Rate'],
  ])('refuses %s', (_, entry, box, say) => {
    expect(problem(entry)).toEqual({ box, say });
  });

  it('says so when the party has no pending order, and leaves it to the cloud while the list is not here', () => {
    expect(problem(typeMode(blankEntry(TODAY), 'ORDER'), [], [])).toEqual({ box: 'mode', say: 'No Pending Customer Orders' });
    expect(problem(order({ quantity: '351' }), [], null)).toBeNull();
    expect(problem(typeMode(blankEntry(TODAY), 'ORDER'), [], null)).toEqual({ box: 'refNo', say: 'Enter Ref Number for this Entry' });
    expect(problem({ ...typeMode(blankEntry(TODAY), 'ORDER'), refNo: 'PO/1187' }, [], null)).toEqual({ box: 'code', say: 'Check Item Code for this Order' });
  });

  it('refuses the same line of an order twice, not the same item of another order or a DIRECT one', () => {
    const lines = putLine([], order());
    expect(problem(order(), lines)).toEqual({ box: 'code', say: 'Selected Item Already added' });
    expect(problem(takePending(order(), row(3, { ref_no: 'PO/1187' }), kongu.id), lines)).toBeNull();
    expect(problem(direct({ refNo: 'PO/1187' }), lines)).toBeNull();
    expect(problem(order(), putLine([], direct({ refNo: 'PO/1187' })))).toBeNull();
    // The line being changed is not a second one.
    expect(problem(entryOf(lines[0] as GoodsLine), lines)).toBeNull();
  });
});

describe('the grid of a challan', () => {
  it("shows Durga's columns", () => {
    const [first, second] = putLine(putLine([], order({ quantity: '300' })), direct());
    expect(challanCells(first as GoodsLine, TODAY)).toEqual(['P0012', 'M12 x 100 Stud, EN8', '300', '18.50', '5,550.00', 'NOS', 'PO/1187', '02-12-2026', 'ORDER', '731815', '0014', '03-12-2026', '500']);
    expect(challanCells(second as GoodsLine, TODAY)).toEqual(['P0012', 'M12 x 100 Stud, EN8 · ISO metric RH', '300', '18.50', '5,550.00', 'NOS', 'PO/1250', '10-12-2026', 'DIRECT', '731815', '', '', '']);
  });

  it('brings a line back to the entry row with its Order Mode', () => {
    const [first] = putLine([], order());
    expect(entryOf(first as GoodsLine)).toEqual({ ...order(), key: 1 });
    const [second] = putLine([], direct());
    expect(entryOf(second as GoodsLine)).toEqual({ ...direct(), key: 1 });
  });
});

describe('a challan', () => {
  it("starts empty, today's, and is empty until a party is chosen or an item added", () => {
    expect(blankChallan(CLIENT, TODAY)).toEqual({ clientId: CLIENT, party: null, date: TODAY, lines: [] });
    expect(isBlankChallan(blankChallan(CLIENT, TODAY))).toBe(true);
    expect(isBlankChallan(form([]))).toBe(false);
    expect(isBlankChallan(form(putLine([], direct()), { party: null }))).toBe(false);
  });

  it("leaves out the lines of one party's orders when another is chosen, not while its name is typed over", () => {
    const lines = putLine(putLine([], order()), direct());
    expect(chooseParty(form(lines), null)).toMatchObject({ party: null, lines });
    expect(chooseParty(form(lines, { party: null }), kongu)).toMatchObject({ party: kongu, lines });
    expect(chooseParty(form(lines), annai).lines).toEqual(takeLine(lines, 1));
  });

  it.each<[string, Partial<ChallanForm>, string, string]>([
    ['no party', { party: null }, 'party', 'Choose the party'],
    ['no date', { date: '' }, 'date', 'Enter the DC Date'],
    ['a date after today', { date: '2026-12-11' }, 'date', 'The DC Date cannot be after today'],
    ['a date of 32 days ago', { date: '2026-11-08' }, 'date', 'A challan is dated today or up to 31 days back'],
    ['no items', { lines: [] }, 'code', 'Enter the items of this challan'],
  ])('is not saved with %s', (_, over, box, say) => {
    expect(challanProblem(form(putLine([], direct()), over), TODAY)).toEqual({ box, say });
  });

  it('is saved with a party, a date of the last 31 days and an item; a saved one keeps its date', () => {
    const lines = putLine([], direct());
    expect(challanProblem(form(lines), TODAY)).toBeNull();
    expect(challanProblem(form(lines, { date: '2026-11-09' }), TODAY)).toBeNull();
    expect(challanProblem(form(lines, { date: '2026-04-01' }), TODAY, true)).toBeNull();
  });

  it('is sent as the routes take it, an order line with the line it came from', () => {
    const sent = challanNewBody(form(putLine(putLine([], order({ quantity: '300' })), direct())));
    expect(sent).toMatchObject({ client_challan_id: CLIENT, dc_date: TODAY, customer_id: kongu.id });
    expect(sent.lines).toEqual([
      {
        id: null, stud_item_id: stud.id, description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', billing_unit: 'pcs', quantity: '300', rate: '18.50', ref_no: 'PO/1187', ref_date: '2026-12-02',
        order_mode: 'ORDER', order_item_id: row(1).source_id,
      },
      {
        id: null, stud_item_id: stud.id, description: 'M12 x 100 Stud, EN8 · ISO metric RH', hsn_sac: '731815', billing_unit: 'pcs', quantity: '300', rate: '18.50', ref_no: 'PO/1250', ref_date: TODAY,
        order_mode: 'DIRECT', order_item_id: null,
      },
    ]);
    expect(challanInput.safeParse(sent).success).toBe(true);
    const edit = challanEditBody(form(putLine([], direct())));
    expect(Object.keys(edit)).toEqual(['lines']);
    expect(challanEdit.safeParse(edit).success).toBe(true);
  });
});

const found = (over: Partial<ChallanFound> = {}): ChallanFound => ({
  delivery: {
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', dc_no: 'DC/26-27/0014', dc_date: '2026-12-05', transport_mode: 'own_vehicle', vehicle_no: null, driver_name: null, driver_phone: null, lr_number: null,
    freight_paid_by: 'seller', freight_amount: '0.00', delivery_address: null, status: 'pending', dispatched_at: null, delivered_at: null,
  },
  party: kongu, customer_snapshot: { name: 'Kongu Pump Works', gstin: null, address: null, state_code: '33', phone: null, is_sez: false }, supplier_snapshot: {} as ChallanFound['supplier_snapshot'],
  bill: null, cancelled: false, cancelled_at: null, cancellation_reason: null,
  lines: [
    {
      id: 'line-1', stud_item_id: stud.id, item_code: 'P0012', description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', billing_unit: 'pcs', quantity: '300', rate: '18.5', line_total: '5550.00',
      ref_no: 'PO/1187', ref_date: '2026-12-02', order_mode: 'ORDER', order_item_id: row(1).source_id, order_no: 'ORD/26-27/0014', order_date: '2026-12-03', source_qty: '500',
    },
    {
      id: 'line-2', stud_item_id: stud.id, item_code: 'P0012', description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', billing_unit: 'pcs', quantity: '5', rate: '18.5', line_total: '92.50',
      ref_no: 'BY PHONE', ref_date: '2026-12-05', order_mode: 'DIRECT', order_item_id: null, order_no: null, order_date: null, source_qty: null,
    },
  ],
  ...over,
});

describe('a challan found', () => {
  it('opens as it was saved, its lines the same ones', () => {
    const opened = foundChallan(found());
    expect(opened).toMatchObject({ party: kongu, date: '2026-12-05' });
    expect(opened.lines.map(({ key, id, quantity, rate, refNo, source }) => [key, id, quantity, rate, refNo, source?.id ?? null])).toEqual([
      [1, 'line-1', '300', '18.50', 'PO/1187', row(1).source_id], [2, 'line-2', '5', '18.50', 'BY PHONE', null],
    ]);
    expect(opened.lines[0]?.source).toEqual({ id: row(1).source_id, party: kongu.id, no: 'ORD/26-27/0014', date: '2026-12-03', quantity: '500' });
    expect(challanEditBody(opened).lines[0]).toMatchObject({ id: 'line-1', order_mode: 'ORDER', order_item_id: row(1).source_id, rate: '18.50' });
  });

  it("shows a job-work bill's own challan too, whose lines have no product, Ref No or order", () => {
    const jobs = found({
      bill: { id: CLIENT, invoice_no: 'INV/26-27/0014' },
      lines: [{
        id: null, stud_item_id: null, item_code: '', description: 'Threading charges', hsn_sac: '998873', billing_unit: 'kg', quantity: '12.5', rate: '8.125', line_total: '101.56', ref_no: null, ref_date: null,
        order_mode: 'DIRECT', order_item_id: null, order_no: null, order_date: null, source_qty: null,
      }],
    });
    const [line] = foundChallan(jobs).lines;
    expect(challanCells(line as GoodsLine, TODAY)).toEqual(['', 'Threading charges', '12.5', '8.125', '', 'KGS', '', '', 'DIRECT', '998873', '', '', '']);
  });

  it('is said', () => {
    expect(challanFoundWords(found())).toBe('Found DC/26-27/0014. Press Edit to change it');
    expect(challanFoundWords(found({ cancelled: true, cancellation_reason: 'Wrong party' }))).toBe('Found DC/26-27/0014. It is cancelled: Wrong party');
    expect(challanFoundWords(found({ bill: { id: CLIENT, invoice_no: 'INV/26-27/0014' } }))).toBe('Found DC/26-27/0014. Its items are changed in bill INV/26-27/0014');
  });

  it('is looked for by its number: a bare one is of this financial year', () => {
    expect(['14', ' 0014 ', 'dc/26-27/14'].map((typed) => challanNumberOf(typed, TODAY))).toEqual(Array(3).fill('DC/26-27/0014'));
    expect(challanNumberOf('14', '2027-04-02')).toBe('DC/27-28/0014');
    for (const typed of ['', 'K001', 'INV/26-27/0014', '0', '12345678']) expect(challanNumberOf(typed, TODAY), typed).toBeNull();
  });

  it("is in Durga's list: DC No, Date, Code, Party Name", () => {
    const one: ChallanRow = { id: CLIENT, dc_no: 'DC/26-27/0014', dc_date: '2026-12-05', party_code: 'K001', customer: 'Kongu Pump Works', invoice_id: null, invoice_no: null, status: 'pending', cancelled: false };
    expect(challanRowCells(one, TODAY)).toEqual(['0014', '05-12-2026', 'K001', 'KONGU PUMP WORKS']);
    expect(challanRowCells({ ...one, dc_no: 'DC/25-26/0007', party_code: null }, TODAY)).toEqual(['25-26/0007', '05-12-2026', '', 'KONGU PUMP WORKS']);
  });
});

describe('the words', () => {
  it('are Durga’s, without "& Stock": StudFlow keeps no stock on a challan', () => {
    expect(DC_SAY).toMatchObject({
      enterNumber: 'Enter DC No', saved: 'Delivery Challan Saved successfully', notSaved: 'Delivery Challan Not Saved', modified: 'Delivery Challan Modified successfully',
      notModified: 'Delivery Challan Not Modified', notDeleted: 'Delivery Challan Not Deleted', editFirst: 'Item Modification only in Edit Mode. Click Edit',
    });
    expect(Object.values(DC_SAY).filter((words) => words.includes('Stock'))).toEqual([]);
    expect(saidChallan(DC_SAY.saved, 'DC/26-27/0014', TODAY)).toBe('Delivery Challan Saved successfully. DC No. 0014');
  });
});
