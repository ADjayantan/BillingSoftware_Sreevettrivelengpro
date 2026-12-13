// Durga's report screens (specs/durga-report-plan.md, task 2): their words, and what their boxes send.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseFor, formProblem, listOf, reportPath, startForm, withChoices, type RangeForm } from '@/lib/report-form';
import { REPORT_NAMES, REPORT_SAY, REPORTS, type Choice } from '@/lib/report-words';

const choices: Choice[] = [
  { id: '00000000-0000-4000-8000-000000000001', code: 'A001', name: 'ANNAI STEELS' },
  { id: '00000000-0000-4000-8000-000000000002', code: 'K001', name: 'KAVIN FORGE' },
  { id: '00000000-0000-4000-8000-000000000003', code: 'M001', name: 'MURUGAN BOLTS' },
];
const [first, middle, last] = choices.map((choice) => choice.id) as [string, string, string];

describe("Durga's report screens", () => {
  it('are twelve, each with its page', () => {
    expect(REPORT_NAMES).toEqual(['sales-register', 'sales-report', 'payment-register', 'payment-pending', 'payment-invoice', 'dc-register', 'party-master', 'item-master', 'pin-code', 'sales-invoice-pending', 'order-register', 'order-pending']);
    for (const name of REPORT_NAMES) expect(existsSync(`src/app/(app)/reports/${name}/page.tsx`), name).toBe(true);
  });

  it("offer Durga's Report For, less what StudFlow keeps no records of", () => {
    const labels = (name: (typeof REPORT_NAMES)[number]) => REPORTS[name].reportFor.map((option) => option.label);
    expect(labels('sales-register')).toEqual(['INVOICE NO', 'INVOICE DATE', 'PARTY CODE', 'PARTY NAME']);
    expect(labels('sales-report')).toEqual(['INV NO', 'INV DATE', 'ITEM CODE', 'ITEM DESCRIPTION', 'PARTY CODE', 'PARTY NAME']);
    expect(labels('payment-register')).toEqual(['PAYMENT NO', 'PAYMENT DATE', 'PARTY CODE', 'PARTY NAME', 'SALES', 'LABOUR', 'ADVANCE', 'PAY REF']);
    expect(labels('dc-register')).toEqual(['DC NO', 'DC DATE', 'PARTY CODE', 'PARTY NAME', 'ORDER MODE']);
    expect(labels('sales-invoice-pending')).toEqual(['DC DATE']);
    expect(labels('order-register')).toEqual(['ORDER NO', 'ORDER DATE', 'PARTY CODE', 'PARTY NAME']);
    expect(labels('order-pending')).toEqual(labels('order-register'));
    expect(labels('party-master')).toEqual(['PARTY CODE', 'DESCRIPTION', 'MOBILE NO', 'GST NO']);
    expect(labels('item-master')).toEqual(['ITEM CODE', 'DESCRIPTION', 'LOCATION']);
    expect(labels('pin-code')).toEqual(['PIN CODE', 'POST OFFICE', 'TALUK', 'DISTRICT']);
    expect(labels('payment-pending')).toEqual([]);
    expect(labels('payment-invoice')).toEqual([]);
    const all = REPORT_NAMES.flatMap(labels);
    expect(all).not.toContain('PURCHASE');
    expect(listOf('item-master', 'LOCATION')).toBe('locations');
  });

  it("keep each screen's own look: title, band, labels and buttons", () => {
    expect(REPORTS['sales-register'].heading).toBe('SALES REGISTER REPORT (BILL STATEMENT)');
    expect(REPORTS['payment-invoice'].heading).toBe('PAYMENT REGISTER INVOICE WISE REPORT');
    expect([REPORTS['payment-register'].heading, REPORTS['payment-pending'].heading, REPORTS['item-master'].heading]).toEqual([null, null, null]);
    expect(REPORT_NAMES.filter((name) => REPORTS[name].look === 'plain')).toEqual(['party-master', 'item-master', 'pin-code']);
    expect(REPORT_NAMES.filter((name) => REPORTS[name].exit)).toEqual(['payment-register', 'payment-pending', 'payment-invoice', 'pin-code']);
    expect(REPORT_NAMES.filter((name) => REPORTS[name].pdf)).toEqual(['payment-pending', 'pin-code']);
    expect(REPORTS['party-master'].buttons).toBe('plain');
    expect(REPORTS['payment-register'].labels).toBe('short');
    for (const name of REPORT_NAMES) expect(REPORTS[name].title, name).toMatch(/^[A-Z][A-Z ()-]+$/);
  });

  it('say what Durga says', () => {
    expect(REPORT_SAY).toEqual({
      details: 'Enter From or To Details',
      order: 'From Details is after To Details',
      party: 'Enter Party Name',
      parties: 'Select Parties',
      none: 'No Records Found',
      many: 'Too many entries for one report: choose a shorter From and To',
      needsInternet: 'Reports need the internet',
    });
  });
});

describe('the boxes of a report screen', () => {
  it('start ready: the date choice from the 1st of the month to today', () => {
    expect(startForm('sales-register', '2026-12-07')).toEqual({ kind: 'range', for: 'INVOICE DATE', from: '2026-12-01', to: '2026-12-07' });
    expect(startForm('payment-register', '2026-12-01')).toEqual({ kind: 'range', for: 'PAYMENT DATE', from: '2026-12-01', to: '2026-12-01' });
    // A master report has no dates: its first choice, From and To waiting for the list.
    expect(startForm('party-master', '2026-12-07')).toEqual({ kind: 'range', for: 'PARTY CODE', from: '', to: '' });
    expect(startForm('payment-pending', '2026-12-07')).toEqual({ kind: 'pending', mode: 'sales', on: '2026-12-07', parties: 'all' });
    expect(startForm('payment-invoice', '2026-12-07')).toEqual({ kind: 'invoice', for: 'sales', selection: 'all', party: '', from: '2026-12-01', to: '2026-12-07' });
  });

  it('start From and To again when Report For changes, so ids of one list never reach another', () => {
    const dates = startForm('sales-register', '2026-12-07') as RangeForm;
    const names = chooseFor('sales-register', 'PARTY NAME', '2026-12-07');
    expect(names).toEqual({ kind: 'range', for: 'PARTY NAME', from: '', to: '' });
    const filled = withChoices(names, choices);
    expect([filled.from, filled.to]).toEqual([first, last]);
    expect(withChoices({ ...filled, from: middle }, choices).from).toBe(middle);
    expect(chooseFor('sales-register', 'PARTY CODE', '2026-12-07')).toEqual({ kind: 'range', for: 'PARTY CODE', from: '', to: '' });
    expect(chooseFor('sales-register', 'INVOICE DATE', '2026-12-07')).toEqual(dates);
    expect(withChoices(names, []).from).toBe('');
  });

  it('know which list a choice takes', () => {
    expect(listOf('sales-register', 'INVOICE NO')).toBe('bills');
    expect(listOf('sales-report', 'ITEM DESCRIPTION')).toBe('items-name');
    expect(listOf('payment-register', 'PAYMENT NO')).toBe('receipts');
    expect(listOf('dc-register', 'DC NO')).toBe('challans');
    expect(listOf('dc-register', 'ORDER MODE')).toBe('order-modes');
    expect(listOf('order-pending', 'ORDER NO')).toBe('orders');
    expect(listOf('order-register', 'ORDER NO')).toBe('orders');
    expect(listOf('party-master', 'DESCRIPTION')).toBe('parties-name');
    expect(listOf('item-master', 'ITEM CODE')).toBe('items-code');
    expect(listOf('sales-register', 'INVOICE DATE')).toBeNull();
    expect(listOf('party-master', 'GST NO')).toBeNull();
  });

  it("refuse in Durga's words", () => {
    const range = (over: Partial<RangeForm>): RangeForm => ({ kind: 'range', for: 'INVOICE DATE', from: '2026-12-01', to: '2026-12-07', ...over });
    expect(formProblem('sales-register', range({}))).toBeNull();
    expect(formProblem('sales-register', range({ from: '' }))).toBe(REPORT_SAY.details);
    expect(formProblem('sales-register', range({ to: '2026-13-01' }))).toBe(REPORT_SAY.details);
    expect(formProblem('sales-invoice-pending', range({ for: 'DC DATE', from: '2026-02-29' }))).toBe(REPORT_SAY.details);
    expect(formProblem('sales-register', range({ from: '2026-12-08' }))).toBe(REPORT_SAY.order);
    expect(formProblem('sales-register', range({ for: 'SOMETHING' }))).toBe(REPORT_SAY.details);
    const names = range({ for: 'PARTY NAME', from: first, to: last });
    expect(formProblem('sales-register', names, choices)).toBeNull();
    expect(formProblem('sales-register', { ...names, from: last, to: first }, choices)).toBe(REPORT_SAY.order);
    expect(formProblem('sales-register', { ...names, from: '00000000-0000-4000-8000-000000000009' }, choices)).toBe(REPORT_SAY.details);
    expect(formProblem('sales-register', names)).toBe(REPORT_SAY.details); // the list not here yet
    expect(formProblem('party-master', range({ for: 'GST NO', from: '', to: '' }))).toBeNull();
    expect(formProblem('payment-pending', { kind: 'pending', mode: 'sales', on: '2026-12-07', parties: [] })).toBe(REPORT_SAY.parties);
    expect(formProblem('payment-pending', { kind: 'pending', mode: 'sales', on: '', parties: 'all' })).toBe(REPORT_SAY.details);
    expect(formProblem('payment-pending', { kind: 'pending', mode: 'labour', on: '2026-12-07', parties: [first] })).toBeNull();
    const invoice = { kind: 'invoice', for: 'sales', selection: 'all', party: '', from: '2026-12-01', to: '2026-12-07' } as const;
    expect(formProblem('payment-invoice', invoice)).toBeNull();
    expect(formProblem('payment-invoice', { ...invoice, selection: 'selection' })).toBe(REPORT_SAY.party);
    expect(formProblem('payment-invoice', { ...invoice, selection: 'selection', party: middle })).toBeNull();
    expect(formProblem('payment-invoice', { ...invoice, to: '2026-11-30' })).toBe(REPORT_SAY.order);
  });

  it('send what was chosen to the report route', () => {
    expect(reportPath('sales-register', { kind: 'range', for: 'INVOICE DATE', from: '2026-12-01', to: '2026-12-07' }))
      .toBe('/api/reports/sales-register?for=INVOICE+DATE&from=2026-12-01&to=2026-12-07');
    expect(reportPath('party-master', { kind: 'range', for: 'GST NO', from: '', to: '' })).toBe('/api/reports/party-master?for=GST+NO');
    expect(reportPath('payment-pending', { kind: 'pending', mode: 'sales', on: '2026-12-07', parties: 'all' }, 'pdf'))
      .toBe('/api/reports/payment-pending?mode=sales&on=2026-12-07&parties=all&as=pdf');
    expect(reportPath('payment-pending', { kind: 'pending', mode: 'labour', on: '2026-12-07', parties: [first, middle] }))
      .toBe(`/api/reports/payment-pending?mode=labour&on=2026-12-07&parties=${first}%2C${middle}`);
    expect(reportPath('payment-invoice', { kind: 'invoice', for: 'labour', selection: 'selection', party: middle, from: '2026-12-01', to: '2026-12-07' }))
      .toBe(`/api/reports/payment-invoice?for=labour&selection=selection&party=${middle}&from=2026-12-01&to=2026-12-07`);
    expect(reportPath('payment-invoice', { kind: 'invoice', for: 'sales', selection: 'all', party: middle, from: '2026-12-01', to: '2026-12-07' }))
      .toBe('/api/reports/payment-invoice?for=sales&selection=all&from=2026-12-01&to=2026-12-07');
  });
});
