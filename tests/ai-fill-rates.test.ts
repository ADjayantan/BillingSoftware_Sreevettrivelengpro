// 014: AI fill puts a product on the bill at the buyer's Rate Master rate of the bill's date, as the
// product box does (specs/durga-rate-plan.md, task 3); a rate said in the note still wins. The real
// browser client; only the wire to our server is simulated, answering as the routes do (those are
// proved in tests/api/party-rates.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiFill } from '@/app/(app)/billing/ai-fill';
import * as f from '@/lib/bill-form';
import { setConnection } from '@/lib/connection';
import { NO_PARTY_DETAILS } from '@/lib/party-details';
import type { Customer, StudItem } from '@/lib/schemas/masters';

const stud: StudItem = {
  id: '00000000-0000-4000-8000-000000000002', product_no: 2, name: 'SS 304 Stud M12 X 150', sku_code: 'M12X150-SS', search_text: 'SS 304 STUD M12 X 150 M12X150-SS',
  diameter_mm: '12.000', length_mm: '150.00', thread_type: 'ISO metric RH', material_grade: 'SS 304', hsn_sac: '731815', gst_rate_percent: '18.00',
  unit_weight_kg: '0.133168', unit_weight_is_manual: false, default_rate_per_piece: '42.500000', default_rate_per_kg: '320.000000', is_active: true,
};
const party = (id: string, name: string): Customer => ({
  id, name, gstin: null, phone: null, state_code: '33', is_sez: false, credit_days: 0, address: null, opening_balance: '0.00', is_active: true, ...NO_PARTY_DETAILS,
});
const kongu = party('00000000-0000-4000-8000-0000000000a1', 'Kongu Pump Works');
const annai = party('00000000-0000-4000-8000-0000000000a2', 'Annai Tools');
const ON = '2026-12-06';
/** Each party's rate less its discount on that day, as the products route sends it. */
const RATES: Record<string, string> = { [kongu.id]: '41.44', [annai.id]: '39.97' };

interface Note {
  customer_id?: string;
  customer_query?: string;
  stud_item_id: string | null;
  rate_mention?: string;
  billing_unit?: 'pcs' | 'kg';
  warning?: 'RATE_MISSING' | 'RATE_AMBIGUOUS' | 'RATE_UNIT_MISMATCH';
}
let note: Note;
let asked: string[];

/** What our routes answer. */
function answer(path: string): unknown {
  const url = new URL(path, 'http://localhost');
  const priced = (): StudItem => {
    const rate = url.searchParams.get('on') === ON ? RATES[url.searchParams.get('party') ?? ''] : undefined;
    return rate ? { ...stud, default_rate_per_piece: rate, default_rate_per_kg: null } : stud;
  };
  switch (url.pathname) {
    case '/api/ai/parse-bill':
      return {
        bill_type: 'supply', customer_id: note.customer_id ?? null, customer_query: note.customer_query ?? null,
        items: [{ item_query: 'M12X150', stud_item_id: note.stud_item_id, quantity: '100', billing_unit: note.billing_unit ?? null, rate_mention: note.rate_mention ?? null }],
        party_dc_no: null, delivery: { transport_mention: null, vehicle_no: null, freight_paid_by: null, delivery_charge: null, packing_charge: null },
        warnings: note.warning ? [{ code: note.warning, path: 'items[0].rate_mention' }] : [],
      };
    case `/api/customers/${annai.id}`:
      return annai;
    case '/api/customers':
      return { rows: url.searchParams.get('q') === 'Annai' ? [annai] : [] };
    case `/api/stud-items/${stud.id}`:
      return priced();
    case '/api/stud-items':
      return { rows: [priced()] };
    default:
      throw new Error(`no route ${path}`);
  }
}

beforeEach(() => {
  note = { stud_item_id: stud.id };
  asked = [];
  setConnection('online');
  vi.stubGlobal('fetch', async (path: string) => {
    asked.push(path);
    return Response.json({ data: answer(path) });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** The rate AI fill put on the first line of the bill. */
async function rateFilled(bill: { customer: Customer | null; on: string | null }): Promise<string | undefined> {
  const filled = await aiFill('note', bill);
  if (!filled.ok) throw new Error(filled.message);
  return filled.fill(f.newBill('OFFLINE-test', ON)).lines[0]?.rate;
}

describe("AI fill takes the party's Rate Master rate", () => {
  it("of the bill's party and date, for a product the AI named", async () => {
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('41.44');
    expect(asked).toContain(`/api/stud-items/${stud.id}?party=${kongu.id}&on=${ON}`);
  });

  it('for a product found by its code', async () => {
    note = { stud_item_id: null };
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('41.44');
    expect(asked).toContain(`/api/stud-items?q=M12X150&party=${kongu.id}&on=${ON}`);
  });

  it('of the party the note names, found by id or by name', async () => {
    note = { customer_id: annai.id, stud_item_id: stud.id };
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('39.97');
    note = { customer_query: 'Annai', stud_item_id: stud.id };
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('39.97');
  });

  it("and never another party's: a party the note names but nobody finds, no party, or no date leave the product's own rate", async () => {
    note = { customer_query: 'Nobody', stud_item_id: stud.id };
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('42.5');
    note = { stud_item_id: stud.id };
    expect(await rateFilled({ customer: null, on: ON })).toBe('42.5');
    expect(await rateFilled({ customer: kongu, on: null })).toBe('42.5');
    expect(asked.filter((path) => path.includes('party='))).toEqual([]);
  });

  // 017: Durga's bill has a Ref No on every line; what was said on the phone has one of its own.
  it('and its lines are BY PHONE, of the day', async () => {
    const filled = await aiFill('note', { customer: kongu, on: ON });
    if (!filled.ok) throw new Error(filled.message);
    const { lines } = filled.fill(f.newBill('OFFLINE-test', ON));
    expect(lines.map(({ mode, refNo, refDate, refFrom }) => [mode, refNo, refDate, refFrom])).toEqual([['DIRECT', 'BY PHONE', ON, 'hand'], ['DIRECT', 'BY PHONE', ON, 'above']]);
  });

  it('but a rate said in the note wins', async () => {
    note = { stud_item_id: stud.id, rate_mention: '40 rupees' };
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('40');
  });
});

describe('review the rate and protect the draft before filling', () => {
  const existing = () => {
    const old = f.newBill('OFFLINE-test', ON);
    old.lines = f.withTrailingBlank([
      { ...f.blankLine(8, 'supply'), text: 'Handwritten part', quantity: '3', rate: '11', refNo: 'PO-7', refFrom: 'hand' },
    ], 'supply');
    old.packing = '20';
    old.notes = 'Deliver on Friday';
    return old;
  };

  it.each([
    ['kilo-ku 168 rupees 50 paise', '168.5'], ['168 rupees 5 paise', '168.05'],
    ['Rs 168.50 per kg', '168.5'], ['Rs 1,200.50 per kg', '1200.5'], ['50 paise per kg', '0.5'],
  ])('preserves the full price in %s', async (mention, expected) => {
    note = { stud_item_id: stud.id, billing_unit: 'kg', rate_mention: mention };
    expect(await rateFilled({ customer: null, on: ON })).toBe(expected);
  });

  it.each([
    ['48 to 55 per piece', 'RATE_AMBIGUOUS'], ['Rs 80 per kg', 'RATE_UNIT_MISMATCH'],
    ['48 to 55 per piece', undefined], ['Rs 80 per kg', undefined], ['168 rupees 120 paise', undefined],
    ['Thousand pieces-ku Rs 1,200', undefined], ['Rs 12.34567 each', undefined],
  ] as const)('leaves an unsafe price blank and identifies the line for %s (%s)', async (mention, warning) => {
    note = { stud_item_id: stud.id, rate_mention: mention, billing_unit: 'pcs', ...(warning && { warning }) };
    const result = await aiFill('note', { customer: kongu, on: ON });
    if (!result.ok) throw new Error(result.message);
    expect(result.fill(f.newBill('OFFLINE-test', ON)).lines[0]?.rate).toBe('');
    expect(result.status).toMatch(/line 1.*rate/i);
  });

  it('still uses the agreed price when no rate was mentioned', async () => {
    note = { stud_item_id: stud.id, warning: 'RATE_MISSING' };
    expect(await rateFilled({ customer: kongu, on: ON })).toBe('41.44');
  });

  it('keeps existing lines unless chosen, appends with fresh keys, or replaces only on request', async () => {
    const old = existing();
    const result = await aiFill('note', { customer: null, on: ON });
    if (!result.ok) throw new Error(result.message);
    expect(result.fill(old)).toBe(old);
    expect(result.fill(old, 'cancel')).toBe(old);
    const added = result.fill(old, 'add');
    expect(added.lines[0]).toEqual(old.lines[0]);
    expect(added.lines[1]).toMatchObject({ code: stud.sku_code, rate: '42.5', refNo: 'BY PHONE' });
    expect(added.lines).toHaveLength(3);
    expect(new Set(added.lines.map((line) => line.key)).size).toBe(3);
    expect(f.isBlank(added.lines.at(-1)!)).toBe(true);
    const replaced = result.fill(old, 'replace');
    expect(replaced.lines).toHaveLength(2);
    expect(replaced.lines[0]?.code).toBe(stud.sku_code);
    expect(replaced).toMatchObject({ notes: old.notes, packing: old.packing, tempId: old.tempId });
    expect(old.lines[0]?.text).toBe('Handwritten part');
  });

  it('protects even a partly typed code, and never combines different parties', async () => {
    const old = f.newBill('OFFLINE-test', ON);
    old.lines[0]!.code = 'PARTLY-TYPED';
    old.customer = kongu;
    note = { stud_item_id: stud.id, customer_id: annai.id, customer_query: 'Annai' };
    const result = await aiFill('note', { customer: kongu, on: ON });
    if (!result.ok) throw new Error(result.message);
    expect(result.fill(old)).toBe(old);
    expect(result.fill(old, 'add')).toBe(old);
  });
});
