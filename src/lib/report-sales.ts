/**
 * Durga's Sales Register, Sales Report and DC Register (specs/durga-report-plan.md): a row a bill, a
 * line of goods, a challan. Supply and job-work bills are one series. A cancelled bill is listed and
 * never counted. Pure.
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
import type { ReportBill, ReportChallan, ReportLine, ReportParty } from './schemas/reports';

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

/** Taxable (the value before tax: subtotal, packing and delivery), CGST, SGST, IGST, R.Off, Net Amount. */
const registerFigures = (bill: ReportBill): number[] => [
  sumPaise([bill.subtotal, bill.packing_charge, bill.delivery_charge].map(decimalToPaise)),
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
  return finish(REPORTS['sales-report'].title, head, GOODS, rows, sums(sold, 'grand'), [`Lines: ${sold.length}. Charge lines and cancelled bills are left out.`]);
}

// ---- DC Register ---------------------------------------------------------------------------------
const CHALLANS = [
  text('S.No', 4), text('DC No', 11.5), text('Date', 8.5), text('Code', 5), text('Party Name', 20, true), text('Invoice No', 11.5),
  text('Vehicle', 10.5), text('Transport', 10), figure('Pieces', 8), figure('Kg', 11),
];

export function dcRegister({ head, challans, bills, lines, parties, by }: {
  head: ReportHead; challans: readonly ReportChallan[]; bills: readonly ReportBill[]; lines: readonly ReportLine[]; parties: readonly ReportParty[]; by: BillsBy;
}): ReportDoc {
  const who = partiesOf(parties);
  const billOf = new Map(bills.map((bill) => [bill.id, bill]));
  const goodsOf = bucket(lines, (line) => (CHARGE_LINES.has(line.description) ? null : line.invoice_id));
  const counts = (list: readonly ReportChallan[]): ReportLine[] => list.flatMap((challan) => goodsOf.get(challan.invoice_id) ?? []);
  const gone = (challan: ReportChallan): boolean => (billOf.get(challan.invoice_id)?.cancelled_at ?? null) !== null;
  const sorted = [...challans].sort(by === 'number'
    ? compareBy((challan) => challan.fiscal_year, (challan) => challan.dc_seq)
    : compareBy((challan) => challan.dc_date, (challan) => challan.fiscal_year, (challan) => challan.dc_seq));
  let n = 0;
  const row = (challan: ReportChallan): ReportRow => {
    n += 1;
    const bill = billOf.get(challan.invoice_id);
    const cells = [
      String(n), challan.dc_no, durgaDate(challan.dc_date), who.code(bill?.customer_id ?? ''), bill?.customer_snapshot.name ?? '', bill?.invoice_no ?? '',
      challan.vehicle_no ?? '', TRANSPORT_MODES[challan.transport_mode],
    ];
    if (gone(challan)) return { cells: [...cells, ...blank(2)], mark: 'CANCELLED' };
    const goods = counts([challan]);
    const [many, kg] = [pieces(goods), weights(goods)];
    return { cells: [...cells, many.length > 0 ? count(sumPaise(many)) : '', kg.length > 0 ? kilos(sumKg(kg)) : ''] };
  };
  const sums = (list: readonly ReportChallan[], tone: 'total' | 'grand'): ReportRow => {
    const goods = counts(list.filter((challan) => !gone(challan)));
    return sumRow(CHALLANS.length, { at: 4, text: TOTAL[tone] }, 8, [count(sumPaise(pieces(goods))), kilos(sumKg(weights(goods)))], tone);
  };
  const rows = by === 'party'
    ? grouped(sorted, (challan) => billOf.get(challan.invoice_id)?.customer_id ?? '', who.order).flatMap(({ key, entries }) => [
      group(who.heading(key, billOf.get(entries[0]?.invoice_id ?? '')?.customer_snapshot.name ?? '')), ...entries.map(row), sums(entries, 'total'),
    ])
    : sorted.map(row);
  const cancelled = sorted.filter(gone).length;
  return finish(REPORTS['dc-register'].title, head, CHALLANS, rows, sums(sorted, 'grand'), [
    notCounted('Challans', sorted.length - cancelled, cancelled, 'Challans of cancelled bills, not counted'),
  ]);
}
