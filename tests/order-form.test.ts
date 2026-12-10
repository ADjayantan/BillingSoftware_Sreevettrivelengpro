// Durga's Customer Order (specs/durga-order-plan.md, task 4): her words, the Tax Details box, the checks
// before Save, what goes to the cloud and what Find opens.
import { describe, expect, it } from 'vitest';
import { blankEntry, putLine, takeStud } from '@/lib/goods-entry';
import { orderFigures } from '@/lib/order-draft';
import {
  ORDER_SAY, blankOrder, changeLines, chooseParty, foundOrder, isBlankOrder, orderCells, orderEditBody, orderNewBody, orderNumberOf, orderProblem, orderTotals, saidOrder, typeTerm,
  type OrderForm,
} from '@/lib/order-form';
import { orderEdit, orderInput, type OrderFound } from '@/lib/schemas/orders';
import type { StudItem } from '@/lib/schemas/masters';
import type { RateParty } from '@/lib/schemas/rates';

const TODAY = '2026-12-10';
const ID = '33333333-3333-4333-8333-333333333333';
const kongu: RateParty = { id: '00000000-0000-4000-8000-000000000101', name: 'Kongu Pump Works', party_code: 'K001', state_code: '33', is_sez: false };
const mysore: RateParty = { id: '00000000-0000-4000-8000-000000000102', name: 'Mysore Valves', party_code: 'M002', state_code: '29', is_sez: false };
const sezUnit: RateParty = { ...kongu, id: '00000000-0000-4000-8000-000000000103', name: 'Siruvani SEZ Unit', party_code: 'S003', is_sez: true };
const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000002', product_no: 2, name: 'M12 x 100 Stud, EN8', sku_code: 'P0002', search_text: 'M12 X 100 STUD, EN8 P0002',
  diameter_mm: '12.000', length_mm: '100.00', thread_type: 'ISO metric RH', material_grade: 'EN8', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.088779', unit_weight_is_manual: false, default_rate_per_piece: '18.500000', default_rate_per_kg: null, is_active: true,
};
const lowTax: StudItem = { ...stud, id: '00000000-0000-4000-8000-000000000011', product_no: 11, sku_code: 'P0011', name: 'Wooden box', gst_rate_percent: '12.00' };
const noTax: StudItem = { ...stud, id: '00000000-0000-4000-8000-000000000012', product_no: 12, sku_code: 'P0012', name: 'Sample', gst_rate_percent: '0.00' };

const line = (item: StudItem, quantity: string, rate: string, refNo = 'PO/1203') => ({ ...takeStud(blankEntry('2026-12-06'), item), refNo, quantity, rate });
const withLines = (form: OrderForm, ...entries: ReturnType<typeof line>[]): OrderForm => changeLines(form, entries.reduce((lines, entry) => putLine(lines, entry), form.lines));
const taxes = ({ cgst, sgst, igst }: OrderForm) => ({ cgst, sgst, igst });

/** The order in the picture the owner saw: 500 x 18.50 + 200 x 42.00 + 100 x 78.00 = 25,450.00, for Kongu. */
const ready = withLines(chooseParty(blankOrder(ID, TODAY), kongu), line(stud, '500', '18.50'), line({ ...stud, id: lowTax.id, sku_code: 'P0015' }, '200', '42'), line({ ...stud, id: noTax.id, sku_code: 'P0018' }, '100', '78'));

describe("Durga's words", () => {
  it("asks and answers as Durga's Customer Order does", () => {
    expect(ORDER_SAY).toMatchObject({
      editFirst: 'Edit is not Activated. Click Edit Option before Double Click the Item',
      refNo: 'Enter Refno For this Entry',
      enterNumber: 'Enter Order No',
      checkTax: 'Check Tax Details Before Update this Entry. Click Tax Button',
      updateAsk: 'Are you Sure To Update',
      modified: 'Customer Order Modified successfully',
      notModified: 'Customer Order Not Modified',
      noTax: 'Tax Details not Entered. Click Tax Button',
      saveAsk: 'Are you Sure To Save',
      saved: 'Customer Order Saved successfully',
      notSaved: 'Customer Order Not Saved',
      deleteAsk: 'Are you Sure Delete This Entry',
      deleted: 'Customer Order Deleted successfully',
      notDeleted: 'Customer Order Not Deleted',
      quantity: 'Enter Order Quantity',
    });
  });

  it('names the order after it', () => {
    expect(saidOrder(ORDER_SAY.saved, 'ORD/26-27/0007', TODAY)).toBe('Customer Order Saved successfully. Order No. 0007');
  });
});

describe('an order being typed', () => {
  it('starts with today and nothing else', () => {
    const blank = blankOrder(ID, TODAY);
    expect(blank).toMatchObject({ clientId: ID, party: null, date: TODAY, lines: [], discount: '', cgst: '', sgst: '', igst: '', other: '', taxFrom: 'items' });
    expect(isBlankOrder(blank)).toBe(true);
    expect(isBlankOrder({ ...blank, other: '50' })).toBe(false);
    expect(isBlankOrder(chooseParty(blank, kongu))).toBe(false);
  });

  it("splits its items' GST % by the party's state, whichever comes first", () => {
    expect(taxes(ready)).toEqual({ cgst: '9', sgst: '9', igst: '0' });
    expect(taxes(chooseParty(ready, mysore))).toEqual({ cgst: '0', sgst: '0', igst: '18' });
    expect(taxes(chooseParty(ready, sezUnit))).toEqual({ cgst: '0', sgst: '0', igst: '18' });
    const partyLast = chooseParty(withLines(blankOrder(ID, TODAY), line(stud, '1', '10')), kongu);
    expect(taxes(partyLast)).toEqual({ cgst: '9', sgst: '9', igst: '0' });
  });

  it('leaves the boxes empty while the items do not agree, and fills them when they do again', () => {
    const mixed = withLines(chooseParty(blankOrder(ID, TODAY), kongu), line(stud, '1', '10'), line(lowTax, '1', '10'));
    expect(taxes(mixed)).toEqual({ cgst: '', sgst: '', igst: '' });
    expect(taxes(changeLines(mixed, mixed.lines.slice(0, 1)))).toEqual({ cgst: '9', sgst: '9', igst: '0' });
    expect(taxes(changeLines(mixed, []))).toEqual({ cgst: '', sgst: '', igst: '' });
  });

  it('keeps a tax % a person typed', () => {
    const typed = typeTerm(ready, 'cgst', '6 %');
    expect(typed).toMatchObject({ cgst: '6', taxFrom: 'hand' });
    expect(taxes(chooseParty(typed, mysore))).toEqual({ cgst: '6', sgst: '9', igst: '0' });
    expect(typeTerm(ready, 'discount', '5')).toMatchObject({ discount: '5', taxFrom: 'items' });
    expect(typeTerm(ready, 'other', ' 50 ')).toMatchObject({ other: '50', taxFrom: 'items' });
  });
});

describe('the Tax Details box', () => {
  it('is the picture the owner saw', () => {
    expect(orderTotals(ready)).toEqual({ gross: '25,450.00', discount: '0.00', taxable: '25,450.00', cgst: '2,290.50', sgst: '2,290.50', igst: '0.00', roundOff: '0.00', net: '30,031.00', netPaise: 3_003_100 });
  });

  it('takes the discount first, then the taxes and other charges, to the whole rupee', () => {
    const form = typeTerm(typeTerm(ready, 'discount', '2.5'), 'other', '49.50');
    const figures = orderFigures([{ billing_unit: 'pcs', quantity: '500', rate: '18.50' }, { billing_unit: 'pcs', quantity: '200', rate: '42' }, { billing_unit: 'pcs', quantity: '100', rate: '78' }],
      { discount_percent: '2.5', cgst_percent: '9', sgst_percent: '9', igst_percent: '0', other_charges: '49.50' });
    expect(orderTotals(form)).toMatchObject({ discount: '636.25', taxable: '24,813.75', net: '29,330.00', roundOff: '+0.27', netPaise: figures.net_paise });
  });

  it('shows what it can while a box holds no number', () => {
    expect(orderTotals(typeTerm(ready, 'discount', 'x'))).toEqual({ gross: '25,450.00', discount: '', taxable: '', cgst: '', sgst: '', igst: '', roundOff: '', net: '', netPaise: null });
    expect(orderTotals(blankOrder(ID, TODAY))).toMatchObject({ gross: '0.00', net: '', netPaise: null });
  });
});

describe('the checks before Save', () => {
  it('lets a whole order go', () => {
    expect(orderProblem(ready, TODAY)).toBeNull();
  });

  it.each<[string, (form: OrderForm) => OrderForm, string, string]>([
    ['no party', (form) => ({ ...form, party: null }), 'party', ORDER_SAY.party],
    ['no date', (form) => ({ ...form, date: '' }), 'date', ORDER_SAY.date],
    ['a date after today', (form) => ({ ...form, date: '2026-12-11' }), 'date', ORDER_SAY.futureDate],
    ['a date more than a year ago', (form) => ({ ...form, date: '2025-12-08' }), 'date', ORDER_SAY.oldDate],
    ['no items', (form) => changeLines(form, []), 'code', ORDER_SAY.noItems],
    ['no tax', (form) => ({ ...form, cgst: '', sgst: ' ', igst: '' }), 'cgst', ORDER_SAY.noTax],
    ['a discount of all of it', (form) => ({ ...form, discount: '100' }), 'discount', ORDER_SAY.discount],
    ['a discount that is no number', (form) => ({ ...form, discount: 'x' }), 'discount', ORDER_SAY.discount],
    ['a tax above 100', (form) => ({ ...form, sgst: '100.5' }), 'sgst', ORDER_SAY.tax],
    ['a tax with four decimals', (form) => ({ ...form, igst: '0.1234' }), 'igst', ORDER_SAY.tax],
    ['other charges that are no amount', (form) => ({ ...form, other: '5.505' }), 'other', ORDER_SAY.charge],
  ])('refuses %s', (_, change, box, say) => {
    expect(orderProblem(change(ready), TODAY)).toEqual({ box, say });
  });

  it('takes 0% when a person or the items say so', () => {
    expect(orderProblem(withLines(chooseParty(blankOrder(ID, TODAY), kongu), line(noTax, '1', '10')), TODAY)).toBeNull();
    expect(orderProblem({ ...ready, cgst: '0', sgst: '', igst: '', taxFrom: 'hand' }, TODAY)).toBeNull();
  });

  it('asks a saved order for no new date: its own stays, however old', () => {
    expect(orderProblem({ ...ready, date: '2024-01-01' }, TODAY, true)).toBeNull();
  });
});

describe('what goes to the cloud', () => {
  it('is the order as the route takes it, with the total shown', () => {
    const body = orderNewBody(typeTerm(ready, 'igst', ''));
    expect(body).toMatchObject({ client_order_id: ID, order_date: TODAY, customer_id: kongu.id, discount_percent: '0', cgst_percent: '9', sgst_percent: '9', igst_percent: '0', other_charges: '0', expected_net_paise: 3_003_100 });
    expect(body.lines).toHaveLength(3);
    const parsed = orderInput.parse(body);
    expect(orderFigures(parsed.lines, parsed).net_paise).toBe(body.expected_net_paise);
  });

  it('is only what may change of a saved one', () => {
    const body = orderEditBody(ready);
    expect(orderEdit.safeParse(body).success).toBe(true);
    for (const kept of ['client_order_id', 'order_date', 'customer_id']) expect(body).not.toHaveProperty(kept);
  });
});

describe('Find', () => {
  const found: OrderFound = {
    id: '00000000-0000-4000-8000-000000000201', order_no: 'ORD/26-27/0007', order_date: '2026-12-05', party: kongu, gross_total: '9250.00', discount_percent: '0.00', discount_amount: '0.00',
    cgst_percent: '9.000', sgst_percent: '9.000', igst_percent: '0.000', cgst: '832.50', sgst: '832.50', igst: '0.00', other_charges: '0.00', round_off: '0.00', net_amount: '10915.00',
    lines: [{ id: '00000000-0000-4000-8000-000000000301', stud_item_id: stud.id, item_code: 'P0002', description: 'M12 x 100 Stud, EN8', hsn_sac: '731815', billing_unit: 'pcs', quantity: '500', rate: '18.5', line_total: '9250.00', ref_no: 'PO/1203', ref_date: '2026-12-04' }],
  };

  it('opens a saved order as it was, its taxes its own', () => {
    const form = foundOrder(found);
    expect(form).toMatchObject({ party: kongu, date: '2026-12-05', discount: '', cgst: '9', sgst: '9', igst: '0', other: '', taxFrom: 'hand' });
    expect(form.lines).toEqual([{ key: 1, id: found.lines[0]?.id, item: { id: stud.id, code: 'P0002', hsn: '731815', gst: null, unit: 'pcs' }, source: null, description: 'M12 x 100 Stud, EN8', quantity: '500', rate: '18.50', refNo: 'PO/1203', refDate: '2026-12-04' }]);
    expect(orderTotals(form)).toMatchObject({ gross: '9,250.00', net: '10,915.00' });
    // A new line does not change the taxes a person saved.
    expect(taxes(withLines(form, line(lowTax, '1', '10')))).toEqual({ cgst: '9', sgst: '9', igst: '0' });
    expect(orderEditBody(form)).toMatchObject({ expected_net_paise: 1_091_500, lines: [{ id: found.lines[0]?.id }] });
  });

  it('shows a discount and other charges that were given', () => {
    expect(foundOrder({ ...found, discount_percent: '2.50', other_charges: '49.50' })).toMatchObject({ discount: '2.5', other: '49.50' });
  });

  it("looks for an order's number, or a bare number of this year", () => {
    expect(orderNumberOf('7', TODAY)).toBe('ORD/26-27/0007');
    expect(orderNumberOf('ord/25-26/12', TODAY)).toBe('ORD/25-26/0012');
    expect(orderNumberOf('KONGU', TODAY)).toBeNull();
  });

  it("lists Durga's columns: Ord No, Date, Code, Party Name, Grand Total, Net Amount", () => {
    expect(orderCells({ id: found.id, order_no: 'ORD/26-27/0007', order_date: '2026-12-05', party_code: 'K001', customer: 'Kongu Pump Works', gross_total: '925000.00', net_amount: '1091500.00' }, TODAY))
      .toEqual(['0007', '05-12-2026', 'K001', 'KONGU PUMP WORKS', '9,25,000.00', '10,91,500.00']);
    expect(orderCells({ id: found.id, order_no: 'ORD/25-26/0007', order_date: '2026-01-05', party_code: null, customer: 'X', gross_total: '1', net_amount: '1' }, TODAY).slice(0, 3)).toEqual(['25-26/0007', '05-01-2026', '']);
  });
});
