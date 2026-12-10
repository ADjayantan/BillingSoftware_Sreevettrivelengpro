/**
 * What Durga's Customer Order and Delivery Challan share (specs/durga-order-plan.md): the entry row an
 * item is typed into, the grid under it, and the checks between the two. What an item puts on a line
 * is bill-form.ts's, as on a bill. Pure.
 */
import { BillingMathError } from './billing-math';
import { blankLine, pickStud } from './bill-form';
import { dmy, unitWord } from './durga-text';
import { SAY } from './entry-mode';
import { formatPaise, rateText, trimZeros } from './money';
import { goodsPaise } from './order-draft';
import type { StudItem } from './schemas/masters';

/** The product of a line. `gst` is null on a saved line: what was typed then is the order's own. */
export interface GoodsItem {
  id: string;
  code: string;
  hsn: string;
  gst: string | null;
  unit: 'pcs' | 'kg';
}

/** The line of a party's order that a challan's line delivers. */
export interface GoodsSource {
  id: string;
  /** Whose order it is. */
  party: string;
  no: string;
  date: string;
  /** What was ordered. */
  quantity: string;
}

export interface GoodsLine {
  key: number;
  /** The saved line this one is; null for a new one. */
  id: string | null;
  item: GoodsItem;
  /** A challan's line in ORDER mode; null in DIRECT, and on an order. */
  source: GoodsSource | null;
  description: string;
  quantity: string;
  rate: string;
  refNo: string;
  refDate: string;
}

/** The entry row: a line being typed, or (`key`) one of the grid being changed. */
export interface GoodsEntry extends Omit<GoodsLine, 'key' | 'id' | 'item'> {
  key: number | null;
  /** Durga's Order Mode; an order has only DIRECT. */
  mode: 'DIRECT' | 'ORDER';
  item: GoodsItem | null;
  /** The words in the Item Code box. */
  code: string;
}

export const blankEntry = (refDate: string): GoodsEntry => ({ key: null, mode: 'DIRECT', source: null, item: null, code: '', description: '', quantity: '', rate: '', refNo: '', refDate });

/** Nothing typed: the Ref No and its date stay from line to line, so they do not count. */
export const isBlankEntry = (entry: GoodsEntry): boolean =>
  entry.key === null && [entry.code, entry.description, entry.quantity, entry.rate].every((text) => text.trim() === '');

export function takeStud(entry: GoodsEntry, stud: StudItem): GoodsEntry {
  const { hsn, gst, unit, text, rate } = pickStud(blankLine(0, 'supply'), stud, 'supply');
  return { ...entry, source: null, item: { id: stud.id, code: stud.sku_code, hsn, gst, unit }, code: stud.sku_code, description: text, rate: rate === '' ? '' : rateText(rate) };
}

/** Words typed over an item are no longer that item, nor its rate. */
export const typeCode = (entry: GoodsEntry, code: string): GoodsEntry => ({ ...entry, ...(entry.item ? { item: null, source: null, description: '', rate: '' } : {}), code });
export const typeDescription = (entry: GoodsEntry, description: string): GoodsEntry => ({ ...entry, ...(entry.item ? { item: null, source: null, code: '', rate: '' } : {}), description });

/** Another Ref No is another order's: its line goes, and the Ref No alone stays. */
export function typeRefNo(entry: GoodsEntry, typed: string): GoodsEntry {
  const refNo = typed.toUpperCase();
  return entry.source && refOf(refNo) !== refOf(entry.refNo) ? { ...blankEntry(entry.refDate), key: entry.key, mode: entry.mode, refNo } : { ...entry, refNo };
}

/** The boxes of the entry row a check can send the cursor to. */
export type EntryBox = 'refNo' | 'refDate' | 'code' | 'quantity' | 'rate';

/** Each screen's own words (Durga's two differ). */
export interface EntryWords {
  refNo: string;
  refDate: string;
  item: string;
  quantity: string;
  pieces: string;
  rate: string;
  rateDecimals: string;
  twice: string;
}

/** What both of Durga's screens ask of a line. */
export const ENTRY_SAY = {
  item: SAY.checkItem,
  quantity: 'Enter Order Quantity',
  rate: SAY.enterRate,
  twice: 'Selected Item Already added',
  // StudFlow's own.
  refDate: 'Enter the Ref Date',
  pieces: 'Pieces must be whole',
  rateDecimals: 'A rate has at most 2 decimals, like 42.50',
} as const satisfies Omit<EntryWords, 'refNo'>;

/** A date as the routes take it: a year typed short ('0026') is a slip. */
export const isDate = (text: string): boolean => /^20\d\d-\d\d-\d\d$/.test(text);

export const refOf = (text: string): string => text.trim().toUpperCase();
/** A number the routes take, above 0. */
export const isNumber = (text: string, whole: number, scale: number): boolean => new RegExp(`^\\d{1,${whole}}(\\.\\d{1,${scale}})?$`).test(text) && /[1-9]/.test(text);

/** What the entry row still lacks before it goes to the grid, and where the cursor goes; null when nothing. */
export function entryProblem(entry: GoodsEntry, lines: readonly GoodsLine[], words: EntryWords): { box: EntryBox; say: string } | null {
  const refNo = refOf(entry.refNo);
  if (refNo === '') return { box: 'refNo', say: words.refNo };
  if (!isDate(entry.refDate)) return { box: 'refDate', say: words.refDate };
  const item = entry.item;
  if (!item) return { box: 'code', say: words.item };
  const quantity = entry.quantity.trim();
  if (!isNumber(quantity, 8, 6)) return { box: 'quantity', say: words.quantity };
  if (item.unit === 'pcs' && !/^\d+$/.test(quantity)) return { box: 'quantity', say: words.pieces };
  const rate = entry.rate.trim();
  if (!isNumber(rate, 11, 2)) return { box: 'rate', say: isNumber(rate, 11, 12) ? words.rateDecimals : words.rate };
  const { source } = entry;
  // Two orders may ask for the same item on the same Ref No: in ORDER mode it is the order's line that counts.
  const same = (line: GoodsLine): boolean => (source ? line.source?.id === source.id : line.source === null && line.item.id === item.id && line.refNo === refNo);
  if (lines.some((line) => line.key !== entry.key && same(line))) return { box: 'code', say: words.twice };
  return null;
}

/** The grid with the entry row's line in it: in its own place, or at the end. Only after entryProblem. */
export function putLine(lines: readonly GoodsLine[], entry: GoodsEntry): GoodsLine[] {
  if (!entry.item) throw new Error('putLine is called only after entryProblem');
  const { item, source, description, refDate } = entry;
  const typed = { item, source, description, quantity: entry.quantity.trim(), rate: entry.rate.trim(), refNo: refOf(entry.refNo), refDate };
  if (lines.some((line) => line.key === entry.key)) return lines.map((line) => (line.key === entry.key ? { ...line, ...typed } : line));
  return [...lines, { key: Math.max(0, ...lines.map((line) => line.key)) + 1, id: null, ...typed }];
}

/** The entry row after its line has gone to the grid: empty, with the Ref No and its date for the next. */
export const nextEntry = (entry: GoodsEntry): GoodsEntry => ({ ...blankEntry(entry.refDate), mode: entry.mode, refNo: refOf(entry.refNo) });

/** A line brought back to the entry row, to be changed. */
export const entryOf = ({ key, item, source, description, quantity, rate, refNo, refDate }: GoodsLine): GoodsEntry =>
  ({ key, mode: source ? 'ORDER' : 'DIRECT', source, item, code: item.code, description, quantity, rate, refNo, refDate });

/** The grid without that line. */
export const takeLine = (lines: readonly GoodsLine[], key: number): GoodsLine[] => lines.filter((line) => line.key !== key);

/** What a line comes to; '' for one of a bill's whose rate is finer than a paisa. */
function valueOf({ item, quantity, rate }: GoodsLine): string {
  try {
    return formatPaise(goodsPaise({ billing_unit: item.unit, quantity, rate }));
  } catch (error) {
    if (error instanceof BillingMathError) return '';
    throw error;
  }
}

/** Durga's grid: Item Code | Item Description | Qty | Rate | Value | Unit | Ref.No | Ref. Date. */
export const goodsCells = (line: GoodsLine): string[] =>
  [line.item.code, line.description, trimZeros(line.quantity), rateText(line.rate), valueOf(line), unitWord(line.item.unit), line.refNo, line.refDate && dmy(line.refDate)];

/** The lines as the routes take them (schemas/orders.ts). */
export const sentGoods = (lines: readonly GoodsLine[]) =>
  lines.map(({ id, item, description, quantity, rate, refNo, refDate }) => ({
    id, stud_item_id: item.id, description, hsn_sac: item.hsn, billing_unit: item.unit, quantity, rate, ref_no: refNo, ref_date: refDate,
  }));
