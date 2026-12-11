import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createClient } from '@supabase/supabase-js';
import { printBatch, printChoices, printRange, readPrintForm } from '@/lib/print-batch';
import { BATCH_SAY, MAX_PRINT_BATCH } from '@/lib/print-batch-form';
import { billSheets } from '@/lib/bill-sheets';
import { sheetsToPdf } from '@/lib/sheet-pdf';
import { ACTORS, createTestDb, goodsLine, intraStatePayload, queryAs, seedMasterData, syncInvoice, type Actor, type MasterData, type SyncResult } from './db/harness';
import { pgliteFetch } from './support/postgrest';

let db: PGlite;
let md: MasterData;
let first: SyncResult;
let second: SyncResult;
let last: SyncResult;
let labour: SyncResult;
let dcFirst: string;
let dcLast: string;
// A one-row API ceiling proves that neither endpoint nor the middle of a range can be cut off.
const client = (actor: Actor = ACTORS.staff) => createClient('http://localhost', 'sb_publishable_test', { global: { fetch: pgliteFetch(db, () => actor, 1) }, auth: { persistSession: false, autoRefreshToken: false } });
beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
  first = await syncInvoice(db, ACTORS.staff, intraStatePayload(md));
  labour = await syncInvoice(db, ACTORS.staff, intraStatePayload(md, { bill_type: 'job_work', items: [goodsLine(md, { stud_item_id: null, hsn_sac: '998873', description: 'Threading' })] }));
  second = await syncInvoice(db, ACTORS.staff, intraStatePayload(md));
  last = await syncInvoice(db, ACTORS.staff, intraStatePayload(md));
  await queryAs(db, ACTORS.owner, "update public.invoices set cancelled_at=now(), cancellation_reason='Wrong entry' where id=$1", [second.invoice_id]);
  const send = async () => (await queryAs<{ delivery_id: string }>(db, ACTORS.staff, 'select * from public.save_challan($1::jsonb)', [JSON.stringify({
    client_challan_id: randomUUID(), dc_date: '2026-11-20', customer_id: md.tnCustomerId,
    lines: [{ stud_item_id: md.studItemId, description: 'Sample stud', hsn_sac: '7318', billing_unit: 'pcs', quantity: '1000', unit_rate: '1.50', line_total: '1500.00', ref_no: 'PO-1', ref_date: '2026-11-18' }],
  })]))[0]!.delivery_id;
  dcFirst = await send();
  dcLast = await send();
});
afterAll(async () => { await db.close(); });

describe('a print batch on real SQL and RLS', () => {
  it('validates the return boxes on the server and discards bad or repeated query values', () => {
    expect(readPrintForm({ type: 'job_work', from: first.invoice_id, to: last.invoice_id, paper: 'a5', copies: 'extra' })).toEqual({ type: 'job_work', from: first.invoice_id, to: last.invoice_id, paper: 'a5', copies: 'extra' });
    expect(readPrintForm({ type: ['supply', 'job_work'], from: 'not-an-id', to: [last.invoice_id], copies: 'anything', paper: 'large' })).toEqual({ type: 'supply', from: '', to: '', paper: 'a4', copies: 'original' });
  });
  it('keeps sequence order, includes marked cancellations and leaves out the other bill type', async () => {
    const result = await printBatch(client(), 'invoice', first.invoice_id, last.invoice_id, 'all');
    expect(result.entries.map((row) => row.id)).toEqual([first.invoice_id, second.invoice_id, last.invoice_id]);
    expect(result.documents.map((doc) => doc.number)).toEqual([first.invoice_no, first.invoice_no, first.invoice_no, second.invoice_no, second.invoice_no, second.invoice_no, last.invoice_no, last.invoice_no, last.invoice_no]);
    expect(result.documents.filter((doc) => doc.number === second.invoice_no).every((doc) => doc.stamp === 'CANCELLED')).toBe(true);
    const sheets = billSheets(result.documents);
    expect(new Set(sheets.map((sheet) => sheet.key)).size).toBe(sheets.length);
    expect(sheets).toHaveLength(9);
    const pdf = Buffer.from(sheetsToPdf(sheets, 'Batch')).toString('latin1');
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(9);
  });
  it.each([['duplicate', 'Duplicate for Transporter'], ['triplicate', 'Triplicate for Supplier'], ['extra', 'Extra Copy']] as const)('draws just the requested %s copy', async (copy, label) => {
    const result = await printBatch(client(), 'invoice', first.invoice_id, first.invoice_id, copy);
    expect(result.documents).toHaveLength(1);
    expect(result.documents[0]?.copyLabel).toBe(label);
  });
  it('prints LABOUR on its own and DCs under their own numbers', async () => {
    expect((await printBatch(client(), 'invoice', labour.invoice_id, labour.invoice_id, 'duplicate')).documents[0]).toMatchObject({ subtitle: 'JOB WORK', copyLabel: 'Duplicate for Supplier' });
    const dc = await printBatch(client(), 'challan', dcFirst, dcLast, 'original');
    expect(dc.documents.map((doc) => doc.kind)).toEqual(['challan', 'challan']);
    expect(dc.documents.map((doc) => doc.number)).toEqual(['DC/26-27/0001', 'DC/26-27/0002']);
  });
  it('cannot mix types or reverse the range by changing the URL', async () => {
    await expect(printRange(client(), 'invoice', first.invoice_id, labour.invoice_id)).rejects.toMatchObject({ message: BATCH_SAY.invoice });
    await expect(printRange(client(), 'invoice', last.invoice_id, first.invoice_id)).rejects.toMatchObject({ message: BATCH_SAY.order });
    await expect(printRange(client(), 'invoice', randomUUID(), last.invoice_id)).rejects.toMatchObject({ message: BATCH_SAY.start });
  });
  it('leaves all papers hidden from someone outside the staff list', async () => {
    expect(await printChoices(client(ACTORS.stranger), 'invoice', '2026-11-23')).toEqual([]);
    await expect(printBatch(client(ACTORS.stranger), 'invoice', first.invoice_id, last.invoice_id, 'all')).rejects.toMatchObject({ message: BATCH_SAY.start });
    expect((await printChoices(client(), 'invoice', '2026-11-23')).map((row) => row.id).sort()).toEqual([first.invoice_id, second.invoice_id, last.invoice_id, labour.invoice_id].sort());
  });
  it('refuses an oversized job before reading the papers, even with a low API row ceiling', async () => {
    const made: SyncResult[] = [];
    for (let i = 0; i <= MAX_PRINT_BATCH; i++) made.push(await syncInvoice(db, ACTORS.staff, intraStatePayload(md)));
    await expect(printRange(client(), 'invoice', made[0]!.invoice_id, made.at(-1)!.invoice_id)).rejects.toMatchObject({ message: BATCH_SAY.many });
    expect(await printRange(client(), 'invoice', made[0]!.invoice_id, made[MAX_PRINT_BATCH - 1]!.invoice_id)).toHaveLength(MAX_PRINT_BATCH);
  });
});
