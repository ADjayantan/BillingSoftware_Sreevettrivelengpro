/**
 * 017: Durga's Customer Order and Delivery Challan as typed, and what they tell the database
 * (specs/durga-order-plan.md). Pure, and shared: the screen shows what the server works out again.
 * All arithmetic is billing-math.ts's: an order's tax box is the Rate Master's, on the goods together.
 */
import { linePaise, rateNet, sumPaise, type BillingUnit } from './billing-math';
import { paiseToDecimal, parseRupees } from './money';
import type { ChallanEdit, OrderEdit } from './schemas/orders';

export interface Goods {
  billing_unit: BillingUnit;
  quantity: string;
  rate: string;
}

/** Quantity x rate. Refuses (BillingMathError) a quantity or a rate that is none. */
export const goodsPaise = ({ billing_unit, quantity, rate }: Goods): number => linePaise({ billing_unit, quantity, unit_rate_paise: parseRupees(rate) ?? NaN });

/** The Tax Details box, as typed: an empty box is 0. */
export interface OrderTerms {
  discount_percent: string;
  cgst_percent: string;
  sgst_percent: string;
  igst_percent: string;
  other_charges: string;
}

export interface OrderFigures {
  /** What each line comes to. */
  values: number[];
  gross_paise: number;
  discount_paise: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  round_off_paise: number;
  net_paise: number;
}

export function orderFigures(lines: readonly Goods[], terms: OrderTerms): OrderFigures {
  const values = lines.map(goodsPaise);
  const gross = sumPaise(values);
  const net = rateNet({
    rate: paiseToDecimal(gross),
    discount_percent: terms.discount_percent || '0',
    cgst_percent: terms.cgst_percent || '0',
    sgst_percent: terms.sgst_percent || '0',
    igst_percent: terms.igst_percent || '0',
    packing: terms.other_charges || '0',
    transport: '0',
  });
  return {
    values,
    gross_paise: gross,
    discount_paise: net.discount_paise,
    taxable_paise: net.bill_rate_paise,
    cgst_paise: net.cgst_paise,
    sgst_paise: net.sgst_paise,
    igst_paise: net.igst_paise,
    round_off_paise: net.round_off_paise,
    net_paise: net.net_paise,
  };
}

type SentLine = OrderEdit['lines'][number];

const sentLine = ({ id, rate, ...line }: SentLine): Omit<SentLine, 'id' | 'rate'> & { id?: string; unit_rate: string; line_total: string } => ({
  ...(id === null ? {} : { id }),
  ...line,
  unit_rate: rate,
  line_total: paiseToDecimal(goodsPaise({ ...line, rate })),
});

/** For save_customer_order: the figures, never the client's own. */
export const orderPayload = (input: OrderEdit, figures: OrderFigures) => ({
  gross_total: paiseToDecimal(figures.gross_paise),
  discount_percent: input.discount_percent,
  discount_amount: paiseToDecimal(figures.discount_paise),
  cgst_percent: input.cgst_percent,
  sgst_percent: input.sgst_percent,
  igst_percent: input.igst_percent,
  cgst: paiseToDecimal(figures.cgst_paise),
  sgst: paiseToDecimal(figures.sgst_paise),
  igst: paiseToDecimal(figures.igst_paise),
  other_charges: paiseToDecimal(parseRupees(input.other_charges) ?? 0),
  round_off: paiseToDecimal(figures.round_off_paise),
  net_amount: paiseToDecimal(figures.net_paise),
  lines: input.lines.map(sentLine),
});

/** For save_challan. */
export const challanPayload = (lines: ChallanEdit['lines']) =>
  lines.map(({ order_mode, order_item_id, ...line }) => ({ ...sentLine(line), order_mode, order_item_id }));
