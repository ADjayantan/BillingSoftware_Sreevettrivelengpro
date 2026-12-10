import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { STUD_COLUMNS } from '@/lib/data';
import { readTable, readTableIn, type TableQuery } from '@/lib/read-all';
import { studItemRow, type StudItem } from '@/lib/schemas/masters';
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
export const linesOf = (db: SupabaseClient, billIds: readonly string[]): Promise<s.ReportLine[]> =>
  readTableIn(db, 'invoice_items', LINE, s.reportLine, 'invoice_id', billIds);
/** Challans with a number: how the goods of any other bill went is no paper. */
export const challans = (db: SupabaseClient, narrow: Narrow): Promise<s.ReportChallan[]> =>
  readTable(db, 'deliveries', CHALLAN, s.reportChallan, (query) => narrow(query).not('dc_no', 'is', null));
export const sentOn = (db: SupabaseClient, challanIds: readonly string[]): Promise<s.ReportSent[]> =>
  readTableIn(db, 'delivery_items', 'id,delivery_id,billing_unit,quantity::text', s.reportSent, 'delivery_id', challanIds);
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
export const products = (db: SupabaseClient): Promise<StudItem[]> => readTable(db, 'stud_items', STUD_COLUMNS, studItemRow);
