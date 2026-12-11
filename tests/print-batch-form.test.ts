import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { APP_ORIGIN, printPaper } from '../desktop/src/policy';
import { PrintRange } from '@/components/classic/print-range';
import { BATCH_SAY, batchFormPath, batchPrintPath, printChoicesFor, printRangeProblem, startBatchForm, type PrintChoice } from '@/lib/print-batch-form';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined }) }));
const first: PrintChoice = { id: '00000000-0000-4000-8000-000000000021', number: 'INV/26-27/0001', year: '26-27', date: '2026-11-20', seq: 1, type: 'supply' };
const last: PrintChoice = { ...first, id: '00000000-0000-4000-8000-000000000022', number: 'INV/26-27/0010', seq: 10 };
const labour: PrintChoice = { ...last, id: '00000000-0000-4000-8000-000000000023', type: 'job_work' };

describe('Durga range printing', () => {
  it('keeps the selected range and paper on return, without accepting unavailable numbers', () => {
    const form = { type: 'job_work', from: labour.id, to: labour.id, paper: 'a5', copies: 'extra' } as const;
    const back = new URL(batchFormPath('invoice', form), APP_ORIGIN);
    expect(back.pathname).toBe('/invoice-print');
    expect(Object.fromEntries(back.searchParams)).toEqual(form);
    expect(startBatchForm('invoice', [first, last, labour], form)).toEqual(form);
    expect(startBatchForm('invoice', [first, last, labour], { from: labour.id, to: 'missing' })).toMatchObject({ from: first.id, to: last.id });
    expect(startBatchForm('challan', [], form)).toMatchObject({ from: '', to: '' });
    expect(batchFormPath('challan', form)).toMatch(/^\/dc-print\?/);
  });
  it('shows only the selected type and sorts by the number, never the uuid or text', () => {
    expect(printChoicesFor('invoice', 'supply', [last, labour, first])).toEqual([first, last]);
    expect(printChoicesFor('invoice', 'job_work', [last, labour, first])).toEqual([labour]);
    expect(printChoicesFor('challan', 'supply', [last, first])).toEqual([first, last]);
  });
  it('refuses missing ends, a reversed range, a second year and another bill type', () => {
    expect(printRangeProblem('invoice', undefined, last)).toBe(BATCH_SAY.start);
    expect(printRangeProblem('invoice', first, undefined)).toBe(BATCH_SAY.end);
    expect(printRangeProblem('invoice', last, first)).toBe(BATCH_SAY.order);
    expect(printRangeProblem('invoice', first, { ...last, year: '27-28' })).toBe(BATCH_SAY.year);
    expect(printRangeProblem('invoice', first, labour)).toBe(BATCH_SAY.invoice);
    expect(printRangeProblem('invoice', first, first)).toBeNull();
  });
  it('prints the batch through the path already allowed by the installed PC app', () => {
    const form = { type: 'supply', from: first.id, to: last.id, paper: 'a5', copies: 'duplicate' } as const;
    const preview = batchPrintPath('invoice', form, false);
    expect(printPaper(`${APP_ORIGIN}${preview}`, APP_ORIGIN)).toBe('a5');
    expect(new URL(preview, APP_ORIGIN).searchParams.has('auto')).toBe(false);
    const printed = new URL(batchPrintPath('challan', form, true), APP_ORIGIN);
    expect(printed.searchParams.get('batchTo')).toBe(last.id);
    expect(printed.searchParams.get('challan')).toBe('1');
    expect(printed.searchParams.get('auto')).toBe('1');
    expect(printPaper(printed.href, APP_ORIGIN)).toBe('a5');
  });
  it('draws Durga\'s boxes, copy choices, Screen and Print with their keys', () => {
    const invoice = renderToStaticMarkup(createElement(PrintRange, { kind: 'invoice', choices: [first, last, labour] }));
    expect(invoice).toContain('Invoice Print');
    for (const word of ['REGULAR', 'LABOUR', 'From', 'To', 'Copy Type', 'Original', 'Duplicate', 'Triplicate', 'Extra Copy', 'A4', 'A5']) expect(invoice).toContain(word);
    expect(invoice).toContain('data-alt="s"');
    expect(invoice).toContain('data-alt="p"');
    expect(invoice).toContain('href="/invoices"');
    expect(invoice).toContain('Bill list');
    const dc = renderToStaticMarkup(createElement(PrintRange, { kind: 'challan', choices: [] }));
    expect(dc).toContain('DC Print');
    expect(dc).not.toContain('REGULAR');
  });
});
