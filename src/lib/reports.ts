import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api/http';
import { getCompany, listItemGroups } from '@/lib/data';
import { financialYear } from '@/lib/india';
import { CHARGE_LINES } from '@/lib/print-documents';
import * as read from '@/lib/report-data';
import { durgaDate, type ReportDoc } from '@/lib/report-doc';
import { formProblem, type InvoiceForm, type PendingForm, type RangeForm, type ReportForm } from '@/lib/report-form';
import { itemMaster, partyMaster, pinMaster } from '@/lib/report-masters';
import { paymentInvoiceWise, paymentPending, paymentRegister, type PaymentsBy } from '@/lib/report-money';
import { orderRegister, pendingGoods, sortedOrders } from '@/lib/report-orders';
import { byText, compareBy, itemName, pickRange, type ReportHead } from '@/lib/report-rows';
import { dcRegister, salesRegister, salesReport, type BillsBy, type LinesBy } from '@/lib/report-sales';
import { BILL_KINDS, REPORT_SAY, REPORTS, type Choice, type ListName, type ReportFor, type ReportName } from '@/lib/report-words';
import type { StudItem } from '@/lib/schemas/masters';
import type { ReportBill, ReportChallan, ReportOrder, ReportParty, ReportReceipt } from '@/lib/schemas/reports';

/*
 * Durga's reports on the server (specs/durga-report-plan.md): the drop-downs, and a report from the
 * boxes of its screen. The boxes are checked with the screen's own formProblem, so a refusal says
 * what the screen would have said. Reading narrows to the range; the builders decide what is shown,
 * counted, grouped and added up.
 */

/** Past this many rows a report is refused: some 80 pages. */
export const MOST_ROWS = 4000;

const refuse = (sentence: string): ApiError => new ApiError(400, 'INVALID', sentence);
function check(name: ReportName, form: ReportForm, choices: readonly Choice[] = []): void {
  const problem = formProblem(name, form, choices);
  if (problem) throw refuse(problem);
}

// ---- The drop-downs: the numbers of the year, every party, every product ---------------------------

const billChoice = (bill: ReportBill): Choice => ({ id: bill.id, code: bill.invoice_no, name: durgaDate(bill.invoice_date) });
const challanChoice = (challan: ReportChallan): Choice => ({ id: challan.id, code: challan.dc_no, name: durgaDate(challan.dc_date) });
const receiptChoice = (receipt: ReportReceipt): Choice => ({ id: receipt.id, code: receipt.receipt_no, name: durgaDate(receipt.received_on) });
const orderChoice = (order: ReportOrder): Choice => ({ id: order.id, code: order.order_no, name: durgaDate(order.order_date) });
const modes: Choice[] = ['DIRECT', 'ORDER'].map((id) => ({ id, code: id, name: id }));
const partyChoice = (party: ReportParty): Choice => ({ id: party.id, code: party.party_code, name: party.name });
const itemChoice = (product: StudItem): Choice => ({ id: product.id, code: product.sku_code, name: itemName(product) });

/** The books name a year '26-27' (india.ts writes '2026-27'). */
const booksYear = (today: string): string => financialYear(today).slice(2);
const ofYear = (year: string): read.Narrow => (query) => query.eq('fiscal_year', year);
const yearBills = async (db: SupabaseClient, year: string): Promise<ReportBill[]> =>
  (await read.bills(db, ofYear(year))).sort(compareBy((bill) => bill.invoice_seq));
const yearChallans = async (db: SupabaseClient, year: string): Promise<ReportChallan[]> =>
  (await read.challans(db, ofYear(year))).sort(compareBy((challan) => challan.dc_seq));
const yearReceipts = async (db: SupabaseClient, year: string): Promise<ReportReceipt[]> =>
  (await read.receipts(db, ofYear(year))).sort(compareBy((receipt) => receipt.receipt_seq));
const yearOrders = async (db: SupabaseClient, year: string): Promise<ReportOrder[]> =>
  (await read.orders(db, ofYear(year))).sort(compareBy((order) => order.order_seq));

/** Parties by code, or by name (two of one name by their codes). */
const partiesBy = (parties: readonly ReportParty[], list: ListName | undefined): ReportParty[] =>
  [...parties].sort(list === 'parties-code' ? (a, b) => byText(a.party_code, b.party_code) : (a, b) => byText(a.name, b.name) || byText(a.party_code, b.party_code));
const productsBy = (products: readonly StudItem[], list: ListName | undefined): StudItem[] =>
  [...products].sort(list === 'items-code' ? (a, b) => byText(a.sku_code, b.sku_code) : (a, b) => byText(itemName(a), itemName(b)) || byText(a.sku_code, b.sku_code));

// One choice per distinct place. A range includes every office or item at either endpoint.
function places<T>(rows: readonly T[], key: (row: T) => string): Choice[] {
  return [...new Set(rows.map(key).filter(Boolean))].sort(byText).map((id) => ({ id, code: id, name: id }));
}

function placeRange<T>(name: ReportName, form: RangeForm, option: ReportFor, data: T[], key: (row: T) => string): Picked<T> {
  const picked = fromTo(name, form, option, places(data, key), (choice) => choice);
  const selected = new Set(picked.rows.map((row) => row.id));
  return { scope: picked.scope, rows: data.filter((row) => selected.has(key(row))).sort((a, b) => byText(key(a), key(b))) };
}

/** One of Durga's drop-downs, in its order. */
export async function reportChoices(db: SupabaseClient, list: ListName, today: string): Promise<Choice[]> {
  const year = booksYear(today);
  switch (list) {
    case 'bills':
      return (await yearBills(db, year)).map(billChoice);
    case 'challans':
      return (await yearChallans(db, year)).map(challanChoice);
    case 'orders':
      return (await yearOrders(db, year)).map(orderChoice);
    case 'order-modes':
      return modes;
    case 'receipts':
      return (await yearReceipts(db, year)).map(receiptChoice);
    case 'parties-code':
    case 'parties-name':
      return partiesBy(await read.parties(db), list).map(partyChoice);
    case 'locations':
      return places(await read.products(db), (p) => p.location ?? '');
    case 'pincode':
    case 'post_office':
    case 'taluk':
    case 'district':
      return places(await read.pins(db), (p) => p[list]);
    case 'items-code':
    case 'items-name':
      return productsBy(await read.products(db), list).map(itemChoice);
  }
}

// ---- From and To ------------------------------------------------------------------------------------

interface Picked<T> {
  rows: T[];
  /** What the head of every page says was asked for. */
  scope: string;
}

/** The entries of a list from From to To, both kept, in the list's order. */
function fromTo<T extends { id: string }>(name: ReportName, form: RangeForm, option: ReportFor, sorted: readonly T[], choiceOf: (row: T) => Choice): Picked<T> {
  const choices = sorted.map(choiceOf);
  check(name, form, choices);
  const rows = pickRange(sorted, form.from, form.to, (row) => row.id);
  if (!rows) throw refuse(REPORT_SAY.details);
  const named = option.list === 'parties-name' || option.list === 'items-name';
  const word = (id: string): string => {
    const choice = choices.find((entry) => entry.id === id);
    return (named ? choice?.name : choice?.code) ?? '';
  };
  return { rows, scope: `${option.label} ${word(form.from)} To ${word(form.to)}` };
}

const dated = (label: string, from: string, to: string): string => `${label} From ${durgaDate(from)} To ${durgaDate(to)}`;
const between = (column: string, from: string, to: string): read.Narrow => (query) => query.gte(column, from).lte(column, to);
const isParties = (option: ReportFor): boolean => option.list === 'parties-code' || option.list === 'parties-name';
const isItems = (option: ReportFor): boolean => option.list === 'items-code' || option.list === 'items-name';
const billsBy = (option: ReportFor): BillsBy => (option.details === 'date' ? 'date' : isParties(option) ? 'party' : 'number');
const linesBy = (option: ReportFor): LinesBy => (isItems(option) ? 'item' : billsBy(option));
const PAYMENTS_BY: Readonly<Record<string, PaymentsBy>> = {
  'PAYMENT NO': 'number', 'PAYMENT DATE': 'date', 'PARTY CODE': 'party', 'PARTY NAME': 'party', SALES: 'sales', LABOUR: 'labour', ADVANCE: 'advance', 'PAY REF': 'reference',
};
const typeOf = (kind: 'sales' | 'labour'): ReportBill['bill_type'] => (kind === 'sales' ? 'supply' : 'job_work');
const kindWord = (kind: 'sales' | 'labour'): string => BILL_KINDS.find(([, value]) => value === kind)?.[0] ?? '';
const live = (bill: ReportBill): boolean => bill.cancelled_at === null;

// ---- The reports ------------------------------------------------------------------------------------

type Head = (scope: string) => ReportHead;

/** Report For, From and To. With a drop-down of numbers or parties the period is the year of today. */
async function rangeReport(db: SupabaseClient, name: ReportName, form: RangeForm, today: string, parties: readonly ReportParty[], head: Head): Promise<ReportDoc> {
  const option = REPORTS[name].reportFor.find((entry) => entry.label === form.for);
  if (!option) throw refuse(REPORT_SAY.details);
  if (option.details !== 'list') check(name, form);
  const year = booksYear(today);
  const yearly = <T>({ rows, scope }: Picked<T>): Picked<T> => ({ rows, scope: `${scope} (${financialYear(today)})` });
  /** The groups' order: by code when the range is by code, else by name. */
  const order = partiesBy(parties, option.list);
  const pickParties = (): { ids: Set<string>; scope: string } => {
    const { rows, scope } = yearly(fromTo(name, form, option, order, partyChoice));
    return { ids: new Set(rows.map((party) => party.id)), scope };
  };
  const rangeBills = async (): Promise<Picked<ReportBill>> => {
    if (option.details === 'date') return { rows: await read.bills(db, between('invoice_date', form.from, form.to)), scope: dated(option.label, form.from, form.to) };
    const all = await yearBills(db, year);
    if (option.list === 'bills') return yearly(fromTo(name, form, option, all, billChoice));
    const { ids, scope } = pickParties();
    return { rows: all.filter((bill) => ids.has(bill.customer_id)), scope };
  };

  switch (name) {
    case 'sales-register': {
      const { rows, scope } = await rangeBills();
      return salesRegister({ head: head(scope), bills: rows, parties: order, by: billsBy(option) });
    }
    case 'sales-report': {
      const products = isItems(option) ? productsBy(await read.products(db), option.list) : [];
      const items = isItems(option) ? yearly(fromTo(name, form, option, products, itemChoice)) : null;
      const { rows: bills, scope } = items ? { rows: await yearBills(db, year), scope: items.scope } : await rangeBills();
      const kept = items ? new Set(items.rows.map((product) => product.id)) : null;
      const lines = (await read.linesOf(db, bills.filter(live).map((bill) => bill.id)))
        .filter((line) => kept === null || (line.stud_item_id !== null && kept.has(line.stud_item_id)));
      return salesReport({ head: head(scope), bills, lines, parties: order, products, by: linesBy(option) });
    }
    case 'order-register':
    case 'order-pending': {
      let picked: Picked<ReportOrder>;
      if (option.details === 'date') {
        picked = { rows: await read.orders(db, between('order_date', form.from, form.to)), scope: dated(option.label, form.from, form.to) };
      } else if (option.list === 'orders') {
        picked = yearly(fromTo(name, form, option, await yearOrders(db, year), orderChoice));
      } else {
        const { ids, scope } = pickParties();
        picked = { rows: (await yearOrders(db, year)).filter((o) => ids.has(o.customer_id)), scope };
      }
      const by = billsBy(option);
      const sorted = sortedOrders(picked.rows, by, order);
      if (name === 'order-register') return orderRegister(head(picked.scope), sorted, order, by);
      const who = new Map(order.map((party) => [party.id, party.name]));
      const papers = sorted.map((o) => ({ id: o.id, no: o.order_no, date: o.order_date, party: who.get(o.customer_id) ?? '' }));
      return pendingGoods(name, head(picked.scope), papers, await read.movements(db, 'ORDER', papers.map((p) => p.id)));
    }
    case 'sales-invoice-pending': {
      const period = between('dc_date', form.from, form.to);
      const open = await read.challans(db, (q) => period(q).is('invoice_id', null).is('cancelled_at', null));
      const papers = open.sort(compareBy((dc) => dc.dc_date, (dc) => dc.dc_seq))
        .map((dc) => ({ id: dc.id, no: dc.dc_no, date: dc.dc_date, party: dc.customer_snapshot?.name ?? '' }));
      return pendingGoods(name, head(dated(option.label, form.from, form.to)), papers, await read.movements(db, 'DC', papers.map((p) => p.id)));
    }
    case 'dc-register': {
      let picked: Picked<ReportChallan>;
      let mode: string | undefined;
      if (option.details === 'date') picked = { rows: await read.challans(db, between('dc_date', form.from, form.to)), scope: dated(option.label, form.from, form.to) };
      else if (option.list === 'challans') picked = yearly(fromTo(name, form, option, await yearChallans(db, year), challanChoice));
      else if (option.list === 'order-modes') {
        const selected = yearly(fromTo(name, form, option, modes, (entry) => entry));
        if (selected.rows.length === 1) mode = selected.rows[0]?.id;
        picked = { rows: await yearChallans(db, year), scope: selected.scope };
      } else picked = { rows: await yearChallans(db, year), scope: '' };
      const goods = await read.sentOn(db, picked.rows.flatMap((challan) => (challan.invoice_id === null ? [challan.id] : [])), mode);
      const billed = await read.billedFrom(db, goods.map((line) => line.id));
      const bills = await read.billsIn(db, [...picked.rows.flatMap((challan) => challan.invoice_id ?? []), ...billed.map((line) => line.invoice_id)]);
      if (isParties(option)) {
        const { ids, scope } = pickParties();
        const buyer = new Map(bills.map((bill) => [bill.id, bill.customer_id]));
        picked = { rows: picked.rows.filter((challan) => ids.has(challan.customer_id ?? buyer.get(challan.invoice_id ?? '') ?? '')), scope };
      }
      const own = new Set(picked.rows.map((challan) => challan.invoice_id));
      const lines = await read.linesOf(db, bills.filter((bill) => own.has(bill.id)).map((bill) => bill.id), mode);
      if (mode) {
        // Filter quantities and linked invoice numbers as well as the DC itself on mixed challans.
        const dcIds = new Set(goods.map((line) => line.delivery_id));
        const billIds = new Set(lines.filter((line) => !CHARGE_LINES.has(line.description)).map((line) => line.invoice_id));
        picked.rows = picked.rows.filter((dc) => dc.invoice_id === null ? dcIds.has(dc.id) : billIds.has(dc.invoice_id));
      }
      return dcRegister({ head: head(picked.scope), challans: picked.rows, bills, lines, goods, billed, parties: order, by: billsBy(option) });
    }
    case 'payment-register': {
      const by = PAYMENTS_BY[option.label] ?? 'number';
      if (by === 'sales' || by === 'labour') {
        // Money put on bills in the dates: when it went on, which may be after it came in.
        const payments = await read.livePayments(db, between('received_on', form.from, form.to));
        const [receipts, bills] = await Promise.all([
          read.liveReceiptsIn(db, 'id', payments.map((payment) => payment.receipt_id)),
          read.billsIn(db, payments.flatMap((payment) => (payment.invoice_id === null ? [] : [payment.invoice_id]))),
        ]);
        return paymentRegister({ head: head(dated(option.label, form.from, form.to)), for: by, receipts, payments, bills, parties: order });
      }
      let picked: Picked<ReportReceipt>;
      if (option.details === 'date') picked = { rows: await read.receipts(db, between('received_on', form.from, form.to)), scope: dated(option.label, form.from, form.to) };
      else if (option.list === 'receipts') picked = yearly(fromTo(name, form, option, await yearReceipts(db, year), receiptChoice));
      else {
        const { ids, scope } = pickParties();
        picked = { rows: (await yearReceipts(db, year)).filter((receipt) => ids.has(receipt.customer_id)), scope };
      }
      // Every live use of these payments, whenever it was made: what is left of one is its advance.
      const payments = await read.livePaymentsIn(db, 'receipt_id', picked.rows.map((receipt) => receipt.id));
      return paymentRegister({ head: head(picked.scope), for: by, receipts: picked.rows, payments, bills: [], parties: order });
    }
    case 'party-master': {
      if (option.details === 'none') {
        // MOBILE NO or GST NO: every party that has one, in the order of it.
        const field = (party: ReportParty): string => ((option.label === 'GST NO' ? party.gstin : party.mobile) ?? '').trim();
        const having = parties.filter((party) => field(party) !== '').sort((a, b) => byText(field(a), field(b)) || byText(a.party_code, b.party_code));
        return partyMaster({ head: head(`Every party with a ${option.label}`), parties: having });
      }
      const { rows, scope } = fromTo(name, form, option, order, partyChoice);
      return partyMaster({ head: head(scope), parties: rows });
    }
    case 'pin-code': {
      const field = option.list;
      if (field !== 'pincode' && field !== 'post_office' && field !== 'taluk' && field !== 'district') throw refuse(REPORT_SAY.details);
      const offices = (await read.pins(db)).sort((a, b) => byText(a.pincode, b.pincode) || byText(a.post_office, b.post_office));
      const { rows, scope } = placeRange(name, form, option, offices, (p) => p[field]);
      return pinMaster(head(scope), rows);
    }
    case 'item-master': {
      const [items, groups] = await Promise.all([read.products(db), listItemGroups(db)]);
      const products = productsBy(items, option.list);
      const { rows, scope } = option.list === 'locations'
        ? placeRange(name, form, option, products, (p) => p.location ?? '')
        : fromTo(name, form, option, products, itemChoice);
      const doc = itemMaster({ head: head(scope), products: rows, byLocation: option.list === 'locations' });
      return { ...doc, itemGroups: groups.map((g) => ({ id: g.id, label: `${g.group_code} - ${g.group_name}` })) };
    }
    case 'payment-pending':
    case 'payment-invoice':
      throw refuse(REPORT_SAY.details);
  }
}

/** Payment Pending: the ticked parties (by code) that owe, as their bills stand today. */
async function pendingReport(db: SupabaseClient, form: PendingForm, parties: readonly ReportParty[], head: Head): Promise<ReportDoc> {
  check('payment-pending', form);
  const byName = partiesBy(parties, 'parties-name');
  const codes = form.parties === 'all' ? null : new Set(form.parties);
  const chosen = codes ? byName.filter((party) => codes.has(party.party_code)) : byName;
  if (codes && chosen.length !== codes.size) throw refuse(REPORT_SAY.parties);
  const ids = new Set(chosen.map((party) => party.id));
  const owed: read.Narrow = (query) => query.eq('bill_type', typeOf(form.mode)).is('cancelled_at', null).neq('payment_status', 'paid').lte('invoice_date', form.on);
  const bills = (await read.bills(db, owed)).filter((bill) => ids.has(bill.customer_id));
  // Every live payment of these parties: what cleared the opening balance, and what is advance.
  const receipts = await read.liveReceiptsIn(db, 'customer_id', [...ids]);
  const payments = await read.livePaymentsIn(db, 'receipt_id', receipts.map((receipt) => receipt.id));
  const scope = `${kindWord(form.mode)}, bills up to ${durgaDate(form.on)}, Selected Parties : ${codes ? chosen.length : 'All'}`;
  return paymentPending({ head: head(scope), mode: form.mode, on: form.on, parties: chosen, bills, receipts, payments });
}

/** Payment Register Invoice Wise: the bills of the kind in the dates, of one party or all. */
async function invoiceReport(db: SupabaseClient, form: InvoiceForm, parties: readonly ReportParty[], head: Head): Promise<ReportDoc> {
  check('payment-invoice', form);
  const one = form.selection === 'selection' ? parties.find((party) => party.id === form.party) : undefined;
  if (form.selection === 'selection' && !one) throw refuse(REPORT_SAY.party);
  const bills = await read.bills(db, (query) => {
    const kept = query.eq('bill_type', typeOf(form.for)).is('cancelled_at', null).gte('invoice_date', form.from).lte('invoice_date', form.to);
    return one ? kept.eq('customer_id', one.id) : kept;
  });
  const payments = await read.livePaymentsIn(db, 'invoice_id', bills.map((bill) => bill.id));
  const receipts = await read.liveReceiptsIn(db, 'id', payments.map((payment) => payment.receipt_id));
  const scope = `${kindWord(form.for)}, ${dated('Date', form.from, form.to)}, ${one ? `Party : ${one.name}` : 'All Parties'}`;
  return paymentInvoiceWise({ head: head(scope), kind: form.for, parties: partiesBy(parties, 'parties-name'), bills, receipts, payments });
}

/** A report of Durga's from the boxes of its screen; `today` is the IST date of the request. */
export async function buildReport(db: SupabaseClient, name: ReportName, form: ReportForm, today: string): Promise<ReportDoc> {
  if (REPORTS[name].kind !== form.kind) throw refuse(REPORT_SAY.details);
  const [company, parties] = await Promise.all([getCompany(db), name === 'pin-code' || name === 'item-master' ? [] : read.parties(db)]);
  const head: Head = (scope) => ({ company: { name: company?.legal_name ?? '', address: company?.address ?? null }, scope, printed: durgaDate(today) });
  const doc = form.kind === 'pending'
    ? await pendingReport(db, form, parties, head)
    : form.kind === 'invoice'
      ? await invoiceReport(db, form, parties, head)
      : await rangeReport(db, name, form, today, parties, head);
  if (doc.rows.length > MOST_ROWS) throw new ApiError(422, 'TOO_MANY', REPORT_SAY.many);
  return doc;
}
