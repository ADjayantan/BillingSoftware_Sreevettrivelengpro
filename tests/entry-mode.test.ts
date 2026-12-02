// Durga's entry modes and words for the Classic entry screens (specs/durga-invoice-plan.md, task 2).
import { describe, expect, it } from 'vitest';
import { BUTTONS, lastDateProblem, openButtons, SAY, type EntryMode } from '@/lib/entry-mode';

describe("Durga's button column", () => {
  it("is Durga's nine buttons in Durga's order, each with its Alt letter", () => {
    expect(BUTTONS.map(({ label, key }) => `${label}:${key}`)).toEqual([
      'New:N', 'Find:F', 'Edit:E', 'Update:U', 'Save:S', 'Delete:D', 'Print:P', 'Cancel:C', 'Exit:X',
    ]);
    for (const { label, key } of BUTTONS) expect(label.toLowerCase()).toContain(key.toLowerCase());
  });

  it.each([
    ['start', ['new', 'find', 'cancel', 'exit']],
    ['new', ['save', 'cancel', 'exit']],
    ['find', ['edit', 'delete', 'print', 'cancel', 'exit']],
    ['edit', ['update', 'cancel', 'exit']],
  ] as const)('opens in %s mode only what Durga opens', (mode: EntryMode, open) => {
    expect([...openButtons(mode)]).toEqual(open);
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
