/**
 * Durga's Payment Entry on the Classic look (specs/durga-payment-plan.md): what the screen finds, shows
 * and sends. The posting is spreadMoney's (billing-math.ts), the one the database makes
 * (private.plan_party_money): Save sends the posting the grid showed, and the database refuses any
 * other. Durga's words (the master prompt's section 7.8); StudFlow's where she has none. Pure.
 */
import {
  NEW_MONEY, outstandingPaise, spreadMoney, sumPaise, summarizePosting, type DueItem, type MoneyPlan, type MoneySource, type PostingSummary,
} from './billing-math';
import { seriesNumberOf, shortBillNo } from './entry-mode';
import { decimalToPaise, formatPaise, paiseToDecimal, parseRupees } from './money';
import { REFERENCE_NEEDED, needsReference, type PayWay } from './pay-ways';
import type { AdvanceAnswer, PartyDues, ReceiptFound, ReceiptInput, ReceiptListRow } from './schemas/receipts';

/** The opening balance's key in a posting, as record_receipt's `shown` names it. */
export const OPENING = 'opening';

export const PAY_SAY = {
  enterNumber: 'Enter Payment No',
  saveAsk: 'Are you Sure To Save',
  saved: 'Payment Entry Saved successfully',
  notSaved: 'Payment Entry Not Saved',
  deleteAsk: 'Are you Sure Delete This Entry',
  deleted: 'Payment Entry Deleted successfully',
  notDeleted: 'Payment Entry Not Deleted',
  posted: 'Payment Advance Post Completed',
  noAdvance: 'No Advance Payment',
  // The database's own refusals (013), which the new look says in easy English (money-in.ts).
  referenceUsed: 'Payment Reference already Entered in Old Entry. Check Payment Ref.',
  billsChanged: 'The bills of this party changed. Look at them again',
  // StudFlow's own. "Nothing is due" is advance_post's own refusal, said before it is asked.
  nothingDue: 'Nothing is due',
  whyDelete: 'Why is it deleted?',
  pickParty: 'Pick the party first',
  enterAmount: 'Enter the Transaction Amount',
  enterDate: 'Enter the Entry Date',
  futureDate: 'The Entry Date cannot be after today',
  finishNew: 'Press Save or Cancel first',
  // Payments are kept in the cloud, not on this PC.
  needsInternet: 'Payment Entry needs the internet',
  notFound: 'No payment has this number',
  noPayments: 'No payment found',
} as const;

/** Durga's ways money comes, in her capitals, with the way StudFlow keeps each (owner, 5 Dec 2026). */
export const PAY_MODES: readonly { mode: PayWay; label: string }[] = [
  { mode: 'cash', label: 'CASH' },
  { mode: 'upi', label: 'UPI' },
  { mode: 'bank_transfer', label: 'NET BANKING' },
  { mode: 'cheque', label: 'CHEQUE / DD' },
  { mode: 'tds', label: 'TDS' },
  { mode: 'other', label: 'OTHERS' },
];

export const modeLabel = (mode: string): string => PAY_MODES.find((one) => one.mode === mode)?.label ?? mode.toUpperCase();

/** 'REC/26-27/0003', or a bare number of this financial year ('3'); null for anything else. */
export const payNumberOf = (text: string, today: string): string | null => seriesNumberOf('REC', text, today);

export const saidSaved = (receiptNo: string, today: string): string => `${PAY_SAY.saved}. Payment No. ${shortBillNo(receiptNo, today)}`;

/** Find: a number opens exactly that payment (the search matches part of one); else the only one found; else the list. */
export function paymentLookup<T extends { receipt_no: string }>(typed: string, rows: readonly T[], today: string): { open: T } | { list: string; say: string | null } {
  const text = typed.trim();
  const number = payNumberOf(text, today);
  if (number !== null) {
    const exact = rows.find((row) => row.receipt_no === number);
    return exact ? { open: exact } : { list: text, say: PAY_SAY.notFound };
  }
  const [only] = rows;
  if (only && rows.length === 1) return { open: only };
  return { list: text, say: rows.length === 0 ? PAY_SAY.noPayments : null };
}

const dmy = (isoDate: string): string => `${isoDate.slice(8, 10)}-${isoDate.slice(5, 7)}-${isoDate.slice(0, 4)}`;
const rupees = (decimal: string): string => formatPaise(decimalToPaise(decimal));
/** Adj. Amt and Adv. Amt stay empty where a payment put nothing, as in Durga's grid. */
const filled = (paise: number): string => (paise === 0 ? '' : formatPaise(paise));
const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

/** What the party owes, in the order money clears it: the opening balance still owed, then the open bills. */
export function dueItems(dues: PartyDues): DueItem[] {
  const opening = decimalToPaise(dues.opening.due);
  return [
    ...(opening > 0 ? [{ key: OPENING, due_paise: opening }] : []),
    ...dues.bills.map((bill) => ({ key: bill.id, due_paise: decimalToPaise(bill.due) })),
  ];
}

const sourcesOf = (dues: PartyDues): MoneySource[] => dues.leftovers.map((one) => ({ key: one.receipt_id, left_paise: decimalToPaise(one.left) }));
/** The figures of a posting for this party: what each item got, from where, and what is left. */
export const postingSummary = (dues: PartyDues, plan: MoneyPlan): PostingSummary => summarizePosting(dueItems(dues), sourcesOf(dues), plan);

/** The posting Save asks for: what the party's older payments left goes first, then the new money. */
export const postingOf = (dues: PartyDues, newPaise: number): MoneyPlan => spreadMoney(dueItems(dues), sourcesOf(dues), newPaise);

/**
 * The posting of the amount as typed. Until there is one, nothing moves: older money is used only
 * with new money (Save) or by Advance Post, so a party picked shows what it owes, untouched.
 */
export function typedPlan(dues: PartyDues, amount: string): MoneyPlan {
  const paise = parseRupees(amount);
  return paise ? postingOf(dues, paise) : { uses: [], kept_paise: 0 };
}

/** The posting as record_receipt is sent it: one line per item that got money. */
export function shownOf(plan: MoneyPlan): ReceiptInput['shown'] {
  const part = (due: string, fresh: boolean): string =>
    paiseToDecimal(sumPaise(plan.uses.filter((use) => use.due === due && (use.source === NEW_MONEY) === fresh).map((use) => use.paise)));
  return {
    lines: [...new Set(plan.uses.map((use) => use.due))].map((due) => ({ due, from_advance: part(due, false), adjusted: part(due, true) })),
    kept: paiseToDecimal(plan.kept_paise),
  };
}

/** A row of Durga's Payment Used Details. */
export interface PayRow {
  /** 'opening', a bill's id, or 'advance'. */
  key: string;
  type: 'OPENING' | 'REGULAR' | 'LABOUR' | 'ADVANCE';
  no: string;
  date: string;
  amount: string;
  /** Recd. Before */
  before: string;
  /** Adj. Amt: this payment's own money. */
  adjusted: string;
  /** Adv. Amt: money older payments left. */
  advance: string;
  balance: string;
}

const kindOf = (billType: string | null): PayRow['type'] => (billType === 'job_work' ? 'LABOUR' : 'REGULAR');
const advanceRow = (no: string, paise: number): PayRow =>
  ({ key: 'advance', type: 'ADVANCE', no, date: '', amount: '', before: '', adjusted: formatPaise(paise), advance: '', balance: '' });

/**
 * Every item due, with what the posting puts on it, then what goes to the advance: this payment's own
 * money it did not place, or after Advance Post what is left of the advance.
 */
export function gridRows(dues: PartyDues, plan: MoneyPlan, advancePost: boolean): PayRow[] {
  const summary = postingSummary(dues, plan);
  const rows = summary.items.map((item): PayRow => {
    const figures = { adjusted: filled(item.adjusted_paise), advance: filled(item.from_advance_paise), balance: formatPaise(item.balance_paise) };
    const bill = dues.bills.find((one) => one.id === item.key);
    return bill
      ? { key: bill.id, type: kindOf(bill.bill_type), no: bill.invoice_no, date: dmy(bill.invoice_date), amount: rupees(bill.grand_total), before: rupees(bill.amount_paid), ...figures }
      : { key: OPENING, type: 'OPENING', no: 'Opening balance', date: '', amount: rupees(dues.opening.amount), before: rupees(dues.opening.cleared), ...figures };
  });
  const advance = advancePost ? summary.advance_left_paise : summary.kept_paise;
  return advance > 0 ? [...rows, advanceRow(advancePost ? 'Left for the next bills' : 'For the next bills', advance)] : rows;
}

/**
 * The line under the grid: "Opening balance and 3 bills cleared · Used 38,618.64 · Kept as advance
 * 11,381.36 · Murugan Engineering Works owes 0.00"; after Advance Post, what it paid and what is left.
 */
export function payFoot(dues: PartyDues, plan: MoneyPlan, advancePost: boolean): string {
  const summary = postingSummary(dues, plan);
  const got = summary.items.filter((item) => item.adjusted_paise > 0 || item.from_advance_paise > 0);
  const cleared = got.filter((item) => item.balance_paise === 0);
  const bills = cleared.filter((item) => item.key !== OPENING).length;
  const clearedWords = [cleared.some((item) => item.key === OPENING) ? 'Opening balance' : '', bills > 0 ? counted(bills, 'bill') : ''].filter(Boolean).join(' and ');
  const part = got.find((item) => item.balance_paise > 0);
  const partWords = part ? `${part.key === OPENING ? 'Opening balance' : (dues.bills.find((one) => one.id === part.key)?.invoice_no ?? '')} part paid` : '';
  const done = [clearedWords && `${clearedWords} ${advancePost ? 'paid' : 'cleared'}`, partWords].filter(Boolean).join(', ');

  const fromAdvance = summary.from_advance_paise > 0 ? ` (${formatPaise(summary.from_advance_paise)} from the advance)` : '';
  return [
    done && advancePost ? `${done} from the advance` : done,
    !advancePost && summary.placed_paise > 0 ? `Used ${formatPaise(summary.placed_paise)}${fromAdvance}` : '',
    !advancePost && summary.kept_paise > 0 ? `Kept as advance ${formatPaise(summary.kept_paise)}` : '',
    advancePost ? `Advance left ${formatPaise(summary.advance_left_paise)}` : '',
    `${dues.customer.name} owes ${formatPaise(summary.owed_paise)}`,
  ].filter(Boolean).join(' · ');
}

/** Advance Post's Payment Mode/Ref: the older payments whose advance it used. */
export function advanceSource(dues: PartyDues, plan: MoneyPlan, today: string): string {
  const used = dues.leftovers.filter((one) => plan.uses.some((use) => use.source === one.receipt_id));
  return used.length === 0 ? '' : `From the advance of Payment No. ${used.map((one) => shortBillNo(one.receipt_no, today)).join(', ')}`;
}

/** Advance Post's two refusals, in the database's order, said before it is asked. */
export function advancePostProblem(dues: PartyDues): string | null {
  if (decimalToPaise(dues.advance) === 0) return PAY_SAY.noAdvance;
  return decimalToPaise(dues.due) === 0 ? PAY_SAY.nothingDue : null;
}

/**
 * Advance Post posts what the database finds when it runs, not what the screen showed: true when
 * that was the same (the amount used, the items paid, the advance left), so the grid may keep it.
 */
export function postedAsShown(dues: PartyDues, plan: MoneyPlan, answer: AdvanceAnswer): boolean {
  const summary = postingSummary(dues, plan);
  const items = summary.items.filter((item) => item.from_advance_paise > 0).length;
  return (
    decimalToPaise(answer.used) === summary.from_advance_paise &&
    answer.items === items &&
    decimalToPaise(answer.advance) === summary.advance_left_paise
  );
}

export type PayBox = 'party' | 'amount' | 'date' | 'reference';

/** What Save sends from the head of the screen. `id` is made at New and kept by every retry. */
export interface PayForm {
  id: string;
  amount: string;
  date: string;
  mode: PayWay;
  reference: string;
}

/** Why Save may not ask yet. Each look says it in its own words. */
export type PayWhy = 'party' | 'amount' | 'date' | 'future' | 'reference';

/** What Save needs first, in the screen's order, and the box to go back to; null when it may ask. */
export function payCheck(form: PayForm, dues: PartyDues | null, today: string): { box: PayBox; why: PayWhy } | null {
  if (dues === null) return { box: 'party', why: 'party' };
  if (!parseRupees(form.amount)) return { box: 'amount', why: 'amount' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return { box: 'date', why: 'date' };
  if (form.date > today) return { box: 'date', why: 'future' };
  if (needsReference(form.mode, form.reference)) return { box: 'reference', why: 'reference' };
  return null;
}

const DURGA_WHY: Readonly<Record<PayWhy, string>> = {
  party: PAY_SAY.pickParty, amount: PAY_SAY.enterAmount, date: PAY_SAY.enterDate, future: PAY_SAY.futureDate, reference: REFERENCE_NEEDED,
};

/** payCheck, in Durga's words. */
export function payProblem(form: PayForm, dues: PartyDues | null, today: string): { box: PayBox; say: string } | null {
  const check = payCheck(form, dues, today);
  return check && { box: check.box, say: DURGA_WHY[check.why] };
}

/** The payment Save sends, with the posting the grid shows for this amount. Only after payProblem said nothing. */
export function receiptPayload(form: PayForm, dues: PartyDues): ReceiptInput {
  const paise = parseRupees(form.amount);
  if (!paise) throw new RangeError('the amount must be checked before Save');
  return {
    client_receipt_id: form.id,
    customer_id: dues.customer.id,
    amount: paiseToDecimal(paise),
    received_on: form.date,
    mode: form.mode,
    reference: form.reference.trim() || null,
    shown: shownOf(postingOf(dues, paise)),
  };
}

/**
 * A payment found: where its money went, one row a bill (at Save, and later from what it left), then
 * what is still left of it. Balance is the bill's today.
 */
export function foundRows(found: ReceiptFound): PayRow[] {
  const keys = [...new Set(found.uses.map((use) => use.invoice_id ?? OPENING))];
  const rows = keys.flatMap((key): PayRow[] => {
    const uses = found.uses.filter((use) => (use.invoice_id ?? OPENING) === key);
    const [first] = uses;
    if (!first) return [];
    const part = (later: boolean): string => filled(sumPaise(uses.filter((use) => use.from_advance === later).map((use) => decimalToPaise(use.amount))));
    return [{
      key,
      type: first.invoice_id === null ? 'OPENING' : kindOf(first.bill_type),
      no: first.invoice_no ?? 'Opening balance',
      date: first.invoice_date === null ? '' : dmy(first.invoice_date),
      amount: rupees(first.total),
      before: '',
      adjusted: part(false),
      advance: part(true),
      balance: formatPaise(outstandingPaise(decimalToPaise(first.total), decimalToPaise(first.paid))),
    }];
  });
  const kept = decimalToPaise(found.kept);
  return kept > 0 ? [...rows, advanceRow('Left for the next bills', kept)] : rows;
}

export function paymentFound(found: ReceiptFound, today: string): string {
  const no = `Payment No. ${shortBillNo(found.receipt_no, today)}`;
  return found.voided ? [`${no} was deleted`, found.void_reason].filter(Boolean).join(': ') : `Found ${no}`;
}

/** Durga's question, and what deleting takes back: every item its money went to, later uses of its advance too. */
export function deleteAsk(found: ReceiptFound): string {
  const keys = new Set(found.uses.map((use) => use.invoice_id ?? OPENING));
  const bills = [...keys].filter((key) => key !== OPENING).length;
  const off = [keys.has(OPENING) ? 'the opening balance' : '', bills > 0 ? counted(bills, 'bill') : ''].filter(Boolean).join(' and ');
  return off ? `${PAY_SAY.deleteAsk}. Its money comes off ${off}` : PAY_SAY.deleteAsk;
}

/** Payment No | Date | Code | Party Name | Amount, as the list under the grid shows a payment. */
export const payListCells = (row: ReceiptListRow, today: string): [string, string, string, string, string] =>
  [shortBillNo(row.receipt_no, today), dmy(row.received_on), row.party_code ?? '', row.customer.toUpperCase(), rupees(row.amount)];
