/** Payment Entry (013_payment_entry.sql): payments from a party, what it owes, and where the money went. */
import { z } from 'zod';
import * as c from './common';
import { paymentMode, withReferenceRule } from './invoices';

/** An amount of the database, as text: never a JSON number. */
const money = z.string().regex(/^-?\d{1,14}\.\d{2}$/);

/** One line of the posting the screen showed: what went on the opening balance or on one bill. */
const shownLine = z.object({ due: z.union([z.literal('opening'), c.id]), from_advance: c.rupees, adjusted: c.rupees });

export const receiptInput = withReferenceRule(
  z.object({
    client_receipt_id: c.id,
    customer_id: c.id,
    amount: c.rupees.refine((value) => /[1-9]/.test(value), 'Must be more than zero'),
    received_on: c.isoDate,
    mode: paymentMode,
    reference: c.optionalText(80),
    shown: z.object({ lines: z.array(shownLine).max(1000), kept: c.rupees }),
  }),
);
export type ReceiptInput = z.input<typeof receiptInput>;

export const receiptAnswer = z.object({ receipt_id: c.id, receipt_no: z.string(), kept: money, advance: money, replayed: z.boolean() });
export type ReceiptAnswer = z.infer<typeof receiptAnswer>;

export const advanceAnswer = z.object({ used: money, items: z.number().int().positive(), advance: money });
export type AdvanceAnswer = z.infer<typeof advanceAnswer>;

export const deletedReceipt = z.object({ receipt_id: c.id, receipt_no: z.string(), bills: z.number().int().nonnegative(), advance: money });
export type DeletedReceipt = z.infer<typeof deletedReceipt>;

/** What a party owes, in the order money clears it, and what is left of its payments. */
export const partyDues = z.object({
  customer: z.object({ id: c.id, name: z.string(), party_code: z.string().nullable() }),
  opening: z.object({ amount: money, cleared: money, due: money }),
  bills: z.array(
    z.object({
      id: c.id,
      invoice_no: z.string(),
      invoice_date: z.string(),
      bill_type: z.enum(['supply', 'job_work']),
      grand_total: money,
      amount_paid: money,
      due: money,
    }),
  ),
  leftovers: z.array(z.object({ receipt_id: c.id, receipt_no: z.string(), received_on: z.string(), left: money })),
  advance: money,
  due: money,
});
export type PartyDues = z.infer<typeof partyDues>;

/** "What came in": payments, newest first; the figures on top leave deleted ones out. */
export const receiptsFound = z.object({
  receipts: z.number().int().nonnegative(),
  total: money,
  rows: z.array(
    z.object({
      id: c.id,
      receipt_no: z.string(),
      received_on: z.string(),
      customer_id: c.id,
      customer: z.string(),
      party_code: z.string().nullable(),
      amount: money,
      mode: paymentMode,
      reference: z.string().nullable(),
      voided: z.boolean(),
      kept: money,
      /** Some of it cleared the opening balance. */
      opening: z.boolean(),
      /** The bills its money went to, oldest first. */
      bills: z.array(z.object({ id: c.id, invoice_no: z.string() })),
    }),
  ),
});
export type ReceiptsFound = z.infer<typeof receiptsFound>;
export type ReceiptListRow = ReceiptsFound['rows'][number];

/** One payment and where its money went: the opening balance first (no bill), then bill by bill. */
export const receiptFound = z.object({
  id: c.id,
  receipt_no: z.string(),
  received_on: z.string(),
  customer_id: c.id,
  customer: z.string(),
  party_code: z.string().nullable(),
  amount: money,
  mode: paymentMode,
  reference: z.string().nullable(),
  voided: z.boolean(),
  voided_at: z.string().nullable(),
  void_reason: z.string().nullable(),
  kept: money,
  uses: z.array(
    z.object({
      invoice_id: c.id.nullable(),
      invoice_no: z.string().nullable(),
      invoice_date: z.string().nullable(),
      bill_type: z.enum(['supply', 'job_work']).nullable(),
      total: money,
      paid: money,
      amount: money,
      from_advance: z.boolean(),
      received_on: z.string(),
    }),
  ),
});
export type ReceiptFound = z.infer<typeof receiptFound>;
