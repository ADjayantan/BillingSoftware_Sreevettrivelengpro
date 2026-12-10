import { z } from 'zod';
import * as c from './common';
import { deliveryRow, deliveryStatus, partySnapshot, supplierSnapshot } from './invoices';
import type { RateParty } from './rates';

// ---- Durga's Customer Order and Delivery Challan (migration 017) ------------

/** Always a product of the Item Master. */
const goodsLine = z.object({
  /** The line being changed; a new line has none. */
  id: c.id.nullable().default(null),
  stud_item_id: c.id,
  description: c.requiredText(300),
  hsn_sac: c.hsnSac,
  billing_unit: z.enum(['pcs', 'kg']),
  quantity: c.positiveDecimal(6, 8),
  rate: c.rupees.refine((value) => /[1-9]/.test(value), 'Enter Rate'),
  ref_no: c.requiredText(40),
  ref_date: c.isoDate,
});
const wholePieces = (line: { billing_unit: string; quantity: string }): boolean => line.billing_unit === 'kg' || /^\d+$/.test(line.quantity);
const PIECES = { path: ['quantity'], message: 'Pieces must be whole' };

const orderLine = goodsLine.refine(wholePieces, PIECES);
const taxPercent = z
  .string()
  .trim()
  .refine((value) => /^\d{1,3}(\.\d{1,3})?$/.test(value) && Number(value) <= 100, 'A tax % is between 0 and 100, with at most 3 decimals');

const orderFacts = {
  lines: z.array(orderLine).min(1, 'Add at least one item').max(500),
  discount_percent: c.decimal(2, 2).default('0'),
  cgst_percent: taxPercent,
  sgst_percent: taxPercent,
  igst_percent: taxPercent,
  other_charges: c.rupees.default('0'),
  /** The NET AMOUNT the person saw: any other is not saved. */
  expected_net_paise: z.number().int().nonnegative(),
};
/** A saved order keeps its number, date and party. */
export const orderEdit = z.object(orderFacts);
export type OrderEdit = z.output<typeof orderEdit>;
export const orderInput = orderEdit.extend({ client_order_id: c.id, order_date: c.isoDate, customer_id: c.id });
export type OrderInput = z.input<typeof orderInput>;
export const orderSaved = z.object({ order_id: c.id, order_no: z.string(), replayed: z.boolean() });
export type OrderSaved = z.infer<typeof orderSaved>;

const challanLine = goodsLine
  .extend({ order_mode: z.enum(['DIRECT', 'ORDER']).default('DIRECT'), order_item_id: c.id.nullable().default(null) })
  .refine(wholePieces, PIECES)
  .refine((line) => (line.order_mode === 'ORDER') === (line.order_item_id !== null), { path: ['order_mode'], message: 'Pick the pending line again' });
export const challanEdit = z.object({ lines: z.array(challanLine).min(1, 'Add at least one item').max(500) });
export type ChallanEdit = z.output<typeof challanEdit>;
export const challanInput = challanEdit.extend({ client_challan_id: c.id, dc_date: c.isoDate, customer_id: c.id });
export type ChallanInput = z.input<typeof challanInput>;
export const challanSaved = z.object({ delivery_id: c.id, dc_no: z.string(), replayed: z.boolean() });
export type ChallanSaved = z.infer<typeof challanSaved>;

/** Durga's lists look for a number, a party or a party code. */
export const findQuery = z.object({ q: z.string().trim().max(60).default('') });

export const orderRow = z.object({
  id: c.id, order_no: z.string(), order_date: z.string(), party_code: z.string().nullable(), customer: z.string(), gross_total: z.string(), net_amount: z.string(),
});
export type OrderRow = z.infer<typeof orderRow>;

/** The bill's number is there only on a challan of a job-work bill. */
export const challanRow = z.object({
  id: c.id,
  dc_no: z.string(),
  dc_date: z.string(),
  party_code: z.string().nullable(),
  customer: z.string(),
  invoice_id: c.id.nullable(),
  invoice_no: z.string().nullable(),
  status: deliveryStatus,
  cancelled: z.boolean(),
});
export type ChallanRow = z.infer<typeof challanRow>;

/** What a party's challans or orders have left. `except`: the challan or the bill being changed. */
export const pendingQuery = z.object({ party: c.id, mode: z.enum(['DC', 'ORDER']), except: c.id.nullable().default(null) });
export const pendingRow = z.object({
  source_id: c.id,
  doc_no: z.string(),
  doc_date: z.string(),
  order_no: z.string().nullable(),
  order_date: z.string().nullable(),
  stud_item_id: c.id,
  item_code: z.string(),
  description: z.string(),
  hsn_sac: z.string(),
  gst_rate_percent: z.string(),
  billing_unit: z.enum(['pcs', 'kg']),
  quantity: z.string(),
  pending: z.string(),
  unit_rate: z.string(),
  ref_no: z.string(),
  ref_date: z.string(),
});
export type PendingRow = z.infer<typeof pendingRow>;

// ---- As the database keeps them ----------------------------------------------
export const goodsRow = z.object({
  id: c.id,
  stud_item_id: c.id,
  description: z.string(),
  hsn_sac: z.string(),
  billing_unit: z.enum(['pcs', 'kg']),
  quantity: z.string(),
  unit_rate: z.string(),
  line_total: z.string(),
  ref_no: z.string(),
  ref_date: z.string(),
});
export const challanGoodsRow = goodsRow.extend({
  order_mode: z.enum(['DIRECT', 'ORDER']),
  order_item_id: c.id.nullable(),
  order_no: z.string().nullable(),
  order_date: z.string().nullable(),
  source_qty: z.string().nullable(),
});
export const orderHead = z.object({
  id: c.id,
  order_no: z.string(),
  order_date: z.string(),
  customer_id: c.id,
  gross_total: z.string(),
  discount_percent: z.string(),
  discount_amount: z.string(),
  cgst_percent: z.string(),
  sgst_percent: z.string(),
  igst_percent: z.string(),
  cgst: z.string(),
  sgst: z.string(),
  igst: z.string(),
  other_charges: z.string(),
  round_off: z.string(),
  net_amount: z.string(),
});
export const challanRead = deliveryRow.extend({
  invoice_id: c.id.nullable(),
  customer_id: c.id.nullable(),
  customer_snapshot: partySnapshot.nullable(),
  supplier_snapshot: supplierSnapshot.nullable(),
  cancelled_at: z.string().nullable(),
  cancellation_reason: z.string().nullable(),
});

// ---- As Durga's screens show them ---------------------------------------------
export interface OrderLine extends Omit<z.infer<typeof goodsRow>, 'unit_rate'> {
  item_code: string;
  rate: string;
}
export interface OrderFound extends Omit<z.infer<typeof orderHead>, 'customer_id'> {
  party: RateParty;
  lines: OrderLine[];
}

/** A job-work bill's own challan has the bill's lines, which are no lines of a challan: no id, and perhaps no product. */
export interface ChallanLine extends Omit<OrderLine, 'id' | 'stud_item_id' | 'ref_no' | 'ref_date'> {
  id: string | null;
  stud_item_id: string | null;
  ref_no: string | null;
  ref_date: string | null;
  order_mode: 'DIRECT' | 'DC' | 'ORDER';
  order_item_id: string | null;
  /** The order this line came from, as it stood. */
  order_no: string | null;
  order_date: string | null;
  source_qty: string | null;
}
export interface ChallanFound {
  delivery: z.infer<typeof deliveryRow> & { dc_no: string };
  party: RateParty;
  customer_snapshot: z.infer<typeof partySnapshot>;
  supplier_snapshot: z.infer<typeof supplierSnapshot>;
  /** The job-work bill it belongs to: changed and cancelled only there. */
  bill: { id: string; invoice_no: string } | null;
  cancelled: boolean;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  lines: ChallanLine[];
}
