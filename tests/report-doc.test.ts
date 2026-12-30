// Durga's eight reports from made-up rows (specs/durga-report-plan.md, task 4): what each lists, in
// which order, what it adds up and what it leaves out. Every figure below is worked out by hand.
import { describe, expect, it } from 'vitest';
import type { ReportDoc, ReportRow } from '@/lib/report-doc';
import { itemMaster, partyMaster } from '@/lib/report-masters';
import { reportSheets } from '@/lib/report-sheets';
import { problems, read, said, times } from './support/sheet-problems';
import { paymentInvoiceWise, paymentPending, paymentRegister } from '@/lib/report-money';
import { byText, pickRange, type ReportHead } from '@/lib/report-rows';
import { dcRegister, salesRegister, salesReport } from '@/lib/report-sales';
import type { StudItem } from '@/lib/schemas/masters';
import type { ReportBill, ReportChallan, ReportLine, ReportParty, ReportPayment, ReportReceipt, ReportSent } from '@/lib/schemas/reports';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const head: ReportHead = {
  company: { name: 'SRI MURUGAN ENGINEERING WORKS', address: '12, Practice Street, Coimbatore 641001' },
  scope: 'From 01/12/2026 To 07/12/2026',
  printed: '07/12/2026',
};

const party = (n: number, code: string, name: string, over: Partial<ReportParty> = {}): ReportParty => ({
  id: id(100 + n), party_code: code, name, address: '1, Practice Road,\nCoimbatore', mobile: '9876500000', phone: null, gstin: null,
  opening_balance: '0.00', is_active: true, ...over,
});
const A = party(1, 'A001', 'ANNAI STEELS', { opening_balance: '10000.00' });
const K = party(2, 'K001', 'KAVIN FORGE', { mobile: null, phone: '04222000000', gstin: '33AAAAA0000A1Z5' });
const M = party(3, 'M001', 'MURUGAN BOLTS', { is_active: false });

const bill = (n: number, to: ReportParty, over: Partial<ReportBill>): ReportBill => ({
  id: id(200 + n), invoice_no: `INV/26-27/${String(n).padStart(4, '0')}`, fiscal_year: '26-27', invoice_seq: n, bill_type: 'supply',
  invoice_date: '2026-12-01', due_date: '2026-12-31', customer_id: to.id, customer_snapshot: { name: to.name },
  subtotal: '0.00', discount_amount: '0.00', packing_charge: '0.00', delivery_charge: '0.00', cgst: '0.00', sgst: '0.00', igst: '0.00', round_off: '0.00',
  grand_total: '0.00', amount_paid: '0.00', payment_status: 'unpaid', cancelled_at: null, ...over,
});
const b1 = bill(1, A, { subtotal: '1000.00', packing_charge: '50.00', cgst: '94.50', sgst: '94.50', grand_total: '1239.00', amount_paid: '239.00', payment_status: 'partial' });
const b2 = bill(2, K, { invoice_date: '2026-12-03', due_date: '2027-01-02', subtotal: '2000.00', delivery_charge: '100.00', cgst: '189.00', sgst: '189.00', grand_total: '2478.00' });
const b3 = bill(3, A, { invoice_date: '2026-12-04', subtotal: '500.00', cgst: '45.00', sgst: '45.00', grand_total: '590.00', cancelled_at: '2026-12-04T10:00:00Z' });
const b4 = bill(4, K, { bill_type: 'job_work', invoice_date: '2026-12-05', subtotal: '300.00', cgst: '27.00', sgst: '27.00', grand_total: '354.00', amount_paid: '354.00', payment_status: 'paid' });
// 1000.00 of goods and an untaxed 'Delivery, recovered at cost' line of 100.00.
const b5 = bill(5, A, { invoice_date: '2026-12-06', subtotal: '1100.00', cgst: '90.00', sgst: '90.00', grand_total: '1280.00', amount_paid: '100.00', payment_status: 'partial' });
const bills = [b5, b3, b1, b4, b2];

const product = (n: number, over: Partial<StudItem>): StudItem => ({
  id: id(400 + n), product_no: n, name: null, sku_code: `P000${n}`, search_text: '', diameter_mm: '10.000', length_mm: '50.00', thread_type: 'Metric',
  material_grade: 'EN8', hsn_sac: '7318', gst_rate_percent: '18.00', unit_weight_kg: '0.030826', unit_weight_is_manual: false,
  default_rate_per_piece: '10.000000', default_rate_per_kg: null, is_active: true, ...over,
});
const P1 = product(1, { sku_code: 'M10-50' });
const P2 = product(2, { name: 'M12 Stud 80', diameter_mm: '12.000', length_mm: '80.00', unit_weight_kg: '0.071023', default_rate_per_piece: null, default_rate_per_kg: '76.000000' });
const P3 = product(3, {
  name: 'Threading charges', diameter_mm: null, length_mm: null, thread_type: null, material_grade: null, hsn_sac: '998898', unit_weight_kg: null,
  default_rate_per_piece: '6.000000', is_active: false,
});

const line = (n: number, of: ReportBill, over: Partial<ReportLine>): ReportLine => ({
  id: id(300 + n), invoice_id: of.id, line_no: 1, stud_item_id: P1.id, description: 'M10 STUD 50MM', qty_pieces: 100, total_weight_kg: '12.500',
  billing_unit: 'pcs', unit_rate: '10.000000', line_total: '1000.00', discount_amount: '0.00', ...over,
});
const lines = [
  line(1, b1, {}),
  line(2, b2, { stud_item_id: P2.id, description: 'M12 STUD 80MM', qty_pieces: 200, total_weight_kg: '25.250', billing_unit: 'kg', unit_rate: '76.000000', line_total: '1919.00' }),
  line(3, b2, { line_no: 2, qty_pieces: 8, total_weight_kg: '1.000', unit_rate: '10.125000', line_total: '81.00' }),
  line(4, b3, { stud_item_id: P2.id, description: 'M12 STUD 80MM', qty_pieces: 40, total_weight_kg: '5.000', line_total: '500.00' }),
  line(5, b4, { description: 'Threading M10 STUD 50MM', qty_pieces: 50, total_weight_kg: '6.250', unit_rate: '6.000000', line_total: '300.00' }),
  line(6, b5, {}),
  line(7, b5, { line_no: 2, stud_item_id: null, description: 'Delivery, recovered at cost', qty_pieces: null, total_weight_kg: null, unit_rate: '100.000000', line_total: '100.00' }),
];

const challan = (n: number, of: ReportBill, over: Partial<ReportChallan>): ReportChallan => ({
  id: id(500 + n), invoice_id: of.id, dc_no: `DC/26-27/${String(n).padStart(4, '0')}`, fiscal_year: '26-27', dc_seq: n, dc_date: of.invoice_date,
  transport_mode: 'own_vehicle', vehicle_no: 'TN38AB1234', customer_id: null, customer_snapshot: null, cancelled_at: null, ...over,
});
/** A challan made on its own, before its bill (017), and a line of its goods. */
const own = (n: number, to: ReportParty, over: Partial<ReportChallan> = {}): ReportChallan =>
  challan(n, b1, { invoice_id: null, customer_id: to.id, customer_snapshot: { name: to.name }, dc_date: '2026-12-05', ...over });
const sent = (n: number, on: ReportChallan, over: Partial<ReportSent> = {}): ReportSent => ({ id: id(800 + n), delivery_id: on.id, billing_unit: 'pcs', quantity: '300.000000', ...over });
const challans = [challan(3, b5, { transport_mode: 'transporter', vehicle_no: 'TN37C5678' }), challan(1, b1, {}), challan(2, b3, { transport_mode: 'courier', vehicle_no: null })];

const receipt = (n: number, from: ReportParty, over: Partial<ReportReceipt>): ReportReceipt => ({
  id: id(600 + n), receipt_no: `REC/26-27/${String(n).padStart(4, '0')}`, fiscal_year: '26-27', receipt_seq: n, customer_id: from.id,
  received_on: '2026-12-02', amount: '0.00', mode: 'cash', reference: null, voided_at: null, ...over,
});
const r1 = receipt(1, A, { amount: '1100.00' });
const r2 = receipt(2, A, { received_on: '2026-12-05', amount: '500.00', mode: 'upi', reference: 'UPI123' });
const r3 = receipt(3, K, { received_on: '2026-12-06', amount: '354.00', mode: 'cheque', reference: 'CHQ 4411' });
const r4 = receipt(4, K, { received_on: '2026-12-06', amount: '700.00', voided_at: '2026-12-06T12:00:00Z' });
const receipts = [r3, r1, r4, r2];

const paid = (n: number, of: ReportReceipt, on: ReportBill | null, amount: string, over: Partial<ReportPayment> = {}): ReportPayment => ({
  id: id(700 + n), receipt_id: of.id, invoice_id: on?.id ?? null, amount, received_on: of.received_on, from_advance: false, voided_at: null, ...over,
});
// r1: 1,000.00 on A's opening balance and 100.00 on b1. r2: 139.00 on b1, and later 100.00 of what was
// left on b5; 261.00 is still A's advance. r3 pays the job-work bill b4. r4 was deleted with its use.
const payments = [
  paid(1, r1, null, '1000.00'),
  paid(6, r1, b1, '100.00'),
  paid(2, r2, b1, '139.00'),
  paid(5, r2, b5, '100.00', { received_on: '2026-12-07', from_advance: true }),
  paid(3, r3, b4, '354.00'),
  paid(4, r4, b2, '700.00', { voided_at: '2026-12-06T12:00:00Z' }),
];

const heads = (doc: ReportDoc): string[] => doc.columns.map((column) => column.head);
const plain = (doc: ReportDoc): ReportRow[] => doc.rows.filter((row) => row.tone === undefined);
const toned = (doc: ReportDoc): string[][] => doc.rows.map((row) => [row.tone ?? '', ...row.cells]);
const last = (doc: ReportDoc): ReportRow => doc.rows.at(-1) ?? { cells: [] };

describe('the Sales Register', () => {
  it('lists every bill by number, the cancelled one marked and not counted', () => {
    const doc = salesRegister({ head, bills, parties: [A, K], by: 'number' });
    expect(doc.title).toBe('SALES REGISTER REPORT (BILL STATEMENT)');
    expect([doc.company, doc.scope, doc.printed]).toEqual([head.company, head.scope, head.printed]);
    expect(heads(doc)).toEqual(['S.No', 'Invoice No', 'Date', 'Code', 'Party Name', 'Taxable', 'CGST', 'SGST', 'IGST', 'R.Off', 'Net Amount']);
    expect(plain(doc).map((row) => row.cells.slice(0, 5))).toEqual([
      ['1', 'INV/26-27/0001', '01/12/2026', 'A001', 'ANNAI STEELS'],
      ['2', 'INV/26-27/0002', '03/12/2026', 'K001', 'KAVIN FORGE'],
      ['3', 'INV/26-27/0003', '04/12/2026', 'A001', 'ANNAI STEELS'],
      ['4', 'INV/26-27/0004', '05/12/2026', 'K001', 'KAVIN FORGE'],
      ['5', 'INV/26-27/0005', '06/12/2026', 'A001', 'ANNAI STEELS'],
    ]);
    // Taxable is the value before tax: subtotal + packing + delivery.
    expect(plain(doc)[0]?.cells.slice(5)).toEqual(['1,050.00', '94.50', '94.50', '0.00', '0.00', '1,239.00']);
    expect(plain(doc)[1]?.cells.slice(5)).toEqual(['2,100.00', '189.00', '189.00', '0.00', '0.00', '2,478.00']);
    expect(plain(doc)[2]?.mark).toBe('CANCELLED');
    expect(plain(doc)[2]?.cells.slice(5)).toEqual(['', '', '', '', '', '']);
    expect(last(doc).tone).toBe('grand');
    expect(last(doc).cells.slice(4)).toEqual(['Grand Total', '4,550.00', '400.50', '400.50', '0.00', '0.00', '5,351.00']);
    expect(doc.notes).toEqual(['Bills: 4. Cancelled, not counted: 1']);
  });

  it('what is taxable is less the discount', () => {
    const doc = salesRegister({ head, bills: [{ ...b1, discount_amount: '100.00', cgst: '85.50', sgst: '85.50', grand_total: '1121.00' }], parties: [A, K], by: 'number' });
    expect(plain(doc)[0]?.cells.slice(5)).toEqual(['950.00', '85.50', '85.50', '0.00', '0.00', '1,121.00']);
    expect(last(doc).cells.slice(5, 7)).toEqual(['950.00', '85.50']);
  });

  it('by date puts a bill dated back before a later number', () => {
    const doc = salesRegister({ head, bills: [b1, { ...b2, invoice_date: '2026-11-30' }], parties: [A, K], by: 'date' });
    expect(plain(doc).map((row) => row.cells[1])).toEqual(['INV/26-27/0002', 'INV/26-27/0001']);
    expect(doc.notes).toEqual(['Bills: 2']);
  });

  it('by party: a group a party in the order asked, its bills by date, its Total', () => {
    const doc = salesRegister({ head, bills, parties: [K, A], by: 'party' });
    expect(toned(doc).map((row) => row.slice(0, 3))).toEqual([
      ['group', 'KAVIN FORGE (K001)'], ['', '1', 'INV/26-27/0002'], ['', '2', 'INV/26-27/0004'], ['total', '', ''],
      ['group', 'ANNAI STEELS (A001)'], ['', '3', 'INV/26-27/0001'], ['', '4', 'INV/26-27/0003'], ['', '5', 'INV/26-27/0005'], ['total', '', ''],
      ['grand', '', ''],
    ]);
    expect(doc.rows.filter((row) => row.tone === 'total').map((row) => row.cells.slice(4))).toEqual([
      ['Total', '2,400.00', '216.00', '216.00', '0.00', '0.00', '2,832.00'],
      ['Total', '2,150.00', '184.50', '184.50', '0.00', '0.00', '2,519.00'],
    ]);
    expect(last(doc).cells.at(-1)).toBe('5,351.00');
  });
});

describe('the Sales Report', () => {
  it('lists the goods of live bills by item: pieces, kg to three decimals, the rate with its unit', () => {
    const doc = salesReport({ head, bills, lines, parties: [A, K], products: [P1, P2], by: 'item' });
    expect(doc.title).toBe('SALES REPORT');
    expect(heads(doc)).toEqual(['S.No', 'Invoice No', 'Date', 'Party Name', 'Item', 'Pieces', 'Kg', 'Rate', 'Amount']);
    expect(toned(doc)).toEqual([
      ['group', 'STUD M10-50 · M10 × 50 MM · EN8 · METRIC (M10-50)'],
      ['', '1', 'INV/26-27/0001', '01/12/2026', 'ANNAI STEELS', 'M10 STUD 50MM', '100', '12.500', '10.00 /pc', '1,000.00'],
      ['', '2', 'INV/26-27/0002', '03/12/2026', 'KAVIN FORGE', 'M10 STUD 50MM', '8', '1.000', '10.125 /pc', '81.00'],
      ['', '3', 'INV/26-27/0004', '05/12/2026', 'KAVIN FORGE', 'Threading M10 STUD 50MM', '50', '6.250', '6.00 /pc', '300.00'],
      ['', '4', 'INV/26-27/0005', '06/12/2026', 'ANNAI STEELS', 'M10 STUD 50MM', '100', '12.500', '10.00 /pc', '1,000.00'],
      ['total', '', '', '', '', 'Total', '258', '32.250', '', '2,381.00'],
      ['group', 'M12 STUD 80 (P0002)'],
      ['', '5', 'INV/26-27/0002', '03/12/2026', 'KAVIN FORGE', 'M12 STUD 80MM', '200', '25.250', '76.00 /kg', '1,919.00'],
      ['total', '', '', '', '', 'Total', '200', '25.250', '', '1,919.00'],
      ['grand', '', '', '', '', 'Grand Total', '458', '57.500', '', '4,300.00'],
    ]);
    expect(doc.notes).toEqual(['Lines: 5. Charge lines and cancelled bills are left out.']);
  });

  it('a line costs what its rate says; the discounts of its bill are said below', () => {
    const doc = salesReport({ head, bills: [b1, b2], lines: lines.map((one) => ({ ...one, discount_amount: '10.50' })), parties: [A, K], products: [P1, P2], by: 'number' });
    expect(plain(doc)[0]?.cells.at(-1)).toBe('1,000.00');
    expect(doc.notes).toEqual(['Lines: 3. Charge lines and cancelled bills are left out.', 'Discount of these lines, not taken off above: 31.50']);
  });

  it('by number: no groups, and the cancelled bill and the charge line nowhere', () => {
    const doc = salesReport({ head, bills, lines, parties: [A, K], products: [P1, P2], by: 'number' });
    expect(plain(doc).map((row) => [row.cells[1], row.cells[4]])).toEqual([
      ['INV/26-27/0001', 'M10 STUD 50MM'], ['INV/26-27/0002', 'M12 STUD 80MM'], ['INV/26-27/0002', 'M10 STUD 50MM'],
      ['INV/26-27/0004', 'Threading M10 STUD 50MM'], ['INV/26-27/0005', 'M10 STUD 50MM'],
    ]);
    expect(doc.rows.some((row) => row.tone === 'group')).toBe(false);
  });
});

describe('the DC Register', () => {
  it("takes pieces and kg from its bill's goods, and marks the challan of a cancelled bill", () => {
    const doc = dcRegister({ head, challans, bills, lines, goods: [], billed: [], parties: [A, K], by: 'number' });
    expect(doc.title).toBe('DC REGISTER REPORT');
    expect(heads(doc)).toEqual(['S.No', 'DC No', 'Date', 'Code', 'Party Name', 'Invoice No', 'Vehicle', 'Transport', 'Pieces', 'Kg']);
    expect(plain(doc).map((row) => row.cells)).toEqual([
      ['1', 'DC/26-27/0001', '01/12/2026', 'A001', 'ANNAI STEELS', 'INV/26-27/0001', 'TN38AB1234', 'Own vehicle', '100', '12.500'],
      ['2', 'DC/26-27/0002', '04/12/2026', 'A001', 'ANNAI STEELS', 'INV/26-27/0003', '', 'Courier', '', ''],
      ['3', 'DC/26-27/0003', '06/12/2026', 'A001', 'ANNAI STEELS', 'INV/26-27/0005', 'TN37C5678', 'Transporter', '100', '12.500'],
    ]);
    expect(plain(doc)[1]?.mark).toBe('CANCELLED');
    expect(last(doc).cells.slice(4)).toEqual(['Grand Total', '', '', '', '200', '25.000']);
    expect(doc.notes).toEqual(['Challans: 2. Cancelled, not counted: 1']);
  });

  it('a challan made before its bill: its own party and goods, and the live bills that have them', () => {
    const made = [own(6, A), own(4, K), own(5, A, { cancelled_at: '2026-12-06T10:00:00Z', vehicle_no: null })] as const;
    const [unbilled, twice, gone] = made;
    const goods = [sent(1, twice), sent(2, twice, { billing_unit: 'kg', quantity: '25.500000' }), sent(3, gone), sent(4, unbilled, { quantity: '1200.000000' })];
    const billed = [[b4, 1], [b2, 0], [b3, 1], [b2, 1]].map(([of, at], n) => ({ id: id(900 + n), invoice_id: (of as ReportBill).id, delivery_item_id: goods[at as number]!.id }));
    const doc = dcRegister({ head, challans: made, bills, lines, goods, billed, parties: [A, K], by: 'number' });
    expect(plain(doc).map((row) => [...row.cells, row.mark ?? ''])).toEqual([
      ['1', 'DC/26-27/0004', '05/12/2026', 'K001', 'KAVIN FORGE', 'INV/26-27/0002, INV/26-27/0004', 'TN38AB1234', 'Own vehicle', '300', '25.500', ''], // b3 is cancelled
      ['2', 'DC/26-27/0005', '05/12/2026', 'A001', 'ANNAI STEELS', '', '', 'Own vehicle', '', '', 'CANCELLED'],
      ['3', 'DC/26-27/0006', '05/12/2026', 'A001', 'ANNAI STEELS', '', 'TN38AB1234', 'Own vehicle', '1,200', '', ''],
    ]);
    expect(last(doc).cells.slice(8)).toEqual(['1,500', '25.500']);
    const grouped = dcRegister({ head, challans: [...made, challan(1, b1, {})], bills, lines, goods, billed, parties: [A, K], by: 'party' });
    expect(toned(grouped).map((row) => row.slice(0, 3))).toEqual([
      ['group', 'ANNAI STEELS (A001)'], ['', '1', 'DC/26-27/0001'], ['', '2', 'DC/26-27/0005'], ['', '3', 'DC/26-27/0006'], ['total', '', ''],
      ['group', 'KAVIN FORGE (K001)'], ['', '4', 'DC/26-27/0004'], ['total', '', ''], ['grand', '', ''],
    ]);
  });
});

describe('the Payment Register', () => {
  it('lists payments: what each put on bills, what is left, the deleted one not counted', () => {
    const doc = paymentRegister({ head, for: 'number', receipts, payments, bills, parties: [A, K] });
    expect(doc.title).toBe('PAYMENT REGISTER');
    expect(heads(doc)).toEqual(['S.No', 'Receipt No', 'Date', 'Code', 'Party Name', 'Mode', 'Ref No', 'Adjusted', 'Advance', 'Amount']);
    expect(plain(doc).map((row) => row.cells)).toEqual([
      ['1', 'REC/26-27/0001', '02/12/2026', 'A001', 'ANNAI STEELS', 'Cash', '', '1,100.00', '0.00', '1,100.00'],
      ['2', 'REC/26-27/0002', '05/12/2026', 'A001', 'ANNAI STEELS', 'UPI', 'UPI123', '239.00', '261.00', '500.00'],
      ['3', 'REC/26-27/0003', '06/12/2026', 'K001', 'KAVIN FORGE', 'Cheque', 'CHQ 4411', '354.00', '0.00', '354.00'],
      ['4', 'REC/26-27/0004', '06/12/2026', 'K001', 'KAVIN FORGE', 'Cash', '', '', '', ''],
    ]);
    expect(plain(doc)[3]?.mark).toBe('DELETED');
    expect(last(doc).cells.slice(4)).toEqual(['Grand Total', '', '', '1,693.00', '261.00', '1,954.00']);
    expect(doc.notes).toEqual(['Payments: 3. Deleted, not counted: 1']);
  });

  it('by party: a group a party with its Total', () => {
    const doc = paymentRegister({ head, for: 'party', receipts, payments, bills, parties: [K, A] });
    expect(doc.rows.filter((row) => row.tone === 'group').map((row) => row.cells[0])).toEqual(['KAVIN FORGE (K001)', 'ANNAI STEELS (A001)']);
    expect(doc.rows.filter((row) => row.tone === 'total').map((row) => row.cells.slice(-3))).toEqual([
      ['354.00', '0.00', '354.00'],
      ['1,339.00', '261.00', '1,600.00'],
    ]);
  });

  it('PAY REF: only payments with a reference, in the order of the references', () => {
    const doc = paymentRegister({ head, for: 'reference', receipts, payments, bills, parties: [A, K] });
    expect(plain(doc).map((row) => row.cells[6])).toEqual(['CHQ 4411', 'UPI123']);
  });

  it('SALES and LABOUR: each use of a payment on a bill of that kind, "Advance" when it came from an advance', () => {
    const sales = paymentRegister({ head, for: 'sales', receipts, payments, bills, parties: [A, K] });
    expect(heads(sales)).toEqual(['S.No', 'Receipt No', 'Date', 'Code', 'Party Name', 'Bill No', 'Bill Date', 'Mode', 'Amount']);
    expect(plain(sales).map((row) => row.cells)).toEqual([
      ['1', 'REC/26-27/0001', '02/12/2026', 'A001', 'ANNAI STEELS', 'INV/26-27/0001', '01/12/2026', 'Cash', '100.00'],
      ['2', 'REC/26-27/0002', '05/12/2026', 'A001', 'ANNAI STEELS', 'INV/26-27/0001', '01/12/2026', 'UPI', '139.00'],
      ['3', 'REC/26-27/0002', '07/12/2026', 'A001', 'ANNAI STEELS', 'INV/26-27/0005', '06/12/2026', 'Advance', '100.00'],
    ]);
    expect(last(sales).cells.slice(4)).toEqual(['Grand Total', '', '', '', '339.00']);
    const labour = paymentRegister({ head, for: 'labour', receipts, payments, bills, parties: [A, K] });
    expect(plain(labour).map((row) => row.cells)).toEqual([
      ['1', 'REC/26-27/0003', '06/12/2026', 'K001', 'KAVIN FORGE', 'INV/26-27/0004', '05/12/2026', 'Cheque', '354.00'],
    ]);
  });

  it('ADVANCE: payments with money left', () => {
    const doc = paymentRegister({ head, for: 'advance', receipts, payments, bills, parties: [A, K] });
    expect(heads(doc)).toEqual(['S.No', 'Receipt No', 'Date', 'Code', 'Party Name', 'Mode', 'Amount', 'Adjusted', 'Advance']);
    expect(plain(doc).map((row) => row.cells)).toEqual([['1', 'REC/26-27/0002', '05/12/2026', 'A001', 'ANNAI STEELS', 'UPI', '500.00', '239.00', '261.00']]);
    expect(last(doc).cells.slice(-3)).toEqual(['500.00', '239.00', '261.00']);
  });
});

describe('Payment Pending', () => {
  it('SALES: the opening balance first, then bills oldest first, Days to the Date, the advance', () => {
    const doc = paymentPending({ head, mode: 'sales', on: '2026-12-07', parties: [A, K, M], bills, receipts, payments });
    expect(doc.title).toBe('PAYMENT PENDING REPORT');
    expect(heads(doc)).toEqual(['S.No', 'Invoice No', 'Date', 'Due Date', 'Days', 'Bill Amount', 'Received', 'Balance']);
    expect(toned(doc)).toEqual([
      ['group', 'ANNAI STEELS (A001)'],
      ['', '', 'Opening Balance', '', '', '', '10,000.00', '1,000.00', '9,000.00'],
      ['', '1', 'INV/26-27/0001', '01/12/2026', '31/12/2026', '6', '1,239.00', '239.00', '1,000.00'],
      ['', '2', 'INV/26-27/0005', '06/12/2026', '31/12/2026', '1', '1,280.00', '100.00', '1,180.00'],
      ['total', '', 'Total', '', '', '', '12,519.00', '1,339.00', '11,180.00'],
      ['note', 'Advance with us, not on any bill: 261.00'],
      ['group', 'KAVIN FORGE (K001)'],
      ['', '3', 'INV/26-27/0002', '03/12/2026', '02/01/2027', '4', '2,478.00', '0.00', '2,478.00'],
      ['total', '', 'Total', '', '', '', '2,478.00', '0.00', '2,478.00'],
      ['grand', '', 'Grand Total', '', '', '', '14,997.00', '1,339.00', '13,658.00'],
    ]);
    expect(doc.notes).toEqual(['Advances not on any bill: 261.00']);
  });

  it('leaves out bills dated after the Date', () => {
    const doc = paymentPending({ head, mode: 'sales', on: '2026-12-05', parties: [A], bills, receipts, payments });
    expect(plain(doc).map((row) => [row.cells[1], row.cells[4]])).toEqual([['Opening Balance', ''], ['INV/26-27/0001', '4']]);
  });

  it('LABOUR: job-work bills only and no opening balance; when nobody owes, nothing to show', () => {
    expect(paymentPending({ head, mode: 'labour', on: '2026-12-07', parties: [A, K, M], bills, receipts, payments })).toMatchObject({ rows: [], notes: [] });
    const owing = paymentPending({ head, mode: 'labour', on: '2026-12-07', parties: [A, K, M], bills: [{ ...b4, amount_paid: '54.00', payment_status: 'partial' }], receipts, payments });
    expect(plain(owing).map((row) => [row.cells[1], row.cells.at(-1)])).toEqual([['INV/26-27/0004', '300.00']]);
  });
});

describe('Payment Register, Invoice Wise', () => {
  it('a bill with its payments one a row and its balance on the last; a bill with none on one row', () => {
    const doc = paymentInvoiceWise({ head, kind: 'sales', parties: [A, K], bills, receipts, payments });
    expect(doc.title).toBe('PAYMENT REGISTER INVOICE WISE REPORT');
    expect(heads(doc)).toEqual(['S.No', 'Invoice No', 'Date', 'Bill Amount', 'Receipt No', 'Rec. Date', 'Mode', 'Ref No', 'Received', 'Balance']);
    expect(toned(doc)).toEqual([
      ['group', 'ANNAI STEELS (A001)'],
      ['', '1', 'INV/26-27/0001', '01/12/2026', '1,239.00', 'REC/26-27/0001', '02/12/2026', 'Cash', '', '100.00', ''],
      ['', '', '', '', '', 'REC/26-27/0002', '05/12/2026', 'UPI', 'UPI123', '139.00', '1,000.00'],
      ['', '2', 'INV/26-27/0005', '06/12/2026', '1,280.00', 'REC/26-27/0002', '07/12/2026', 'Advance', 'UPI123', '100.00', '1,180.00'],
      ['total', '', 'Total', '', '2,519.00', '', '', '', '', '339.00', '2,180.00'],
      ['group', 'KAVIN FORGE (K001)'],
      ['', '3', 'INV/26-27/0002', '03/12/2026', '2,478.00', '', '', '', '', '', '2,478.00'],
      ['total', '', 'Total', '', '2,478.00', '', '', '', '', '0.00', '2,478.00'],
      ['grand', '', 'Grand Total', '', '4,997.00', '', '', '', '', '339.00', '4,658.00'],
    ]);
  });
});

describe('the master reports', () => {
  it('rules the master columns through the last row on each page, clear of long details and counts', () => {
    const address = 'Practice Works, Industrial Estate, Second Cross Road, Sample Nagar, Coimbatore';
    const parties = Array.from({ length: 64 }, (_, i) => ({ ...A, party_code: `T${100 + i}`, address, mobile: K.mobile, phone: K.phone }));
    const partyPages = reportSheets(partyMaster({ head, parties }));
    expect(partyPages.length).toBeGreaterThan(1);
    for (const sheet of partyPages) {
      const verticals = sheet.ops.filter((op) => op.kind === 'line' && op.x1 === op.x2);
      expect(verticals).toHaveLength(7);
      const entries = read(sheet).filter((op) => /^T1\d\d$/.test(op.text));
      expect(entries.length).toBeGreaterThan(0);
      const bottom = Math.max(...entries.map((op) => op.y));
      for (const op of verticals) {
        if (op.kind !== 'line') throw new Error('Expected a column border');
        expect(op.y1).toBeLessThan(read(sheet).find((t) => t.text === 'Party Code')!.y);
        expect(op.y2).toBeGreaterThan(bottom);
        expect(op.y2).toBeLessThan(read(sheet).find((t) => t.text.startsWith('Parties:'))?.y ?? 143);
      }
      expect(problems(sheet)).toEqual([]);
    }
    for (const p of parties) expect(times(partyPages, p.party_code)).toBe(1);
    expect(said(partyPages).replace(/\s/g, '')).toContain(address.replace(/\s/g, ''));
    expect(times([partyPages.at(-1)!], 'Parties: 64')).toBe(1);
  });

  it('gives each item a full row, including a wrapped code, zero stock and optional Location', () => {
    const sku = 'A'.repeat(40);
    for (const byLocation of [false, true]) {
      const pages = reportSheets(itemMaster({ head, byLocation, products: [
        { ...P1, sku_code: sku, opening_stock: '0', stock_unit: 'NOS' }, P2,
      ] }));
      const sheet = pages[0]!;
      const rules = sheet.ops.filter((op) => op.kind === 'line');
      expect(rules.filter((op) => op.x1 === op.x2)).toHaveLength(byLocation ? 5 : 4);
      const stock = read(sheet).find((op) => op.text === '0 NOS')!;
      const next = read(sheet).find((op) => op.text === 'P0002')!;
      expect(rules.some((op) => op.x1 === 0 && op.x2 === 100 && op.y1 > stock.y && op.y1 < next.y)).toBe(true);
      expect(said(pages).replace(/\s/g, '')).toContain(sku);
      expect(problems(sheet)).toEqual([]);
    }
  });

  it('keeps the empty message clear of column rules', () => {
    for (const report of [partyMaster({ head, parties: [] }), itemMaster({ head, products: [] })]) {
      const [page] = reportSheets(report);
      expect(said([page!])).toContain('No Records Found');
      expect(problems(page!)).toEqual([]);
    }
  });

  it('Party Master: every party in the order given, DE-ACTIVE marked, GST and contact details', () => {
    const doc = partyMaster({ head, parties: [A, K, M] });
    expect(doc.title).toBe('PARTY MASTER REPORT');
    expect(heads(doc)).toEqual(['S.No', 'Party Code', 'Party Name', 'GST No', 'Address', 'Phone']);
    expect(plain(doc).map((row) => row.cells)).toEqual([
      ['1', 'A001', 'ANNAI STEELS', '', '1, Practice Road, Coimbatore', '98765 00000'],
      ['2', 'K001', 'KAVIN FORGE', '33AAAAA0000A1Z5', '1, Practice Road, Coimbatore', '04222000000'],
      ['3', 'M001', 'MURUGAN BOLTS (DE-ACTIVE)', '', '1, Practice Road, Coimbatore', '98765 00000'],
    ]);
    expect(doc.rows.every((row) => !row.tone)).toBe(true);
    expect(doc.notes).toEqual(['Parties: 3']);
    const both = partyMaster({ head, parties: [{ ...K, mobile: A.mobile }, { ...A, phone: A.mobile }] });
    expect(both.rows.map((row) => row.cells[5])).toEqual(['04222000000 / 98765 00000', '98765 00000']);
  });

  it('Item Master: every product in the order given, in capitals, DE-ACTIVE marked', () => {
    const doc = itemMaster({ head, products: [{ ...P1, opening_stock: '12.500', stock_unit: 'KGS' }, { ...P2, opening_stock: '0.000', stock_unit: 'NOS' }, P3] });
    expect(doc.title).toBe('ITEM MASTER REPORT');
    expect(heads(doc)).toEqual(['Item Code', 'Description', 'Stock']);
    expect(doc.rows.map((row) => row.cells)).toEqual([
      ['M10-50', 'STUD M10-50 · M10 × 50 MM · EN8 · METRIC', '12.5 KGS'],
      ['P0002', 'M12 STUD 80', '0 NOS'],
      ['P0003', 'THREADING CHARGES (DE-ACTIVE)', '—'],
    ]);
    expect(doc.notes).toEqual(['Items: 3']);
  });
});

describe('every report', () => {
  const all = (): ReportDoc[] => [
    salesRegister({ head, bills, parties: [A, K], by: 'party' }),
    salesReport({ head, bills, lines, parties: [A, K], products: [P1, P2], by: 'party' }),
    dcRegister({ head, challans, bills, lines, goods: [], billed: [], parties: [A, K], by: 'party' }),
    ...(['number', 'sales', 'advance'] as const).map((by) => paymentRegister({ head, for: by, receipts, payments, bills, parties: [A, K] })),
    paymentPending({ head, mode: 'sales', on: '2026-12-07', parties: [A, K, M], bills, receipts, payments }),
    paymentInvoiceWise({ head, kind: 'sales', parties: [A, K], bills, receipts, payments }),
    partyMaster({ head, parties: [A, K, M] }),
    itemMaster({ head, products: [P1, P2, P3] }),
  ];

  it('fills the width of the page, with one cell a column in every row but a group and a note', () => {
    for (const doc of all()) {
      expect(doc.columns.reduce((sum, column) => sum + column.width, 0), doc.title).toBeCloseTo(100, 9);
      for (const row of doc.rows) expect(row.cells.length, `${doc.title}: ${row.cells.join('|')}`).toBe(row.tone === 'group' || row.tone === 'note' ? 1 : doc.columns.length);
    }
  });

  it('has nothing at all when there is nothing, so its page says No Records Found', () => {
    const empty = [
      salesRegister({ head, bills: [], parties: [], by: 'date' }),
      salesReport({ head, bills: [b3], lines, parties: [A], products: [P1, P2], by: 'number' }),
      dcRegister({ head, challans: [], bills, lines, goods: [], billed: [], parties: [A, K], by: 'number' }),
      ...(['date', 'sales', 'advance'] as const).map((by) => paymentRegister({ head, for: by, receipts: [], payments: [], bills, parties: [A, K] })),
      paymentPending({ head, mode: 'sales', on: '2026-12-07', parties: [M], bills, receipts, payments }),
      paymentInvoiceWise({ head, kind: 'labour', parties: [A, K], bills: [b1, b2], receipts, payments }),
      partyMaster({ head, parties: [] }),
      itemMaster({ head, products: [] }),
    ];
    for (const doc of empty) expect({ title: doc.title, rows: doc.rows, notes: doc.notes }).toEqual({ title: doc.title, rows: [], notes: [] });
  });
});

describe('ranges over one order', () => {
  it('byText is blind to capitals and accents, and puts numbers in number order', () => {
    expect(byText('annai steels', 'ANNAI STEELS')).toBe(0);
    expect(byText('Ánnai', 'Annai')).toBe(0);
    expect(byText('K2', 'K10')).toBeLessThan(0);
    expect(byText('ANNAI', 'KAVIN')).toBeLessThan(0);
  });

  it('pickRange takes exactly the entries from From to To by id, two of one name too', () => {
    const list = [{ id: 'a', name: 'KAVIN' }, { id: 'b', name: 'kavin' }, { id: 'c', name: 'MURUGAN' }];
    const idOf = (entry: { id: string }): string => entry.id;
    expect(pickRange(list, 'b', 'c', idOf)?.map(idOf)).toEqual(['b', 'c']);
    expect(pickRange(list, 'a', 'a', idOf)?.map(idOf)).toEqual(['a']);
    expect(pickRange(list, 'c', 'a', idOf)).toBeNull();
    expect(pickRange(list, 'x', 'c', idOf)).toBeNull();
  });
});
