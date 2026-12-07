// The parts every Classic entry screen shares (specs/durga-invoice-plan.md, task 4), drawn on the server.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SavedBill } from '@/app/(app)/billing/saved-bill';
import { BillList } from '@/components/classic/bill-list';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { SAY, type EntryMode } from '@/lib/entry-mode';

const column = (mode: EntryMode, busy = false): string =>
  renderToStaticMarkup(createElement(ButtonColumn, { mode, onPress: () => undefined, busy }));
const buttons = (html: string): { text: string; on: boolean; alt: string | null }[] =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs = '', inside = '']) => ({
    text: inside.replace(/<[^>]*>/g, ''),
    on: !/\bdisabled\b/.test(attrs),
    alt: /data-alt="([a-z])"/.exec(attrs)?.[1] ?? null,
  }));

describe('the button column', () => {
  it("draws Durga's nine buttons in order, each Alt letter underlined", () => {
    const html = column('new');
    expect(buttons(html).map(({ text }) => text)).toEqual(['New', 'Find', 'Edit', 'Update', 'Save', 'Delete', 'Print', 'Cancel', 'Exit']);
    expect(html).toContain('<u>S</u>ave');
    expect(html).toContain('E<u>x</u>it');
  });

  it('opens on a new bill only Save, Cancel and Exit, and only those claim their letters from the menu bar', () => {
    const open = buttons(column('new')).filter(({ on }) => on);
    expect(open.map(({ text, alt }) => `${text}:${alt}`)).toEqual(['Save:s', 'Cancel:c', 'Exit:x']);
    expect(buttons(column('new')).filter(({ on }) => !on).every(({ alt }) => alt === null)).toBe(true);
  });

  it('opens on a found bill Edit, Delete, Print, Cancel and Exit, and on a cancelled one only Print, Cancel and Exit', () => {
    const open = (cancelled: boolean): string[] =>
      buttons(renderToStaticMarkup(createElement(ButtonColumn, { mode: 'find', cancelled, onPress: () => undefined }))).filter(({ on }) => on).map(({ text }) => text);
    expect(open(false)).toEqual(['Edit', 'Delete', 'Print', 'Cancel', 'Exit']);
    expect(open(true)).toEqual(['Print', 'Cancel', 'Exit']);
  });

  it('opens nothing while the screen is busy', () => {
    expect(buttons(column('new', true)).some(({ on }) => on)).toBe(false);
  });

  it("leaves out the buttons a screen does not have (Durga's Rate Master), and keeps their letters from the menu bar", () => {
    const html = renderToStaticMarkup(createElement(ButtonColumn, { mode: 'find', hidden: ['edit', 'update', 'print'], onPress: () => undefined }));
    expect(buttons(html).map(({ text, on }) => (on ? text : `${text} (grey)`))).toEqual(['New (grey)', 'Find (grey)', 'Save (grey)', 'Delete', 'Cancel', 'Exit']);
    // Alt+E, U or P still reaches the screen, which says why not; Alt+U never opens Utilities.
    expect([...html.matchAll(/<span hidden="" data-alt="([a-z])"><\/span>/g)].map(([, letter]) => letter)).toEqual(['e', 'u', 'p']);
  });
});

describe('the saved bill', () => {
  const issued = { invoice_id: '00000000-0000-4000-8000-000000000001', invoice_no: 'INV/26-27/0001', dc_no: 'DC/26-27/0001' };
  const saved = (savedWords?: string): string =>
    renderToStaticMarkup(createElement(SavedBill, {
      tempId: 'OFFLINE-00000000-0000-4000-8000-000000000002', engine: null, issued, total: 118_000, onNew: () => undefined,
      onRejected: () => undefined, onFixCustomer: () => undefined, ...(savedWords ? { savedWords } : {}),
    }));

  it("says Durga's words on a Classic screen, the new look's own elsewhere, with the number either way", () => {
    expect(saved()).toContain('>Bill saved<');
    const classic = saved(SAY.saved);
    expect(classic).toContain('>Sales Invoice Saved successfully<');
    expect(classic).not.toContain('Bill saved');
    expect(classic).toContain('INV/26-27/0001');
  });
});

describe('the bills list (step 2b)', () => {
  it("draws Durga's columns for the bills and its own find box, which searches by number, party or P.O.", () => {
    const html = renderToStaticMarkup(createElement(BillList, { query: '', onQuery: () => undefined, picked: null, onPick: () => undefined, today: '2026-12-02' }));
    expect([...html.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map(([, text]) => text)).toEqual(['Bill No.', 'Date', 'Party Name', 'Net Amt']);
    expect(html).toMatch(/<input[^>]*aria-label="Find a bill"/);
    expect(html).toContain('placeholder="Find a bill: number or party"');
  });
});

describe('the question box', () => {
  it('asks with Yes and No, Yes first so Enter answers it, and stays closed until asked', () => {
    const html = renderToStaticMarkup(createElement(ConfirmDialog, { text: null, onYes: () => undefined, onNo: () => undefined }));
    expect(html).toMatch(/<dialog[^>]*class="cdialog"/);
    expect(html).not.toMatch(/<dialog[^>]*\bopen\b/);
    expect(buttons(html).map(({ text }) => text)).toEqual(['Yes', 'No']);
  });

  it('can ask for a reason too (Delete cancels a bill), and Yes waits for 3 letters of it', () => {
    const ask = (value: string): string =>
      renderToStaticMarkup(createElement(ConfirmDialog, {
        text: SAY.deleteAsk, onYes: () => undefined, onNo: () => undefined,
        field: { label: SAY.whyCancel, value, onChange: () => undefined },
      }));
    expect(ask('')).toContain('Why is it cancelled?');
    expect(ask('')).toMatch(/<input[^>]*aria-label="Why is it cancelled\?"/);
    expect(buttons(ask('')).map(({ text, on }) => `${text}:${on}`)).toEqual(['Yes:false', 'No:true']);
    expect(buttons(ask('ab')).find(({ text }) => text === 'Yes')?.on).toBe(false);
    expect(buttons(ask('Party returned the goods')).find(({ text }) => text === 'Yes')?.on).toBe(true);
  });
});
