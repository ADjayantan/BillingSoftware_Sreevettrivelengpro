// 014: a bill takes the party's rate from the Rate Master (specs/durga-rate-plan.md, task 2). The
// products the routes find come priced for the party, so the bill's own pickStud and changeUnit fill
// the party's rate with nothing else changed.
import { describe, expect, it } from 'vitest';
import { blankLine, changeUnit, pickStud, type EarlierGoods } from '@/lib/bill-form';
import { goodsAt, pricedFor, type RateOn } from '@/lib/party-rates';
import type { StudItem } from '@/lib/schemas/masters';

const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000002', product_no: 2, name: 'SS 304 Stud M12 X 150', sku_code: 'P0002', search_text: 'SS 304 STUD M12 X 150 P0002',
  diameter_mm: '12.000', length_mm: '150.00', thread_type: 'ISO metric RH', material_grade: 'SS 304', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.133168', unit_weight_is_manual: false, default_rate_per_piece: '42.500000', default_rate_per_kg: '320.000000', is_active: true,
};
const bush: StudItem = {
  ...stud, id: '00000000-0000-4000-8000-000000000030', product_no: 30, name: 'Plastic Bush', sku_code: 'P0030', search_text: 'PLASTIC BUSH P0030',
  diameter_mm: null, length_mm: null, thread_type: null, material_grade: null, hsn_sac: '392690', unit_weight_kg: null, default_rate_per_piece: '6.250000', default_rate_per_kg: null,
};
const nos = (rate: string, discount_percent = '0.00'): RateOn => ({ stud_item_id: stud.id, unit: 'pcs', rate, discount_percent });
const kgs = (rate: string, discount_percent = '0.00'): RateOn => ({ stud_item_id: stud.id, unit: 'kg', rate, discount_percent });
const line = () => blankLine(1, 'supply');

describe('pricedFor: a product as a party buys it', () => {
  it("leaves a product the party has no rate for at the product's own rates", () => {
    expect(pricedFor(stud, [])).toBe(stud);
    expect(pricedFor(stud, [{ ...nos('6.00'), stud_item_id: bush.id }])).toBe(stud);
  });

  it("bills the party's NOS rate, and not the product's own rate per kg", () => {
    expect(pricedFor(stud, [nos('41.00')])).toMatchObject({ default_rate_per_piece: '41.00', default_rate_per_kg: null });
    expect(pickStud(line(), pricedFor(stud, [nos('41.00')]), 'supply')).toMatchObject({ unit: 'pcs', rate: '41' });
  });

  it('takes the rate less the discount, in whole paise', () => {
    // 2.5% of 42.50 is 1.0625: the bill takes 41.44, a rate the sync contract accepts.
    expect(pricedFor(stud, [nos('42.50', '2.50')]).default_rate_per_piece).toBe('41.44');
  });

  it('starts the line in kg for a party with only a KGS rate', () => {
    const priced = pricedFor(stud, [kgs('96.00', '2.50')]);
    expect(priced).toMatchObject({ default_rate_per_piece: null, default_rate_per_kg: '93.60' });
    expect(pickStud(line(), priced, 'supply')).toMatchObject({ unit: 'kg', rate: '93.6' });
  });

  it('swaps the rates when the unit of the line changes', () => {
    const picked = pickStud(line(), pricedFor(stud, [nos('41.00'), kgs('96.00')]), 'supply');
    expect(picked).toMatchObject({ unit: 'pcs', rate: '41' });
    expect(changeUnit(picked, 'kg', 'supply')).toMatchObject({ unit: 'kg', rate: '96' });
    expect(changeUnit(changeUnit(picked, 'kg', 'supply'), 'pcs', 'supply')).toMatchObject({ unit: 'pcs', rate: '41' });
  });

  it('keeps a rate typed on the line when the unit changes', () => {
    const typed = { ...pickStud(line(), pricedFor(stud, [nos('41.00')]), 'supply'), rate: '40.50' };
    expect(changeUnit(typed, 'kg', 'supply')).toMatchObject({ unit: 'kg', rate: '40.50' });
  });

  it('passes over a rate a bill could not take', () => {
    // 99.99% off 0.01 leaves nothing: the route refuses such a rate, and a bill never takes 0.
    expect(pricedFor(stud, [nos('0.01', '99.99')])).toBe(stud);
  });
});

describe('goodsAt: "Same items again" at the rates of the bill\'s date', () => {
  const earlier: EarlierGoods[] = [
    { stud, description: 'SS 304 Stud M12 X 150', hsn_sac: '731815', billing_unit: 'pcs', quantity: '100', rate: '40' },
    { stud: bush, description: 'Plastic Bush', hsn_sac: '392690', billing_unit: 'pcs', quantity: '50', rate: '6.5' },
    { stud: null, description: 'Threading labour', hsn_sac: '998898', billing_unit: 'kg', quantity: '12', rate: '30' },
  ];

  it("puts the party's rate on a line of its unit, and keeps the earlier bill's rate elsewhere", () => {
    const at = goodsAt(earlier, [nos('41.00', '2.50')], 'supply');
    expect(at.map((goods) => goods.rate)).toEqual(['39.97', '6.5', '30']);
    expect(at[0]?.stud?.default_rate_per_piece).toBe('39.97');
    expect(at[1]).toBe(earlier[1]);
    expect(at[2]).toBe(earlier[2]);
  });

  it("keeps the earlier rate of a kg line when the party has only a NOS rate", () => {
    const [kgLine] = goodsAt([{ ...earlier[0]!, billing_unit: 'kg', rate: '310' }], [nos('41.00')], 'supply');
    expect(kgLine).toMatchObject({ billing_unit: 'kg', rate: '310' });
    expect(kgLine?.stud).toMatchObject({ default_rate_per_piece: '41.00', default_rate_per_kg: null });
  });

  it('changes nothing for a party without rates', () => {
    expect(goodsAt(earlier, [], 'supply')).toEqual(earlier);
  });

  it("keeps a job-work bill's rate for goods, which is a labour rate, and prices a service", () => {
    const labour: StudItem = { ...bush, id: '00000000-0000-4000-8000-000000000040', product_no: 40, name: 'Threading', hsn_sac: '998898', default_rate_per_piece: null, default_rate_per_kg: '30.000000' };
    const jobWork: EarlierGoods[] = [
      { stud, description: 'Threading of SS 304 Stud M12 X 150', hsn_sac: '998898', billing_unit: 'pcs', quantity: '100', rate: '2.5' },
      { stud: labour, description: 'Threading', hsn_sac: '998898', billing_unit: 'kg', quantity: '12', rate: '30' },
    ];
    const at = goodsAt(jobWork, [nos('41.00'), { stud_item_id: labour.id, unit: 'kg', rate: '28.00', discount_percent: '0.00' }], 'job_work');
    expect(at[0]).toBe(jobWork[0]);
    expect(at[1]).toMatchObject({ rate: '28', stud: { default_rate_per_kg: '28.00' } });
  });
});
