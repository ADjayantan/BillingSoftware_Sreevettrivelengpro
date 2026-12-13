/**
 * Durga's reports (specs/durga-report-plan.md): what the two routes are asked, and the rows the
 * reports read, numerics as text.
 */
import { z } from 'zod';
import type { ReportForm } from '../report-form';
import { LIST_NAMES, REPORT_NAMES, REPORTS, type ReportName } from '../report-words';
import * as c from './common';
import { paymentMode, transportMode } from './invoices';

// ---- What the routes are asked -------------------------------------------------------------------

export const reportName = z.enum(REPORT_NAMES);
export const choicesQuery = z.object({ list: z.enum(LIST_NAMES) });

/** The boxes of a report's screen, as `reportPath` wrote them, and `as: 'pdf'` for the file. */
export interface ReportAsk {
  form: ReportForm;
  as?: 'pdf' | undefined;
}

const as = z.literal('pdf').optional();
/** A date, or an id of the list: which it must be, and whether it is right, the report says (formProblem). */
const box = z.string().trim().max(40).default('');
const kind = z.enum(['sales', 'labour']);
/** Ticked parties go by code, a few letters each, so that hundreds of them still fit in one address. */
const codes = z.string().max(6000).transform((text) => text.split(',')).pipe(z.array(z.string().regex(/^[A-Z][A-Z0-9]{0,4}$/)).min(1).max(1000));

const range = (name: ReportName): z.ZodType<ReportAsk> =>
  z.object({ for: z.enum(REPORTS[name].reportFor.map((option) => option.label)), from: box, to: box, as })
    .transform(({ as: file, ...form }): ReportAsk => ({ form: { kind: 'range', ...form }, as: file }));
const pending: z.ZodType<ReportAsk> = z.object({ mode: kind, on: box, parties: z.union([z.literal('all'), codes]), as })
  .transform(({ as: file, ...form }): ReportAsk => ({ form: { kind: 'pending', ...form }, as: file }));
const invoice: z.ZodType<ReportAsk> = z.object({ for: kind, selection: z.enum(['all', 'selection']), party: z.union([z.literal(''), c.id]).default(''), from: box, to: box, as })
  .transform(({ as: file, ...form }): ReportAsk => ({ form: { kind: 'invoice', ...form }, as: file }));

/** What a report's address may hold: its own Report For choices, or Payment Pending's or Invoice Wise's boxes. */
export function reportQuery(name: ReportName): z.ZodType<ReportAsk> {
  const { kind: boxes } = REPORTS[name];
  return boxes === 'pending' ? pending : boxes === 'invoice' ? invoice : range(name);
}

// ---- What the reports read -----------------------------------------------------------------------

/** A bill: its own copy of the party's name, its figures as they were issued, what is paid today. */
export const reportBill = z.object({
  id: c.id,
  invoice_no: z.string(),
  fiscal_year: z.string(),
  invoice_seq: z.number(),
  bill_type: z.enum(['supply', 'job_work']),
  invoice_date: z.string(),
  due_date: z.string(),
  customer_id: c.id,
  customer_snapshot: z.looseObject({ name: z.string() }),
  subtotal: z.string(),
  discount_amount: z.string(),
  packing_charge: z.string(),
  delivery_charge: z.string(),
  cgst: z.string(),
  sgst: z.string(),
  igst: z.string(),
  round_off: z.string(),
  grand_total: z.string(),
  amount_paid: z.string(),
  payment_status: z.enum(['unpaid', 'partial', 'paid']),
  cancelled_at: z.string().nullable(),
});
export type ReportBill = z.infer<typeof reportBill>;

/** A line of a bill: goods, or one of the charge lines (bill-draft.ts CHARGE_LINE). */
export const reportLine = z.object({
  id: c.id,
  invoice_id: c.id,
  line_no: z.number(),
  stud_item_id: c.id.nullable(),
  description: z.string(),
  qty_pieces: z.number().nullable(),
  total_weight_kg: z.string().nullable(),
  billing_unit: z.enum(['pcs', 'kg']),
  unit_rate: z.string(),
  line_total: z.string(),
  discount_amount: z.string(),
});
export type ReportLine = z.infer<typeof reportLine>;

/** A challan: of a job-work bill, or made on its own before any bill (017): then it has its own party. */
export const reportChallan = z.object({
  id: c.id,
  invoice_id: c.id.nullable(),
  dc_no: z.string(),
  fiscal_year: z.string(),
  dc_seq: z.number(),
  dc_date: z.string(),
  transport_mode: transportMode,
  vehicle_no: z.string().nullable(),
  customer_id: c.id.nullable(),
  customer_snapshot: z.looseObject({ name: z.string() }).nullable(),
  cancelled_at: z.string().nullable(),
});
export type ReportChallan = z.infer<typeof reportChallan>;

/** A line of a challan made before its bill. */
export const reportSent = z.object({ id: c.id, delivery_id: c.id, billing_unit: z.enum(['pcs', 'kg']), quantity: z.string() });
export type ReportSent = z.infer<typeof reportSent>;

/** A line of a bill, made of such a line. */
export const reportBilled = z.object({ id: c.id, invoice_id: c.id, delivery_item_id: c.id });
export type ReportBilled = z.infer<typeof reportBilled>;

export const reportOrder = z.object({
  id: c.id, customer_id: c.id, order_no: z.string(), order_date: z.string(), fiscal_year: z.string(), order_seq: z.number(),
  gross_total: z.string(), discount_amount: z.string(), cgst: z.string(), sgst: z.string(), igst: z.string(),
  other_charges: z.string(), round_off: z.string(), net_amount: z.string(),
});
export type ReportOrder = z.infer<typeof reportOrder>;

/** The source of each open quantity and the movements to deduct from it. */
const source = z.object({
  id: c.id, line_no: z.number(), description: z.string(), ref_no: z.string(), quantity: z.string(), billing_unit: z.enum(['pcs', 'kg']),
});
export const orderSource = source.extend({ order_id: c.id });
export const dcSource = source.extend({ delivery_id: c.id });
export type ReportSource = z.infer<typeof source> & { parent: string };
export const sentFromOrder = z.object({ id: c.id, order_item_id: c.id, delivery_id: c.id, quantity: z.string() });
export const billedFromSource = z.object({
  id: c.id, invoice_id: c.id, delivery_item_id: c.id.nullable(), order_item_id: c.id.nullable(),
  billing_unit: z.enum(['pcs', 'kg']), qty_pieces: z.number().nullable(), total_weight_kg: z.string().nullable(),
});
export const liveDocument = z.object({ id: c.id });

/** A payment that came in (REC/<FY>/<seq>). */
export const reportReceipt = z.object({
  id: c.id,
  receipt_no: z.string(),
  fiscal_year: z.string(),
  receipt_seq: z.number(),
  customer_id: c.id,
  received_on: z.string(),
  amount: z.string(),
  mode: paymentMode,
  reference: z.string().nullable(),
  voided_at: z.string().nullable(),
});
export type ReportReceipt = z.infer<typeof reportReceipt>;

/** Money of one receipt put on one bill, or on the opening balance (`invoice_id` null). */
export const reportPayment = z.object({
  id: c.id,
  receipt_id: c.id,
  invoice_id: c.id.nullable(),
  amount: z.string(),
  received_on: z.string(),
  from_advance: z.boolean(),
  voided_at: z.string().nullable(),
});
export type ReportPayment = z.infer<typeof reportPayment>;

/** A party as it is today. */
export const reportParty = z.object({
  id: c.id,
  party_code: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  mobile: z.string().nullable(),
  phone: z.string().nullable(),
  gstin: z.string().nullable(),
  opening_balance: z.string(),
  is_active: z.boolean(),
});
export type ReportParty = z.infer<typeof reportParty>;
