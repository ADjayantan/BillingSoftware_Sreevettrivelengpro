import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PIN_CODE_COLUMNS, STUD_COLUMNS } from '@/lib/data';
import { readTable, readTableIn, type TableQuery } from '@/lib/read-all';
import { pinCodeRow, studItemRow, type StudItem } from '@/lib/schemas/masters';
import * as s from '@/lib/schemas/reports';

/*
 * What Durga's reports read (specs/durga-report-plan.md), with the signed-in person's own session, so
 * RLS decides what they see. Bills as they were issued; money only while it is live (a deleted
 * payment and its uses are never read); parties and products as they are today.
 */

const BILL =
  'id,invoice_no,fiscal_year,invoice_seq,bill_type,invoice_date,due_date,customer_id,customer_snapshot,subtotal::text,discount_amount::text,packing_charge::text,delivery_charge::text,cgst::text,sgst::text,igst::text,round_off::text,grand_total::text,amount_paid::text,payment_status,cancelled_at';
const LINE = 'id,invoice_id,line_no,stud_item_id,description,qty_pieces,total_weight_kg::text,billing_unit,unit_rate::text,line_total::text,discount_amount::text';
const CHALLAN = 'id,invoice_id,dc_no,fiscal_year,dc_seq,dc_date,transport_mode,vehicle_no,customer_id,customer_snapshot,cancelled_at';
const RECEIPT = 'id,receipt_no,fiscal_year,receipt_seq,customer_id,received_on,amount::text,mode,reference,voided_at';
const PAYMENT = 'id,receipt_id,invoice_id,amount::text,received_on,from_advance,voided_at';
const PARTY = 'id,party_code,name,address,mobile,phone,gstin,opening_balance::text,is_active';

export type Narrow = (query: TableQuery) => TableQuery;
const live: Narrow = (query) => query.is('voided_at', null);

export const bills = (db: SupabaseClient, narrow: Narrow): Promise<s.ReportBill[]> => readTable(db, 'invoices', BILL, s.reportBill, narrow);
export const billsIn = (db: SupabaseClient, ids: readonly string[]): Promise<s.ReportBill[]> => readTableIn(db, 'invoices', BILL, s.reportBill, 'id', ids);
const byMode = (mode?: string): Narrow => (q) => mode ? q.eq('order_mode', mode) : q;
export const linesOf = (db: SupabaseClient, billIds: readonly string[], mode?: string): Promise<s.ReportLine[]> =>
  readTableIn(db, 'invoice_items', LINE, s.reportLine, 'invoice_id', billIds, byMode(mode));
/** Challans with a number: how the goods of any other bill went is no paper. */
export const challans = (db: SupabaseClient, narrow: Narrow): Promise<s.ReportChallan[]> =>
  readTable(db, 'deliveries', CHALLAN, s.reportChallan, (query) => narrow(query).not('dc_no', 'is', null));
export const sentOn = (db: SupabaseClient, challanIds: readonly string[], mode?: string): Promise<s.ReportSent[]> =>
  readTableIn(db, 'delivery_items', 'id,delivery_id,billing_unit,quantity::text', s.reportSent, 'delivery_id', challanIds, byMode(mode));
export const billedFrom = (db: SupabaseClient, sentIds: readonly string[]): Promise<s.ReportBilled[]> =>
  readTableIn(db, 'invoice_items', 'id,invoice_id,delivery_item_id', s.reportBilled, 'delivery_item_id', sentIds);

export const receipts = (db: SupabaseClient, narrow: Narrow): Promise<s.ReportReceipt[]> => readTable(db, 'receipts', RECEIPT, s.reportReceipt, narrow);
export const liveReceiptsIn = (db: SupabaseClient, column: 'id' | 'customer_id', ids: readonly string[]): Promise<s.ReportReceipt[]> =>
  readTableIn(db, 'receipts', RECEIPT, s.reportReceipt, column, ids, live);
export const livePayments = (db: SupabaseClient, narrow: Narrow): Promise<s.ReportPayment[]> =>
  readTable(db, 'payments', PAYMENT, s.reportPayment, (query) => live(narrow(query)));
export const livePaymentsIn = (db: SupabaseClient, column: 'receipt_id' | 'invoice_id', ids: readonly string[]): Promise<s.ReportPayment[]> =>
  readTableIn(db, 'payments', PAYMENT, s.reportPayment, column, ids, live);

export const parties = (db: SupabaseClient): Promise<s.ReportParty[]> => readTable(db, 'customers', PARTY, s.reportParty);
export const pins = (db: SupabaseClient) => readTable(db, 'pin_codes', PIN_CODE_COLUMNS, pinCodeRow);
export const products = (db: SupabaseClient): Promise<StudItem[]> => readTable(db, 'stud_items', STUD_COLUMNS, studItemRow);

const ORDER = 'id,customer_id,order_no,order_date,fiscal_year,order_seq,gross_total::text,discount_amount::text,cgst::text,sgst::text,igst::text,other_charges::text,round_off::text,net_amount::text';
export const orders = (db: SupabaseClient, narrow: Narrow): Promise<s.ReportOrder[]> =>
  readTable(db, 'customer_orders', ORDER, s.reportOrder, narrow);

const SOURCE = 'id,line_no,description,ref_no,quantity::text,billing_unit';
const BILLED = 'id,invoice_id,delivery_item_id,order_item_id,billing_unit,qty_pieces,total_weight_kg::text';
const active: Narrow = (q) => q.is('cancelled_at', null);

/** Unlike the entry picker, these reports need all parties and may exceed 500 lines.
 * Filter by the source document's date, but count live uses even in later years. */
export async function movements(db: SupabaseClient, kind: 'ORDER' | 'DC', ids: string[]) {
  const sources: s.ReportSource[] = kind === 'ORDER'
    ? (await readTableIn(db, 'customer_order_items', SOURCE + ',order_id', s.orderSource, 'order_id', ids)).map((row) => ({ ...row, parent: row.order_id }))
    : (await readTableIn(db, 'delivery_items', SOURCE + ',delivery_id', s.dcSource, 'delivery_id', ids)).map((row) => ({ ...row, parent: row.delivery_id }));
  const keys = sources.map((line) => line.id);
  const link = kind === 'ORDER' ? 'order_item_id' : 'delivery_item_id';
  const [billed, sent] = await Promise.all([
    readTableIn(db, 'invoice_items', BILLED, s.billedFromSource, link, keys),
    kind === 'ORDER' ? readTableIn(db, 'delivery_items', 'id,order_item_id,delivery_id,quantity::text', s.sentFromOrder, 'order_item_id', keys) : [],
  ]);
  const [invoices, deliveries] = await Promise.all([
    readTableIn(db, 'invoices', 'id', s.liveDocument, 'id', billed.map((row) => row.invoice_id), active),
    readTableIn(db, 'deliveries', 'id', s.liveDocument, 'id', sent.map((row) => row.delivery_id), active),
  ]);
  const liveBills = new Set(invoices.map((row) => row.id));
  const liveDCs = new Set(deliveries.map((row) => row.id));
  const uses = [
    ...sent.filter((row) => liveDCs.has(row.delivery_id)).map((row) => ({ id: row.order_item_id, quantity: row.quantity })),
    ...billed.filter((row) => liveBills.has(row.invoice_id)).map((row) => {
      const quantity = row.billing_unit === 'pcs' ? row.qty_pieces : row.total_weight_kg;
      const id = row[link];
      if (id === null || quantity === null) throw new Error('Missing source or quantity on an invoice line');
      return { id, quantity: String(quantity) };
    }),
  ];
  return { sources, uses };
}
