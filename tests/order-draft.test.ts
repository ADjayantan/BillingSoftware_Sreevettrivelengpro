// 017: Durga's Customer Order and Delivery Challan as typed, and what they tell the database
// (specs/durga-order-plan.md). The screen and the server work the same figures out with the same code.
import { describe, expect, it } from 'vitest';
import { BillingMathError } from '@/lib/billing-math';
import { challanPayload, orderFigures, orderPayload, type OrderTerms } from '@/lib/order-draft';
import { challanInput, orderInput } from '@/lib/schemas/orders';

const ITEM = '11111111-1111-4111-8111-111111111111';
const PARTY = '22222222-2222-4222-8222-222222222222';
const ID = '33333333-3333-4333-8333-333333333333';
const NO_TAX: OrderTerms = { discount_percent: '0', cgst_percent: '0', sgst_percent: '0', igst_percent: '0', other_charges: '0' };
const goods = (quantity: string, rate: string, billing_unit: 'pcs' | 'kg' = 'pcs') => ({ billing_unit, quantity, rate });

describe('the figures of an order', () => {
  it('are the goods, less the discount, the taxes on what is left, other charges, to the whole rupee', () => {
    // 1000 x 1.50 + 10 x 20.00 = 1700.00; 10% off = 170.00; 1530.00; 9% and 9% = 137.70 each; 1805.40 + 50 = 1855.40.
    expect(orderFigures([goods('1000', '1.50'), goods('10', '20')], { discount_percent: '10', cgst_percent: '9', sgst_percent: '9', igst_percent: '0', other_charges: '50' })).toEqual({
      values: [150_000, 20_000], gross_paise: 170_000, discount_paise: 17_000, taxable_paise: 153_000, cgst_paise: 13_770, sgst_paise: 13_770, igst_paise: 0, round_off_paise: -40, net_paise: 185_500,
    });
  });

  it('take IGST alone for a party out of the state', () => {
    expect(orderFigures([goods('2.5', '100', 'kg')], { ...NO_TAX, igst_percent: '18' })).toMatchObject({ values: [25_000], igst_paise: 4_500, net_paise: 29_500 });
  });

  it('read an empty box as 0', () => {
    expect(orderFigures([goods('1', '10')], { discount_percent: '', cgst_percent: '', sgst_percent: '', igst_percent: '', other_charges: '' })).toEqual(orderFigures([goods('1', '10')], NO_TAX));
  });

  it('are refused while something in them is no number', () => {
    expect(() => orderFigures([goods('1.5', '10')], NO_TAX)).toThrow(BillingMathError);
    expect(() => orderFigures([goods('1', 'ten')], NO_TAX)).toThrow();
    expect(() => orderFigures([goods('1', '10')], { ...NO_TAX, discount_percent: '100' })).toThrow(BillingMathError);
    expect(() => orderFigures([goods('1', '10')], { ...NO_TAX, cgst_percent: '9.1234' })).toThrow(BillingMathError);
    expect(() => orderFigures([], NO_TAX)).toThrow(BillingMathError);
  });
});

const line = (over: Record<string, unknown> = {}) => ({ stud_item_id: ITEM, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity: '1000', rate: '1.5', ref_no: 'PO-7', ref_date: '2026-11-18', ...over });
const order = (over: Record<string, unknown> = {}) => ({ client_order_id: ID, order_date: '2026-11-20', customer_id: PARTY, lines: [line()], cgst_percent: '9', sgst_percent: '9', igst_percent: '0', expected_net_paise: 177_000, ...over });
const challan = (over: Record<string, unknown> = {}) => ({ client_challan_id: ID, dc_date: '2026-11-20', customer_id: PARTY, lines: [line()], ...over });

describe('what an order tells the database', () => {
  it('is its lines as typed and the figures worked out here', () => {
    const input = orderInput.parse(order({ discount_percent: '10', other_charges: '5' }));
    expect(orderPayload(input, orderFigures(input.lines, input))).toEqual({
      gross_total: '1500.00', discount_percent: '10', discount_amount: '150.00', cgst_percent: '9', sgst_percent: '9', igst_percent: '0',
      cgst: '121.50', sgst: '121.50', igst: '0.00', other_charges: '5.00', round_off: '0.00', net_amount: '1598.00',
      lines: [{ stud_item_id: ITEM, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity: '1000', unit_rate: '1.5', line_total: '1500.00', ref_no: 'PO-7', ref_date: '2026-11-18' }],
    });
  });

  it('names the line it changes', () => {
    const input = orderInput.parse(order({ lines: [line({ id: ID }), line()] }));
    expect(orderPayload(input, orderFigures(input.lines, input)).lines.map((sent) => sent.id)).toEqual([ID, undefined]);
  });

  it.each<[string, Record<string, unknown>]>([
    ['no lines', { lines: [] }],
    ['a line that is no product', { lines: [line({ stud_item_id: null })] }],
    ['no Ref No', { lines: [line({ ref_no: ' ' })] }],
    ['a Ref No of 41 letters', { lines: [line({ ref_no: 'x'.repeat(41) })] }],
    ['half a piece', { lines: [line({ quantity: '1.5' })] }],
    ['a quantity of 0', { lines: [line({ quantity: '0' })] }],
    ['a rate of 0', { lines: [line({ rate: '0' })] }],
    ['a rate with 3 decimals', { lines: [line({ rate: '1.005' })] }],
    ['a discount of 100%', { discount_percent: '100' }],
    ['a tax of more than 100%', { cgst_percent: '101' }],
    ['a tax that is no number', { sgst_percent: 'nine' }],
    ['no date', { order_date: 'today' }],
  ])('is refused with %s', (_what, over) => {
    expect(orderInput.safeParse(order(over)).success).toBe(false);
  });
});

describe('what a challan tells the database', () => {
  it('is its lines with their values', () => {
    const input = challanInput.parse(challan({ lines: [line(), line({ order_mode: 'ORDER', order_item_id: ID, quantity: '12.5', billing_unit: 'kg', rate: '100' })] }));
    expect(challanPayload(input.lines)).toEqual([
      { stud_item_id: ITEM, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity: '1000', unit_rate: '1.5', line_total: '1500.00', ref_no: 'PO-7', ref_date: '2026-11-18', order_mode: 'DIRECT', order_item_id: null },
      { stud_item_id: ITEM, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'kg', quantity: '12.5', unit_rate: '100', line_total: '1250.00', ref_no: 'PO-7', ref_date: '2026-11-18', order_mode: 'ORDER', order_item_id: ID },
    ]);
  });

  it('is refused when the Order Mode and the order it names do not agree', () => {
    expect(challanInput.safeParse(challan({ lines: [line({ order_mode: 'ORDER' })] })).success).toBe(false);
    expect(challanInput.safeParse(challan({ lines: [line({ order_item_id: ID })] })).success).toBe(false);
    expect(challanInput.safeParse(challan({ lines: [line({ order_mode: 'DC', order_item_id: ID })] })).success).toBe(false);
    expect(challanInput.safeParse(challan({ lines: [] })).success).toBe(false);
  });
});
