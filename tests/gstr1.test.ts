// GSTR-1 of a month, from real bills in real SQL: what is taxable after a discount, and which papers count.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { toApiError } from '@/lib/api/http';
import { buildSyncPayload, composeBill } from '@/lib/bill-draft';
import { buildGstr1Report, toGstr1AuditorCsv, toGstr1PortalJson, type Gstr1Report } from '@/lib/gstr1';
import { itemRefusal } from '@/lib/item-form';
import { readMonth } from '@/lib/month-data';
import type { MonthData } from '@/lib/month-workbook';
import { billDraft, type BillDraftInput } from '@/lib/schemas/invoices';
import { ACTORS, GSTIN, createTestDb, queryAs, seedMasterData, syncInvoice, type MasterData, type SyncResult } from './db/harness';
import { pgliteFetch } from './support/postgrest';

let db: PGlite;
let md: MasterData;
let server: SupabaseClient;

beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
  server = createClient('http://localhost', 'sb_secret_test', { global: { fetch: pgliteFetch(db, () => ACTORS.service) }, auth: { persistSession: false, autoRefreshToken: false } });
});
afterAll(async () => {
  await db.close();
});

const line = (over: Partial<BillDraftInput['lines'][number]> = {}): BillDraftInput['lines'][number] => ({
  stud_item_id: null, description: 'Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity: '50', rate: '12', gst_rate: '18', ...over,
});

async function issue(over: Partial<BillDraftInput> = {}): Promise<SyncResult> {
  const customer_id = over.customer_id ?? md.tnCustomerId;
  const { rows } = await db.query<{ state_code: string; is_sez: boolean }>('select state_code, is_sez from public.customers where id = $1', [customer_id]);
  const draft = billDraft.parse({
    client_temp_id: `OFFLINE-${randomUUID()}`, bill_type: 'supply', customer_id, invoice_date: '2026-11-20', due_date: '2027-06-30', lines: [line()], delivery: {}, expected_total_paise: 0, ...over,
  });
  return syncInvoice(db, ACTORS.staff, buildSyncPayload(draft, composeBill(draft, rows[0]!)));
}

const report = async (): Promise<Gstr1Report> => buildGstr1Report(await readMonth(server, '2026-11-01'), GSTIN.supplier);
const rates = (all: Gstr1Report, no: string) => all.b2b.find((bill) => bill.invoiceNo === no)?.rates.map((row) => [row.ratePercent, row.taxablePaise, row.cgstPaise, row.sgstPaise, row.igstPaise]);

describe('what is taxable', () => {
  it('is what the goods cost less their discount', async () => {
    const bill = await issue({ lines: [line(), line({ gst_rate: '12', hsn_sac: '731816' })], discount_percent: '10' });
    const all = await report();
    expect(rates(all, bill.invoice_no)).toEqual([['12', 54_000, 3_240, 3_240, 0], ['18', 54_000, 4_860, 4_860, 0]]);
    expect(all.b2b.find((one) => one.invoiceNo === bill.invoice_no)).toMatchObject({ taxablePaise: 108_000, cgstPaise: 8_100, sgstPaise: 8_100 });
    expect(all.hsn.find((row) => row.hsnSac === '731816')).toMatchObject({ ratePercent: '12', totalQuantity: '50', taxablePaise: 54_000, totalValuePaise: 60_480 });
    const { rows } = await db.query<{ taxable: string; value: string }>(
      `select ((sum(subtotal - discount_amount + packing_charge + delivery_charge)) * 100)::int::text as taxable, (sum(grand_total) * 100)::int::text as value from public.invoices where cancelled_at is null`,
    );
    expect([all.totals.taxablePaise, all.totals.invoiceValuePaise]).toEqual([Number(rows[0]!.taxable), Number(rows[0]!.value)]);
  });

  it('packing on a bill of one rate is under that rate, and Table 12 HSN totals reconcile to B2B/B2C totals', async () => {
    const twelve = await issue({ lines: [line({ gst_rate: '12' })], packing: '100' });
    const eighteen = await issue({ packing: '100', freight: '200' });
    const all = await report();
    expect(rates(all, twelve.invoice_no)).toEqual([['12', 70_000, 4_200, 4_200, 0]]);
    expect(rates(all, eighteen.invoice_no)).toEqual([['18', 90_000, 8_100, 8_100, 0]]);
    expect(all.hsn.reduce((sum, r) => sum + r.taxablePaise, 0)).toBe(all.totals.taxablePaise);
    expect(all.hsn.reduce((sum, r) => sum + r.cgstPaise, 0)).toBe(all.totals.cgstPaise);
    expect(all.hsn.reduce((sum, r) => sum + r.sgstPaise, 0)).toBe(all.totals.sgstPaise);
    expect(all.hsn.reduce((sum, r) => sum + r.igstPaise, 0)).toBe(all.totals.igstPaise);
  });
});

describe('the papers of the month (Table 13)', () => {
  const CHALLANS = 'Delivery Challan for job work / supply';
  const challan = async (): Promise<string> => {
    const [saved] = await queryAs<{ delivery_id: string }>(db, ACTORS.staff, 'select delivery_id from public.save_challan($1::jsonb)', [JSON.stringify({
      client_challan_id: randomUUID(), dc_date: '2026-11-19', customer_id: md.tnCustomerId,
      lines: [{ stud_item_id: md.studItemId, description: 'M12 x 150 Stud', hsn_sac: '731815', billing_unit: 'pcs', quantity: '50', unit_rate: '12.00', line_total: '600.00', ref_no: 'PO-7', ref_date: '2026-11-18' }],
    })]);
    return saved!.delivery_id;
  };

  it('a bill without a challan of its own adds none', async () => {
    await issue();
    const all = await report();
    expect(all.docs.map((doc) => doc.nature)).toEqual(['Invoices for outward supply']);
    expect(all.docs[0]).toMatchObject({ cancelledCount: 0, netCount: all.totals.activeInvoices });
  });

  it('challans made alone and those of job-work bills, with the cancelled ones said', async () => {
    const [lot] = await queryAs<{ id: string }>(db, ACTORS.staff, `insert into public.job_work_ledger (customer_id, party_dc_no, party_dc_date, material_grade, description, inward_weight_kg) values ($1, 'M/1', '2026-11-01', 'EN8', 'Rods', 100) returning id`, [md.tnCustomerId]);
    await challan();
    await queryAs(db, ACTORS.staff, 'select public.cancel_challan($1, $2)', [await challan(), 'wrong buyer']);
    const back = (kg: string) => issue({ bill_type: 'job_work', lines: [line({ hsn_sac: '998873' })], returns: [{ lot_id: lot!.id, returned_weight_kg: kg, scrap_weight_kg: '0', goods_description: 'Threaded rods' }] });
    await back('10');
    const wrong = await back('20');
    await queryAs(db, ACTORS.staff, `update public.invoices set cancelled_at = now(), cancellation_reason = 'wrong lot' where id = $1`, [wrong.invoice_id]);
    expect((await report()).docs.find((doc) => doc.nature === CHALLANS)).toEqual({
      nature: CHALLANS, fromNo: 'DC/26-27/0001', toNo: 'DC/26-27/0004', totalCount: 4, cancelledCount: 2, netCount: 2,
    });
  });
});

describe('SEZ classification, CSV formula protection, and stock range constraint mapping', () => {
  it('marks 0-IGST SEZ LUT supplies as SEWOP and neutralizes spreadsheet formula prefixes in Auditor CSV', () => {
    const sample: MonthData = {
      month: '2026-12-01',
      company: 'Sre Vettrivel Engineering Products',
      invoices: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          invoice_no: 'INV/26-27/0001',
          invoice_seq: 1,
          bill_type: 'supply',
          invoice_date: '2026-12-10',
          due_date: '2027-01-09',
          place_of_supply: '33',
          is_sez: false,
          customer_snapshot: { name: '=CMD|calc!A0 Industries', gstin: '33AAAFK0000A1ZP', address: 'Coimbatore', phone: null },
          subtotal: '1000.00',
          discount_amount: '0.00',
          packing_charge: '0.00',
          delivery_charge: '0.00',
          cgst: '90.00',
          sgst: '90.00',
          igst: '0.00',
          round_off: '0.00',
          grand_total: '1180.00',
          amount_paid: '0.00',
          payment_status: 'unpaid',
          po_no: null,
          po_date: null,
          notes: null,
          cancelled_at: null,
          cancellation_reason: null,
        },
        {
          id: '00000000-0000-4000-8000-000000000002',
          invoice_no: 'INV/26-27/0002',
          invoice_seq: 2,
          bill_type: 'supply',
          invoice_date: '2026-12-11',
          due_date: '2027-01-10',
          place_of_supply: '33',
          is_sez: true,
          customer_snapshot: { name: 'SEZ LUT Export Unit', gstin: '33AAACZ0000D1ZA', address: 'Keeranatham SEZ', phone: null },
          subtotal: '5000.00',
          discount_amount: '0.00',
          packing_charge: '0.00',
          delivery_charge: '0.00',
          cgst: '0.00',
          sgst: '0.00',
          igst: '0.00',
          round_off: '0.00',
          grand_total: '5000.00',
          amount_paid: '5000.00',
          payment_status: 'paid',
          po_no: null,
          po_date: null,
          notes: null,
          cancelled_at: null,
          cancellation_reason: null,
        },
      ],
      items: [
        {
          id: '00000000-0000-4000-8000-000000000011',
          invoice_id: '00000000-0000-4000-8000-000000000001',
          line_no: 1,
          stud_item_id: null,
          description: '@HT Stud Bolt M16x120',
          hsn_sac: '731815',
          material_grade: 'EN8',
          size_text: 'M16x120',
          billing_unit: 'pcs',
          qty_pieces: 50,
          total_weight_kg: '9.469800',
          unit_rate: '20.00',
          tax_rate_percent: '18.00',
          line_total: '1000.00',
          discount_amount: '0.00',
          cgst_amount: '90.00',
          sgst_amount: '90.00',
          igst_amount: '0.00',
          dc_no: null,
        },
        {
          id: '00000000-0000-4000-8000-000000000012',
          invoice_id: '00000000-0000-4000-8000-000000000002',
          line_no: 1,
          stud_item_id: null,
          description: 'SS 304 Stud M12x75',
          hsn_sac: '731815',
          material_grade: 'SS 304',
          size_text: 'M12x75',
          billing_unit: 'pcs',
          qty_pieces: 250,
          total_weight_kg: '16.650000',
          unit_rate: '20.00',
          tax_rate_percent: '0.00',
          line_total: '5000.00',
          discount_amount: '0.00',
          cgst_amount: '0.00',
          sgst_amount: '0.00',
          igst_amount: '0.00',
          dc_no: null,
        },
      ],
      elsewhere: [],
      deliveries: [],
      sentNow: [],
      returns: [],
      receipts: [],
      parties: [],
    };
    const built = buildGstr1Report(sample, '33AMCPD1051C1Z3');
    const json = toGstr1PortalJson(built) as { b2b: Array<{ ctin: string; inv: Array<{ inv_typ: string }> }> };
    const sezEntry = json.b2b.find((b) => b.ctin === '33AAACZ0000D1ZA');
    expect(sezEntry?.inv[0]?.inv_typ).toBe('SEWOP');

    const csv = toGstr1AuditorCsv(built);
    expect(csv).toContain("'=CMD|calc!A0 Industries");
    expect(csv).toContain("'@HT Stud Bolt M16x120");
    expect(csv).toContain('SEZ Supplies without payment');
  });

  it('translates stud_items_stock_range into an actionable Max Stock refusal', () => {
    const err = toApiError({
      code: '23514',
      message: 'new row for relation "stud_items" violates check constraint "stud_items_stock_range"',
    });
    expect(err.status).toBe(422);
    expect(err.message).toBe('Max Stock must be at least Min Stock');
    expect(itemRefusal({ code: err.code, message: err.message })).toEqual({
      box: 'maxStock',
      say: 'Max Stock must be at least Min Stock',
    });
  });
});
