// Durga's Item Master: its words, the checks before Save and what Find opens
// (specs/durga-item-plan.md, task 1).
import { describe, expect, it } from 'vitest';
import {
  ITEM_SAY, isBlankItem, itemForm, itemGstRates, itemGstFromHalf, itemFound, itemLookup, itemProblem, itemRefusal, itemSaved, nameToCheck, sameNameAsk, sameNameItem, thousandLine, unchanged,
} from '@/lib/item-form';
import { blankProduct, editProduct, productInput, setStud, type ProductForm } from '@/lib/product-form';
import { studItemInput, type StudItem } from '@/lib/schemas/masters';

const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000012', product_no: 12, name: 'MS Stud M12 X 75', sku_code: 'MS-M12-75', search_text: 'MS STUD M12 X 75 MS-M12-75 M12X75 MS',
  diameter_mm: '12.000', length_mm: '75.00', thread_type: 'ISO metric RH', material_grade: 'MS', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.066584', unit_weight_is_manual: false, default_rate_per_piece: '4.500000', default_rate_per_kg: '68.000000', is_active: true,
};
const nut: StudItem = {
  ...stud, id: '00000000-0000-4000-8000-000000000004', product_no: 4, name: 'Hex Nut M12 GI', sku_code: 'P0004', search_text: 'HEX NUT M12 GI P0004',
  diameter_mm: null, length_mm: null, thread_type: null, material_grade: null, hsn_sac: '731816', unit_weight_kg: null, default_rate_per_piece: '1.200000', default_rate_per_kg: null,
};
/** Durga's code of digits only, kept as this washer's own code. */
const washer: StudItem = { ...nut, id: '00000000-0000-4000-8000-000000000030', product_no: 30, name: 'Washer 12', sku_code: '12', search_text: 'WASHER 12 12' };

const studForm: ProductForm = {
  ...blankProduct, code: 'MS-M12-75', name: 'MS Stud M12 X 75', hsn: '731815', gst: '18', isStud: true, diameter: '12', length: '75', thread: 'ISO metric RH', grade: 'MS', ratePiece: '4.50', rateKg: '68',
};
const nutForm: ProductForm = { ...blankProduct, name: 'Hex Nut M12 GI', hsn: '731816', gst: '18', ratePiece: '1.20' };

describe("Durga's words, spelling corrected", () => {
  it("asks and answers as Durga's Item Master does", () => {
    expect(ITEM_SAY).toMatchObject({
      saveAsk: 'Are you Sure To Save this Entry',
      saved: 'Item Master Entry Saved',
      notModified: 'Item Master Entry Not Modified',
      deleteAsk: 'Are you Sure To Delete this Entry',
      deleted: 'Item Code Deleted Successfully',
      codeTaken: 'Item Code Already Found',
      notFound: 'Item Code Not Found',
      sameName: 'This Item Description is already Found',
      enterName: 'Empty Item Description not Accepted',
    });
  });

  // Only bill lines point at a product (001): a billed one stays, as GST keeps the bill.
  it('says what keeps an item that is on bills, in easy English', () => {
    expect(ITEM_SAY.inUse).toBe('This item is on bills or in the Rate Master, so it stays. Choose Status DE-ACTIVE to stop using it');
  });

  it('names the ID a new item was given, as the Party Master names the code', () => {
    expect(itemSaved(stud)).toBe('Item Master Entry Saved. And the Product ID is : P0012');
  });

  it('names the item found by its ID and what the bill calls it', () => {
    expect(itemFound(stud)).toBe('Found P0012 MS Stud M12 X 75. Press Edit to change it');
    expect(itemFound({ ...stud, name: null })).toBe('Found P0012 Stud MS-M12-75 · M12 × 75 mm · MS · ISO metric RH. Press Edit to change it');
  });

  it('asks before a second item with the same description is saved', () => {
    expect(sameNameAsk(nut)).toBe('This Item Description is already Found: P0004 Hex Nut M12 GI. Save it anyway?');
  });
});

describe('Start: nothing typed yet', () => {
  it('is an empty item; a tick or a letter is typing', () => {
    expect(isBlankItem(blankProduct)).toBe(true);
    const initial = { ...blankProduct, gst: '18', groupId: 'group-a' };
    expect(isBlankItem({ ...initial }, initial)).toBe(true);
    expect(isBlankItem({ ...initial, gst: '0' }, initial)).toBe(false);
    expect(isBlankItem({ ...initial, gst: '' }, initial)).toBe(false);
    expect(isBlankItem({ ...initial, groupId: 'group-b' }, initial)).toBe(false);
    expect(isBlankItem({ ...blankProduct, name: 'H' })).toBe(false);
    expect(isBlankItem(setStud(blankProduct, true))).toBe(false);
  });
});

describe('Find, in the order the bill finds', () => {
  it('opens the Product ID typed before an own code or a name holding the same digits', () => {
    expect(itemLookup('12', [washer, nut, stud])).toEqual({ open: stud });
  });

  it('opens an own code of digits only when no product has that ID', () => {
    expect(itemLookup('12', [washer, nut])).toEqual({ open: washer });
  });

  it('opens an own code typed in small letters', () => {
    expect(itemLookup(' ms-m12-75 ', [stud])).toEqual({ open: stud });
  });

  it('opens the only item found, and lists several', () => {
    expect(itemLookup('hex', [nut])).toEqual({ open: nut });
    expect(itemLookup('M12', [stud, nut])).toEqual({ list: 'M12', say: null });
  });

  it('says Durga’s words for a code nobody has, and plain ones for words', () => {
    expect(itemLookup('XY9', [])).toEqual({ list: 'XY9', say: 'Item Code Not Found' });
    expect(itemLookup('hex bolt', [])).toEqual({ list: 'hex bolt', say: 'No item found' });
  });
});

describe('the checks before Save, top to bottom', () => {
  it('lets a stud and an item without a size go, and the route takes them', () => {
    for (const form of [studForm, nutForm, { ...studForm, name: '' }]) {
      expect(itemProblem(form)).toBeNull();
      expect(studItemInput.safeParse(productInput(form)).success).toBe(true);
    }
  });

  const refused: [string, ProductForm, ReturnType<typeof itemProblem>][] = [
    ['a code with a space', { ...studForm, code: 'MS 12' }, { box: 'code', say: 'Start with a letter or digit. Use letters, digits, . _ / - or a code like A|150X12|001 (max 40)' }],
    ['a code like a Product ID', { ...studForm, code: 'P0012' }, { box: 'code', say: 'Codes like P0007 are product IDs, given automatically: use another code' }],
    ['an HSN of 5 digits', { ...studForm, hsn: '73181' }, { box: 'hsn', say: 'HSN/SAC has 4, 6 or 8 digits' }],
    ['no GST %', { ...studForm, gst: '' }, { box: 'gst', say: 'Enter GST %' }],
    ['a GST % over 100', { ...studForm, gst: '120' }, { box: 'gst', say: 'Type the GST % as a number up to 100, like 18' }],
    ['no description, and no size', { ...nutForm, name: ' ' }, { box: 'name', say: 'Empty Item Description not Accepted' }],
    ['a description of 121 letters', { ...nutForm, name: 'N'.repeat(121) }, { box: 'name', say: 'A description of at most 120 letters' }],
    ['a stud of no diameter', { ...studForm, diameter: '0' }, { box: 'diameter', say: 'Type the diameter in mm, like 12' }],
    ['a stud 250 mm thick', { ...studForm, diameter: '250' }, { box: 'diameter', say: 'At most 200 mm' }],
    ['a stud of no length', { ...studForm, length: '' }, { box: 'length', say: 'Type the length in mm, like 75' }],
    ['a stud 20 m long', { ...studForm, length: '20000' }, { box: 'length', say: 'At most 10,000 mm' }],
    ['a stud of no thread', { ...studForm, thread: ' ' }, { box: 'thread', say: 'Type the thread, like ISO metric RH' }],
    ['a stud of no grade', { ...studForm, grade: '' }, { box: 'grade', say: 'Type the grade, like MS, EN8 or SS 304' }],
    ['a measured stud not weighed', { ...studForm, measured: true, kg: '' }, { box: 'kg', say: 'Type the weight of one piece in kg, like 0.0666' }],
    ['a weight that is not a number', { ...nutForm, kg: 'abc' }, { box: 'kg', say: 'Type the weight of one piece in kg, like 0.0666' }],
    ['a rate in parts of a paisa', { ...studForm, ratePiece: '4.125' }, { box: 'ratePiece', say: 'Type the rate in rupees, like 4.50' }],
    ['a rate below nothing', { ...studForm, rateKg: '-5' }, { box: 'rateKg', say: 'Type the rate in rupees, like 4.50' }],
  ];
  it.each(refused)('refuses %s, as the route does', (_, form, problem) => {
    expect(itemProblem(form)).toEqual(problem);
    expect(studItemInput.safeParse(productInput(form)).success).toBe(false);
  });

  it('names the first box that is wrong, as the cursor goes', () => {
    expect(itemProblem({ ...studForm, code: 'P1', gst: '', grade: '' })?.box).toBe('code');
    expect(itemProblem({ ...studForm, gst: '', grade: '' })?.box).toBe('gst');
  });

  it('asks nothing of the size boxes of an item without a size', () => {
    expect(itemProblem({ ...nutForm, diameter: 'x', length: 'y', grade: '' })).toBeNull();
  });
});

describe('what the cloud refused, in Durga’s words where there are some', () => {
  it('a code another item has', () => {
    expect(itemRefusal({ code: 'CONFLICT', message: 'Another product already has this code' })).toEqual({ box: 'code', say: 'Item Code Already Found' });
  });

  it('a box the route names, without its name', () => {
    expect(itemRefusal({ code: 'INVALID', message: 'hsn_sac: HSN/SAC has 4, 6 or 8 digits' })).toEqual({ box: 'hsn', say: 'HSN/SAC has 4, 6 or 8 digits' });
    expect(itemRefusal({ code: 'INVALID', message: 'default_rate_per_kg: Use a number with up to 2 decimals' })).toEqual({ box: 'rateKg', say: 'Use a number with up to 2 decimals' });
  });

  it('a weight that does not fit its size', () => {
    expect(itemRefusal({ code: 'RULE_BROKEN', message: 'The weight does not match the dimensions' })).toEqual({ box: 'kg', say: 'The weight does not match the dimensions' });
  });

  it('anything else, as it was said', () => {
    expect(itemRefusal({ code: 'FORBIDDEN', message: 'You do not have access to do this' })).toEqual({ box: null, say: 'You do not have access to do this' });
  });
});

describe('an item shown', () => {
  it('shows its rates as Durga does, with two decimals, and its other figures without trailing zeros', () => {
    expect(itemForm(stud)).toEqual({ ...editProduct(stud), ratePiece: '4.50', rateKg: '68.00' });
    expect(itemForm({ ...stud, default_rate_per_piece: '0.125000', default_rate_per_kg: null })).toMatchObject({ ratePiece: '0.125', rateKg: '' });
  });
});

describe('Update', () => {
  it('sends nothing when nothing changed, a space or small letters included', () => {
    expect(unchanged(editProduct(stud), stud)).toBe(true);
    expect(unchanged({ ...editProduct(stud), name: 'MS Stud M12 X 75 ', code: 'ms-m12-75', grade: 'ms' }, stud)).toBe(true);
    expect(unchanged({ ...editProduct(stud), gst: '12' }, stud)).toBe(false);
    expect(unchanged({ ...editProduct(stud), active: false }, stud)).toBe(false);
  });

  it('reads figures as numbers: 4.50 typed as 4.5, or GST 18 as 18.00, is no change', () => {
    expect(unchanged(itemForm(stud), stud)).toBe(true);
    expect(unchanged({ ...itemForm(stud), ratePiece: '4.5', rateKg: '68', gst: '18.00', diameter: '12.0', length: '075' }, stud)).toBe(true);
    expect(unchanged({ ...itemForm(stud), ratePiece: '4.55' }, stud)).toBe(false);
    expect(unchanged({ ...itemForm(stud), rateKg: '' }, stud)).toBe(false);
    expect(unchanged({ ...itemForm(stud), measured: true, kg: '0.066584' }, stud)).toBe(false);
  });
});

describe('the same description twice', () => {
  it('looks for a description that is new, or changed since the item was opened', () => {
    expect(nameToCheck({ ...nutForm, name: '  ' }, null)).toBeNull();
    expect(nameToCheck(nutForm, null)).toBe('Hex Nut M12 GI');
    expect(nameToCheck(editProduct(nut), nut)).toBeNull();
    expect(nameToCheck({ ...editProduct(nut), name: 'hex nut  m12 GI' }, nut)).toBeNull();
    expect(nameToCheck({ ...editProduct(nut), name: 'Hex Nut M10 GI' }, nut)).toBe('Hex Nut M10 GI');
  });

  // The cloud's search takes at most 60 letters (listQuery); the whole description is compared after.
  it('looks for a long description by its first 60 letters, its spaces made single', () => {
    expect(nameToCheck({ ...nutForm, name: `Hex  Nut ${'N'.repeat(100)}` }, null)).toBe(`Hex Nut ${'N'.repeat(52)}`);
  });

  // Review focus: a reply lost after Save, and Save pressed again, finds the item made a moment ago.
  it('finds another item of that description, case and spaces ignored', () => {
    const madeJustNow = { ...nut, id: '00000000-0000-4000-8000-000000000031', product_no: 31, name: 'HEX NUT  M12 gi' };
    expect(sameNameItem(nutForm, [stud, madeJustNow], null)).toEqual(madeJustNow);
  });

  it('never the item itself, nor a stud known by its size alone', () => {
    expect(sameNameItem(editProduct(nut), [nut], nut)).toBeNull();
    expect(sameNameItem({ ...nutForm, name: '' }, [{ ...stud, name: null }], null)).toBeNull();
  });
});

describe('the weight of 1000 pieces', () => {
  it('by the steel formula, exactly as billing-math gives it', () => {
    expect(thousandLine(studForm)).toBe('1000 NOS = 66.584464 KGS');
  });

  it('by a weight somebody measured', () => {
    expect(thousandLine({ ...studForm, measured: true, kg: '0.07' })).toBe('1000 NOS = 70 KGS');
    expect(thousandLine({ ...nutForm, kg: '0.0125' })).toBe('1000 NOS = 12.5 KGS');
  });

  // Review focus: a size half typed breaks nothing.
  it('is not shown while a size or weight is half typed, or there is none', () => {
    for (const diameter of ['', '0', '12.', '1x']) expect(thousandLine({ ...studForm, diameter })).toBeNull();
    expect(thousandLine(nutForm)).toBeNull();
  });
});

describe('Item Master stock details', () => {
  it('keeps codes, stock units and decimal quantities independent of billing weight and rate', () => {
    const saved: StudItem = { ...stud, group_id: nut.id, purchase_unit: 'BOX', stock_unit: 'NOS', stock_date: '2026-12-01',
      conversion_factor: '24.0000', opening_stock: '10.250', min_stock: '1.000', max_stock: '100.000', location: 'A2' };
    const form = itemForm(saved);
    expect(itemProblem(form)).toBeNull();
    expect(unchanged({ ...form, openingStock: '10.25' }, saved)).toBe(true);
    expect(unchanged({ ...form, groupId: '' }, saved)).toBe(false);
    expect(studItemInput.parse(productInput(form))).toMatchObject({
      purchase_unit: 'BOX', stock_unit: 'NOS', conversion_factor: '24', group_id: nut.id, opening_stock: '10.25',
      manual_unit_weight_kg: null, default_rate_per_piece: '4.50', default_rate_per_kg: '68.00',
    });
  });
  it('rejects bad quantities and inverted stock limits in both form and route', () => {
    for (const change of [{ conversion: '0' }, { openingStock: '-1' }, { minStock: '3', maxStock: '2' }, { reorderQty: '1.0001' }]) {
      const form = { ...studForm, ...change };
      expect(itemProblem(form)).not.toBeNull();
      expect(studItemInput.safeParse(productInput(form)).success).toBe(false);
    }
  });
});

describe('Item Master GST rates', () => {
  it.each([['18','9'], ['5','2.5'], ['0.25','0.125'], ['0','0'], ['100','50']])('links %s to the two local rates', (total, half) => {
    expect(itemGstRates(total)).toEqual({ cgst: half, sgst: half, igst: total });
    expect(itemGstFromHalf(half)).toBe(total);
    expect(productInput({ ...studForm, gst: itemGstFromHalf(half) }).gst_rate_percent).toBe(total);
  });
  it('keeps incomplete rates blank and rejects invalid totals on Save', () => {
    expect(itemGstRates('')).toEqual({ cgst: '', sgst: '', igst: '' });
    for (const typed of ['2.', '0.123', '51', '9x']) {
      expect(itemProblem({ ...studForm, gst: itemGstFromHalf(typed) })?.box).toBe('gst');
    }
  });
});
