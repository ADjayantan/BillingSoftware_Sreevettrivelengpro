// Durga's entry modes and words for the Classic entry screens (specs/durga-invoice-plan.md, task 2).
import { describe, expect, it } from 'vitest';
import { BUTTONS, editingWords, findTarget, foundWords, lastDateProblem, newBillMode, openButtons, SAY, type EntryMode } from '@/lib/entry-mode';

describe("Durga's button column", () => {
  it("is Durga's nine buttons in Durga's order, each with its Alt letter", () => {
    expect(BUTTONS.map(({ label, key }) => `${label}:${key}`)).toEqual([
      'New:N', 'Find:F', 'Edit:E', 'Update:U', 'Save:S', 'Delete:D', 'Print:P', 'Cancel:C', 'Exit:X',
    ]);
    for (const { label, key } of BUTTONS) expect(label.toLowerCase()).toContain(key.toLowerCase());
  });

  it.each([
    ['start', ['new', 'find', 'cancel', 'exit']],
    ['new', ['new', 'find', 'save', 'cancel', 'exit']],
    ['find', ['new', 'find', 'edit', 'delete', 'print', 'cancel', 'exit']],
    ['edit', ['update', 'cancel', 'exit']],
  ] as const)('opens in %s mode only what Durga opens', (mode: EntryMode, open) => {
    expect([...openButtons(mode)]).toEqual(open);
  });

  it('closes Edit and Delete on a cancelled bill, which can still be printed', () => {
    expect([...openButtons('find', { cancelled: true })]).toEqual(['new', 'find', 'print', 'cancel', 'exit']);
    expect([...openButtons('find', { cancelled: false })]).toEqual(['new', 'find', 'edit', 'delete', 'print', 'cancel', 'exit']);
  });

  it('keeps grey what a screen does not have yet: the Party Master prints in the reports step', () => {
    expect([...openButtons('find', { without: ['print'] })]).toEqual(['new', 'find', 'edit', 'delete', 'cancel', 'exit']);
    expect([...openButtons('start', { without: ['print'] })]).toEqual(['new', 'find', 'cancel', 'exit']);
    expect([...openButtons('new', { without: [] })]).toEqual(['new', 'find', 'save', 'cancel', 'exit']);
  });

  it('opens what a screen adds, in the column order: Payment Entry has New beside a payment shown', () => {
    expect([...openButtons('find', { without: ['edit', 'print'], also: ['new'] })]).toEqual(['new', 'find', 'delete', 'cancel', 'exit']);
    expect([...openButtons('find', { cancelled: true, without: ['edit', 'print'], also: ['new'] })]).toEqual(['new', 'find', 'cancel', 'exit']);
    // What a screen does not have stays grey, whatever it adds.
    expect([...openButtons('find', { without: ['new'], also: ['new'] })]).toEqual(['find', 'edit', 'delete', 'print', 'cancel', 'exit']);
  });

  it("is Durga's Start while a new bill is empty, and switches to New when typing starts", () => {
    expect(newBillMode(true)).toBe('start');
    expect(newBillMode(false)).toBe('new');
  });
});

describe('what Find looks for (step 2b)', () => {
  const today = '2026-12-02';

  it.each([
    ['14', 'INV/26-27/0014'],
    ['0014', 'INV/26-27/0014'],
    ['  7 ', 'INV/26-27/0007'],
    ['12345', 'INV/26-27/12345'],
    ['inv/25-26/88', 'INV/25-26/0088'],
    ['INV/26-27/0014', 'INV/26-27/0014'],
  ])('takes %j as the bill %s, as the database writes it', (typed, number) => {
    expect(findTarget(typed, today)).toEqual({ number });
  });

  it("puts a bare number in this year's series, which starts on 1 April", () => {
    expect(findTarget('3', '2027-03-31')).toEqual({ number: 'INV/26-27/0003' });
    expect(findTarget('3', '2027-04-01')).toEqual({ number: 'INV/27-28/0003' });
  });

  it('searches anything else, a party or a P.O.', () => {
    expect(findTarget('kongu', today)).toEqual({ search: 'kongu' });
    expect(findTarget(' PO-4471 ', today)).toEqual({ search: 'PO-4471' });
  });

  it('has nothing to look for when nothing is typed: Durga asks for the number', () => {
    expect(findTarget('   ', today)).toBeNull();
    expect(SAY.enterNumber).toBe('Enter Invoice No');
  });
});

describe("Durga's words, with the spelling corrected", () => {
  it('asks before it saves, and names the document after', () => {
    expect(SAY.saveAsk).toBe('Are you Sure To Save');
    expect(SAY.saved).toBe('Sales Invoice Saved successfully');
    expect(SAY.printAsk).toBe('Do You want to Print This Report');
  });

  it('says what Delete does to a bill: it is cancelled and its number stays (GST)', () => {
    expect(SAY.deleteAsk).toMatch(/Cancel This Bill/);
    expect(SAY.deleteAsk).toMatch(/number stays/i);
  });

  it('asks before it updates a bill, and says what happened', () => {
    expect(SAY.updateAsk).toBe('Are you Sure To Update');
    expect(SAY.modified).toBe('Sales Invoice Modified successfully');
    expect(SAY.notModified).toBe('Sales Invoice Not Modified');
  });

  it('says Cancelled, not Deleted, and asks why', () => {
    expect(SAY.cancelled).toBe('Sales Invoice Cancelled successfully');
    expect(SAY.notCancelled).toBe('Sales Invoice Not Cancelled');
    expect(SAY.whyCancel).toBe('Why is it cancelled?');
  });

  it('says a found bill opens for change only after Edit, as Durga does', () => {
    expect(SAY.editFirst).toBe('Edit is not Activated. Click Edit Option before Double Click the Item');
    expect(foundWords('INV/26-27/0014')).toBe('Found INV/26-27/0014. Press Edit to change it');
    expect(editingWords('INV/26-27/0014')).toBe('Editing INV/26-27/0014: number, date and party stay. Double-click a row to change it');
  });

  it('says plainly what cannot be done offline, and what is not there', () => {
    expect(SAY.needsInternet).toBe('Find, Edit, Delete and Print need the internet');
    expect(SAY.notFound).toBe('No bill has this number');
    expect(SAY.noBills).toBe('No bill found');
    expect(SAY.finishEdit).toBe('Press Update or Cancel first');
  });

  it('keeps no misspelling of Durga', () => {
    const all = Object.values(SAY).join(' ');
    expect(all).not.toMatch(/Frieght|Referrance|not allow this/);
  });
});

describe('the last bill date', () => {
  it('refuses a date before the last issued bill, as Durga does', () => {
    expect(lastDateProblem('2026-11-30', '2026-12-01')).toBe('Check Last Invoice Date');
  });

  it('takes the same day, a later day, and any day when no bill is known yet', () => {
    expect(lastDateProblem('2026-12-01', '2026-12-01')).toBeNull();
    expect(lastDateProblem('2026-12-02', '2026-12-01')).toBeNull();
    expect(lastDateProblem('2026-11-01', null)).toBeNull();
  });
});
