/**
 * Durga's Pending Details (specs/durga-order-plan.md): the lines a party's orders or challans have left,
 * as GET /api/pending gives them, and how her Delivery Challan and Sales Invoice offer them. Pure.
 */
import { dmy, unitWord } from './durga-text';
import { shortBillNo } from './entry-mode';
import type { Option } from './master-search';
import { rateText } from './money';
import type { PendingRow } from './schemas/orders';

const upper = (text: string): string => text.trim().toUpperCase();

/** No | Date | Item Code | Description | Qty | Pending | Rate | Unit | Order No (or DC No). */
export const pendingCells = (row: PendingRow, today: string): string[] => [
  row.ref_no, dmy(row.ref_date), row.item_code, row.description, row.quantity, row.pending, rateText(row.unit_rate), unitWord(row.billing_unit), shortBillNo(row.doc_no, today),
];

/** A pending line in the Item Code box: its code, then what tells it from another of the same item. */
export const pendingOption = (row: PendingRow): Option<PendingRow> =>
  ({ key: row.source_id, label: row.item_code, detail: `${row.description} · ${row.ref_no} · ${row.pending} ${unitWord(row.billing_unit)}`, value: row });

/** Those the grid does not have yet. */
export const pendingLeft = (rows: readonly PendingRow[], held: readonly (string | null | undefined)[]): PendingRow[] => rows.filter((row) => !held.includes(row.source_id));

/** The Ref Nos to choose from, each once. */
export const pendingRefs = (rows: readonly PendingRow[]): string[] => [...new Set(rows.map((row) => upper(row.ref_no)))];

/** Those of the Ref No typed (all, when none is) whose code or description has the words in it. */
export const pendingMatches = (rows: readonly PendingRow[], refNo: string, words: string): PendingRow[] =>
  rows.filter((row) => ['', upper(row.ref_no)].includes(upper(refNo)) && `${row.item_code} ${row.description}`.toUpperCase().includes(upper(words)));

/** A quantity is at most 8 digits and 6 decimals, which a number holds exactly enough to compare. */
export const tooMany = (quantity: string, row: Pick<PendingRow, 'pending'>): boolean => Number(quantity) > Number(row.pending);
