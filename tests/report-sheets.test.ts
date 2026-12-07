// The pages of Durga's reports (specs/durga-report-plan.md, task 3): drawn with the bill's pen, every
// mark on the paper, nothing covered or crossed out, the head on every page, every entry said once.
import { describe, expect, it } from 'vitest';
import { durgaDate, type ReportColumn, type ReportDoc, type ReportRow } from '@/lib/report-doc';
import { reportSheets } from '@/lib/report-sheets';
import { FRAME, type Sheet, type TextOp } from '@/lib/sheet';
import { problems, read, said, times } from './support/sheet-problems';

const REGISTER: ReportColumn[] = [
  { head: 'S.No', width: 4, align: 'left' },
  { head: 'Invoice No', width: 12.5, align: 'left' },
  { head: 'Date', width: 8.5, align: 'left' },
  { head: 'Code', width: 6, align: 'left' },
  { head: 'Party Name', width: 18, align: 'left', wrap: true },
  { head: 'Taxable', width: 10.5, align: 'right' },
  { head: 'CGST', width: 8.5, align: 'right' },
  { head: 'SGST', width: 8.5, align: 'right' },
  { head: 'IGST', width: 8.5, align: 'right' },
  { head: 'R.Off', width: 5, align: 'right' },
  { head: 'Net Amount', width: 10, align: 'right' },
];
const number = (n: number): string => `INV/26-27/${String(n).padStart(4, '0')}`;
const bill = (n: number, over: { name?: string; net?: string } = {}): ReportRow => ({
  cells: [String(n), number(n), '07/12/2026', 'K001', over.name ?? `KAVIN FORGE ${n}`, '1,00,000.00', '9,000.00', '9,000.00', '', '0.00', over.net ?? '1,18,000.00'],
});
const long = (word: string, length: number): string => Array.from({ length: Math.ceil(length / (word.length + 1)) }, () => word).join(' ').slice(0, length).trim();
const doc = (rows: ReportRow[], over: Partial<ReportDoc> = {}): ReportDoc => ({
  title: 'SALES REGISTER REPORT (BILL STATEMENT)',
  company: { name: 'SRI MURUGAN ENGINEERING WORKS', address: '12, Practice Street, Coimbatore 641001' },
  scope: 'From 01/12/2026 To 07/12/2026',
  printed: '07/12/2026',
  columns: REGISTER,
  rows,
  notes: [],
  ...over,
});
const grand: ReportRow = { cells: ['', '', '', '', 'Grand Total', '3,45,67,890.12', '31,11,110.11', '31,11,110.11', '1,11,11,110.00', '-0.49', '3,45,67,890.00'], tone: 'grand' };
const group = (name: string): ReportRow => ({ cells: [name], tone: 'group' });
const total: ReportRow = { cells: ['', '', '', '', 'Total', '1,00,000.00', '9,000.00', '9,000.00', '', '0.00', '1,18,000.00'], tone: 'total' };

const HARD: Record<string, ReportDoc> = {
  'three pages of bills': doc(Array.from({ length: 130 }, (_, i) => bill(i + 1))),
  'big figures': doc([bill(1, { net: '14,04,422.00' }), grand]),
  'a party name of 120 letters': doc([bill(1, { name: long('KAVIN FORGE AND STUD WORKS', 120) }), bill(2)]),
  'a party name too long for three lines': doc([bill(1, { name: long('KAVIN FORGE AND STUD WORKS', 400) })]),
  'groups, one where a page ends': doc([
    ...Array.from({ length: 47 }, (_, i) => bill(i + 1)),
    group('PARTY ONE (K001)'), bill(48), total,
    group('PARTY TWO (M001)'), bill(49), bill(50), total, grand,
  ]),
  nothing: doc([]),
  // Its figures are given, to prove that the pages leave them out.
  'a cancelled bill': doc([bill(1), { cells: ['2', number(2), '07/12/2026', 'K001', 'KAVIN FORGE', '2,05,000.00', '18,450.00', '18,450.00', '', '0.00', '2,41,900.00'], mark: 'CANCELLED' }]),
  'notes after the Grand Total': doc([bill(1), grand], { notes: ['Cancelled bills are listed and not counted.', long('Party names are as on each bill.', 300)] }),
  'no address, a long scope': doc([bill(1)], { company: { name: long('SRI MURUGAN ENGINEERING WORKS', 140), address: null }, scope: long('PARTY NAME ANNAI STEELS To MURUGAN BOLTS (2026-27)', 260) }),
};

const body = (op: TextOp): boolean => op.y > 15 && op.y < 142;
/** The lines in the Party Name column (31 to 49) of the first bill: the second bill's name is one line. */
const nameLines = (sheet: Sheet): TextOp[] => read(sheet).filter((op) => body(op) && op.x >= 31 && op.x < 49 && op.text !== 'KAVIN FORGE 2');

describe('the pages of a report', () => {
  for (const [name, report] of Object.entries(HARD)) {
    it(`${name}: nothing off the paper, nothing covered, nothing crossed out`, () => {
      const sheets = reportSheets(report);
      expect(sheets.length).toBeGreaterThan(0);
      for (const sheet of sheets) expect(problems(sheet), sheet.label).toEqual([]);
    });

    it(`${name}: the head and the foot on every page`, () => {
      const sheets = reportSheets(report);
      sheets.forEach((sheet, i) => {
        const page = said([sheet]).replace(/\s+/g, '');
        for (const text of [report.title, report.company.name, report.scope, `Printed on ${report.printed}`, `Page ${i + 1} of ${sheets.length}`]) {
          expect(page, `${sheet.label}: ${text}`).toContain(text.replace(/\s+/g, ''));
        }
        for (const column of report.columns) expect(times([sheet], column.head), column.head).toBeGreaterThanOrEqual(1);
        expect(sheet.key).toBe(`report-${i + 1}`);
        expect(sheet.label).toBe(`${report.title}, page ${i + 1} of ${sheets.length}`);
      });
    });
  }

  it('runs on to as many pages as it needs, each entry once', () => {
    const sheets = reportSheets(HARD['three pages of bills']!);
    expect(sheets).toHaveLength(3);
    for (let n = 1; n <= 130; n += 1) expect(times(sheets, number(n)), number(n)).toBe(1);
  });

  it('wraps a long name to at most three lines and loses none of it', () => {
    const name = long('KAVIN FORGE AND STUD WORKS', 120);
    const sheets = reportSheets(HARD['a party name of 120 letters']!);
    expect(said(sheets).replace(/\s+/g, '')).toContain(name.replace(/\s+/g, ''));
    const lines = nameLines(sheets[0]!);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(3);
    const longer = long('KAVIN FORGE AND STUD WORKS', 400);
    const most = reportSheets(HARD['a party name too long for three lines']!);
    expect(nameLines(most[0]!)).toHaveLength(3);
    expect(said(most).replace(/\s+/g, '')).toContain(longer.replace(/\s+/g, ''));
  });

  it('keeps a name a little too long for its column on one line, in smaller letters', () => {
    // 'SAKTHI AUTO COMPONENTS' is about 20.4 wide in 1.45 letters; the column has 17.2.
    const [sheet] = reportSheets(doc([bill(1, { name: 'SAKTHI AUTO COMPONENTS' }), bill(2)]));
    const lines = nameLines(sheet!);
    expect(lines.map((op) => op.text)).toEqual(['SAKTHI AUTO COMPONENTS']);
    expect(lines[0]!.size).toBeLessThan(1.45);
    expect(lines[0]!.size).toBeGreaterThanOrEqual(1.45 * 0.8);
  });

  it("never leaves a group's heading at the foot of a page", () => {
    const sheets = reportSheets(HARD['groups, one where a page ends']!);
    expect(sheets.length).toBe(2);
    for (const sheet of sheets) {
      const texts = read(sheet).filter(body);
      for (const heading of texts.filter((op) => op.text.startsWith('PARTY '))) {
        expect(heading.face).toBe('bold');
        expect(texts.some((op) => op.y > heading.y + 1), `${heading.text} on ${sheet.label}`).toBe(true);
      }
    }
    expect(times(sheets, 'PARTY ONE')).toBe(1);
    expect(times(sheets, 'Grand Total')).toBe(1);
  });

  it('says "No Records Found" on one page when there is nothing', () => {
    const sheets = reportSheets(HARD.nothing!);
    expect(sheets).toHaveLength(1);
    expect(said(sheets)).toContain('No Records Found');
  });

  it('marks a cancelled bill in red over its figures, and draws none of them', () => {
    const [sheet] = reportSheets(HARD['a cancelled bill']!);
    const mark = read(sheet!).filter((op) => op.text === 'CANCELLED');
    expect(mark).toHaveLength(1);
    expect(mark[0]!.ink).toBe('red');
    expect(mark[0]!.x).toBeGreaterThan(48); // where the figures start, after the party's name
    expect(times([sheet!], '1,18,000.00')).toBe(1); // the first bill's
    for (const figure of ['2,05,000.00', '18,450.00', '2,41,900.00']) expect(times([sheet!], figure), figure).toBe(0);
    expect(times([sheet!], number(2))).toBe(1); // still listed, with its number
  });

  it('puts the notes after the Grand Total, in full', () => {
    const report = HARD['notes after the Grand Total']!;
    const sheets = reportSheets(report);
    const last = read(sheets.at(-1)!);
    const grandAt = last.find((op) => op.text === 'Grand Total')!.y;
    const noteAt = last.find((op) => op.text.startsWith('Cancelled bills'))!.y;
    expect(noteAt).toBeGreaterThan(grandAt);
    for (const note of report.notes) expect(said(sheets).replace(/\s+/g, '')).toContain(note.replace(/\s+/g, ''));
  });

  it('keeps the figures in their columns, right against the edge', () => {
    const [sheet] = reportSheets(HARD['big figures']!);
    const net = read(sheet!).find((op) => op.text === '14,04,422.00')!;
    expect(net.x + net.width).toBeCloseTo(FRAME.width - 0.4, 5);
  });
});

describe("Durga's dates", () => {
  it('are day, month and year', () => {
    expect(durgaDate('2026-12-07')).toBe('07/12/2026');
    expect(durgaDate('2027-03-31')).toBe('31/03/2027');
  });
});
