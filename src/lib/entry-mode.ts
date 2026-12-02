/**
 * Durga's entry modes and words, for the Classic entry screens (specs/durga-invoice-plan.md,
 * task 2; the master prompt's section 4.4). Durga's words, with the spelling corrected (the
 * owner, 1 Dec 2026). Pure.
 */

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

/** The buttons a mode opens, in the column's order; the rest are greyed. */
export function openButtons(mode: EntryMode): ReadonlySet<EntryButton> {
  return new Set(BUTTONS.map(({ id }) => id).filter((id) => OPEN[mode].includes(id)));
}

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
} as const;

/** Durga refuses a bill dated before the last issued one; null when the date may stand. */
export function lastDateProblem(invoiceDate: string, lastIssued: string | null): string | null {
  return lastIssued !== null && invoiceDate < lastIssued ? SAY.lastDate : null;
}
