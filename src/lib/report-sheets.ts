/**
 * The pages of Durga's reports (specs/durga-report-plan.md), drawn with the bill's pen (sheet.ts):
 * A4 upright; the company, the title and what was asked for at the top of every page, the column
 * heads on a tinted band under them; the rows running on to as many pages as they need; the day
 * and the page at the foot. The screen shows these pages, the printer prints them and the PDF is
 * made from them, so the three never differ. Units of the frame, 100 wide. Pure.
 */
import type { ReportDoc, ReportRow } from './report-doc';
import { REPORT_SAY } from './report-words';
import { FRAME, Pen, type Ink, type Sheet } from './sheet';
import { textWidth, wrap, type Face } from './text-width';

/** Between a column's edge and its words. */
const PAD = 0.4;
const BODY = 1.45;
const TABLE_PAD = 0.85;
const TABLE_ROW = 3.35;
const RULE = 0.09;
const BAND = 11.6;
/** The rows start under the band of column heads and end above the foot. */
const TOP = 14.8;
const END = 142.4;
/** A row of one line is ROW high, its base line BASE under its top; each further line adds STEP. */
const ROW = 2.5;
const BASE = 1.8;
const STEP = 1.9;
/** Lines of a wrapped cell: the last of them takes the rest, in smaller or narrower letters. */
const MOST = 3;
/** A text that fits its column in letters this much smaller stays one line, so rows stay one high. */
const SQUEEZE = 0.8;

interface Place {
  head: string;
  left: number;
  right: number;
  align: 'left' | 'right';
  wrap: boolean;
  pad: number;
}

interface Block {
  height: number;
  ruled?: true;
  /** A group's heading stays on the page of the row under it. */
  keep: boolean;
  draw: (pen: Pen, top: number) => void;
}

const at = (place: Place): number => (place.align === 'right' ? place.right - place.pad : place.left + place.pad);
const room = (place: Place): number => place.right - place.left - 2 * place.pad;
const heightOf = (lines: number): number => ROW + STEP * (Math.max(1, lines) - 1);

/** The columns side by side from the left edge, their shares stretched to the whole width. */
function placesOf(doc: ReportDoc): Place[] {
  const total = doc.columns.reduce((sum, column) => sum + column.width, 0) || 1;
  const pad = doc.layout === 'master-table' ? TABLE_PAD : PAD;
  let left = 0;
  return doc.columns.map((column) => {
    const right = left + (column.width * FRAME.width) / total;
    const place: Place = { head: column.head, left, right, align: column.align, wrap: column.wrap === true, pad };
    left = right;
    return place;
  });
}

/** Where the figures start: their first column, else the last column. */
function figuresFrom(places: readonly Place[]): number {
  const first = places.findIndex((place) => place.align === 'right');
  return first >= 0 ? first : places.length - 1;
}

/** One line, or up to three in a wrapped column, the third taking whatever is left. */
function linesOf(text: string, place: Place, face: Face, squeeze = SQUEEZE): string[] {
  if (!place.wrap || textWidth(text, face, BODY) * squeeze <= room(place)) return [text];
  const lines = wrap(text, face, BODY, room(place));
  return lines.length <= MOST ? lines : [...lines.slice(0, MOST - 1), lines.slice(MOST - 1).join(' ')];
}

/** A sentence across the whole row, on as many lines as it takes. */
function sentence(text: string, ink: Ink): Block {
  const lines = wrap(text, 'regular', BODY, FRAME.width - 2 * PAD);
  return {
    height: heightOf(lines.length),
    keep: false,
    draw: (pen, top) => {
      for (const [k, line] of lines.entries()) pen.text(line, PAD, top + BASE + STEP * k, { size: BODY, ink });
    },
  };
}

/** Keep a whole master record together. Centre shorter cells beside a wrapped address or code. */
function masterRow(row: ReportRow, places: readonly Place[], keep: boolean): Block {
  const cells = places.map((place, i) => linesOf(row.cells[i] ?? '', place, 'regular', 0.94));
  const height = TABLE_ROW + STEP * (Math.max(1, ...cells.map((lines) => lines.length)) - 1);
  return {
    height, keep, ruled: true,
    draw: (pen, top) => {
      for (const [i, place] of places.entries()) {
        const lines = cells[i]!;
        const first = top + (height - STEP * (lines.length - 1)) / 2 + BODY * 0.26;
        for (const [k, line] of lines.entries()) {
          pen.text(line, at(place), first + STEP * k, { size: BODY, align: place.align, max: room(place) });
        }
      }
      pen.line(0, top + height, FRAME.width, top + height, { weight: RULE });
    },
  };
}

function rowBlock(row: ReportRow, places: readonly Place[]): Block {
  if (row.tone === 'note') return sentence(row.cells[0] ?? '', 'grey');
  if (row.tone === 'group') {
    return {
      height: ROW,
      keep: true,
      draw: (pen, top) => {
        pen.text(row.cells[0] ?? '', PAD, top + BASE, { size: BODY, face: 'bold', ink: 'ink', max: FRAME.width - 2 * PAD });
      },
    };
  }
  const face: Face = row.tone === 'total' || row.tone === 'grand' ? 'bold' : 'regular';
  const figures = figuresFrom(places);
  const from = places[figures]?.left ?? 0;
  const mark = row.mark ?? '';
  // A cancelled row keeps its number, date and party; in place of its figures only the mark.
  const cells = places.map((place, i) => ({ place, lines: mark !== '' && i >= figures ? [] : linesOf(row.cells[i] ?? '', place, face) }));
  const height = heightOf(Math.max(1, ...cells.map(({ lines }) => lines.length)));
  return {
    height,
    keep: false,
    draw: (pen, top) => {
      if (row.tone === 'total') pen.line(from + PAD, top, FRAME.width - PAD, top);
      if (row.tone === 'grand') {
        pen.line(0, top, FRAME.width, top);
        pen.line(0, top + height, FRAME.width, top + height);
      }
      for (const { place, lines } of cells) {
        for (const [k, line] of lines.entries()) {
          pen.text(line, at(place), top + BASE + STEP * k, { size: BODY, face, align: place.align, max: room(place) });
        }
      }
      if (mark !== '') {
        pen.text(mark, (from + FRAME.width) / 2, top + BASE, { size: BODY, face: 'bold', ink: 'red', align: 'center', max: FRAME.width - from - 2 * PAD });
      }
    },
  };
}

const NOTHING: Block = {
  height: 6,
  keep: false,
  draw: (pen, top) => {
    pen.text(REPORT_SAY.none, FRAME.width / 2, top + 4, { size: BODY, face: 'bold', align: 'center' });
  },
};

function head(pen: Pen, doc: ReportDoc, places: readonly Place[]): void {
  const middle = FRAME.width / 2;
  const wide = FRAME.width - 4;
  pen.text(doc.company.name, middle, 2.6, { size: 2.5, face: 'bold', align: 'center', max: wide });
  if (doc.company.address) pen.text(doc.company.address, middle, 4.9, { size: 1.35, ink: 'grey', align: 'center', max: wide });
  pen.text(doc.title, middle, 8.1, { size: 1.9, face: 'bold', ink: 'ink', align: 'center', max: wide });
  pen.text(doc.scope, middle, 10.4, { size: 1.35, align: 'center', max: wide });
  pen.box(0, BAND, FRAME.width, TOP - BAND, { fill: 'tint', stroke: null });
  pen.line(0, BAND, FRAME.width, BAND);
  pen.line(0, TOP, FRAME.width, TOP);
  const size = doc.layout === 'master-table' ? BODY : 1.3;
  for (const place of places) pen.text(place.head, at(place), 13.65, { size, face: 'bold', align: place.align, max: room(place) });
}

function foot(pen: Pen, doc: ReportDoc, page: number, pages: number): void {
  pen.line(0, END, FRAME.width, END);
  pen.text(`Printed on ${doc.printed}`, PAD, 144.4, { size: 1.25, ink: 'grey' });
  pen.text(`Page ${page} of ${pages}`, FRAME.width - PAD, 144.4, { size: 1.25, ink: 'grey', align: 'right' });
}

/** The pages of a report, as many as its rows need; one saying "No Records Found" when it has none. */
export function reportSheets(doc: ReportDoc): Sheet[] {
  const places = placesOf(doc);
  const table = doc.layout === 'master-table';
  const rows = doc.rows.map((row, i) => table
    ? masterRow(row, places, i === doc.rows.length - 1 && doc.notes.length > 0)
    : rowBlock(row, places));
  const blocks = [
    ...(rows.length ? rows : [NOTHING]),
    ...doc.notes.map((note) => sentence(note, 'grey')),
  ];
  let page: { block: Block; y: number }[] = [];
  const pages = [page];
  let y = TOP;
  for (const [i, block] of blocks.entries()) {
    const needs = block.height + (block.keep ? (blocks[i + 1]?.height ?? 0) : 0);
    if (page.length > 0 && y + needs > END + 1e-9) {
      page = [];
      pages.push(page);
      y = TOP;
    }
    page.push({ block, y });
    y += block.height;
  }
  return pages.map((placed, i) => {
    const pen = new Pen();
    head(pen, doc, places);
    let bottom = TOP;
    for (const { block, y: top } of placed) {
      block.draw(pen, top);
      if (block.ruled) bottom = top + block.height;
    }
    // One continuous rule per boundary, stopping before the count or empty message.
    if (table) {
      for (const x of [0, ...places.map((place) => place.right)]) {
        pen.line(x, BAND, x, bottom, { weight: RULE });
      }
    }
    foot(pen, doc, i + 1, pages.length);
    return { key: `report-${i + 1}`, label: `${doc.title}, page ${i + 1} of ${pages.length}`, ops: pen.ops };
  });
}
