// Durga's Rate Master: its words, what the item and the party fill, the checks before Save and what
// Find opens (specs/durga-rate-plan.md, task 2).
import { describe, expect, it } from 'vitest';
import {
  RATE_SAY, billTakes, blankRate, foundRate, isBlankRate, rateCells, rateFigures, rateInput, rateProblem, rateRefusal, rateTerms, takeItem, takeParty, typeTax, unitWord,
  type RateBox, type RateForm,
} from '@/lib/rate-form';
import { partyRateInput, type PartyRateRow, type RateParty } from '@/lib/schemas/rates';
import type { StudItem } from '@/lib/schemas/masters';

const TODAY = '2026-12-06';
const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000002', product_no: 2, name: 'SS 304 Stud M12 X 150', sku_code: 'P0002', search_text: 'SS 304 STUD M12 X 150 P0002',
  diameter_mm: '12.000', length_mm: '150.00', thread_type: 'ISO metric RH', material_grade: 'SS 304', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.133168', unit_weight_is_manual: false, default_rate_per_piece: '42.500000', default_rate_per_kg: null, is_active: true,
};
const bar: StudItem = { ...stud, id: '00000000-0000-4000-8000-000000000009', product_no: 9, name: 'MS Round Bar 12', default_rate_per_piece: null, default_rate_per_kg: '96.000000' };
const kongu: RateParty = { id: '00000000-0000-4000-8000-000000000101', name: 'Kongu Pump Works', party_code: 'K001', state_code: '33', is_sez: false };
const mysore: RateParty = { id: '00000000-0000-4000-8000-000000000102', name: 'Mysore Valves', party_code: 'M002', state_code: '29', is_sez: false };
const sezUnit: RateParty = { id: '00000000-0000-4000-8000-000000000103', name: 'Siruvani SEZ Unit', party_code: 'S003', state_code: '33', is_sez: true };

const taxes = (form: RateForm) => ({ cgst: form.cgst, sgst: form.sgst, igst: form.igst });
/** 42.50 a NOS for Kongu, less 2.5%: what a person has typed when Save may go. */
const ready: RateForm = { ...takeParty(takeItem(blankRate(TODAY), stud), kongu), rate: '42.50', discount: '2.5' };

describe("Durga's words", () => {
  it("asks and answers as Durga's Rate Master does", () => {
    expect(RATE_SAY).toMatchObject({
      checkItem: 'Check Item Code or Item Description',
      wrongItem: 'Enter Correct Itemcode or Item Description',
      noRates: 'Rate for this Item not Exists in Rate Master. Create New Rate Entry',
      notAllowed: 'This Provision is not allowed for this Entry',
      deleted: 'Rate for this Item Code & Date deleted Successfully',
      twice: 'Rate for this Item with This Date already Entered',
      saved: 'Rate for this Item Code with this Date Saved Successfully',
      saveAsk: 'Are you Sure To Save this Entry',
      deleteAsk: 'Are you Sure To Delete this Entry',
    });
  });

  it('calls the units NOS and KGS', () => {
    expect(unitWord('pcs')).toBe('NOS');
    expect(unitWord('kg')).toBe('KGS');
  });
});

describe('what the item and the party fill', () => {
  it('starts with today and nothing chosen', () => {
    const blank = blankRate(TODAY);
    expect(blank).toMatchObject({ item: null, party: null, unit: 'pcs', date: TODAY, rate: '', cgst: '', taxFrom: 'item' });
    expect(isBlankRate(blank)).toBe(true);
    expect(isBlankRate({ ...blank, packing: '0.50' })).toBe(false);
  });

  it("takes the item's unit: KGS for an item with only a rate per kg", () => {
    expect(takeItem(blankRate(TODAY), stud).unit).toBe('pcs');
    expect(takeItem(blankRate(TODAY), bar).unit).toBe('kg');
  });

  it("splits the item's GST % by the party's state, whichever is chosen first", () => {
    expect(taxes(takeItem(blankRate(TODAY), stud))).toEqual({ cgst: '', sgst: '', igst: '' });
    expect(taxes(takeParty(takeItem(blankRate(TODAY), stud), kongu))).toEqual({ cgst: '9', sgst: '9', igst: '0' });
    expect(taxes(takeItem(takeParty(blankRate(TODAY), kongu), stud))).toEqual({ cgst: '9', sgst: '9', igst: '0' });
    expect(taxes(takeParty(takeItem(blankRate(TODAY), stud), mysore))).toEqual({ cgst: '0', sgst: '0', igst: '18' });
    // An SEZ unit in Tamil Nadu is still charged IGST.
    expect(taxes(takeParty(takeItem(blankRate(TODAY), stud), sezUnit))).toEqual({ cgst: '0', sgst: '0', igst: '18' });
  });

  it('keeps a tax % typed by a person when the party or the item changes', () => {
    const typed = typeTax(ready, 'cgst', '6 %');
    expect(typed).toMatchObject({ cgst: '6', taxFrom: 'hand' });
    expect(taxes(takeParty(typed, mysore))).toEqual({ cgst: '6', sgst: '9', igst: '0' });
    expect(taxes(takeItem(typed, bar))).toEqual({ cgst: '6', sgst: '9', igst: '0' });
  });
});

describe('the checks before Save', () => {
  it('lets a whole rate go', () => {
    expect(rateProblem(ready)).toBeNull();
  });

  it.each<[string, Partial<RateForm>, RateBox, string]>([
    ['no item', { item: null }, 'item', 'Check Item Code or Item Description'],
    ['a purchase unit of 6 letters', { purchaseUnit: 'KILOGM' }, 'purchaseUnit', 'A unit is up to 5 capitals or digits, like KGS'],
    ['a purchase unit with a space', { purchaseUnit: 'K G' }, 'purchaseUnit', 'A unit is up to 5 capitals or digits, like KGS'],
    ['a conversion factor of 0', { factor: '0' }, 'factor', 'The conversion factor is a number above 0, with at most 4 decimals'],
    ['a conversion factor with 5 decimals', { factor: '0.06664' }, 'factor', 'The conversion factor is a number above 0, with at most 4 decimals'],
    ['no party', { party: null }, 'party', 'Choose the party'],
    ['no rate', { rate: ' ' }, 'rate', 'Enter the rate'],
    ['a rate of 0', { rate: '0.00' }, 'rate', 'Enter the rate'],
    ['a rate in fractions of a paisa', { rate: '42.505' }, 'rate', 'A rate has at most 2 decimals, like 42.50'],
    ['a rate with a comma', { rate: '42,50' }, 'rate', 'A rate has at most 2 decimals, like 42.50'],
    ['no date', { date: '' }, 'date', 'Choose a date'],
    ['a date before 2000', { date: '1999-12-31' }, 'date', 'Choose a date'],
    ['a discount of 100%', { discount: '100' }, 'discount', 'The discount is less than 100%, with at most 2 decimals'],
    ['a discount with 3 decimals', { discount: '2.125' }, 'discount', 'The discount is less than 100%, with at most 2 decimals'],
    ['a CGST over 100%', { cgst: '100.5' }, 'cgst', 'A tax % is between 0 and 100, with at most 3 decimals'],
    ['an IGST with 4 decimals', { igst: '28.1234' }, 'igst', 'A tax % is between 0 and 100, with at most 3 decimals'],
    ['packing that is no amount', { packing: 'x' }, 'packing', 'Packing and transport are amounts, like 0.50'],
    ['transport in fractions of a paisa', { transport: '0.255' }, 'transport', 'Packing and transport are amounts, like 0.50'],
    ['a discount that leaves nothing', { rate: '0.01', discount: '99.99' }, 'discount', 'The rate less the discount must be more than 0'],
  ])('refuses %s', (_label, over, box, say) => {
    expect(rateProblem({ ...ready, ...over })).toEqual({ box, say });
  });

  it('names the first wrong box, top to bottom', () => {
    expect(rateProblem({ ...ready, party: null, packing: 'x' })?.box).toBe('party');
    expect(rateProblem({ ...ready, factor: '0', rate: '' })?.box).toBe('factor');
    expect(rateProblem({ ...ready, item: null, party: null })?.box).toBe('item');
  });
});

describe('what Save sends', () => {
  it('sends empty boxes as 0, a purchase unit in capitals and a tax % without its sign', () => {
    const form: RateForm = { ...ready, purchaseUnit: ' kg ', factor: '0.0666', discount: '', igst: '0%', packing: '', transport: '0.25' };
    expect(rateProblem(form)).toBeNull();
    expect(rateInput(form)).toEqual({
      customer_id: kongu.id, stud_item_id: stud.id, unit: 'pcs', rate: '42.50', rate_date: TODAY, discount_percent: '0',
      cgst_percent: '9', sgst_percent: '9', igst_percent: '0', packing: '0', transport: '0.25', purchase_unit: 'KG', conversion_factor: '0.0666',
    });
    expect(partyRateInput.safeParse(rateInput(form)).success).toBe(true);
    expect(rateTerms(form)).toEqual({ rate: '42.50', discount_percent: '0', cgst_percent: '9', sgst_percent: '9', igst_percent: '0', packing: '0', transport: '0.25' });
  });

  it('sends no purchase unit or factor when none is typed', () => {
    expect(rateInput(ready)).toMatchObject({ purchase_unit: null, conversion_factor: null, discount_percent: '2.5' });
    expect(partyRateInput.safeParse(rateInput(ready)).success).toBe(true);
  });

  it('is refused by the route where the form refuses it', () => {
    expect(partyRateInput.safeParse(rateInput({ ...ready, rate: '0.01', discount: '99.99' })).success).toBe(false);
    expect(partyRateInput.safeParse(rateInput({ ...ready, discount: '100' })).success).toBe(false);
    expect(partyRateInput.safeParse(rateInput({ ...ready, igst: '100.001' })).success).toBe(false);
    expect(partyRateInput.safeParse(rateInput({ ...ready, purchaseUnit: 'KILOGM' })).success).toBe(false);
    expect(partyRateInput.safeParse(rateInput({ ...ready, date: '1999-12-31' })).success).toBe(false);
  });
});

describe('what a refusal says', () => {
  it('puts the cursor on Date of Rate for a rate typed twice', () => {
    expect(rateRefusal({ code: 'CONFLICT', message: RATE_SAY.twice })).toEqual({ box: 'date', say: RATE_SAY.twice });
  });

  it("sends a refused field to its box and keeps every other refusal's words", () => {
    expect(rateRefusal({ code: 'INVALID', message: 'rate: Must be more than zero' })).toEqual({ box: 'rate', say: 'Must be more than zero' });
    expect(rateRefusal({ code: 'INVALID', message: 'customer_id: Invalid UUID' })).toEqual({ box: 'party', say: 'Invalid UUID' });
    expect(rateRefusal({ code: 'FORBIDDEN', message: 'You are not on the access list' })).toEqual({ box: null, say: 'You are not on the access list' });
  });
});

describe('the figures and what a bill takes', () => {
  it("works out Durga's grey boxes", () => {
    // 42.50 less 2.5% = 41.44; 9% of it is 3.73 each; 48.90 rounds to 49.00.
    expect(rateFigures(rateTerms(ready))).toEqual({ discount: '1.06', bill: '41.44', cgst: '3.73', sgst: '3.73', igst: '0.00', roundOff: '0.10', net: '49.00' });
    expect(rateFigures(rateTerms({ ...ready, discount: '' }))).toMatchObject({ discount: '0.00', roundOff: '-0.16', net: '50.00' });
    expect(rateFigures(rateTerms({ ...ready, rate: '' }))).toBeNull();
    expect(rateFigures(rateTerms({ ...ready, igst: '28.1234' }))).toBeNull();
  });

  it('says what a bill takes', () => {
    expect(billTakes(ready)).toBe('A bill takes 41.44 a NOS: the rate less the discount');
    expect(billTakes({ ...ready, discount: '0' })).toBe('A bill takes 42.50 a NOS');
    expect(billTakes({ ...ready, unit: 'kg', rate: '96', discount: '' })).toBe('A bill takes 96.00 a KGS');
    expect(billTakes({ ...ready, rate: '' })).toBe('A bill takes the newest rate dated on or before its date');
  });
});

describe('a rate found', () => {
  const row: PartyRateRow = {
    id: '00000000-0000-4000-8000-000000000501', customer_id: kongu.id, stud_item_id: stud.id, unit: 'pcs', rate: '41.00', rate_date: '2026-12-01',
    discount_percent: '2.50', cgst_percent: '9.000', sgst_percent: '9.000', igst_percent: '0.000', packing: '0.50', transport: '0.00',
    purchase_unit: 'KGS', conversion_factor: '0.0666', party: kongu,
  };

  it('shows what was typed, as Durga shows it', () => {
    expect(foundRate(row, stud)).toEqual({
      item: stud, unit: 'pcs', purchaseUnit: 'KGS', factor: '0.0666', party: kongu, rate: '41.00', date: '2026-12-01',
      discount: '2.5', cgst: '9', sgst: '9', igst: '0', packing: '0.50', transport: '0.00', taxFrom: 'hand',
    });
    expect(foundRate({ ...row, purchase_unit: null, conversion_factor: null }, stud)).toMatchObject({ purchaseUnit: '', factor: '' });
  });

  it("works out a list row's figures from the row itself", () => {
    // 2.5% of 41.00 is 1.025 -> 1.03, leaving 39.97; 9% = 3.60 each; with 0.50 packing 47.67 rounds to 48.00.
    expect(rateFigures(row)).toEqual({ discount: '1.03', bill: '39.97', cgst: '3.60', sgst: '3.60', igst: '0.00', roundOff: '0.33', net: '48.00' });
  });

  it("fills Durga's 21 columns of the list", () => {
    expect(rateCells(row, stud)).toEqual([
      'K001', 'KONGU PUMP WORKS', '41.00', '01-12-2026', '2.5', '48.00', 'P0002', 'SS 304 STUD M12 X 150', 'NOS', 'KGS', '0.0666',
      '1.03', '9', '3.60', '9', '3.60', '0', '0.00', '0.50', '0.00', '+0.33',
    ]);
    const plain = { ...row, unit: 'kg' as const, rate: '42.50', discount_percent: '0.00', packing: '0.00', purchase_unit: null, conversion_factor: null };
    // 42.50 + 3.83 + 3.83 = 50.16: Durga's Rndoff -0.16.
    expect(rateCells(plain, stud).slice(8, 12)).toEqual(['KGS', '', '', '0.00']);
    expect(rateCells(plain, stud)[20]).toBe('-0.16');
    expect(rateCells({ ...plain, rate: '50.00', cgst_percent: '0.000', sgst_percent: '0.000' }, stud)[20]).toBe('0.00');
  });
});
