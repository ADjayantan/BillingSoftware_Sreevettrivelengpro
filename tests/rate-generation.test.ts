// Two small sums of Durga's Sales Invoice (specs/durga-order-plan.md, task 6): Rate Generation, and
// the GST % of which CGST and SGST are the halves.
import { describe, expect, it } from 'vitest';
import { gstOfHalf, rateOfLength } from '@/lib/billing-math';

describe('Rate Generation', () => {
  it.each([
    ['0.30', '150', '5', 4275],
    ['0.30', '150', '0', 4500],
    ['0.30', '150.00', '2.5', 4388], // 43.875, half a paisa up
    ['0.333', '45', '0', 1499], // 14.985
    ['12', '1', '0', 1200],
  ])('%s × %s mm less %s%% is %i paise', (rate, length_mm, discount_percent, paise) => {
    expect(rateOfLength({ rate, length_mm, discount_percent })).toBe(paise);
  });

  it.each([
    ['', '150', '0'],
    ['0', '150', '0'],
    ['x', '150', '0'],
    ['0.30', '', '0'],
    ['0.30', '150', ''],
    ['0.30', '150', '100'],
    ['0.30', '150', '-5'],
    ['0.00001', '1', '0'], // comes to nothing
    ['99999999999999999999', '99999999999999999999', '0'],
  ])('%j × %j less %j is no rate', (rate, length_mm, discount_percent) => {
    expect(rateOfLength({ rate, length_mm, discount_percent })).toBeNull();
  });
});

describe('the GST % of a half', () => {
  it.each([['9', '18'], ['2.5', '5'], ['0.125', '0.25'], ['0', '0'], ['9.00', '18'], ['0.0001', '0.0002']])('%s is half of %s', (half, whole) => {
    expect(gstOfHalf(half)).toBe(whole);
  });

  it.each(['', 'x', '9%', '-9', '9.', '1e1'])('%j is half of nothing', (typed) => {
    expect(gstOfHalf(typed)).toBeNull();
  });
});
