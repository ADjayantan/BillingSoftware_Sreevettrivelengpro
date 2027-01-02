import { z } from 'zod';
import { BillingMathError, rateNet } from '@/lib/billing-math';
import * as c from './common';

// ---- Durga's Rate Master (migration 014) ------------------------------------
const blank = z.literal('').transform(() => null);
// One sentence for each box, whatever is wrong in it: the words the Rate Master's own checks say (rate-form.ts).
const taxPercent = z.string().trim().refine((value) => /^\d{1,3}(\.\d{1,3})?$/.test(value) && Number(value) <= 100, 'A tax % is between 0 and 100, with at most 3 decimals');

/** A rate a bill can take: the rate less the discount is more than 0 (billing-math works it out). */
function billable(terms: Parameters<typeof rateNet>[0]): boolean {
  try {
    rateNet(terms);
    return true;
  } catch (error) {
    if (error instanceof BillingMathError) return false;
    throw error;
  }
}

/** What a person typed, never a figure worked out from it. The screen sends an empty box as 0. */
export const partyRateInput = z
  .object({
    customer_id: c.id,
    stud_item_id: c.id,
    unit: z.enum(['pcs', 'kg']),
    rate: c.positiveDecimal(2, 11),
    rate_date: c.isoDate.refine((day) => day >= '2000-01-01' && day <= '2099-12-31', 'Choose a date between 2000 and 2099'),
    discount_percent: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, 'The discount is less than 100%, with at most 2 decimals'),
    cgst_percent: taxPercent,
    sgst_percent: taxPercent,
    igst_percent: taxPercent,
    packing: c.rupees,
    transport: c.rupees,
    purchase_unit: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.union([blank, z.string().regex(/^[A-Z0-9]{1,5}$/, 'A unit is up to 5 capitals or digits, like KGS')]))
      .nullish()
      .transform((value) => value ?? null),
    conversion_factor: c.positiveDecimal(4, 5).nullish().transform((value) => value ?? null),
  })
  .refine(billable, {
    path: ['discount_percent'],
    message: 'The rate less the discount must be more than 0',
    // Only once every box is right, so a wrong box is never also called this.
    when: ({ issues }) => issues.length === 0,
  });
export type PartyRateInput = z.input<typeof partyRateInput>;

/** The party of a rate, as the Rate Master shows it and splits the taxes by its state. */
export const rateParty = z.object({
  id: c.id,
  name: z.string(),
  party_code: z.string().nullable(),
  state_code: z.string(),
  is_sez: z.boolean(),
});
export type RateParty = z.infer<typeof rateParty>;

export const partyRateRow = z.object({
  id: c.id,
  customer_id: c.id,
  stud_item_id: c.id,
  unit: z.enum(['pcs', 'kg']),
  rate: z.string(),
  rate_date: z.string(),
  discount_percent: z.string(),
  cgst_percent: z.string(),
  sgst_percent: z.string(),
  igst_percent: z.string(),
  packing: z.string(),
  transport: z.string(),
  purchase_unit: z.string().nullable(),
  conversion_factor: z.string().nullable(),
  party: rateParty,
});
export type PartyRateRow = z.infer<typeof partyRateRow>;

/** The Rate Master's list: an item's rates, 50 a page. */
export const rateListQuery = z.object({ item: c.id, page: c.listQuery.shape.page });

/** A bill's party and date: products priced as the party buys them on that day. */
export const partyOn = z.object({ party: c.id.optional(), on: c.isoDate.optional() });
export const pricedQuery = c.masterQuery.extend({ ...partyOn.shape, group: c.id.optional(), active: z.literal('1').optional() });

/** A row of party_rates_on: the newest rate of an item and unit dated on or before the bill's date. */
export const rateOn = z.object({ stud_item_id: c.id, unit: z.enum(['pcs', 'kg']), rate: z.string(), discount_percent: z.string() });
