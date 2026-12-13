/** Order Register and the two pending reports. Issued values stay on the order.
 * A DC takes from its order once. A later invoice takes from that DC alone. */
import { pendingQuantity, sumQuantity } from './billing-math';
import { decimalToPaise, formatPaise, trimZeros } from './money';
import { durgaDate, type ReportDoc, type ReportRow } from './report-doc';
import { bucket, columnSums, compareBy, figure, finish, grouped, partiesOf, sumRow, text, TOTAL, type ReportHead } from './report-rows';
import type { BillsBy } from './report-sales';
import { REPORTS } from './report-words';
import type { ReportOrder, ReportParty, ReportSource } from './schemas/reports';

const REGISTER = [
  text('S.No', 4), text('Order No', 12), text('Date', 8), text('Code', 5), text('Party Name', 15, true),
  figure('Gross', 8), figure('Disc.', 7), figure('CGST', 6), figure('SGST', 6), figure('IGST', 6),
  figure('Other', 7), figure('R.Off', 5), figure('Net Amount', 11),
];
const figures = (o: ReportOrder) =>
  [o.gross_total, o.discount_amount, o.cgst, o.sgst, o.igst, o.other_charges, o.round_off, o.net_amount].map(decimalToPaise);

/** Party ranges keep the selected code or name order. Within each party use document date and number. */
export function sortedOrders(orders: ReportOrder[], by: BillsBy, parties: ReportParty[]): ReportOrder[] {
  const sorted = [...orders].sort(by === 'number'
    ? compareBy((o) => o.fiscal_year, (o) => o.order_seq)
    : compareBy((o) => o.order_date, (o) => o.order_seq));
  return by === 'party' ? grouped(sorted, (o) => o.customer_id, partiesOf(parties).order).flatMap((g) => g.entries) : sorted;
}

export function orderRegister(head: ReportHead, orders: ReportOrder[], parties: ReportParty[], by: BillsBy): ReportDoc {
  const who = partiesOf(parties);
  let n = 0;
  const row = (o: ReportOrder): ReportRow => ({
    cells: [String(++n), o.order_no, durgaDate(o.order_date), who.code(o.customer_id), who.name(o.customer_id), ...figures(o).map(formatPaise)],
  });
  const sums = (entries: ReportOrder[], tone: 'grand' | 'total') =>
    sumRow(REGISTER.length, { at: 4, text: TOTAL[tone] }, 5, columnSums(entries.map(figures), 8).map(formatPaise), tone);
  const rows = by === 'party'
    ? grouped(orders, (o) => o.customer_id, who.order).flatMap(({ key, entries }) => [
      { cells: [who.heading(key, '')], tone: 'group' as const }, ...entries.map(row), sums(entries, 'total'),
    ])
    : orders.map(row);
  return finish(REPORTS['order-register'].title, head, REGISTER, rows, sums(orders, 'grand'), [`Orders: ${orders.length}`]);
}

interface Paper { id: string; no: string; date: string; party: string }
interface Movements { sources: ReportSource[]; uses: { id: string; quantity: string }[] }

export function pendingGoods(name: 'order-pending' | 'sales-invoice-pending', head: ReportHead, papers: Paper[], { sources, uses }: Movements): ReportDoc {
  const order = name === 'order-pending';
  const columns = [
    text('S.No', 4), text(order ? 'Order No' : 'DC No', 12), text('Date', 8), text('Party Name', 15, true),
    text('Ref No', 10, true), text('Item', 18, true), text('Unit', 5),
    figure(order ? 'Ordered' : 'Sent', 9), figure(order ? 'Used' : 'Billed', 9), figure('Pending', 10),
  ];
  const lines = bucket(sources, (line) => line.parent);
  const taken = bucket(uses, (line) => line.id);
  const rows: ReportRow[] = [];
  const totals: Record<'pcs' | 'kg', string[]> = { pcs: [], kg: [] };
  for (const paper of papers) {
    for (const line of (lines.get(paper.id) ?? []).sort(compareBy((item) => item.line_no))) {
      const used = sumQuantity((taken.get(line.id) ?? []).map((item) => item.quantity));
      const left = pendingQuantity(line.quantity, [used]);
      if (left === '0') continue;
      totals[line.billing_unit].push(left);
      rows.push({ cells: [
        String(rows.length + 1), paper.no, durgaDate(paper.date), paper.party, line.ref_no, line.description,
        line.billing_unit === 'pcs' ? 'NOS' : 'KGS', trimZeros(line.quantity), used, left,
      ] });
    }
  }
  const notes = [
    `Pending now: ${sumQuantity(totals.pcs)} NOS, ${sumQuantity(totals.kg)} KGS`,
    order ? 'Used includes live challans and bills taken straight from the order.' : 'Only goods still to be billed are shown.',
  ];
  return finish(REPORTS[name].title, head, columns, rows, null, notes);
}
