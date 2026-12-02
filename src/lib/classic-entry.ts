/**
 * Durga's item entry on the Classic invoice: one entry row above a grid (specs/durga-invoice-plan.md,
 * task 3). The entry row is a line of the form itself, the one being typed, so it is in the draft
 * like every other line, and bill-form.ts stays the only place that fills a line. Pure.
 */
import * as f from './bill-form';
import { SAY } from './entry-mode';
import { financialYear } from './india';

/** The line the entry row types into: the one asked for (double-click), else the blank line the form always keeps last. */
export function entryKey(form: f.BillForm, asked: number | null): number {
  if (asked !== null && form.lines.some((line) => line.key === asked)) return asked;
  return form.lines.at(-1)?.key ?? 1;
}

/** The grid: every typed line but the one in the entry row. */
export function gridLines(form: f.BillForm, entry: number): f.FormLine[] {
  return form.lines.filter((line) => line.key !== entry && !f.isBlank(line));
}

/** What the entry row still lacks before Update, and where the cursor goes; null when it is complete. */
export function entryProblem(line: f.FormLine): { box: f.LineBox; say: string } | null {
  if (line.text.trim() === '') return { box: 'text', say: SAY.checkItem };
  if (line.quantity === '') return { box: 'quantity', say: SAY.enterQuantity };
  if (line.rate === '') return { box: 'rate', say: SAY.enterRate };
  if (line.gst === '') return { box: 'gst', say: SAY.enterGst };
  return null;
}

/** The Delete key on a grid row: that line goes, and the form keeps its blank line last. */
export function removeLine(form: f.BillForm, key: number): f.BillForm {
  return { ...form, lines: f.withTrailingBlank(form.lines.filter((line) => line.key !== key), form.type) };
}

/** The bill with exactly this number: the bills search matches part of a number, and 0014 is part of 00140. */
export const exactBill = <T extends { invoice_no: string }>(rows: readonly T[], number: string): T | null =>
  rows.find((row) => row.invoice_no === number) ?? null;

/** A number in the bills list: its count alone this financial year, with its year otherwise. */
export function shortBillNo(invoiceNo: string, today: string): string {
  const [, year = '', count = invoiceNo] = invoiceNo.split('/');
  return year === financialYear(today).slice(2) ? count : `${year}/${count}`;
}
