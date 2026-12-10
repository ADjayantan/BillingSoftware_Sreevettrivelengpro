/**
 * Durga's entry modes and words, for the Classic entry screens (specs/durga-invoice-plan.md,
 * task 2; the master prompt's section 4.4). Durga's words, with the spelling corrected (the
 * owner, 1 Dec 2026). Pure.
 */

import { financialYear } from './india';

export type EntryMode = 'start' | 'new' | 'find' | 'edit';

export type EntryButton = 'new' | 'find' | 'edit' | 'update' | 'save' | 'delete' | 'print' | 'cancel' | 'exit';

/** Durga's button column, top to bottom, with each Alt letter. */
export const BUTTONS: readonly { id: EntryButton; label: string; key: string }[] = [
  { id: 'new', label: 'New', key: 'N' },
  { id: 'find', label: 'Find', key: 'F' },
  { id: 'edit', label: 'Edit', key: 'E' },
  { id: 'update', label: 'Update', key: 'U' },
  { id: 'save', label: 'Save', key: 'S' },
  { id: 'delete', label: 'Delete', key: 'D' },
  { id: 'print', label: 'Print', key: 'P' },
  { id: 'cancel', label: 'Cancel', key: 'C' },
  { id: 'exit', label: 'Exit', key: 'X' },
];

const OPEN: Record<EntryMode, readonly EntryButton[]> = {
  start: ['new', 'find', 'cancel', 'exit'],
  new: ['save', 'cancel', 'exit'],
  find: ['edit', 'delete', 'print', 'cancel', 'exit'],
  edit: ['update', 'cancel', 'exit'],
};

/**
 * The buttons a mode opens, in the column's order; the rest are greyed. A cancelled bill can only be
 * printed. `without` is what a screen does not have yet (the Party Master prints in the reports step);
 * `also` is what a screen opens beyond Durga's mode (Payment Entry: New beside a payment shown).
 */
export function openButtons(
  mode: EntryMode,
  {
    cancelled = false,
    without = [],
    also = [],
  }: { cancelled?: boolean; without?: readonly EntryButton[] | undefined; also?: readonly EntryButton[] | undefined } = {},
): ReadonlySet<EntryButton> {
  const open = [...OPEN[mode], ...also].filter((id) => !(cancelled && (id === 'edit' || id === 'delete')) && !without.includes(id));
  return new Set(BUTTONS.map(({ id }) => id).filter((id) => open.includes(id)));
}

/** Durga's Start is an empty new bill: until something is typed, New and Find work (step 2b). */
export const newBillMode = (empty: boolean): 'start' | 'new' => (empty ? 'start' : 'new');

export const SAY = {
  saveAsk: 'Are you Sure To Save',
  saved: 'Sales Invoice Saved successfully',
  notSaved: 'Sales Invoice Not Saved',
  printAsk: 'Do You want to Print This Report',
  // Delete on a bill cancels it: GST keeps every number (specs/durga-look.md).
  deleteAsk: 'Are you Sure To Cancel This Bill. The number stays',
  lastDate: 'Check Last Invoice Date',
  checkItem: 'Check Item Code or Item Description',
  enterQuantity: 'Enter Quantity',
  enterRate: 'Enter Rate',
  // StudFlow's own: a person types the GST % (specs/company-products.md).
  enterGst: 'Enter GST %',
  deleteKey: 'Press Delete Key for Delete Items',
  // Step 2b: a bill already made. Durga says "& Stock": StudFlow keeps no stock on a bill.
  updateAsk: 'Are you Sure To Update',
  modified: 'Sales Invoice Modified successfully',
  notModified: 'Sales Invoice Not Modified',
  // Delete cancels: GST keeps every number, so Durga's "Deleted" would not be true.
  cancelled: 'Sales Invoice Cancelled successfully',
  notCancelled: 'Sales Invoice Not Cancelled',
  whyCancel: 'Why is it cancelled?',
  enterNumber: 'Enter Invoice No',
  editFirst: 'Edit is not Activated. Click Edit Option before Double Click the Item',
  // StudFlow's own: old bills are kept in the cloud, not on this PC.
  needsInternet: 'Find, Edit, Delete and Print need the internet',
  notFound: 'No bill has this number',
  noBills: 'No bill found',
  finishEdit: 'Press Update or Cancel first',
} as const;

export const foundWords = (number: string): string => `Found ${number}. Press Edit to change it`;
export const editingWords = (number: string): string => `Editing ${number}: number, date and party stay. Double-click a row to change it`;

/**
 * What Find looks for: a bill number as the database writes it ('INV/26-27/0014'; a bare number is
 * in this financial year's series), or words to search for a party or a P.O. Null when nothing is typed.
 */
export function findTarget(text: string, today: string): { number: string } | { search: string } | null {
  const typed = text.trim();
  if (typed === '') return null;
  const full = /^INV\/(\d{2}-\d{2})\/(\d{1,9})$/i.exec(typed);
  if (!full && !/^\d{1,9}$/.test(typed)) return { search: typed };
  const year = full?.[1] ?? financialYear(today).slice(2);
  const seq = String(Number(full?.[2] ?? typed)).padStart(4, '0');
  return { number: `INV/${year}/${seq}` };
}

/**
 * An order's, a challan's or a payment's number as the database writes it (private.format_document_no): the series,
 * the year, the count in at least 4 digits, 16 letters in all. A bare number is in this financial year's
 * series. Null for anything else.
 */
export function seriesNumberOf(series: 'ORD' | 'DC' | 'REC', text: string, today: string): string | null {
  const typed = text.trim();
  const full = new RegExp(`^${series}/(\\d{2}-\\d{2})/(\\d{1,9})$`, 'i').exec(typed);
  if (!full && !/^\d{1,9}$/.test(typed)) return null;
  const count = Number(full?.[2] ?? typed);
  if (count < 1) return null;
  const number = `${series}/${full?.[1] ?? financialYear(today).slice(2)}/${String(count).padStart(4, '0')}`;
  return number.length <= 16 ? number : null;
}

/** A number in a list: its count alone this financial year, with its year otherwise. */
export function shortBillNo(invoiceNo: string, today: string): string {
  const [, year = '', count = invoiceNo] = invoiceNo.split('/');
  return year === financialYear(today).slice(2) ? count : `${year}/${count}`;
}

/** Durga refuses a bill dated before the last issued one; null when the date may stand. */
export function lastDateProblem(invoiceDate: string, lastIssued: string | null): string | null {
  return lastIssued !== null && invoiceDate < lastIssued ? SAY.lastDate : null;
}
