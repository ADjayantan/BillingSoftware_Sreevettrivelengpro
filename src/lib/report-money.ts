/**
 * Durga's Payment Register, Payment Pending and Payment Register Invoice Wise
 * (specs/durga-report-plan.md): payments (receipts), the money of each put on bills, and what is still
 * owed. Only live money counts: a deleted payment is listed and never counted. What a payment has put
 * nowhere yet is the party's advance, worked out as customer_balances does (migration 013). Pure.
 */
import { outstandingPaise, sumPaise } from './billing-math';
import { daysBetween } from './india';
import { decimalToPaise, formatPaise } from './money';
import { payWay } from './pay-ways';
import { durgaDate, type ReportDoc, type ReportRow } from './report-doc';
import {
  bucket, byText, columnSums, compareBy, figure, finish, grouped, money, notCounted, partiesOf, partyHeading, sumRow, text, TOTAL, type ReportHead,
} from './report-rows';
import { REPORTS } from './report-words';
import type { ReportBill, ReportParty, ReportPayment, ReportReceipt } from './schemas/reports';

/** Durga's Report For of the Payment Register. */
export type PaymentsBy = 'number' | 'date' | 'party' | 'reference' | 'sales' | 'labour' | 'advance';
/** SALES bills or LABOUR (job-work) bills. */
export type BillKind = 'sales' | 'labour';

const typeOf = (kind: BillKind): ReportBill['bill_type'] => (kind === 'sales' ? 'supply' : 'job_work');
const billByDate = compareBy<ReportBill>((bill) => bill.invoice_date, (bill) => bill.fiscal_year, (bill) => bill.invoice_seq);
const receiptByNumber = compareBy<ReportReceipt>((receipt) => receipt.fiscal_year, (receipt) => receipt.receipt_seq);
const receiptByDate = compareBy<ReportReceipt>((receipt) => receipt.received_on, (receipt) => receipt.fiscal_year, (receipt) => receipt.receipt_seq);
const paise = (payments: readonly ReportPayment[]): number => sumPaise(payments.map((payment) => decimalToPaise(payment.amount)));
const owed = (bill: ReportBill): number => outstandingPaise(decimalToPaise(bill.grand_total), decimalToPaise(bill.amount_paid));
/** How the money came: Durga's word for the way, or Advance when it was left over from an earlier payment. */
const way = (payment: ReportPayment, receipt: ReportReceipt): string => (payment.from_advance ? 'Advance' : payWay(receipt.mode));

/** Where the live money of each payment went. */
interface Ledger {
  /** The live uses of a payment. */
  uses: (receipt: ReportReceipt) => ReportPayment[];
  /** What a payment put on bills and on the opening balance. */
  used: (receipt: ReportReceipt) => number;
  /** What it put nowhere yet: its share of the party's advance; nothing for a deleted payment. */
  left: (receipt: ReportReceipt) => number;
}

function ledgerOf(payments: readonly ReportPayment[]): Ledger {
  const uses = bucket(payments, (payment) => (payment.voided_at === null ? payment.receipt_id : null));
  const of = (receipt: ReportReceipt): ReportPayment[] => uses.get(receipt.id) ?? [];
  return {
    uses: of,
    used: (receipt) => paise(of(receipt)),
    left: (receipt) => (receipt.voided_at === null ? outstandingPaise(decimalToPaise(receipt.amount), paise(of(receipt))) : 0),
  };
}

// ---- Payment Register ----------------------------------------------------------------------------
const RECEIPTS = [
  text('S.No', 4), text('Receipt No', 12), text('Date', 8.5), text('Code', 5), text('Party Name', 19.5, true), text('Mode', 7), text('Ref No', 12),
  figure('Adjusted', 10.5), figure('Advance', 9.5), figure('Amount', 12),
];
const USES = [
  text('S.No', 4), text('Receipt No', 12), text('Date', 8.5), text('Code', 5), text('Party Name', 22.5, true), text('Bill No', 12), text('Bill Date', 8.5),
  text('Mode', 10.5), figure('Amount', 17),
];
const ADVANCES = [
  text('S.No', 4), text('Receipt No', 12), text('Date', 8.5), text('Code', 5), text('Party Name', 22.5, true), text('Mode', 9),
  figure('Amount', 13), figure('Adjusted', 13), figure('Advance', 13),
];

export function paymentRegister({ head, for: by, receipts, payments, bills, parties }: {
  head: ReportHead; for: PaymentsBy; receipts: readonly ReportReceipt[]; payments: readonly ReportPayment[]; bills: readonly ReportBill[]; parties: readonly ReportParty[];
}): ReportDoc {
  const who = partiesOf(parties);
  const ledger = ledgerOf(payments);
  const title = REPORTS['payment-register'].title;
  const from = (receipt: ReportReceipt): string[] => [who.code(receipt.customer_id), who.name(receipt.customer_id)];

  if (by === 'sales' || by === 'labour') {
    // A row each time money of a payment went on a bill of that kind, dated when it went.
    const billOf = new Map(bills.map((bill) => [bill.id, bill]));
    const receiptOf = new Map(receipts.map((receipt) => [receipt.id, receipt]));
    const went = payments
      .flatMap((payment) => {
        const bill = payment.invoice_id === null ? undefined : billOf.get(payment.invoice_id);
        const receipt = receiptOf.get(payment.receipt_id);
        return payment.voided_at === null && bill?.bill_type === typeOf(by) && receipt ? [{ payment, bill, receipt }] : [];
      })
      .sort(compareBy(
        ({ payment }) => payment.received_on, ({ receipt }) => receipt.fiscal_year, ({ receipt }) => receipt.receipt_seq,
        ({ bill }) => bill.fiscal_year, ({ bill }) => bill.invoice_seq,
      ));
    const rows = went.map(({ payment, bill, receipt }, i): ReportRow => ({
      cells: [
        String(i + 1), receipt.receipt_no, durgaDate(payment.received_on), ...from(receipt), bill.invoice_no, durgaDate(bill.invoice_date),
        way(payment, receipt), money(payment.amount),
      ],
    }));
    const total = formatPaise(paise(went.map(({ payment }) => payment)));
    return finish(title, head, USES, rows, sumRow(USES.length, { at: 4, text: TOTAL.grand }, 8, [total], 'grand'), []);
  }

  if (by === 'advance') {
    const kept = receipts.filter((receipt) => ledger.left(receipt) > 0).sort(receiptByDate);
    const figures = (receipt: ReportReceipt): number[] => [decimalToPaise(receipt.amount), ledger.used(receipt), ledger.left(receipt)];
    const rows = kept.map((receipt, i): ReportRow => ({
      cells: [String(i + 1), receipt.receipt_no, durgaDate(receipt.received_on), ...from(receipt), payWay(receipt.mode), ...figures(receipt).map(formatPaise)],
    }));
    const sums = columnSums(kept.map(figures), 3).map(formatPaise);
    return finish(title, head, ADVANCES, rows, sumRow(ADVANCES.length, { at: 4, text: TOTAL.grand }, 6, sums, 'grand'), []);
  }

  // A row a payment.
  const chosen = by === 'reference'
    ? receipts.filter((receipt) => (receipt.reference ?? '').trim() !== '').sort((a, b) => byText(a.reference ?? '', b.reference ?? '') || receiptByNumber(a, b))
    : [...receipts].sort(by === 'number' ? receiptByNumber : receiptByDate);
  const kept = (receipt: ReportReceipt): boolean => receipt.voided_at === null;
  const figures = (receipt: ReportReceipt): number[] => [ledger.used(receipt), ledger.left(receipt), decimalToPaise(receipt.amount)];
  let n = 0;
  const row = (receipt: ReportReceipt): ReportRow => {
    n += 1;
    const cells = [String(n), receipt.receipt_no, durgaDate(receipt.received_on), ...from(receipt), payWay(receipt.mode), receipt.reference ?? ''];
    return kept(receipt) ? { cells: [...cells, ...figures(receipt).map(formatPaise)] } : { cells: [...cells, '', '', ''], mark: 'DELETED' };
  };
  const sums = (list: readonly ReportReceipt[], tone: 'total' | 'grand'): ReportRow =>
    sumRow(RECEIPTS.length, { at: 4, text: TOTAL[tone] }, 7, columnSums(list.filter(kept).map(figures), 3).map(formatPaise), tone);
  const rows = by === 'party'
    ? grouped(chosen, (receipt) => receipt.customer_id, who.order).flatMap(({ key, entries }) => [
      { cells: [who.heading(key, '')], tone: 'group' as const }, ...entries.map(row), sums(entries, 'total'),
    ])
    : chosen.map(row);
  const deleted = chosen.filter((receipt) => !kept(receipt)).length;
  return finish(title, head, RECEIPTS, rows, sums(chosen, 'grand'), [notCounted('Payments', chosen.length - deleted, deleted, 'Deleted, not counted')]);
}

// ---- Payment Pending -----------------------------------------------------------------------------
const PENDING = [
  text('S.No', 4), text('Invoice No', 14), text('Date', 9), text('Due Date', 9), figure('Days', 7),
  figure('Bill Amount', 19), figure('Received', 19), figure('Balance', 19),
];

/**
 * A group a party that owes: in SALES its opening balance still owed first, then its bills of the
 * Mode dated up to the Date that are not paid as they stand today, oldest first.
 */
export function paymentPending({ head, mode, on, parties, bills, receipts, payments }: {
  head: ReportHead; mode: BillKind; on: string; parties: readonly ReportParty[]; bills: readonly ReportBill[];
  receipts: readonly ReportReceipt[]; payments: readonly ReportPayment[];
}): ReportDoc {
  const ledger = ledgerOf(payments);
  const receiptsOf = bucket(receipts, (receipt) => receipt.customer_id);
  const due = bills
    .filter((bill) => bill.bill_type === typeOf(mode) && bill.cancelled_at === null && bill.invoice_date <= on && owed(bill) > 0)
    .sort(billByDate);
  let n = 0;
  const rows: ReportRow[] = [];
  const counted: number[][] = [];
  const advances: number[] = [];
  for (const party of parties) {
    const own = receiptsOf.get(party.id) ?? [];
    const lines: { cells: string[]; figures: number[] }[] = [];
    if (mode === 'sales') {
      // What its payments put on the opening balance, as customer_balances counts it.
      const cleared = paise(own.flatMap((receipt) => ledger.uses(receipt).filter((payment) => payment.invoice_id === null)));
      const opening = decimalToPaise(party.opening_balance);
      const still = outstandingPaise(opening, cleared);
      if (still > 0) lines.push({ cells: ['', 'Opening Balance', '', '', ''], figures: [opening, cleared, still] });
    }
    for (const bill of due) {
      if (bill.customer_id !== party.id) continue;
      n += 1;
      lines.push({
        cells: [String(n), bill.invoice_no, durgaDate(bill.invoice_date), durgaDate(bill.due_date), String(daysBetween(bill.invoice_date, on))],
        figures: [decimalToPaise(bill.grand_total), decimalToPaise(bill.amount_paid), owed(bill)],
      });
    }
    if (lines.length === 0) continue;
    const advance = sumPaise(own.map(ledger.left));
    rows.push(
      { cells: [partyHeading(party)], tone: 'group' },
      ...lines.map(({ cells, figures }): ReportRow => ({ cells: [...cells, ...figures.map(formatPaise)] })),
      sumRow(PENDING.length, { at: 1, text: TOTAL.total }, 5, columnSums(lines.map(({ figures }) => figures), 3).map(formatPaise), 'total'),
    );
    if (advance > 0) rows.push({ cells: [`Advance with us, not on any bill: ${formatPaise(advance)}`], tone: 'note' });
    counted.push(...lines.map(({ figures }) => figures));
    advances.push(advance);
  }
  const advance = sumPaise(advances);
  const grand = sumRow(PENDING.length, { at: 1, text: TOTAL.grand }, 5, columnSums(counted, 3).map(formatPaise), 'grand');
  return finish(REPORTS['payment-pending'].title, head, PENDING, rows, grand, advance > 0 ? [`Advances not on any bill: ${formatPaise(advance)}`] : []);
}

// ---- Payment Register Invoice Wise ---------------------------------------------------------------
const INVOICE_WISE = [
  text('S.No', 4), text('Invoice No', 12), text('Date', 8.5), figure('Bill Amount', 12), text('Receipt No', 12), text('Rec. Date', 8.5),
  text('Mode', 8), text('Ref No', 11), figure('Received', 12), figure('Balance', 12),
];

/** Money of one payment put on one bill. */
interface Use {
  payment: ReportPayment;
  receipt: ReportReceipt;
}
const byWhen = compareBy<Use>(({ payment }) => payment.received_on, ({ receipt }) => receipt.fiscal_year, ({ receipt }) => receipt.receipt_seq);

/** A group a party; a bill of the kind, then its live payments one a row, its balance on the last. */
export function paymentInvoiceWise({ head, kind, parties, bills, receipts, payments }: {
  head: ReportHead; kind: BillKind; parties: readonly ReportParty[]; bills: readonly ReportBill[];
  receipts: readonly ReportReceipt[]; payments: readonly ReportPayment[];
}): ReportDoc {
  const who = partiesOf(parties);
  const receiptOf = new Map(receipts.map((receipt) => [receipt.id, receipt]));
  const live = payments.flatMap((payment): Use[] => {
    const receipt = receiptOf.get(payment.receipt_id);
    return payment.voided_at === null && receipt ? [{ payment, receipt }] : [];
  });
  // Money on the opening balance has no bill, so it is in no list here.
  const usesOf = bucket(live, ({ payment }) => payment.invoice_id);
  for (const list of usesOf.values()) list.sort(byWhen);
  const uses = (bill: ReportBill): Use[] => usesOf.get(bill.id) ?? [];
  const chosen = bills.filter((bill) => bill.bill_type === typeOf(kind) && bill.cancelled_at === null).sort(billByDate);
  let n = 0;
  const rowsOf = (bill: ReportBill): ReportRow[] => {
    n += 1;
    const first = [String(n), bill.invoice_no, durgaDate(bill.invoice_date), money(bill.grand_total)];
    const balance = formatPaise(owed(bill));
    const paid = uses(bill);
    if (paid.length === 0) return [{ cells: [...first, '', '', '', '', '', balance] }];
    return paid.map(({ payment, receipt }, i) => ({
      cells: [
        ...(i === 0 ? first : ['', '', '', '']), receipt.receipt_no, durgaDate(payment.received_on), way(payment, receipt), receipt.reference ?? '',
        money(payment.amount), i === paid.length - 1 ? balance : '',
      ],
    }));
  };
  const sums = (list: readonly ReportBill[], tone: 'total' | 'grand'): ReportRow => {
    const billed = sumPaise(list.map((bill) => decimalToPaise(bill.grand_total)));
    const received = paise(list.flatMap((bill) => uses(bill).map(({ payment }) => payment)));
    const balance = sumPaise(list.map(owed));
    return { cells: ['', TOTAL[tone], '', formatPaise(billed), '', '', '', '', formatPaise(received), formatPaise(balance)], tone };
  };
  const rows = grouped(chosen, (bill) => bill.customer_id, who.order).flatMap(({ key, entries }) => [
    { cells: [who.heading(key, entries[0]?.customer_snapshot.name ?? '')], tone: 'group' as const }, ...entries.flatMap(rowsOf), sums(entries, 'total'),
  ]);
  return finish(REPORTS['payment-invoice'].title, head, INVOICE_WISE, rows, sums(chosen, 'grand'), []);
}
