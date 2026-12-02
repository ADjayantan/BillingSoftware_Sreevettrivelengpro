// Durga's item entry on the Classic invoice: an entry row above a grid (specs/durga-invoice-plan.md, task 3).
import { describe, expect, it } from 'vitest';
import * as f from '@/lib/bill-form';
import { entryKey, entryProblem, exactBill, gridLines, removeLine, shortBillNo } from '@/lib/classic-entry';
import { SAY } from '@/lib/entry-mode';

/** What the shared editor's patchLine does: change one line, keep the form's blank line last. */
const type = (form: f.BillForm, key: number, change: Partial<f.FormLine>): f.BillForm => ({
  ...form,
  lines: f.withTrailingBlank(form.lines.map((line) => (line.key === key ? { ...line, ...change } : line)), form.type),
});
const fresh = (): f.BillForm => f.newBill('OFFLINE-test', '2026-12-01');
const full: Partial<f.FormLine> = { text: 'M8 x 45 MS STUD', quantity: '2000', rate: '3.10', gst: '18', gstFrom: 'hand' };

describe('the entry row', () => {
  it('types into the blank line a new bill keeps last, and the grid starts empty', () => {
    const form = fresh();
    const entry = entryKey(form, null);
    expect(entry).toBe(form.lines.at(-1)?.key);
    expect(gridLines(form, entry)).toEqual([]);
  });

  it('keeps its line out of the grid while it is being typed, though the form has already added a blank line', () => {
    const form = type(fresh(), 1, full);
    expect(form.lines).toHaveLength(2);
    expect(gridLines(form, entryKey(form, 1))).toEqual([]);
  });

  it('after Update moves to the new blank line, and the typed line shows in the grid', () => {
    const form = type(fresh(), 1, full);
    const next = entryKey(form, null);
    expect(next).toBe(2);
    expect(gridLines(form, next).map((line) => line.text)).toEqual(['M8 x 45 MS STUD']);
    expect(form.lines.at(-1)?.gst).toBe('18'); // the hand-typed GST % comes down to the next line
  });

  it('takes back a line from the grid when asked (double-click), and lets the others stay', () => {
    let form = type(fresh(), 1, full);
    form = type(form, 2, { ...full, text: 'M12 x 80 EN8 STUD' });
    expect(entryKey(form, 1)).toBe(1);
    expect(gridLines(form, 1).map((line) => line.text)).toEqual(['M12 x 80 EN8 STUD']);
  });

  it('falls back to the blank line when the line asked for is gone', () => {
    const form = type(fresh(), 1, full);
    expect(entryKey(form, 99)).toBe(2);
  });
});

describe('what the entry row still lacks before Update, in Durga’s words', () => {
  const line = (change: Partial<f.FormLine>): f.FormLine => ({ ...f.blankLine(1, 'supply'), ...full, ...change });
  it.each([
    ['no item', { text: '' }, 'text', SAY.checkItem],
    ['no quantity', { quantity: '' }, 'quantity', SAY.enterQuantity],
    ['no rate', { rate: '' }, 'rate', SAY.enterRate],
    ['no GST %, which a person must type', { gst: '', gstFrom: '' }, 'gst', SAY.enterGst],
  ] as const)('%s', (_name, change, box, say) => {
    expect(entryProblem(line(change))).toEqual({ box, say });
  });

  it('nothing when the line is complete', () => {
    expect(entryProblem(line({}))).toBeNull();
  });
});

describe('the Delete key on the grid', () => {
  it('removes that line and keeps the blank line last', () => {
    let form = type(fresh(), 1, full);
    form = type(form, 2, { ...full, text: 'M12 x 80 EN8 STUD' });
    const after = removeLine(form, 1);
    expect(after.lines.map((line) => line.text)).toEqual(['M12 x 80 EN8 STUD', '']);
  });
});

describe('a bill already made, found by its number (step 2b)', () => {
  it('takes only the bill with exactly this number: the search also matches INV/26-27/00140', () => {
    const rows = [{ invoice_no: 'INV/26-27/00140' }, { invoice_no: 'INV/26-27/0014' }];
    expect(exactBill(rows, 'INV/26-27/0014')).toBe(rows[1]);
    expect(exactBill(rows.slice(0, 1), 'INV/26-27/0014')).toBeNull();
    expect(exactBill([], 'INV/26-27/0014')).toBeNull();
  });

  it("shows a number short in the bills list, with its year only when it is not this year's", () => {
    expect(shortBillNo('INV/26-27/0014', '2026-12-02')).toBe('0014');
    expect(shortBillNo('INV/25-26/0981', '2026-12-02')).toBe('25-26/0981');
    expect(shortBillNo('INV/26-27/0014', '2027-04-01')).toBe('26-27/0014');
  });
});
