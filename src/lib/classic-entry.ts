/**
 * Durga's item entry on her Sales Invoice: one entry row above a grid (specs/durga-invoice-plan.md, task 3),
 * her Order Mode, Ref No and Item Code, and her tax box (specs/durga-order-plan.md, task 6). The entry
 * row is a line of the form itself, the one being typed, so it is in the draft like every other line,
 * and bill-form.ts stays the only place where a product fills a line. Pure.
 */
import { BillingMathError, gstOfHalf, linePaise, splitGst, sumPaise } from './billing-math';
import * as f from './bill-form';
import { dmy, unitWord } from './durga-text';
import { SAY, lastDateProblem, shortBillNo } from './entry-mode';
import { ENTRY_SAY, isDate, isNumber, refOf } from './goods-entry';
import { addDays, taxStateCode } from './india';
import { decimalToPaise, formatPaise, parseRupees, rateText, trimZeros } from './money';
import { tooMany } from './pending';
import { plainPercent, typedProductNo } from './products';
import type { FoundBill } from './schemas/home';
import type { PendingRow } from './schemas/orders';

export const BILL_SAY = {
  ...ENTRY_SAY,
  refNo: 'Enter Reference Details',
  unknownRef: 'Ref No not found in Pending Order list',
  orderItem: 'Check Item Code for this Order',
  noOrder: 'No Order for this Entry',
  noPending: 'No Pending Details For this Party',
  tooMany: 'Quantity is Higher than Pending Quantity',
  tax: 'Check Tax Details Before Update this Entry',
  // StudFlow's own.
  futureDate: 'The Invoice Date cannot be after today',
  oldDate: 'A bill is dated today or up to 31 days back',
  noLength: 'This item has no length',
  party: 'Choose the party',
  finishParty: 'Finish the new customer first: Save and use in this bill',
  otherParty: 'The items of the other party’s challan or order are taken off',
  pendingNeedsInternet: 'DC and ORDER need the internet',
} as const;

// ---- The entry row ----------------------------------------------------------

/** The line the entry row types into: the one asked for (double-click), else the blank line the form always keeps last. */
export function entryKey(form: f.BillForm, asked: number | null): number {
  if (asked !== null && form.lines.some((line) => line.key === asked)) return asked;
  return form.lines.at(-1)?.key ?? 1;
}

/** Durga's two modes but DIRECT choose from what is pending: what was chosen in one mode is nothing in the other. */
export const typeMode = (line: f.FormLine, mode: f.OrderMode, type: f.BillType): f.FormLine =>
  mode === line.mode ? line : { ...f.blankLine(line.key, type), mode, refNo: line.refNo, refDate: line.refDate, refFrom: 'hand' };

/** A pending line's Ref No typed over is another's: that line goes. */
export function typeRefNo(line: f.FormLine, refNo: string, bill: Pick<f.BillForm, 'type' | 'today'>): f.FormLine {
  const left = line.source && refOf(refNo) !== refOf(line.refNo) ? f.typeText(line, '', bill.type) : line;
  return { ...left, refNo, refDate: left.refDate || bill.today, refFrom: 'hand' };
}

export const typeRefDate = (line: f.FormLine, refDate: string): f.FormLine => ({ ...line, refDate, refFrom: 'hand' });

const productOf = (line: f.FormLine): string | null => line.stud?.id ?? line.savedStudId ?? null;

/** A code typed over a product, or over a pending line, takes it off the line. */
export const typeCode = (line: f.FormLine, code: string, type: f.BillType): f.FormLine =>
  ({ ...(line.source || productOf(line) !== null ? f.typeText(line, '', type) : line), code });

/** A pending line of the party's challan or order in the entry row: all that is left of it. Labour keeps its own SAC and GST %. */
export function takePending(line: f.FormLine, row: PendingRow, party: string, type: f.BillType): f.FormLine {
  const fills = type === 'supply' || row.hsn_sac.startsWith('99');
  const typedGst = line.gstFrom === 'hand' || line.gstFrom === 'above';
  return {
    ...f.blankLine(line.key, type),
    ...(fills ? { hsn: row.hsn_sac, gst: trimZeros(row.gst_rate_percent), gstFrom: 'product' } : typedGst ? { gst: line.gst, gstFrom: line.gstFrom } : {}),
    code: row.item_code, text: row.description, unit: row.billing_unit, quantity: row.pending, rate: rateText(row.unit_rate), savedStudId: row.stud_item_id,
    mode: line.mode, refNo: refOf(row.ref_no), refDate: row.ref_date, refFrom: 'hand',
    source: { id: row.source_id, party, no: row.doc_no, date: row.doc_date, quantity: row.quantity, orderNo: row.order_no, orderDate: row.order_date },
  };
}

/** Where a check of the entry row can send the cursor. */
export type EntryBox = 'mode' | 'refNo' | 'refDate' | 'code' | 'quantity' | 'rate';

/**
 * What the entry row still lacks before Update, and where the cursor goes; null when it is complete. Its
 * GST % is typed in the tax box. `pending`: what the party has left in this mode, null while that is not here.
 */
export function entryProblem(line: f.FormLine, lines: readonly f.FormLine[], pending: readonly PendingRow[] | null): { box: EntryBox; say: string } | null {
  const refNo = refOf(line.refNo);
  const { source } = line;
  if (line.mode !== 'DIRECT' && !source) {
    if (pending?.length === 0) return { box: 'mode', say: line.mode === 'DC' ? BILL_SAY.noPending : BILL_SAY.noOrder };
    if (refNo !== '') return pending && !pending.some((row) => refOf(row.ref_no) === refNo) ? { box: 'refNo', say: BILL_SAY.unknownRef } : { box: 'code', say: BILL_SAY.orderItem };
  }
  if (refNo === '') return { box: 'refNo', say: BILL_SAY.refNo };
  if (!isDate(line.refDate)) return { box: 'refDate', say: BILL_SAY.refDate };
  const text = line.text.trim();
  // Words alone may be billed; a code, or a product's ID, that is nobody's may not.
  if (text === '' || (productOf(line) === null && (line.code.trim() !== '' || typedProductNo(text) !== null))) return { box: 'code', say: SAY.checkItem };
  const quantity = line.quantity.trim();
  if (!isNumber(quantity, 8, 6)) return { box: 'quantity', say: BILL_SAY.quantity };
  if (line.unit === 'pcs' && !/^\d+$/.test(quantity)) return { box: 'quantity', say: BILL_SAY.pieces };
  const rate = line.rate.trim();
  if (!isNumber(rate, 11, 2)) return { box: 'rate', say: isNumber(rate, 11, 12) ? BILL_SAY.rateDecimals : BILL_SAY.rate };
  // Two orders may ask for the same item on the same Ref No: there it is the pending line that counts.
  const same = (other: f.FormLine): boolean =>
    source ? other.source?.id === source.id : !other.source && productOf(line) !== null && productOf(other) === productOf(line) && refOf(other.refNo) === refNo;
  if (lines.some((other) => other.key !== line.key && same(other))) return { box: 'code', say: BILL_SAY.twice };
  const left = source && pending?.find((row) => row.source_id === source.id);
  return left && tooMany(quantity, left) ? { box: 'quantity', say: BILL_SAY.tooMany } : null;
}

/** The first line of a draft from before 017, or of a note, that has no Ref No yet. */
export const lineWithoutRef = (form: f.BillForm): number | null => form.lines.find((line) => !f.isBlank(line) && refOf(line.refNo) === '')?.key ?? null;

/** The pending lines the bill has already, but for the line in the entry row. */
export const heldSources = (form: f.BillForm, entry: number): (string | undefined)[] => form.lines.map((line) => (line.key === entry ? undefined : line.source?.id));

// ---- Save and Update ----------------------------------------------------------

/** Where a check of the whole bill can send the cursor. */
export type SavePlace = { at: 'date' | 'party' | 'newParty' | 'address' | 'tax' | 'discount' } | { at: 'line'; key: number; box: EntryBox };

/**
 * What the bill still lacks, in words, and where the cursor goes; null when it can be saved. A bill already
 * made keeps its date; `lastIssued` is the last bill's (null: not known here, the database has the last word).
 */
export function saveProblem(form: f.BillForm, { isNew, lastIssued }: { isNew: boolean; lastIssued: string | null }): { place: SavePlace; say: string } | null {
  const dated = isNew ? dateProblem(form, lastIssued) : null;
  if (dated) return { place: { at: 'date' }, say: dated };
  if (form.newCustomer) return { place: { at: 'newParty' }, say: BILL_SAY.finishParty };
  if (!form.customer) return { place: { at: 'party' }, say: BILL_SAY.party };
  if (form.lines.every(f.isBlank)) return { place: { at: 'line', key: entryKey(form, null), box: 'code' }, say: SAY.checkItem };
  const bare = lineWithoutRef(form);
  if (bare !== null) return { place: { at: 'line', key: bare, box: 'refNo' }, say: BILL_SAY.refNo };
  const preview = f.previewBill(form);
  if (!('problem' in preview)) return null;
  const say = preview.problem;
  const missing = f.firstUnfinished(form);
  if (missing.place === 'line') return missing.box === 'gst' ? { place: { at: 'tax' }, say: BILL_SAY.tax } : { place: { at: 'line', key: missing.key, box: missing.box === 'text' ? 'code' : missing.box }, say };
  return { place: { at: missing.place === 'address' ? 'address' : 'discount' }, say };
}

function dateProblem({ invoiceDate, today }: f.BillForm, lastIssued: string | null): string | null {
  if (invoiceDate > today) return BILL_SAY.futureDate;
  return invoiceDate < addDays(today, -31) ? BILL_SAY.oldDate : lastDateProblem(invoiceDate, lastIssued);
}

/** "Sales Invoice Saved successfully. Invoice No. 0014" */
export const saidBill = (invoiceNo: string, today: string): string => `${SAY.saved}. Invoice No. ${shortBillNo(invoiceNo, today)}`;

/** The three copies of Rule 48, on A4 (A5 is one click on the print page); the challan too, when the bill has one of its own. */
export const printAddress = (id: string, dcNo: string | null): string => `/invoices/${id}/print?paper=a4&copies=all${dcNo === null ? '&docs=invoice' : ''}`;

// ---- The grid ---------------------------------------------------------------

/** The grid: every typed line but the one in the entry row. */
export function gridLines(form: f.BillForm, entry: number): f.FormLine[] {
  return form.lines.filter((line) => line.key !== entry && !f.isBlank(line));
}

/** The Delete key on a grid row: that line goes, and the form keeps its blank line last. */
export function removeLine(form: f.BillForm, key: number): f.BillForm {
  return { ...form, lines: f.withTrailingBlank(form.lines.filter((line) => line.key !== key), form.type) };
}

/** What a line comes to, in paise; null while it cannot be worked out. */
export function lineValue(line: f.FormLine): number | null {
  const rate = parseRupees(line.rate);
  if (rate === null) return null;
  try {
    return linePaise({ billing_unit: line.unit, quantity: line.quantity.trim(), unit_rate_paise: rate });
  } catch (error) {
    if (error instanceof BillingMathError) return null;
    throw error;
  }
}

/** Durga's Grand Total: the lines, before any discount, freight or tax. Null while there is none. */
export function grossOf(form: f.BillForm): number | null {
  const values = form.lines.map(lineValue).filter((value) => value !== null);
  return values.length === 0 ? null : sumPaise(values);
}

/** Item Code | Description | Qty | Rate | Value | Unit | Ref No | Ref Date | Or Mode | HSN No | DC No | DC Date | DC Qty | Order No | Order Date. */
export function gridCells(line: f.FormLine, value: string, today: string): string[] {
  const { source } = line;
  const refNo = refOf(line.refNo);
  const order = (no: string | null | undefined, date: string | null | undefined): string[] => [no ? shortBillNo(no, today) : '', date ? dmy(date) : ''];
  const from =
    line.mode === 'DC' && source ? [...order(source.no, source.date), source.quantity, ...order(source.orderNo, source.orderDate)] : ['', '', '', ...order(source?.no, source?.date)];
  return [
    line.code, line.text, trimZeros(line.quantity.trim()), line.rate.trim() ? rateText(line.rate.trim()) : '', value, unitWord(line.unit), refNo, refNo && line.refDate ? dmy(line.refDate) : '', line.mode, line.hsn, ...from,
  ];
}

// ---- The tax box ------------------------------------------------------------

export interface TaxBoxes {
  /** Durga's TN Sales; Other State Sales when false. It follows the party. */
  home: boolean;
  cgst: string;
  sgst: string;
  igst: string;
  /** The GST % of the items when they are not one: the boxes are empty then. */
  mixed: string[];
}

/** The tax % boxes: what the lines have, when that is one GST %. Before the first line, what was typed there for it. */
export function taxBoxes(form: f.BillForm): TaxBoxes {
  const state = form.customer ? taxStateCode(form.customer) : HOME;
  const typed = form.lines.filter((line) => !f.isBlank(line));
  const rates = [...new Set((typed.length > 0 ? typed : form.lines).map((line) => trimZeros(line.gst.trim())))];
  const given = rates.filter((rate) => rate !== '');
  const none: TaxBoxes = { home: state === HOME, cgst: '', sgst: '', igst: '', mixed: given.length > 1 ? given : [] };
  const only = rates.length === 1 ? given[0] : undefined;
  if (only === undefined) return none;
  try {
    const { cgst, sgst, igst } = splitGst(only, state);
    return state === HOME ? { ...none, cgst, sgst } : { ...none, igst };
  } catch (error) {
    if (error instanceof BillingMathError) return none;
    throw error;
  }
}
const HOME = '33'; // Tamil Nadu

/** Durga's tax % is the bill's: every line has it, typed by hand, and the next line takes it. CGST and SGST are one. */
export function typeTax(form: f.BillForm, box: 'cgst' | 'sgst' | 'igst', typed: string): f.BillForm {
  const percent = plainPercent(typed);
  const gst = box === 'igst' ? percent : (gstOfHalf(percent) ?? percent);
  const some = form.lines.some((line) => !f.isBlank(line));
  const lines = form.lines.map((line) => (f.isBlank(line) && some ? { ...line, gst: '', gstFrom: '' as const } : f.typeGst(line, gst)));
  return { ...form, lines: f.withTrailingBlank(lines, form.type) };
}

/** Something is behind the small button of the tax box (StudFlow's own: packing, received, the vehicle, a note), so it is not hidden. */
export const hasExtras = (form: f.BillForm): boolean =>
  [form.packing, form.paid].some((text) => text.trim() !== '') || form.freightPaidBy === 'buyer_to_pay' || !form.deliveryTaxable || f.hasDispatchDetails(form);

// ---- A bill already made ----------------------------------------------------

/** Durga's list of saved bills: Type | Inv No | Date | Code | Party Name | Grand Total | Net Amount. */
export const billRowCells = (row: Pick<FoundBill, 'bill_type' | 'invoice_no' | 'invoice_date' | 'party_code' | 'customer' | 'subtotal' | 'grand_total'>, today: string): string[] => [
  row.bill_type === 'job_work' ? 'LABOUR' : 'REGULAR', shortBillNo(row.invoice_no, today), dmy(row.invoice_date), row.party_code ?? '', row.customer.toUpperCase(),
  formatPaise(decimalToPaise(row.subtotal)), formatPaise(decimalToPaise(row.grand_total)),
];

/** The bill with exactly this number: the bills search matches part of a number, and 0014 is part of 00140. */
export const exactBill = <T extends { invoice_no: string }>(rows: readonly T[], number: string): T | null =>
  rows.find((row) => row.invoice_no === number) ?? null;

// It lives with the other numbers in entry-mode.ts: payment-screen.ts takes it from there, so the new
// look's Money page does not load the bill form with it.
export { shortBillNo } from './entry-mode';
