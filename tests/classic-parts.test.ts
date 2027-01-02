// The parts every Classic entry screen shares (specs/durga-invoice-plan.md, task 4), drawn on the server.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaxBox } from '@/app/(app)/billing/invoice-tax';
import { RateGeneration } from '@/app/(app)/billing/rate-generation';
import { SavedBill } from '@/app/(app)/billing/saved-bill';
import { SavedBills } from '@/app/(app)/billing/saved-bills';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { RowTable } from '@/components/classic/row-table';
import * as f from '@/lib/bill-form';
import { SAY, type EntryMode } from '@/lib/entry-mode';
import { NO_PARTY_DETAILS } from '@/lib/party-details';
import type { Customer } from '@/lib/schemas/masters';

const column = (mode: EntryMode, busy = false): string =>
  renderToStaticMarkup(createElement(ButtonColumn, { mode, onPress: () => undefined, busy }));
const buttons = (html: string): { text: string; on: boolean; alt: string | null }[] =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs = '', inside = '']) => ({
    text: inside.replace(/<[^>]*>/g, ''),
    on: !/\bdisabled\b/.test(attrs),
    alt: /data-alt="([a-z])"/.exec(attrs)?.[1] ?? null,
  }));

describe('the button column', () => {
  it("keeps the nine buttons and puts Save before New in keyboard order", () => {
    const html = column('new');
    expect(buttons(html).map(({ text }) => text)).toEqual(['Save', 'New', 'Find', 'Edit', 'Update', 'Delete', 'Print', 'Cancel', 'Exit']);
    expect(html).toContain('<u>S</u>ave');
    expect(html).toContain('E<u>x</u>it');
  });

  it('keeps New and Find available during entry and claims only enabled shortcuts', () => {
    const open = buttons(column('new')).filter(({ on }) => on);
    expect(open.map(({ text, alt }) => `${text}:${alt}`)).toEqual(['Save:s', 'New:n', 'Find:f', 'Cancel:c', 'Exit:x']);
    expect(buttons(column('new')).filter(({ on }) => !on).every(({ alt }) => alt === null)).toBe(true);
  });

  it('keeps navigation open on found and cancelled bills without allowing a cancelled bill to be changed', () => {
    const open = (cancelled: boolean): string[] =>
      buttons(renderToStaticMarkup(createElement(ButtonColumn, { mode: 'find', cancelled, onPress: () => undefined }))).filter(({ on }) => on).map(({ text }) => text);
    expect(open(false)).toEqual(['New', 'Find', 'Edit', 'Delete', 'Print', 'Cancel', 'Exit']);
    expect(open(true)).toEqual(['New', 'Find', 'Print', 'Cancel', 'Exit']);
  });

  it('opens nothing while the screen is busy', () => {
    expect(buttons(column('new', true)).some(({ on }) => on)).toBe(false);
  });

  it("leaves out the buttons a screen does not have (Durga's Rate Master), and keeps their letters from the menu bar", () => {
    const html = renderToStaticMarkup(createElement(ButtonColumn, { mode: 'find', hidden: ['edit', 'update', 'print'], onPress: () => undefined }));
    expect(buttons(html).map(({ text, on }) => (on ? text : `${text} (grey)`))).toEqual(['New', 'Find', 'Save (grey)', 'Delete', 'Cancel', 'Exit']);
    // Alt+E, U or P still reaches the screen, which says why not; Alt+U never opens Utilities.
    expect([...html.matchAll(/<span hidden="" data-alt="([a-z])"><\/span>/g)].map(([, letter]) => letter)).toEqual(['e', 'u', 'p']);
  });
});

describe("an item's own Update and Delete", () => {
  it("lie over the column's while a line of the grid is being changed, as in Durga's Customer Order", () => {
    const html = renderToStaticMarkup(createElement(ButtonColumn, { mode: 'new', over: ['update', 'delete'], onPress: () => undefined }));
    expect(buttons(html).map(({ text }) => text)).toHaveLength(9);
    expect(buttons(html).filter(({ on }) => on).map(({ text, alt }) => `${text}:${alt}`)).toEqual(['Save:s', 'New:n', 'Find:f', 'Update:u', 'Delete:d', 'Cancel:c', 'Exit:x']);
    expect([...html.matchAll(/class="cbtn cbtn-item"[^>]*>(.*?)<\/button>/g)].map(([, inside = '']) => inside.replace(/<[^>]*>/g, ''))).toEqual(['Update', 'Delete']);
    expect(column('edit')).not.toContain('cbtn-item');
  });
});

describe('a table of rows', () => {
  it('has its columns and rows, figures to the right, the chosen row blue and a cancelled one struck through', () => {
    const html = renderToStaticMarkup(createElement(RowTable, {
      columns: [{ head: 'DC No' }, { head: 'Qty', num: true }], picked: 'b', onOpen: () => undefined,
      rows: [{ key: 'a', cells: ['0001', '5'], gone: true }, { key: 'b', cells: ['0002', '10'], title: 'KONGU' }],
    }));
    expect(html).toContain('<thead><tr><th>DC No</th><th class="cnum">Qty</th></tr></thead>');
    expect(html).toContain('<tr tabindex="0" aria-selected="false" class="cgone"><td>0001</td><td class="cnum">5</td></tr>');
    expect(html).toContain('<tr tabindex="0" aria-selected="true" title="KONGU"><td>0002</td><td class="cnum">10</td></tr>');
  });
});

describe('the saved bill', () => {
  const issued = { invoice_id: '00000000-0000-4000-8000-000000000001', invoice_no: 'INV/26-27/0001', dc_no: 'DC/26-27/0001' };
  const saved = (savedWords?: string, as: typeof issued | (Omit<typeof issued, 'dc_no'> & { dc_no: null }) = issued): string =>
    renderToStaticMarkup(createElement(SavedBill, {
      tempId: 'OFFLINE-00000000-0000-4000-8000-000000000002', engine: null, issued: as, total: 118_000, onNew: () => undefined,
      onRejected: () => undefined, onFixCustomer: () => undefined, ...(savedWords ? { savedWords } : {}),
    }));

  it("says Durga's words on a Classic screen, the new look's own elsewhere, with the number either way", () => {
    expect(saved()).toContain('>Bill saved<');
    const classic = saved(SAY.saved);
    expect(classic).toContain('>Sales Invoice Saved successfully<');
    expect(classic).not.toContain('Bill saved');
    expect(classic).toContain('INV/26-27/0001');
  });

  it('names its challan only when it has one of its own (job work)', () => {
    expect(saved()).toContain('Delivery challan DC/26-27/0001');
    expect(saved(undefined, { ...issued, dc_no: null })).not.toMatch(/challan/i);
  });
});

describe('the saved bills at the bottom of the Sales Invoice', () => {
  it("have Durga's columns, the amounts to the right", () => {
    const html = renderToStaticMarkup(createElement(SavedBills, { q: '', turn: 0, today: '2026-12-10', onOpen: () => undefined }));
    expect([...html.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map(([, text]) => text)).toEqual(['Type', 'Inv No', 'Date', 'Code', 'Party Name', 'Grand Total', 'Net Amount']);
    expect([...html.matchAll(/<th class="cnum">(.*?)<\/th>/g)].map(([, text]) => text)).toEqual(['Grand Total', 'Net Amount']);
  });
});

describe("Durga's Tax Details on a bill", () => {
  const party: Customer = { id: '00000000-0000-4000-8000-00000000000d', name: 'Murugan', gstin: null, phone: null, state_code: '33', is_sez: false, credit_days: 0, address: null, opening_balance: '0.00', is_active: true, ...NO_PARTY_DETAILS };
  const line = (key: number, over: Partial<f.FormLine> = {}): f.FormLine =>
    ({ ...f.blankLine(key, 'supply'), text: 'Special bolt', quantity: '500', rate: '18.50', gst: '18', gstFrom: 'hand', refNo: 'BY PHONE', refDate: '2026-12-10', refFrom: 'hand', ...over });
  const draw = (lines: f.FormLine[], over: Partial<f.BillForm> = {}, shut = false): string => {
    const form: f.BillForm = { ...f.newBill('OFFLINE-00000000-0000-4000-8000-000000000000', '2026-12-10'), customer: party, lines: f.withTrailingBlank(lines, 'supply'), ...over };
    const preview = f.previewBill(form);
    const none = (): void => undefined;
    return renderToStaticMarkup(createElement(TaxBox, { form, shut, isFound: false, preview, patch: none, setForm: none, onLast: none, extrasOpen: false, onExtras: none }, 'EXTRAS'));
  };
  /** The value of the input, or of the output, with this name. */
  const box = (html: string, name: string): string | undefined => new RegExp(`<input[^>]*aria-label="${name}"[^>]*?value="([^"]*)"`).exec(html)?.[1] ?? new RegExp(`<output[^>]*aria-label="${name}"[^>]*>(.*?)</output>`).exec(html)?.[1];

  const editableTaxes = (html: string): string[] => {
    const fields = [...html.matchAll(/<input[^>]*data-box="(cgst|sgst|igst)"[^>]*>/g)];
    expect(fields.map((match) => match[1])).toEqual(['cgst', 'sgst', 'igst']);
    return fields.filter((match) => !/\bdisabled\b/.test(match[0])).map((match) => match[1] ?? '');
  };

  it('works out what is typed: 9,250.00 less 2%, and freight 250.00, with CGST and SGST 9%', () => {
    const html = draw([line(1)], { discount: '2', freight: '250' });
    expect(['Grand Total', 'Discount %', 'Discount', 'Taxable Amt', 'CGST Tax %', 'CGST Tax', 'SGST Tax %', 'SGST Tax', 'Rounded Off', 'Bill total'].map((name) => [name, box(html, name)])).toEqual([
      ['Grand Total', '9,250.00'], ['Discount %', '2'], ['Discount', '185.00'], ['Taxable Amt', '9,315.00'], ['CGST Tax %', '9'], ['CGST Tax', '838.35'], ['SGST Tax %', '9'], ['SGST Tax', '838.35'], ['Rounded Off', '0.30'],
      ['Bill total', '₹10,992.00'],
    ]);
    expect(html).toContain('◉ TN Sales');
    expect(editableTaxes(html)).toEqual(['cgst', 'sgst']);
    expect([box(html, 'IGST Tax %'), box(html, 'IGST Tax')]).toEqual(['', '0.00']);
  });

  it('has IGST for a party of another state', () => {
    const html = draw([line(1)], { customer: { ...party, state_code: '29' } });
    expect([box(html, 'IGST Tax %'), box(html, 'IGST Tax'), box(html, 'Bill total')]).toEqual(['18', '1,665.00', '₹10,915.00']);
    expect(html).toContain('◉ Other State Sales');
    expect(editableTaxes(html)).toEqual(['igst']);
    expect([box(html, 'CGST Tax'), box(html, 'SGST Tax')]).toEqual(['0.00', '0.00']);
  });

  it('keeps all three boxes visible for an SEZ party with only IGST editable', () => {
    const html = draw([line(1)], { customer: { ...party, is_sez: true } });
    expect(editableTaxes(html)).toEqual(['igst']);
    expect([box(html, 'CGST Tax %'), box(html, 'SGST Tax %'), box(html, 'IGST Tax %')]).toEqual(['', '', '18']);
  });

  it('asks for the GST % with a red box, and says which when the items have two', () => {
    const asked = draw([line(1, { gst: '', gstFrom: '' })]);
    expect(asked).toMatch(/<input[^>]*class="[^"]*cdue[^"]*"[^>]*aria-label="CGST Tax %"/);
    expect(asked.match(/\bcdue\b/g)).toHaveLength(2);
    const away = draw([line(1, { gst: '', gstFrom: '' })], { customer: { ...party, state_code: '29' } });
    expect(away.match(/\bcdue\b/g)).toHaveLength(1);
    expect(away).toMatch(/<input[^>]*class="[^"]*cdue[^"]*"[^>]*aria-label="IGST Tax %"/);
    expect(box(asked, 'Bill total')).toBe('₹ —');
    const two = draw([line(1), line(2, { gst: '12' })]);
    expect(two).not.toContain('cdue');
    expect(two).toContain('Items at 18% and 12% GST');
    expect([box(two, 'CGST Tax %'), box(two, 'CGST Tax')]).toEqual(['', '1,387.50']);
  });

  it('has the clock in Prepared and Dispatched until somebody types there, and nothing to type on a bill shown', () => {
    const html = draw([line(1)], { dispatchedAt: '2026-12-10T16:15' });
    expect(box(html, 'Prepared')).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
    expect(box(html, 'Dispatched')).toBe('2026-12-10T16:15');
    const inputs = [...draw([line(1)], {}, true).matchAll(/<input([^>]*)>/g)].map(([, attrs = '']) => attrs);
    expect(inputs.length).toBeGreaterThan(6);
    expect(inputs.every((attrs) => /\bdisabled\b/.test(attrs))).toBe(true);
  });

  it("keeps StudFlow's own behind the small button, but not once something is typed there", () => {
    expect(draw([line(1)])).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Due date, packing, received, note/);
    expect(draw([line(1)])).not.toContain('EXTRAS');
    const packed = draw([line(1)], { packing: '50' });
    expect(packed).toContain('aria-expanded="true"');
    expect(packed).toContain('EXTRAS');
  });
});

describe("Durga's Rate Generation", () => {
  it('shows the rate, the size and the length of the item, and has the two boxes and Modify', () => {
    const html = renderToStaticMarkup(createElement(RateGeneration, { stud: { diameter_mm: '16.000', length_mm: '150.00' }, oldRate: '42', onModify: () => undefined, onClose: () => undefined }));
    expect(html.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|')).toBe('|Rate Generation|X|Old Rate|42.00|Size|16|Rate|Length|150|Disc|New Rate|M|odify|');
    expect([...html.matchAll(/data-box="(\w+)"/g)].map(([, name]) => name)).toEqual(['rateSize', 'rateDisc']);
    expect(html).toMatch(/<button[^>]*data-alt="m"/);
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
