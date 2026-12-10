/**
 * Durga's Customer Order (specs/durga-order-plan.md, task 4): her words, the Tax Details box, the checks
 * before Save, what goes to the cloud and what Find opens. The checks are written out here, as client
 * screens import only the types of the Zod schemas; the route has the last word. Every figure is
 * order-draft.ts's, as on the server. Pure.
 */
import { BillingMathError, splitGst, sumPaise } from './billing-math';
import { dmy, withSign } from './durga-text';
import { SAY, seriesNumberOf, shortBillNo } from './entry-mode';
import { ENTRY_SAY, isDate, sentGoods, type EntryBox, type EntryWords, type GoodsLine } from './goods-entry';
import { addDays, taxStateCode } from './india';
import { decimalToPaise, formatPaise, rateText, trimZeros } from './money';
import { goodsPaise, orderFigures, type OrderFigures, type OrderTerms } from './order-draft';
import { plainPercent } from './products';
import type { OrderFound, OrderInput, OrderRow } from './schemas/orders';
import type { RateParty } from './schemas/rates';

export const ORDER_SAY = {
  ...ENTRY_SAY,
  refNo: 'Enter Refno For this Entry',
  enterNumber: 'Enter Order No',
  editFirst: SAY.editFirst,
  checkTax: 'Check Tax Details Before Update this Entry. Click Tax Button',
  noTax: 'Tax Details not Entered. Click Tax Button',
  saveAsk: SAY.saveAsk,
  saved: 'Customer Order Saved successfully',
  notSaved: 'Customer Order Not Saved',
  updateAsk: SAY.updateAsk,
  modified: 'Customer Order Modified successfully',
  notModified: 'Customer Order Not Modified',
  deleteAsk: 'Are you Sure Delete This Entry',
  deleted: 'Customer Order Deleted successfully',
  notDeleted: 'Customer Order Not Deleted',
  // StudFlow's own.
  party: 'Choose the party',
  date: 'Enter the Order Date',
  futureDate: 'The Order Date cannot be after today',
  oldDate: 'The Order Date is more than a year ago',
  noItems: 'Enter the items of this order',
  discount: 'The discount is less than 100%, with at most 2 decimals',
  tax: 'A tax % is between 0 and 100, with at most 3 decimals',
  charge: 'Other charges are an amount, like 50.00',
  tooSmall: 'The order must come to more than 0',
  finishLine: 'Press Update or Delete for the item first',
  // Orders are kept in the cloud, not on this PC.
  needsInternet: 'Customer Order needs the internet',
  notYet: 'This party is not in the cloud yet. Wait until the internet is back',
  notFound: 'No order has this number',
  noOrders: 'No order found',
  clearAsk: 'Clear this order? It has not been saved.',
} as const satisfies EntryWords & Record<string, string>;

/** "Customer Order Saved successfully. Order No. 0007" */
export const saidOrder = (words: string, orderNo: string, today: string): string => `${words}. Order No. ${shortBillNo(orderNo, today)}`;

/** The boxes of Tax Details a person types into. */
export type TermBox = 'discount' | 'cgst' | 'sgst' | 'igst' | 'other';
/** Where a check can send the cursor. */
export type OrderBox = 'party' | 'date' | EntryBox | TermBox;

export interface OrderForm extends Record<TermBox, string> {
  /** This order's one id, from its first moment: sent again, it is the same order. */
  clientId: string;
  party: RateParty | null;
  date: string;
  lines: GoodsLine[];
  /** Who gave the tax %: the items' GST % split by the party's state, or a person, whose figures stay. */
  taxFrom: 'items' | 'hand';
}

export const blankOrder = (clientId: string, today: string): OrderForm =>
  ({ clientId, party: null, date: today, lines: [], discount: '', cgst: '', sgst: '', igst: '', other: '', taxFrom: 'items' });

/** Durga's Start: nothing chosen or typed, so New and Find work. The date starts as today. */
export const isBlankOrder = (form: OrderForm): boolean =>
  form.party === null && form.lines.length === 0 && form.taxFrom === 'items' && form.discount === '' && form.other === '';

/** While no person has typed a tax %: the items' GST %, where they all have the same one. */
function taxed(form: OrderForm): OrderForm {
  if (form.taxFrom === 'hand') return form;
  const [gst, ...others] = new Set(form.lines.map((line) => line.item.gst));
  if (!form.party || !gst || others.length > 0) return { ...form, cgst: '', sgst: '', igst: '' };
  return { ...form, ...splitGst(gst, taxStateCode(form.party)) };
}

export const chooseParty = (form: OrderForm, party: RateParty | null): OrderForm => taxed({ ...form, party });
export const changeLines = (form: OrderForm, lines: GoodsLine[]): OrderForm => taxed({ ...form, lines });

export function typeTerm(form: OrderForm, box: TermBox, typed: string): OrderForm {
  const next: OrderForm = { ...form, ...(box === 'discount' || box === 'other' ? {} : { taxFrom: 'hand' as const }) };
  next[box] = plainPercent(typed);
  return next;
}

const orZero = (text: string): string => plainPercent(text) || '0';
const termsOf = (form: OrderForm): OrderTerms => ({
  discount_percent: orZero(form.discount), cgst_percent: orZero(form.cgst), sgst_percent: orZero(form.sgst), igst_percent: orZero(form.igst), other_charges: orZero(form.other),
});

const goodsOf = (form: OrderForm) => form.lines.map(({ item, quantity, rate }) => ({ billing_unit: item.unit, quantity, rate }));

function figuresOf(form: OrderForm): OrderFigures | null {
  try {
    return orderFigures(goodsOf(form), termsOf(form));
  } catch (error) {
    if (error instanceof BillingMathError) return null;
    throw error;
  }
}

/** Durga's grey boxes, '' where there is nothing to show. */
export interface OrderTotals {
  gross: string;
  discount: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  roundOff: string;
  net: string;
  netPaise: number | null;
}

export function orderTotals(form: OrderForm): OrderTotals {
  const gross = formatPaise(sumPaise(goodsOf(form).map(goodsPaise)));
  const figures = figuresOf(form);
  if (!figures) return { gross, discount: '', taxable: '', cgst: '', sgst: '', igst: '', roundOff: '', net: '', netPaise: null };
  return {
    gross,
    discount: formatPaise(figures.discount_paise),
    taxable: formatPaise(figures.taxable_paise),
    cgst: formatPaise(figures.cgst_paise),
    sgst: formatPaise(figures.sgst_paise),
    igst: formatPaise(figures.igst_paise),
    roundOff: withSign(formatPaise(figures.round_off_paise)),
    net: formatPaise(figures.net_paise),
    netPaise: figures.net_paise,
  };
}

/** A decimal as the route takes it: no sign, exponent or bare point. */
const decimal = (text: string, scale: number, whole: number): boolean => new RegExp(`^\\d{1,${whole}}(\\.\\d{1,${scale}})?$`).test(text);

/** The first box, top to bottom, that the route would refuse, with what to say; null when Save may go. */
export function orderProblem(form: OrderForm, today: string, saved = false): { box: OrderBox; say: string } | null {
  if (!form.party) return { box: 'party', say: ORDER_SAY.party };
  if (!saved) {
    if (!isDate(form.date)) return { box: 'date', say: ORDER_SAY.date };
    if (form.date > today) return { box: 'date', say: ORDER_SAY.futureDate };
    if (form.date < addDays(today, -366)) return { box: 'date', say: ORDER_SAY.oldDate };
  }
  if (form.lines.length === 0) return { box: 'code', say: ORDER_SAY.noItems };
  const terms = termsOf(form);
  if (!decimal(terms.discount_percent, 2, 2)) return { box: 'discount', say: ORDER_SAY.discount };
  if ([form.cgst, form.sgst, form.igst].every((typed) => typed.trim() === '')) return { box: 'cgst', say: ORDER_SAY.noTax };
  for (const box of ['cgst', 'sgst', 'igst'] as const) {
    const tax = orZero(form[box]);
    if (!decimal(tax, 3, 3) || Number(tax) > 100) return { box, say: ORDER_SAY.tax };
  }
  if (!decimal(terms.other_charges, 2, 11)) return { box: 'other', say: ORDER_SAY.charge };
  // Every box is right; only a discount that leaves nothing is left to refuse.
  return figuresOf(form) ? null : { box: 'discount', say: ORDER_SAY.tooSmall };
}

/** What Update sends, once orderProblem lets it go: the number, date and party of a saved order stay. */
export function orderEditBody(form: OrderForm) {
  const { netPaise } = orderTotals(form);
  if (netPaise === null) throw new Error('orderEditBody is sent only after orderProblem');
  return { lines: sentGoods(form.lines), ...termsOf(form), expected_net_paise: netPaise };
}

/** What Save sends. */
export function orderNewBody(form: OrderForm): OrderInput {
  if (!form.party) throw new Error('orderNewBody is sent only after orderProblem');
  return { client_order_id: form.clientId, order_date: form.date, customer_id: form.party.id, ...orderEditBody(form) };
}

/** '' for none: Durga leaves an empty box empty. */
const given = (amount: string, shown: (amount: string) => string): string => (/[1-9]/.test(amount) ? shown(amount) : '');

/** A saved order as it was. Its taxes are the ones saved with it: a new line does not change them. */
export const foundOrder = (found: OrderFound): OrderForm => ({
  clientId: found.id,
  party: found.party,
  date: found.order_date,
  lines: found.lines.map((line, i) => ({
    key: i + 1,
    id: line.id,
    item: { id: line.stud_item_id, code: line.item_code, hsn: line.hsn_sac, gst: null, unit: line.billing_unit },
    source: null,
    description: line.description,
    quantity: trimZeros(line.quantity),
    rate: rateText(line.rate),
    refNo: line.ref_no,
    refDate: line.ref_date,
  })),
  discount: given(found.discount_percent, trimZeros),
  cgst: trimZeros(found.cgst_percent),
  sgst: trimZeros(found.sgst_percent),
  igst: trimZeros(found.igst_percent),
  other: given(found.other_charges, rateText),
  taxFrom: 'hand',
});

/** 'ORD/26-27/0003', or a bare number of this financial year ('3'); null for anything else. */
export const orderNumberOf = (text: string, today: string): string | null => seriesNumberOf('ORD', text, today);

/** Durga's list: Ord No | Date | Code | Party Name | Grand Total | Net Amount. */
export const orderCells = (row: OrderRow, today: string): string[] => [
  shortBillNo(row.order_no, today), dmy(row.order_date), row.party_code ?? '', row.customer.toUpperCase(),
  formatPaise(decimalToPaise(row.gross_total)), formatPaise(decimalToPaise(row.net_amount)),
];
