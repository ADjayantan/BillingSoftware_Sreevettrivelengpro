/**
 * Durga's Sales Register, Sales Report and DC Register (specs/durga-report-plan.md): a row a bill, a
 * line of goods, a challan. Supply and job-work bills are one series. A cancelled bill or challan is
 * listed and never counted. Pure.
 */
import { sumKg, sumPaise } from './billing-math';
import { decimalToPaise, formatPaise, rateText } from './money';
import { CHARGE_LINES, TRANSPORT_MODES } from './print-documents';
import { durgaDate, type ReportDoc, type ReportRow } from './report-doc';
import {
  blank, bucket, columnSums, compareBy, count, figure, finish, grouped, itemName, kilos, money, notCounted, partiesOf, sumRow, text, TOTAL,
  type ReportHead,
} from './report-rows';
import { REPORTS } from './report-words';
import type { StudItem } from './schemas/masters';
import type { ReportBill, ReportBilled, ReportChallan, ReportLine, ReportParty, ReportSent } from './schemas/reports';

/** Durga's Report For as the builders take it: by number, by date, or a group a party. */
export type BillsBy = 'number' | 'date' | 'party';
export type LinesBy = 'number' | 'date' | 'item' | 'party';

const live = (bill: ReportBill): boolean => bill.cancelled_at === null;
const byNumber = compareBy<ReportBill>((bill) => bill.fiscal_year, (bill) => bill.invoice_seq);
const byDate = compareBy<ReportBill>((bill) => bill.invoice_date, (bill) => bill.fiscal_year, (bill) => bill.invoice_seq);
const group = (heading: string): ReportRow => ({ cells: [heading], tone: 'group' });

// ---- Sales Register ------------------------------------------------------------------------------
const REGISTER = [
  text('S.No', 4), text('Invoice No', 11.5), text('Date', 8.5), text('Code', 5), text('Party Name', 20, true),
  figure('Taxable', 10.5), figure('CGST', 8.5), figure('SGST', 8.5), figure('IGST', 8.5), figure('R.Off', 5), figure('Net Amount', 10),
];

/** Taxable (the value before tax: subtotal less the discount, packing and delivery), CGST, SGST, IGST, R.Off, Net Amount. */
const registerFigures = (bill: ReportBill): number[] => [
  sumPaise([bill.subtotal, `-${bill.discount_amount}`, bill.packing_charge, bill.delivery_charge].map(decimalToPaise)),
  ...[bill.cgst, bill.sgst, bill.igst, bill.round_off, bill.grand_total].map(decimalToPaise),
];

export function salesRegister({ head, bills, parties, by }: { head: ReportHead; bills: readonly ReportBill[]; parties: readonly ReportParty[]; by: BillsBy }): ReportDoc {
  const who = partiesOf(parties);
  const sorted = [...bills].sort(by === 'number' ? byNumber : byDate);
  let n = 0;
  const row = (bill: ReportBill): ReportRow => {
    n += 1;
    const cells = [String(n), bill.invoice_no, durgaDate(bill.invoice_date), who.code(bill.customer_id), bill.customer_snapshot.name];
    return live(bill) ? { cells: [...cells, ...registerFigures(bill).map(formatPaise)] } : { cells: [...cells, ...blank(6)], mark: 'CANCELLED' };
  };
  const sums = (list: readonly ReportBill[], tone: 'total' | 'grand'): ReportRow =>
    sumRow(REGISTER.length, { at: 4, text: TOTAL[tone] }, 5, columnSums(list.filter(live).map(registerFigures), 6).map(formatPaise), tone);
  const rows = by === 'party'
    ? grouped(sorted, (bill) => bill.customer_id, who.order).flatMap(({ key, entries }) => [
      group(who.heading(key, entries[0]?.customer_snapshot.name ?? '')), ...entries.map(row), sums(entries, 'total'),
    ])
    : sorted.map(row);
  const cancelled = sorted.filter((bill) => !live(bill)).length;
  return finish(REPORTS['sales-register'].title, head, REGISTER, rows, sums(sorted, 'grand'), [
    notCounted('Bills', sorted.length - cancelled, cancelled, 'Cancelled, not counted'),
  ]);
}

// ---- Sales Report --------------------------------------------------------------------------------
const GOODS = [
  text('S.No', 4), text('Invoice No', 11.5), text('Date', 8.5), text('Party Name', 18, true), text('Item', 22, true),
  figure('Pieces', 7.5), figure('Kg', 8.5), figure('Rate', 8), figure('Amount', 12),
];

interface Sold {
  line: ReportLine;
  bill: ReportBill;
}

const pieces = (lines: readonly ReportLine[]): number[] => lines.flatMap((line) => (line.qty_pieces === null ? [] : [line.qty_pieces]));
const weights = (lines: readonly ReportLine[]): string[] => lines.flatMap((line) => (line.total_weight_kg === null ? [] : [line.total_weight_kg]));

export function salesReport({ head, bills, lines, parties, products, by }: {
  head: ReportHead; bills: readonly ReportBill[]; lines: readonly ReportLine[]; parties: readonly ReportParty[]; products: readonly StudItem[]; by: LinesBy;
}): ReportDoc {
  const who = partiesOf(parties);
  const billOf = new Map(bills.filter(live).map((bill) => [bill.id, bill]));
  const productOf = new Map(products.map((product) => [product.id, product]));
  const order = by === 'number' ? byNumber : byDate;
  const sold = lines
    .flatMap((line): Sold[] => {
      const bill = billOf.get(line.invoice_id);
      return bill && !CHARGE_LINES.has(line.description) ? [{ line, bill }] : [];
    })
    .sort((a, b) => order(a.bill, b.bill) || a.line.line_no - b.line.line_no);
  let n = 0;
  const row = ({ line, bill }: Sold): ReportRow => {
    n += 1;
    return {
      cells: [
        String(n), bill.invoice_no, durgaDate(bill.invoice_date), bill.customer_snapshot.name, line.description,
        line.qty_pieces === null ? '' : count(line.qty_pieces), line.total_weight_kg === null ? '' : kilos(line.total_weight_kg),
        `${rateText(line.unit_rate)} /${line.billing_unit === 'kg' ? 'kg' : 'pc'}`, money(line.line_total),
      ],
    };
  };
  const sums = (list: readonly Sold[], tone: 'total' | 'grand'): ReportRow => {
    const goods = list.map(({ line }) => line);
    const amount = sumPaise(goods.map((line) => decimalToPaise(line.line_total)));
    return sumRow(GOODS.length, { at: 4, text: TOTAL[tone] }, 5, [count(sumPaise(pieces(goods))), kilos(sumKg(weights(goods))), '', formatPaise(amount)], tone);
  };
  const heading = (key: string, first: Sold | undefined): string => {
    if (by === 'party') return who.heading(key, first?.bill.customer_snapshot.name ?? '');
    const product = productOf.get(key);
    return product ? `${itemName(product)} (${product.sku_code})` : (first?.line.description ?? '');
  };
  const groups = by === 'item'
    ? grouped(sold, ({ line }) => line.stud_item_id ?? `text:${line.description}`, products.map((product) => product.id))
    : by === 'party' ? grouped(sold, ({ bill }) => bill.customer_id, who.order) : null;
  const rows = groups
    ? groups.flatMap(({ key, entries }) => [group(heading(key, entries[0])), ...entries.map(row), sums(entries, 'total')])
    : sold.map(row);
  const discount = sumPaise(sold.map(({ line }) => decimalToPaise(line.discount_amount)));
  return finish(REPORTS['sales-report'].title, head, GOODS, rows, sums(sold, 'grand'), [
    `Lines: ${sold.length}. Charge lines and cancelled bills are left out.`,
    ...(discount > 0 ? [`Discount of these lines, not taken off above: ${formatPaise(discount)}`] : []),
  ]);
}

// ---- DC Register ---------------------------------------------------------------------------------
const CHALLANS = [
  text('S.No', 4), text('DC No', 11.5), text('Date', 8.5), text('Code', 5), text('Party Name', 20, true), text('Invoice No', 11.5, true),
  text('Vehicle', 10.5), text('Transport', 10), figure('Pieces', 8), figure('Kg', 11),
];

/** A challan as the register says it. */
interface Sent extends ReportChallan {
  party: string;
  name: string;
  /** The bills its goods are on. */
  invoices: string;
  gone: boolean;
  pieces: number[];
  kg: string[];
}

export function dcRegister({ head, challans, bills, lines, goods, billed, parties, by }: {
  head: ReportHead;
  challans: readonly ReportChallan[];
  /** The bills of job-work challans with their lines; and the bills that have the goods of the others. */
  bills: readonly ReportBill[];
  lines: readonly ReportLine[];
  /** The goods of challans made before their bills, and the bill lines made of them. */
  goods: readonly ReportSent[];
  billed: readonly ReportBilled[];
  parties: readonly ReportParty[];
  by: BillsBy;
}): ReportDoc {
  const who = partiesOf(parties);
  const billOf = new Map(bills.map((bill) => [bill.id, bill]));
  const linesOf = bucket(lines, (line) => (CHARGE_LINES.has(line.description) ? null : line.invoice_id));
  const goodsOf = bucket(goods, (line) => line.delivery_id);
  const billedOf = bucket(billed, (line) => line.delivery_item_id);
  const sent = (challan: ReportChallan): Sent => {
    if (challan.invoice_id !== null) {
      const bill = billOf.get(challan.invoice_id);
      const returned = linesOf.get(challan.invoice_id) ?? [];
      return {
        ...challan, party: bill?.customer_id ?? '', name: bill?.customer_snapshot.name ?? '', invoices: bill?.invoice_no ?? '', gone: bill !== undefined && !live(bill),
        pieces: pieces(returned), kg: weights(returned),
      };
    }
    const own = goodsOf.get(challan.id) ?? [];
    const on = own.flatMap((line) => billedOf.get(line.id) ?? []).flatMap((line) => billOf.get(line.invoice_id) ?? []).filter(live).sort(byNumber);
    return {
      ...challan, party: challan.customer_id ?? '', name: challan.customer_snapshot?.name ?? '', invoices: [...new Set(on.map((bill) => bill.invoice_no))].join(', '),
      gone: challan.cancelled_at !== null,
      pieces: own.flatMap((line) => (line.billing_unit === 'pcs' ? [Number(line.quantity)] : [])), kg: own.flatMap((line) => (line.billing_unit === 'kg' ? [line.quantity] : [])),
    };
  };
  const sorted = challans.map(sent).sort(by === 'number'
    ? compareBy((challan) => challan.fiscal_year, (challan) => challan.dc_seq)
    : compareBy((challan) => challan.dc_date, (challan) => challan.fiscal_year, (challan) => challan.dc_seq));
  let n = 0;
  const row = (challan: Sent): ReportRow => {
    n += 1;
    const cells = [
      String(n), challan.dc_no, durgaDate(challan.dc_date), who.code(challan.party), challan.name, challan.invoices,
      challan.vehicle_no ?? '', TRANSPORT_MODES[challan.transport_mode],
    ];
    if (challan.gone) return { cells: [...cells, ...blank(2)], mark: 'CANCELLED' };
    return { cells: [...cells, challan.pieces.length > 0 ? count(sumPaise(challan.pieces)) : '', challan.kg.length > 0 ? kilos(sumKg(challan.kg)) : ''] };
  };
  const sums = (list: readonly Sent[], tone: 'total' | 'grand'): ReportRow => {
    const went = list.filter((challan) => !challan.gone);
    return sumRow(CHALLANS.length, { at: 4, text: TOTAL[tone] }, 8, [count(sumPaise(went.flatMap((challan) => challan.pieces))), kilos(sumKg(went.flatMap((challan) => challan.kg)))], tone);
  };
  const rows = by === 'party'
    ? grouped(sorted, (challan) => challan.party, who.order).flatMap(({ key, entries }) => [
      group(who.heading(key, entries[0]?.name ?? '')), ...entries.map(row), sums(entries, 'total'),
    ])
    : sorted.map(row);
  const cancelled = sorted.filter((challan) => challan.gone).length;
  return finish(REPORTS['dc-register'].title, head, CHALLANS, rows, sums(sorted, 'grand'), [
    notCounted('Challans', sorted.length - cancelled, cancelled, 'Cancelled, not counted'),
  ]);
}
