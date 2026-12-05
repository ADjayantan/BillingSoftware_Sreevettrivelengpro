// Durga's Delivery Challan on the Classic look (specs/durga-dc-plan.md, task 1): what the screen
// finds, shows and sends. Practice names and numbers only.
import { describe, expect, it } from 'vitest';
import {
  DC_SAY, challanEditing, challanFoot, challanFound, challanLines, challanLookup, dcNumberOf, deleteWithBill, deliverTo,
  dispatchChanges, dispatchFromDelivery, dispatchProblem, freightWords, type DispatchForm,
} from '@/lib/challan-screen';
import { STEP } from '@/lib/goods-steps';
import type { ChallanDocument, ChallanRow } from '@/lib/schemas/invoices';

const TODAY = '2026-12-05';
const STUD_A = '11111111-1111-4111-8111-111111111111';
const STUD_B = '22222222-2222-4222-8222-222222222222';
const NOBODY = '00000000-0000-4000-8000-000000000000';

type Delivery = ChallanDocument['delivery'];
type Item = ChallanDocument['items'][number];
type Lot = ChallanDocument['returns'][number];

const delivery = (over: Partial<Delivery> = {}): Delivery => ({
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', dc_no: 'DC/26-27/0014', dc_date: TODAY, transport_mode: 'own_vehicle',
  vehicle_no: 'TN99ZZ0000', driver_name: 'R. Kumar', driver_phone: '9800000004', lr_number: null,
  freight_paid_by: 'seller', freight_amount: '0.00', delivery_address: null, status: 'packed', dispatched_at: null, delivered_at: null, ...over,
});

const item = (line_no: number, over: Partial<Item>): Item => ({
  line_no, stud_item_id: null, description: 'Studs', hsn_sac: '7318', qty_pieces: null, total_weight_kg: null, billing_unit: 'pcs', unit_rate: '1.000000',
  tax_rate_percent: '18.00', line_total: '0.00', cgst_amount: '0.00', sgst_amount: '0.00', igst_amount: '0.00', ...over,
});

const lot = (line_no: number, over: Partial<Lot>): Lot => ({
  line_no, party_dc_no: `PDC-${line_no}`, party_dc_date: '2026-12-01', material_grade: 'EN8', goods_description: 'Threaded rods', goods_hsn: '7318',
  pieces: null, returned_weight_kg: '100.000', scrap_weight_kg: '1.000', inward_weight_kg: '101.000', balance_after_kg: '0.000', declared_value: null, ...over,
});

const GOODS: Item[] = [
  item(1, { stud_item_id: STUD_A, description: 'M12 x 100 Stud, EN8', qty_pieces: 500, total_weight_kg: '44.390000', unit_rate: '18.500000', line_total: '9250.00' }),
  item(2, { stud_item_id: STUD_B, description: 'M16 x 150 Stud, EN8', qty_pieces: 200, total_weight_kg: '47.348000', unit_rate: '42.000000', line_total: '8400.00' }),
  item(3, { description: 'Packing charges', hsn_sac: '998541', qty_pieces: 1, unit_rate: '150.000000', line_total: '150.00' }),
];

function challan(over: { items?: Item[]; returns?: Lot[]; delivery?: Partial<Delivery>; bill_type?: 'supply' | 'job_work'; cancelled?: boolean; phone?: string | null } = {}): ChallanDocument {
  return {
    invoice: {
      id: NOBODY, invoice_no: 'INV/26-27/0014', client_temp_id: `OFFLINE-${NOBODY}`, bill_type: over.bill_type ?? 'supply', customer_id: NOBODY,
      invoice_date: TODAY, due_date: TODAY, place_of_supply: '33', is_sez: false,
      customer_snapshot: { name: 'Kongu Pump Works', gstin: null, address: 'SF No. 112, Avinashi Road,\nPeelamedu, Coimbatore - 641004', state_code: '33', phone: over.phone === undefined ? '9800000001' : over.phone, is_sez: false },
      supplier_snapshot: {} as ChallanDocument['invoice']['supplier_snapshot'],
      subtotal: '17800.00', packing_charge: '0.00', delivery_charge: '0.00', delivery_taxable: true, cgst: '1602.00', sgst: '1602.00', igst: '0.00',
      charges_cgst: '0.00', charges_sgst: '0.00', charges_igst: '0.00', round_off: '0.00', grand_total: '21004.00', amount_paid: '0.00', payment_status: 'unpaid',
      po_no: null, po_date: null, notes: null, cancelled_at: over.cancelled ? '2026-12-05T10:00:00Z' : null, cancellation_reason: over.cancelled ? 'Wrong party' : null,
    },
    items: over.items ?? GOODS,
    delivery: delivery(over.delivery),
    returns: over.returns ?? [],
    payments: [],
    party_code: 'K001',
    product_nos: { [STUD_A]: 12, [STUD_B]: 15 },
  };
}

const row = (dc_no: string, over: Partial<ChallanRow> = {}): ChallanRow => ({
  id: NOBODY, dc_no, dc_date: TODAY, status: 'pending', invoice_id: NOBODY, invoice_no: 'INV/26-27/0014', customer: 'Kongu Pump Works', cancelled: false, ...over,
});

describe('a DC number typed to find', () => {
  it('is this financial year’s when bare, with its year when typed whole', () => {
    expect(['14', '0014', ' 14 ', 'dc/26-27/14', 'DC/26-27/0014'].map((typed) => dcNumberOf(typed, TODAY))).toEqual(Array(5).fill('DC/26-27/0014'));
    expect(dcNumberOf('DC/25-26/3', TODAY)).toBe('DC/25-26/0003');
    expect(dcNumberOf('12345', TODAY)).toBe('DC/26-27/12345');
  });

  it('takes the year from the date: on 2 April a bare number is in the new series', () => {
    expect(dcNumberOf('14', '2027-03-31')).toBe('DC/26-27/0014');
    expect(dcNumberOf('14', '2027-04-02')).toBe('DC/27-28/0014');
  });

  it('is not a number for words, a bill number, a nought, or more than the 16 letters a DC number has', () => {
    for (const typed of ['', 'K001', 'kongu', 'INV/26-27/0014', '14a', '0', 'DC/26-27/0', '12345678']) expect(dcNumberOf(typed, TODAY), typed).toBeNull();
  });
});

describe('Find', () => {
  it('opens exactly the challan whose number was typed, never one that only contains it', () => {
    const found = row('DC/26-27/0014');
    expect(challanLookup('14', [row('DC/26-27/0140'), found], TODAY)).toEqual({ open: found });
    expect(challanLookup('15', [row('DC/26-27/0150')], TODAY)).toEqual({ list: '15', say: DC_SAY.notFound });
  });

  it('opens the only challan of a party, lists several, and says when there is none', () => {
    const only = row('DC/26-27/0009');
    expect(challanLookup('kongu', [only], TODAY)).toEqual({ open: only });
    expect(challanLookup('K001', [only, row('DC/26-27/0014')], TODAY)).toEqual({ list: 'K001', say: null });
    expect(challanLookup(' nobody ', [], TODAY)).toEqual({ list: 'nobody', say: DC_SAY.noChallans });
  });
});

describe('the goods of a challan', () => {
  it('are the bill’s goods with the product ID, as billed, without the charges', () => {
    expect(challanLines(challan())).toEqual([
      { code: 'P0012', description: 'M12 x 100 Stud, EN8', qty: '500', unit: 'PCS', kg: '44.390', rate: '18.50', value: '9,250.00', hsn: '7318' },
      { code: 'P0015', description: 'M16 x 150 Stud, EN8', qty: '200', unit: 'PCS', kg: '47.348', rate: '42.00', value: '8,400.00', hsn: '7318' },
    ]);
    expect(challanFoot(challan())).toBe('2 items · 91.738 kg · Value 17,650.00 · From bill INV/26-27/0014');
  });

  it('show a typed line without a code, kilograms billed by weight, and big counts grouped', () => {
    const lines = challanLines(challan({
      items: [
        item(1, { description: 'Washers, hand typed', qty_pieces: 1500, unit_rate: '0.425000', line_total: '637.50' }),
        item(2, { stud_item_id: STUD_A, description: 'EN8 rods', billing_unit: 'kg', total_weight_kg: '187.250000', unit_rate: '96.000000', line_total: '17976.00' }),
        item(3, { stud_item_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', description: 'A product without an ID', qty_pieces: 2, unit_rate: '10.000000', line_total: '20.00' }),
      ],
    }));
    expect(lines.map(({ code, qty, unit, kg, rate }) => [code, qty, unit, kg, rate])).toEqual([
      ['', '1,500', 'PCS', '', '0.425'],
      ['P0012', '187.25', 'KG', '187.250', '96.00'],
      ['', '2', 'PCS', '', '10.00'],
    ]);
    expect(challanFoot(challan({ items: [item(1, { qty_pieces: 1, line_total: '1500.00' })] }))).toBe('1 item · Value 1,500.00 · From bill INV/26-27/0014');
  });

  it('add up the kilograms that are known, and say how many lines have none', () => {
    // A bush has no size, so no weight; a weight of nought is none, as on paper (kilograms()).
    const bush = item(4, { description: 'Plastic Bush 25 mm', hsn_sac: '3926', qty_pieces: 200, unit_rate: '6.250000', line_total: '1250.00' });
    const spacer = item(5, { description: 'Spacer', qty_pieces: 10, total_weight_kg: '0.000000', unit_rate: '5.000000', line_total: '50.00' });
    expect(challanFoot(challan({ items: [...GOODS, bush] }))).toBe('3 items · 91.738 kg (1 has no weight) · Value 18,900.00 · From bill INV/26-27/0014');
    expect(challanFoot(challan({ items: [...GOODS, bush, spacer] }))).toBe('4 items · 91.738 kg (2 have no weight) · Value 18,950.00 · From bill INV/26-27/0014');
  });

  it('are the returned lots on a job-work bill, valued only when every lot is', () => {
    const returns = [lot(1, { pieces: 1200, returned_weight_kg: '150.500', declared_value: '30000.00' }), lot(2, { returned_weight_kg: '100.000' })];
    const job = challan({ bill_type: 'job_work', items: [item(1, { description: 'Threading charges', hsn_sac: '998898', qty_pieces: 1200, line_total: '1200.00' })], returns });
    expect(challanLines(job)).toEqual([
      { code: '', description: 'Threaded rods · EN8', qty: '1,200', unit: 'PCS', kg: '150.500', rate: '', value: '30,000.00', hsn: '7318' },
      { code: '', description: 'Threaded rods · EN8', qty: '100.000', unit: 'KG', kg: '100.000', rate: '', value: '', hsn: '7318' },
    ]);
    expect(challanFoot(job)).toBe('2 items · 250.500 kg · From bill INV/26-27/0014');
    const valued = challan({ bill_type: 'job_work', returns: [lot(1, { returned_weight_kg: '150.500', declared_value: '30000.00' })] });
    expect(challanFoot(valued)).toBe('1 item · 150.500 kg · Value 30,000.00 · From bill INV/26-27/0014');
    // A job-work bill with no lots returned lists its own lines, as the paper does.
    expect(challanLines(challan({ bill_type: 'job_work' })).map((line) => line.code)).toEqual(['P0012', 'P0015']);
  });
});

describe('the head of a challan', () => {
  it('delivers to the challan’s own place, else the party’s address, on one line with the phone', () => {
    expect(deliverTo(challan())).toBe('SF No. 112, Avinashi Road, Peelamedu, Coimbatore - 641004 · Phone 98000 00001');
    expect(deliverTo(challan({ delivery: { delivery_address: 'Gate 2,\nSIDCO Phase II' }, phone: null }))).toBe('Gate 2, SIDCO Phase II');
  });

  it('says who pays the freight, and how much when the customer does', () => {
    expect(freightWords(delivery())).toBe('We pay, on bill');
    expect(freightWords(delivery({ freight_paid_by: 'buyer_to_pay', freight_amount: '1200.00' }))).toBe('Customer pays ₹1,200.00');
    expect(freightWords(delivery({ freight_paid_by: 'buyer_to_pay' }))).toBe('Customer pays');
  });

  it('shows where the goods are as a sign and words', () => {
    expect(Object.entries(STEP).map(([step, { sign, text }]) => `${step}: ${sign} ${text}`)).toEqual(['pending: ○ Not packed', 'packed: ▣ Packed', 'dispatched: ➜ On the way', 'delivered: ✓ Delivered']);
  });
});

describe('Edit and Update', () => {
  const as = (change: Partial<DispatchForm>): DispatchForm => ({ ...dispatchFromDelivery(delivery()), ...change });

  it('starts from the challan as it is stored', () => {
    expect(dispatchFromDelivery(delivery())).toEqual({ mode: 'own_vehicle', vehicle: 'TN99ZZ0000', driver: 'R. Kumar', phone: '9800000004', lr: '', status: 'packed' });
  });

  it('sends only what changed, written as the server keeps it', () => {
    const stored = delivery();
    expect(dispatchChanges(stored, as({}))).toEqual({});
    expect(dispatchChanges(stored, as({ vehicle: 'tn 99 zz-0000', driver: ' R. Kumar ', phone: '98000 00004' }))).toEqual({});
    expect(dispatchChanges(stored, as({ vehicle: 'tn 38 ab-1234', phone: '98000-11111', lr: ' LR-9 ', status: 'dispatched', mode: 'transporter' }))).toEqual({
      vehicle_no: 'TN38AB1234', driver_phone: '9800011111', lr_number: 'LR-9', status: 'dispatched', transport_mode: 'transporter',
    });
  });

  it('clears a box that was emptied', () => {
    expect(dispatchChanges(delivery(), as({ vehicle: ' ', driver: '', phone: '' }))).toEqual({ vehicle_no: null, driver_name: null, driver_phone: null });
  });

  it('refuses what the server would, in its words, on the box to fix', () => {
    expect(dispatchProblem(as({}))).toBeNull();
    expect(dispatchProblem(as({ vehicle: '', phone: '' }))).toBeNull();
    expect(dispatchProblem(as({ phone: '+91 98000 00004' }))).toBeNull();
    for (const vehicle of ['TN3', 'TN#38AB', 'TN38AB12345678901']) expect(dispatchProblem(as({ vehicle })), vehicle).toEqual({ box: 'vehicle', say: DC_SAY.badVehicle });
    for (const phone of ['12345', '98000 0000x']) expect(dispatchProblem(as({ phone })), phone).toEqual({ box: 'phone', say: DC_SAY.badPhone });
  });
});

describe('the words', () => {
  it('are Durga’s for the challan, without "& Stock"', () => {
    expect(DC_SAY).toMatchObject({
      enterNumber: 'Enter DC No', modified: 'Delivery Challan Modified successfully', notModified: 'Delivery Challan Not Modified', notDeleted: 'Delivery Challan Not Deleted',
    });
    expect(Object.values(DC_SAY).filter((words) => words.includes('Stock'))).toEqual([]);
  });

  it('say what was found, and that a cancelled bill’s challan stays as it is', () => {
    expect(challanFound(challan())).toBe('Found DC/26-27/0014. Press Edit to change it');
    expect(challanFound(challan({ cancelled: true }))).toBe('Found DC/26-27/0014. Its bill INV/26-27/0014 is cancelled, so the challan stays as it is');
    expect(challanEditing('DC/26-27/0014')).toBe('Editing DC/26-27/0014: change the Dispatch Details or Where it is, then Update');
    expect(deleteWithBill('INV/26-27/0014')).toBe('A challan is cancelled with its bill. Open bill INV/26-27/0014 to cancel it?');
  });
});
