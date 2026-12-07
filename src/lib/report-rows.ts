/**
 * What the builders of Durga's reports share (specs/durga-report-plan.md): the head the server gives
 * every report, Durga's one order of names and codes and ranges over it, figures as words, groups
 * and rows of sums. Every sum is made by billing-math. Pure, and the server's alone.
 */
import { sumKg, sumPaise } from './billing-math';
import { decimalToPaise, formatPaise } from './money';
import { productName } from './products';
import type { ReportColumn, ReportDoc, ReportRow } from './report-doc';
import type { StudItem } from './schemas/masters';
import type { ReportParty } from './schemas/reports';

/** What the server knows of a report before its rows: whose it is, what was asked for, and the day. */
export interface ReportHead {
  company: { name: string; address: string | null };
  scope: string;
  printed: string;
}

export const text = (head: string, width: number, wrap = false): ReportColumn => ({ head, width, align: 'left', ...(wrap ? { wrap } : {}) });
export const figure = (head: string, width: number): ReportColumn => ({ head, width, align: 'right' });
export const TOTAL = { total: 'Total', grand: 'Grand Total' } as const;
export const blank = (cells: number): string[] => Array.from({ length: cells }, () => '');

/** A report with nothing in it has no rows and no notes, so its page says No Records Found. */
export function finish(title: string, head: ReportHead, columns: readonly ReportColumn[], rows: readonly ReportRow[], grand: ReportRow | null, notes: readonly string[]): ReportDoc {
  return rows.length === 0 ? { title, ...head, columns, rows: [], notes: [] } : { title, ...head, columns, rows: grand ? [...rows, grand] : rows, notes };
}

/** 'Bills: 4', and what was listed but not counted: 'Bills: 4. Cancelled, not counted: 1'. */
export const notCounted = (what: string, counted: number, left: number, why: string): string =>
  left > 0 ? `${what}: ${counted}. ${why}: ${left}` : `${what}: ${counted}`;

export interface Parties {
  code: (id: string) => string;
  name: (id: string) => string;
  /** The heading of a party's group; `otherwise` for a party not in the list. */
  heading: (id: string, otherwise: string) => string;
  /** The order of the groups. */
  order: readonly string[];
}

/** The parties of a report as they are today, found by id. */
export function partiesOf(parties: readonly ReportParty[]): Parties {
  const byId = new Map(parties.map((party) => [party.id, party]));
  return {
    code: (id) => byId.get(id)?.party_code ?? '',
    name: (id) => byId.get(id)?.name ?? '',
    heading: (id, otherwise) => {
      const party = byId.get(id);
      return party ? partyHeading(party) : otherwise;
    },
    order: parties.map((party) => party.id),
  };
}

const ORDER = new Intl.Collator('en-IN', { sensitivity: 'base', numeric: true });

/** Durga's order of names and codes: capitals and accents count for nothing, numbers go in number order. */
export const byText = (a: string, b: string): number => ORDER.compare(a, b);

/** The entries from From to To, both kept, found by id; null when one is missing or From comes after To. */
export function pickRange<T>(sorted: readonly T[], fromId: string, toId: string, idOf: (entry: T) => string): T[] | null {
  const from = sorted.findIndex((entry) => idOf(entry) === fromId);
  const to = sorted.findIndex((entry) => idOf(entry) === toId);
  return from < 0 || to < 0 || from > to ? null : sorted.slice(from, to + 1);
}

/** Compares by each key in turn: ISO dates, years and numbers as they are. */
export function compareBy<T>(...keys: ((entry: T) => string | number)[]): (a: T, b: T) => number {
  return (a, b) => {
    for (const key of keys) {
      const [x, y] = [key(a), key(b)];
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  };
}

/** '1239' → '1,239.00' */
export const money = (decimal: string): string => formatPaise(decimalToPaise(decimal));
/** Whole numbers in Indian grouping: 125000 → '1,25,000'. */
export const count = (n: number): string => formatPaise(n * 100).slice(0, -3);
/** Kilograms to three decimals, grouped: '1234.5' → '1,234.500'. */
export function kilos(kg: string): string {
  const [whole = '0', grams = '000'] = sumKg([kg]).split('.');
  return `${count(Number(whole))}.${grams}`;
}
/** The sum of each figure across rows of paise. */
export const columnSums = (rows: readonly (readonly number[])[], figures: number): number[] =>
  Array.from({ length: figures }, (_, i) => sumPaise(rows.map((row) => row[i] ?? 0)));

export const partyHeading = (party: Pick<ReportParty, 'name' | 'party_code'>): string => `${party.name} (${party.party_code})`;
/** A product as the Item Master writes it. */
export const itemName = (product: StudItem): string => productName(product).toUpperCase();
export const deActive = (name: string, active: boolean): string => (active ? name : `${name} (DE-ACTIVE)`);

/** A row of sums: the label in its column, the figures from `from` on. */
export function sumRow(width: number, label: { at: number; text: string }, from: number, figures: readonly string[], tone: 'total' | 'grand'): ReportRow {
  const cells = Array.from({ length: width }, (_, i) => (i === label.at ? label.text : (figures[i - from] ?? '')));
  return { cells, tone };
}

/** Entries by key, each list in the order they came; an entry without a key is left out. */
export function bucket<T>(entries: readonly T[], keyOf: (entry: T) => string | null): Map<string, T[]> {
  const found = new Map<string, T[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    if (key === null) continue;
    const list = found.get(key);
    if (list) list.push(entry);
    else found.set(key, [entry]);
  }
  return found;
}

/** Entries in groups: the keys of `order` first, in that order; any other key after them, as it came. */
export function grouped<T>(entries: readonly T[], keyOf: (entry: T) => string, order: readonly string[]): { key: string; entries: T[] }[] {
  const found = bucket(entries, keyOf);
  const keys = new Set([...order.filter((key) => found.has(key)), ...found.keys()]);
  return [...keys].map((key) => ({ key, entries: found.get(key) ?? [] }));
}
