// 014: Durga's Rate Master works out what a party's rate comes to (specs/durga-rate-plan.md, "Design
// decided here"): the discount off the rate, each tax on what is left, packing and transport after the
// taxes, the sum to the whole rupee. A bill takes the rate less the discount.
import { describe, expect, it } from 'vitest';
import { BillingMathError, rateNet, splitGst, type RateTerms } from '@/lib/billing-math';

const terms = (over: Partial<RateTerms>): RateTerms => ({
  rate: '42.50',
  discount_percent: '0',
  cgst_percent: '9',
  sgst_percent: '9',
  igst_percent: '0',
  packing: '0',
  transport: '0',
  ...over,
});

describe('rateNet', () => {
  it('taxes the rate and rounds the net rate to the whole rupee', () => {
    // 42.50 x 9% = 3.825, half up to 3.83 each; 50.16 rounds to 50.00.
    expect(rateNet(terms({}))).toEqual({
      discount_paise: 0, bill_rate_paise: 4250, cgst_paise: 383, sgst_paise: 383, igst_paise: 0, round_off_paise: -16, net_paise: 5000,
    });
  });

  it('takes the discount off first, to the paisa, and taxes what is left', () => {
    // 42.50 x 2.5% = 1.0625 -> 1.06; 41.44 x 9% = 3.7296 -> 3.73; 48.90 rounds to 49.00.
    expect(rateNet(terms({ discount_percent: '2.5' }))).toEqual({
      discount_paise: 106, bill_rate_paise: 4144, cgst_paise: 373, sgst_paise: 373, igst_paise: 0, round_off_paise: 10, net_paise: 4900,
    });
  });

  it('charges IGST alone for a party out of the state', () => {
    expect(rateNet(terms({ rate: '96.00', cgst_percent: '0', sgst_percent: '0', igst_percent: '18' }))).toMatchObject({
      igst_paise: 1728, cgst_paise: 0, sgst_paise: 0, round_off_paise: -28, net_paise: 11300,
    });
  });

  it('adds packing and transport after the taxes, untaxed', () => {
    // 42.50 + 3.83 + 3.83 + 0.50 + 0.25 = 50.91 -> 51.00.
    expect(rateNet(terms({ packing: '0.50', transport: '0.25' }))).toMatchObject({ cgst_paise: 383, round_off_paise: 9, net_paise: 5100 });
  });

  it('rounds half a rupee up', () => {
    expect(rateNet(terms({ rate: '50.50', cgst_percent: '0', sgst_percent: '0' }))).toMatchObject({ round_off_paise: 50, net_paise: 5100 });
    expect(rateNet(terms({ rate: '50.49', cgst_percent: '0', sgst_percent: '0' }))).toMatchObject({ round_off_paise: -49, net_paise: 5000 });
  });

  it('takes a tax % with 3 decimals, as half of a GST % of 0.25 is', () => {
    // 1000.00 x 0.125% = 1.25 each.
    expect(rateNet(terms({ rate: '1000', cgst_percent: '0.125', sgst_percent: '0.125' }))).toMatchObject({ cgst_paise: 125, sgst_paise: 125, net_paise: 100300 });
  });

  it('reads 42.5 and 42.500 as 42.50', () => {
    expect(rateNet(terms({ rate: '42.5' }))).toEqual(rateNet(terms({})));
    expect(rateNet(terms({ rate: '42.500' }))).toEqual(rateNet(terms({})));
  });

  it.each<[string, Partial<RateTerms>]>([
    ['a rate of 0', { rate: '0' }],
    ['a rate in fractions of a paisa', { rate: '42.505' }],
    ['a negative rate', { rate: '-42.50' }],
    ['a rate that is no number', { rate: '42,50' }],
    ['a discount of 100%', { discount_percent: '100' }],
    ['a discount with 3 decimals', { discount_percent: '2.125' }],
    ['a discount that leaves nothing', { rate: '0.01', discount_percent: '99.99' }],
    ['a tax over 100%', { igst_percent: '100.001' }],
    ['a tax with 4 decimals', { cgst_percent: '9.0001' }],
    ['packing in fractions of a paisa', { packing: '0.505' }],
    ['a negative transport charge', { transport: '-1' }],
  ])('refuses %s', (_label, over) => {
    expect(() => rateNet(terms(over))).toThrow(BillingMathError);
  });
});

describe('splitGst', () => {
  it('halves the GST % for a party in Tamil Nadu', () => {
    expect(splitGst('18.00', '33')).toEqual({ cgst: '9', sgst: '9', igst: '0' });
    expect(splitGst('5.00', '33')).toEqual({ cgst: '2.5', sgst: '2.5', igst: '0' });
    expect(splitGst('0.25', '33')).toEqual({ cgst: '0.125', sgst: '0.125', igst: '0' });
    expect(splitGst('0', '33')).toEqual({ cgst: '0', sgst: '0', igst: '0' });
  });

  it('gives IGST to a party in another state, and to an SEZ unit (97)', () => {
    expect(splitGst('18.00', '29')).toEqual({ cgst: '0', sgst: '0', igst: '18' });
    expect(splitGst('18', '97')).toEqual({ cgst: '0', sgst: '0', igst: '18' });
    expect(splitGst('100', '29')).toEqual({ cgst: '0', sgst: '0', igst: '100' });
  });
});
