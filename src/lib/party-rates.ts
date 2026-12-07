/**
 * 014: what a bill takes from the Rate Master (specs/durga-rate-plan.md). The products route and the
 * glance price what they send for the party and the bill's date, so the option a person picks already
 * holds the party's rate: nothing waits, and the bill's own pickStud and changeUnit fill it. Used by
 * the routes; pure.
 */
import { BillingMathError, rateNet } from './billing-math';
import type { BillType, EarlierGoods } from './bill-form';
import { paiseToDecimal, trimZeros } from './money';
import { isService } from './products';
import type { StudItem } from './schemas/masters';

/** A row of party_rates_on: the newest rate of an item and unit dated on or before the bill's date. */
export interface RateOn {
  stud_item_id: string;
  unit: 'pcs' | 'kg';
  rate: string;
  discount_percent: string;
}

/** The bill keeps the product's own GST and its own packing and transport boxes. */
const RATE_ONLY = { cgst_percent: '0', sgst_percent: '0', igst_percent: '0', packing: '0', transport: '0' } as const;

/** The rate less the discount, in whole paise; null for a rate a bill cannot take. */
function billRate(rate: RateOn): string | null {
  try {
    return paiseToDecimal(rateNet({ rate: rate.rate, discount_percent: rate.discount_percent, ...RATE_ONLY }).bill_rate_paise);
  } catch (error) {
    if (error instanceof BillingMathError) return null;
    throw error;
  }
}

function rateOf(rates: readonly RateOn[], stud: StudItem, unit: 'pcs' | 'kg'): string | null {
  const found = rates.find((rate) => rate.stud_item_id === stud.id && rate.unit === unit);
  return found ? billRate(found) : null;
}

/**
 * The party's rates in place of the product's own: a party with only a KGS rate has no rate per piece,
 * so the line starts in kg. A product the party has no rate for stays as it is.
 */
export function pricedFor(stud: StudItem, rates: readonly RateOn[]): StudItem {
  const piece = rateOf(rates, stud, 'pcs');
  const kg = rateOf(rates, stud, 'kg');
  return piece === null && kg === null ? stud : { ...stud, default_rate_per_piece: piece, default_rate_per_kg: kg };
}

/**
 * "Same items again": products priced for the party, and the party's rate on a line of its unit. On a
 * job-work bill a line of goods keeps its rate: it is labour, and goods never fill it (bill-form's
 * filledBy); a service is priced as on a supply bill.
 */
export function goodsAt(goods: readonly EarlierGoods[], rates: readonly RateOn[], type: BillType): EarlierGoods[] {
  return goods.map((line) => {
    if (!line.stud || (type === 'job_work' && !isService(line.stud))) return line;
    const stud = pricedFor(line.stud, rates);
    if (stud === line.stud) return line;
    const rate = rateOf(rates, line.stud, line.billing_unit);
    return { ...line, stud, rate: rate === null ? line.rate : trimZeros(rate) };
  });
}
