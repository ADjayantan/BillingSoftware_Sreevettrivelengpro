/**
 * Durga's Delivery Challan before its bill (specs/durga-order-plan.md, task 5): her words, the entry row
 * in both Order Modes, the checks before Save, what goes to the cloud and what Find opens. As
 * order-form.ts, the checks are written out here and the route has the last word. Pure.
 */
import { dmy } from './durga-text';
import { SAY, foundWords, seriesNumberOf, shortBillNo } from './entry-mode';
import * as g from './goods-entry';
import { addDays } from './india';
import { rateText, trimZeros } from './money';
import { tooMany } from './pending';
import type { ChallanFound, ChallanInput, ChallanRow, PendingRow } from './schemas/orders';
import type { RateParty } from './schemas/rates';

export const DC_SAY = {
  ...g.ENTRY_SAY,
  refNo: 'Enter Ref Number for this Entry',
  enterNumber: 'Enter DC No',
  editFirst: 'Item Modification only in Edit Mode. Click Edit',
  // From a customer's order.
  noPending: 'No Pending Customer Orders',
  unknownRef: 'Ref No not found in Pending Customer Order list',
  orderItem: 'Check Item Code for this Order',
  tooMany: 'Quantity is Higher than Pending Quantity',
  // Durga says "& Stock": StudFlow keeps no stock on a challan.
  saveAsk: SAY.saveAsk,
  saved: 'Delivery Challan Saved successfully',
  notSaved: 'Delivery Challan Not Saved',
  updateAsk: SAY.updateAsk,
  modified: 'Delivery Challan Modified successfully',
  notModified: 'Delivery Challan Not Modified',
  // Delete cancels: GST keeps every number, so Durga's "Deleted" would not be true.
  deleteAsk: 'Are you Sure To Cancel This Challan. The number stays',
  deleted: 'Delivery Challan Cancelled successfully',
  notDeleted: 'Delivery Challan Not Deleted',
  // StudFlow's own.
  party: 'Choose the party',
  otherParty: 'The items of the other party’s order are taken off',
  date: 'Enter the DC Date',
  futureDate: 'The DC Date cannot be after today',
  oldDate: 'A challan is dated today or up to 31 days back',
  noItems: 'Enter the items of this challan',
  // Challans are kept in the cloud, not on this PC.
  needsInternet: 'The Delivery Challan needs the internet',
  notYet: 'This party is not in the cloud yet. Wait until the internet is back',
  notFound: 'No challan has this number',
  noChallans: 'No challan found',
  clearAsk: 'Clear this challan? It has not been saved.',
} as const satisfies g.EntryWords & Record<string, string>;

/** "Delivery Challan Saved successfully. DC No. 0014" */
export const saidChallan = (words: string, dcNo: string, today: string): string => `${words}. DC No. ${shortBillNo(dcNo, today)}`;

// ---- The entry row ----------------------------------------------------------

/** Where a check can send the cursor. */
export type ChallanBox = 'party' | 'date' | 'mode' | g.EntryBox;

/** What was chosen in one mode is nothing in the other. */
export const typeMode = (entry: g.GoodsEntry, mode: g.GoodsEntry['mode']): g.GoodsEntry =>
  mode === entry.mode ? entry : { ...g.blankEntry(entry.refDate), key: entry.key, mode, refNo: entry.refNo };

/** A pending line of the party's order in the entry row: all that is left of it. */
export const takePending = (entry: g.GoodsEntry, row: PendingRow, partyId: string): g.GoodsEntry => ({
  ...entry,
  mode: 'ORDER',
  source: { id: row.source_id, party: partyId, no: row.doc_no, date: row.doc_date, quantity: row.quantity },
  item: { id: row.stud_item_id, code: row.item_code, hsn: row.hsn_sac, gst: null, unit: row.billing_unit },
  code: row.item_code,
  description: row.description,
  quantity: row.pending,
  rate: rateText(row.unit_rate),
  refNo: g.refOf(row.ref_no),
  refDate: row.ref_date,
});

/** What the entry row still lacks. `pending`: what the party's orders have left, null while that is not here. */
export function entryProblem(entry: g.GoodsEntry, lines: readonly g.GoodsLine[], pending: readonly PendingRow[] | null): { box: ChallanBox; say: string } | null {
  if (entry.mode === 'ORDER' && !entry.source) {
    const refNo = g.refOf(entry.refNo);
    if (pending?.length === 0) return { box: 'mode', say: DC_SAY.noPending };
    if (refNo === '') return { box: 'refNo', say: DC_SAY.refNo };
    if (pending && !pending.some((row) => g.refOf(row.ref_no) === refNo)) return { box: 'refNo', say: DC_SAY.unknownRef };
    return { box: 'code', say: DC_SAY.orderItem };
  }
  const problem = g.entryProblem(entry, lines, DC_SAY);
  if (problem) return problem;
  const ordered = pending?.find((row) => row.source_id === entry.source?.id);
  return ordered && tooMany(entry.quantity, ordered) ? { box: 'quantity', say: DC_SAY.tooMany } : null;
}

// ---- The challan ------------------------------------------------------------

export interface ChallanForm {
  /** This challan's one id, from its first moment: sent again, it is the same challan. */
  clientId: string;
  party: RateParty | null;
  date: string;
  lines: g.GoodsLine[];
}

export const blankChallan = (clientId: string, today: string): ChallanForm => ({ clientId, party: null, date: today, lines: [] });

/** Durga's Start: nothing chosen or typed, so New and Find work. The date starts as today. */
export const isBlankChallan = (form: ChallanForm): boolean => form.party === null && form.lines.length === 0;

/** The lines of one party's orders are not another's. While a name is typed over (null) they wait. */
export const chooseParty = (form: ChallanForm, party: RateParty | null): ChallanForm =>
  ({ ...form, party, lines: party ? form.lines.filter(({ source }) => source === null || source.party === party.id) : form.lines });

/** The first box, top to bottom, that the route would refuse, with what to say; null when Save may go. */
export function challanProblem(form: ChallanForm, today: string, saved = false): { box: ChallanBox; say: string } | null {
  if (!form.party) return { box: 'party', say: DC_SAY.party };
  if (!saved) {
    if (!g.isDate(form.date)) return { box: 'date', say: DC_SAY.date };
    if (form.date > today) return { box: 'date', say: DC_SAY.futureDate };
    if (form.date < addDays(today, -31)) return { box: 'date', say: DC_SAY.oldDate };
  }
  return form.lines.length === 0 ? { box: 'code', say: DC_SAY.noItems } : null;
}

/** What Update sends: the number, date and party of a saved challan stay. */
export const challanEditBody = (form: ChallanForm): Pick<ChallanInput, 'lines'> => ({
  lines: g.sentGoods(form.lines).map((line, i) => {
    const source = form.lines[i]?.source ?? null;
    return { ...line, order_mode: source ? 'ORDER' : 'DIRECT', order_item_id: source?.id ?? null };
  }),
});

/** What Save sends. */
export function challanNewBody(form: ChallanForm): ChallanInput {
  if (!form.party) throw new Error('challanNewBody is sent only after challanProblem');
  return { client_challan_id: form.clientId, dc_date: form.date, customer_id: form.party.id, ...challanEditBody(form) };
}

/** Durga's grid: an order's columns, then Order Mode | HSN No | Order No | Order Date | Order Qty. */
export const challanCells = (line: g.GoodsLine, today: string): string[] => [
  ...g.goodsCells(line),
  ...(line.source ? ['ORDER', line.item.hsn, shortBillNo(line.source.no, today), dmy(line.source.date), line.source.quantity] : ['DIRECT', line.item.hsn, '', '', '']),
];

// ---- Find -------------------------------------------------------------------

/** A saved challan as it was. A job-work bill's own has the bill's lines, which are only shown. */
export const foundChallan = (found: ChallanFound): ChallanForm => ({
  clientId: found.delivery.id,
  party: found.party,
  date: found.delivery.dc_date,
  lines: found.lines.map((line, i) => ({
    key: i + 1,
    id: line.id,
    item: { id: line.stud_item_id ?? '', code: line.item_code, hsn: line.hsn_sac, gst: null, unit: line.billing_unit },
    source: line.order_item_id === null ? null : { id: line.order_item_id, party: found.party.id, no: line.order_no ?? '', date: line.order_date ?? '', quantity: line.source_qty ?? '' },
    description: line.description,
    quantity: trimZeros(line.quantity),
    rate: rateText(line.rate),
    refNo: line.ref_no ?? '',
    refDate: line.ref_date ?? '',
  })),
});

export function challanFoundWords({ delivery, cancelled, cancellation_reason, bill }: ChallanFound): string {
  if (cancelled) return `Found ${delivery.dc_no}. It is cancelled${cancellation_reason ? `: ${cancellation_reason}` : ''}`;
  return bill ? `Found ${delivery.dc_no}. Its items are changed in bill ${bill.invoice_no}` : foundWords(delivery.dc_no);
}

/** A job-work bill's own challan goes with its bill. */
export const deleteWithBill = (invoiceNo: string): string => `A challan is cancelled with its bill. Open bill ${invoiceNo} to cancel it?`;

/** 'DC/26-27/0014', or a bare number of this financial year ('14'); null for anything else. */
export const challanNumberOf = (text: string, today: string): string | null => seriesNumberOf('DC', text, today);

/** Durga's list: DC No | Date | Code | Party Name. */
export const challanRowCells = (row: ChallanRow, today: string): string[] => [shortBillNo(row.dc_no, today), dmy(row.dc_date), row.party_code ?? '', row.customer.toUpperCase()];
