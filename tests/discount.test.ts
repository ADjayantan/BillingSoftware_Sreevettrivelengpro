// 017: the Discount % of Durga's Sales Invoice (specs/durga-order-plan.md, decision 4). Half-up to the
// paisa on the goods together, shared over the goods' lines by largest remainder; GST on what is left.
// Packing, delivery and a charge billed as a line of its own get none.
import { describe, expect, it } from 'vitest';
import { BillingMathError, calculateInvoiceDetail, linePaise, type InvoiceInput, type InvoiceLine } from '@/lib/billing-math';

const line = (over: Partial<InvoiceLine> = {}): InvoiceLine => ({ billing_unit: 'pcs', quantity: '10', unit_rate_paise: 10_000, tax_rate_percent: '18', ...over });
const bill = (over: Partial<InvoiceInput> = {}): InvoiceInput => ({
  bill_type: 'supply', state_code: '33', lines: [line()], packing_charge_paise: 0, delivery_charge_paise: 0, delivery_taxable: true, freight_paid_by: 'seller', ...over,
});

describe('the discount of a bill', () => {
  it('comes off the goods before GST', () => {
    // 1000.00 less 10% = 900.00; 9% and 9% of it = 81.00 each.
    expect(calculateInvoiceDetail(bill({ discount_percent: '10' }))).toEqual({
      amounts: { subtotal_paise: 100_000, taxable_value_paise: 90_000, cgst_paise: 8_100, sgst_paise: 8_100, igst_paise: 0, round_off_paise: 0, grand_total_paise: 106_200, dc_to_pay_paise: 0 },
      discount_paise: 10_000,
      lines: [{ line_total_paise: 100_000, discount_paise: 10_000, cgst_paise: 8_100, sgst_paise: 8_100, igst_paise: 0 }],
      charges: { cgst_paise: 0, sgst_paise: 0, igst_paise: 0 },
      rates: [{ tax_rate_percent: '18', taxable_paise: 90_000, cgst_paise: 8_100, sgst_paise: 8_100, igst_paise: 0 }],
    });
  });

  it('is rounded once, on the goods together, and its shares add up to it', () => {
    // 3 x 33.33 = 99.99; 2.5% of it = 2.49975, which is 2.50: not 3 x 0.83.
    const detail = calculateInvoiceDetail(bill({ lines: [1, 2, 3].map(() => line({ quantity: '1', unit_rate_paise: 3_333 })), discount_percent: '2.5' }));
    expect(detail.discount_paise).toBe(250);
    expect(detail.lines.map((part) => part.discount_paise)).toEqual([84, 83, 83]);
    expect(detail.amounts.taxable_value_paise).toBe(9_749);
  });

  it('rounds half a paisa up', () => {
    // 1.00 x 0.5% = half a paisa.
    expect(calculateInvoiceDetail(bill({ lines: [line({ quantity: '1', unit_rate_paise: 100 })], discount_percent: '0.5' })).discount_paise).toBe(1);
    expect(calculateInvoiceDetail(bill({ lines: [line({ quantity: '1', unit_rate_paise: 98 })], discount_percent: '0.5' })).discount_paise).toBe(0);
  });

  it('gives packing and delivery none: they join what is taxed after it', () => {
    // 1000 less 100, and 50 packing and 150 delivery: 1100 taxed.
    const { amounts, charges, lines } = calculateInvoiceDetail(bill({ discount_percent: '10', packing_charge_paise: 5_000, delivery_charge_paise: 15_000 }));
    expect(amounts).toMatchObject({ subtotal_paise: 100_000, taxable_value_paise: 110_000, cgst_paise: 9_900, sgst_paise: 9_900, grand_total_paise: 129_800 });
    expect(charges.cgst_paise + (lines[0]?.cgst_paise ?? 0)).toBe(9_900);
    expect(lines[0]?.cgst_paise).toBe(8_100);
  });

  it('gives a charge that is a line of its own none', () => {
    const detail = calculateInvoiceDetail(bill({ lines: [line(), line({ quantity: '1', unit_rate_paise: 20_000, charge: true })], discount_percent: '10' }));
    expect(detail.discount_paise).toBe(10_000);
    expect(detail.lines.map((part) => part.discount_paise)).toEqual([10_000, 0]);
    expect(detail.amounts).toMatchObject({ subtotal_paise: 120_000, taxable_value_paise: 110_000 });
  });

  it('is taken in each GST rate on its own goods', () => {
    // 1000 at 18% and 1000 at 5%, less 10% each.
    const detail = calculateInvoiceDetail(bill({ state_code: '29', lines: [line(), line({ tax_rate_percent: '5' })], discount_percent: '10' }));
    expect(detail.rates.map((rate) => [rate.tax_rate_percent, rate.taxable_paise, rate.igst_paise])).toEqual([['18', 90_000, 16_200], ['5', 90_000, 4_500]]);
    expect(detail.amounts.grand_total_paise).toBe(200_700);
  });

  it('of 0, or left out, is the bill as it always was', () => {
    const plain = calculateInvoiceDetail(bill());
    expect(plain.discount_paise).toBe(0);
    expect(calculateInvoiceDetail(bill({ discount_percent: '0' }))).toEqual(plain);
    expect(calculateInvoiceDetail(bill({ discount_percent: '0.00' }))).toEqual(plain);
    expect(plain.amounts).toMatchObject({ taxable_value_paise: 100_000, grand_total_paise: 118_000 });
  });

  it('never takes more from a line than the line is', () => {
    const lines = [1, 2, 3, 1_000].map((paise) => line({ quantity: '1', unit_rate_paise: paise }));
    const detail = calculateInvoiceDetail(bill({ lines, discount_percent: '99.99' }));
    expect(detail.lines.every((part) => part.discount_paise <= part.line_total_paise)).toBe(true);
    expect(detail.lines.reduce((sum, part) => sum + part.discount_paise, 0)).toBe(detail.discount_paise);
  });

  it.each(['100', '100.5', '-1', '', '1e1', 'ten'])('refuses %j', (discount_percent) => {
    expect(() => calculateInvoiceDetail(bill({ discount_percent }))).toThrow(BillingMathError);
  });
});

describe('what one line comes to', () => {
  it('is quantity x rate, half-up to the paisa', () => {
    expect(linePaise({ billing_unit: 'pcs', quantity: '1000', unit_rate_paise: 150 })).toBe(150_000);
    expect(linePaise({ billing_unit: 'kg', quantity: '1.005', unit_rate_paise: 100 })).toBe(101);
  });

  it('refuses half a piece and no quantity', () => {
    expect(() => linePaise({ billing_unit: 'pcs', quantity: '1.5', unit_rate_paise: 100 })).toThrow(BillingMathError);
    expect(() => linePaise({ billing_unit: 'pcs', quantity: '0', unit_rate_paise: 100 })).toThrow(BillingMathError);
  });
});
