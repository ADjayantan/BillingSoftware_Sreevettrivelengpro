/**
 * Durga's Rate Master (specs/durga-rate-plan.md, task 2): Durga's words, what the item and the party
 * fill, the checks before Save and what Find opens. The checks are written out here, as client screens
 * import only the types of the Zod schemas; the route's partyRateInput stays the last word. Every
 * figure comes from billing-math (rateNet, splitGst). Pure.
 */
import { BillingMathError, rateNet, splitGst, type RateTerms } from './billing-math';
import { taxStateCode } from './india';
import { paiseToDecimal, rateText, trimZeros } from './money';
import { plainPercent, productName } from './products';
import type { StudItem } from './schemas/masters';
import type { PartyRateInput, PartyRateRow, RateParty } from './schemas/rates';

export const RATE_SAY = {
  checkItem: 'Check Item Code or Item Description',
  wrongItem: 'Enter Correct Itemcode or Item Description',
  noRates: 'Rate for this Item not Exists in Rate Master. Create New Rate Entry',
  notAllowed: 'This Provision is not allowed for this Entry',
  deleted: 'Rate for this Item Code & Date deleted Successfully',
  twice: 'Rate for this Item with This Date already Entered',
  saved: 'Rate for this Item Code with this Date Saved Successfully',
  saveAsk: 'Are you Sure To Save this Entry',
  deleteAsk: 'Are you Sure To Delete this Entry',
  // StudFlow's own.
  party: 'Choose the party',
  rate: 'Enter the rate',
  rateDecimals: 'A rate has at most 2 decimals, like 42.50',
  discount: 'The discount is less than 100%, with at most 2 decimals',
  nothingLeft: 'The rate less the discount must be more than 0',
  tax: 'A tax % is between 0 and 100, with at most 3 decimals',
  charge: 'Packing and transport are amounts, like 0.50',
  unit: 'A unit is up to 5 capitals or digits, like KGS',
  factor: 'The conversion factor is a number above 0, with at most 4 decimals',
  date: 'Choose a date',
  needsInternet: 'The Rate Master needs the internet',
  clearAsk: 'Clear this rate? It has not been saved.',
} as const;

/** The boxes a check or a refusal can send the cursor back to. */
export type RateBox = 'item' | 'unit' | 'purchaseUnit' | 'factor' | 'party' | 'rate' | 'date' | 'discount' | 'cgst' | 'sgst' | 'igst' | 'packing' | 'transport';

export interface RateForm {
  item: StudItem | null;
  /** Durga's Store Unit: NOS is a rate per piece, KGS a rate per kg. */
  unit: 'pcs' | 'kg';
  /** Kept and shown only: StudFlow keeps no stock. */
  purchaseUnit: string;
  factor: string;
  party: RateParty | null;
  rate: string;
  date: string;
  discount: string;
  cgst: string;
  sgst: string;
  igst: string;
  packing: string;
  transport: string;
  /** Who gave the tax %: the item's GST % split by the party's state, or a person, whose figures stay. */
  taxFrom: 'item' | 'hand';
}

export const unitWord = (unit: 'pcs' | 'kg'): 'NOS' | 'KGS' => (unit === 'kg' ? 'KGS' : 'NOS');

export const blankRate = (today: string): RateForm => ({
  item: null, unit: 'pcs', purchaseUnit: '', factor: '', party: null, rate: '', date: today,
  discount: '', cgst: '', sgst: '', igst: '', packing: '', transport: '', taxFrom: 'item',
});

const TYPED = ['purchaseUnit', 'factor', 'rate', 'discount', 'cgst', 'sgst', 'igst', 'packing', 'transport'] as const;

/** Durga's Start: nothing chosen or typed, so New and Find work. The date starts as today. */
export const isBlankRate = (form: RateForm): boolean => form.item === null && form.party === null && TYPED.every((box) => form[box].trim() === '');

/** The item's GST % for the party, while no person has typed a tax %. */
function taxed(form: RateForm): RateForm {
  if (form.taxFrom === 'hand' || !form.item || !form.party) return form;
  return { ...form, ...splitGst(form.item.gst_rate_percent, taxStateCode(form.party)) };
}

/** The item's own unit, as a bill line starts: KGS when it has only a rate per kg. */
export const takeItem = (form: RateForm, item: StudItem): RateForm =>
  taxed({ ...form, item, unit: item.default_rate_per_piece === null && item.default_rate_per_kg !== null ? 'kg' : 'pcs' });

export const takeParty = (form: RateForm, party: RateParty): RateForm => taxed({ ...form, party });

export function typeTax(form: RateForm, box: 'cgst' | 'sgst' | 'igst', typed: string): RateForm {
  const next: RateForm = { ...form, taxFrom: 'hand' };
  next[box] = plainPercent(typed);
  return next;
}

/** A decimal as the route takes it (common.ts's `decimal`): no sign, exponent or bare point. */
const decimal = (text: string, scale: number, whole: number): boolean => new RegExp(`^\\d{1,${whole}}(\\.\\d{1,${scale}})?$`).test(text);
/** Durga leaves a box empty for none: the route is sent 0. */
const orZero = (text: string): string => (text.trim() === '' ? '0' : text.trim());
const percentOf = (typed: string): string => orZero(plainPercent(typed));

export const rateTerms = (form: RateForm): RateTerms => ({
  rate: form.rate.trim(),
  discount_percent: percentOf(form.discount),
  cgst_percent: percentOf(form.cgst),
  sgst_percent: percentOf(form.sgst),
  igst_percent: percentOf(form.igst),
  packing: orZero(form.packing),
  transport: orZero(form.transport),
});

export interface RateFigures {
  discount: string;
  /** The rate less the discount: what a bill takes. */
  bill: string;
  cgst: string;
  sgst: string;
  igst: string;
  roundOff: string;
  net: string;
}

/** Durga's grey boxes, from a form's terms or a saved row; null while the boxes hold no rate to work out. */
export function rateFigures(terms: RateTerms): RateFigures | null {
  try {
    const net = rateNet(terms);
    return {
      discount: paiseToDecimal(net.discount_paise),
      bill: paiseToDecimal(net.bill_rate_paise),
      cgst: paiseToDecimal(net.cgst_paise),
      sgst: paiseToDecimal(net.sgst_paise),
      igst: paiseToDecimal(net.igst_paise),
      roundOff: paiseToDecimal(net.round_off_paise),
      net: paiseToDecimal(net.net_paise),
    };
  } catch (error) {
    if (error instanceof BillingMathError) return null;
    throw error;
  }
}

/** The first box, top to bottom, that the route would refuse, with what to say; null when Save may go. */
export function rateProblem(form: RateForm): { box: RateBox; say: string } | null {
  if (!form.item) return { box: 'item', say: RATE_SAY.checkItem };
  const purchaseUnit = form.purchaseUnit.trim().toUpperCase();
  if (purchaseUnit !== '' && !/^[A-Z0-9]{1,5}$/.test(purchaseUnit)) return { box: 'purchaseUnit', say: RATE_SAY.unit };
  const factor = form.factor.trim();
  if (factor !== '' && !(decimal(factor, 4, 5) && /[1-9]/.test(factor))) return { box: 'factor', say: RATE_SAY.factor };
  if (!form.party) return { box: 'party', say: RATE_SAY.party };
  const rate = form.rate.trim();
  if (rate === '' || (decimal(rate, 2, 11) && !/[1-9]/.test(rate))) return { box: 'rate', say: RATE_SAY.rate };
  if (!decimal(rate, 2, 11)) return { box: 'rate', say: RATE_SAY.rateDecimals };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date < '2000-01-01' || form.date > '2099-12-31') return { box: 'date', say: RATE_SAY.date };
  const discount = percentOf(form.discount);
  if (!decimal(discount, 2, 3) || Number(discount) >= 100) return { box: 'discount', say: RATE_SAY.discount };
  for (const box of ['cgst', 'sgst', 'igst'] as const) {
    const tax = percentOf(form[box]);
    if (!decimal(tax, 3, 3) || Number(tax) > 100) return { box, say: RATE_SAY.tax };
  }
  for (const box of ['packing', 'transport'] as const) {
    if (!decimal(orZero(form[box]), 2, 11)) return { box, say: RATE_SAY.charge };
  }
  // Every box is right; only a discount that leaves nothing of the rate is left to refuse.
  return rateFigures(rateTerms(form)) ? null : { box: 'discount', say: RATE_SAY.nothingLeft };
}

/** What Save sends, once rateProblem lets it go. */
export function rateInput(form: RateForm): PartyRateInput {
  if (!form.item || !form.party) throw new Error('rateInput is sent only after rateProblem');
  return {
    customer_id: form.party.id,
    stud_item_id: form.item.id,
    unit: form.unit,
    rate_date: form.date,
    ...rateTerms(form),
    purchase_unit: form.purchaseUnit.trim().toUpperCase() || null,
    conversion_factor: form.factor.trim() || null,
  };
}

/** The box of each field the route names first in its refusal ("rate: …"). */
const FIELD_BOX: Partial<Record<string, RateBox>> = {
  customer_id: 'party', stud_item_id: 'item', unit: 'unit', rate: 'rate', rate_date: 'date', discount_percent: 'discount',
  cgst_percent: 'cgst', sgst_percent: 'sgst', igst_percent: 'igst', packing: 'packing', transport: 'transport',
  purchase_unit: 'purchaseUnit', conversion_factor: 'factor',
};

/** What a refused Save says, and the box it is about; anything else keeps its words. */
export function rateRefusal(reply: { code: string; message: string }): { box: RateBox | null; say: string } {
  // party_rates_one_a_day, in Durga's words (api/http.ts's CONSTRAINT_MESSAGES).
  if (reply.message === RATE_SAY.twice) return { box: 'date', say: RATE_SAY.twice };
  const field = /^(\w+): (.+)$/.exec(reply.message);
  const box = FIELD_BOX[field?.[1] ?? ''];
  return box && field?.[2] ? { box, say: field[2] } : { box: null, say: reply.message };
}

/** A saved rate as Durga shows it, closed: amounts with two decimals, percents as typed. */
export const foundRate = (row: PartyRateRow, item: StudItem): RateForm => ({
  item,
  unit: row.unit,
  purchaseUnit: row.purchase_unit ?? '',
  factor: row.conversion_factor === null ? '' : trimZeros(row.conversion_factor),
  party: row.party,
  rate: rateText(row.rate),
  date: row.rate_date,
  discount: trimZeros(row.discount_percent),
  cgst: trimZeros(row.cgst_percent),
  sgst: trimZeros(row.sgst_percent),
  igst: trimZeros(row.igst_percent),
  packing: rateText(row.packing),
  transport: rateText(row.transport),
  taxFrom: 'hand',
});

/** The foot's line: what a bill of this party takes from this rate. */
export function billTakes(form: RateForm): string {
  const figures = rateFigures(rateTerms(form));
  if (!figures) return 'A bill takes the newest rate dated on or before its date';
  const takes = `A bill takes ${figures.bill} a ${unitWord(form.unit)}`;
  return figures.discount === '0.00' ? takes : `${takes}: the rate less the discount`;
}

/** Durga's Rounded Off: a sign before what is added, as her screen writes it. */
export const withSign = (decimal: string): string => (decimal.startsWith('-') || decimal === '0.00' ? decimal : `+${decimal}`);

const dmy = (isoDate: string): string => `${isoDate.slice(8, 10)}-${isoDate.slice(5, 7)}-${isoDate.slice(0, 4)}`;

/**
 * A rate in Durga's list, her 21 columns: P Code | Party Name | Rate | Date | Discount | Net Amount |
 * Itemcode | Description | S Unit | P Unit | Conv | Disc Amt | CGST | CGST Amt | SGST | SGST Amt | IGST |
 * IGST Amt | Packing Amt | Trans Amt | Rndoff. The amounts are worked out from the row, as on the screen.
 */
export function rateCells(row: PartyRateRow, item: StudItem): string[] {
  const figures = rateFigures(row);
  return [
    row.party.party_code ?? '', row.party.name.toUpperCase(), rateText(row.rate), dmy(row.rate_date), trimZeros(row.discount_percent), figures?.net ?? '',
    item.sku_code, productName(item).toUpperCase(), unitWord(row.unit), row.purchase_unit ?? '', row.conversion_factor === null ? '' : trimZeros(row.conversion_factor),
    figures?.discount ?? '', trimZeros(row.cgst_percent), figures?.cgst ?? '', trimZeros(row.sgst_percent), figures?.sgst ?? '',
    trimZeros(row.igst_percent), figures?.igst ?? '', rateText(row.packing), rateText(row.transport), figures ? withSign(figures.roundOff) : '',
  ];
}
