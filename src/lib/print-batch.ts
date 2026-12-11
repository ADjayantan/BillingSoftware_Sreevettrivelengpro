import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ApiError, must, parseRow } from '@/lib/api/http';
import { getChallan, getInvoice } from '@/lib/data';
import { financialYear } from '@/lib/india';
import { readTable } from '@/lib/read-all';
import { BATCH_SAY, COPY_TYPES, MAX_PRINT_BATCH, printRangeProblem, type BatchForm, type BatchKind, type CopyType, type PrintChoice } from '@/lib/print-batch-form';
import { buildChallan, buildDocuments, type PrintDocument } from '@/lib/print-documents';

const common = { id: z.uuid(), fiscal_year: z.string().regex(/^\d{2}-\d{2}$/) };
const bill = z.object({ ...common, invoice_no: z.string().min(1), invoice_date: z.iso.date(), invoice_seq: z.number().int().positive(), bill_type: z.enum(['supply', 'job_work']) });
const challan = z.object({ ...common, dc_no: z.string().min(1), dc_date: z.iso.date(), dc_seq: z.number().int().positive() });
const columns = {
  invoice: 'id,invoice_no,invoice_date,invoice_seq,fiscal_year,bill_type',
  challan: 'id,dc_no,dc_date,dc_seq,fiscal_year',
} as const;
const table = (kind: BatchKind) => kind === 'invoice' ? 'invoices' : 'deliveries';
const sequence = (kind: BatchKind) => kind === 'invoice' ? 'invoice_seq' : 'dc_seq';
const invoiceChoice = (row: z.infer<typeof bill>): PrintChoice => ({ id: row.id, number: row.invoice_no, date: row.invoice_date, year: row.fiscal_year, seq: row.invoice_seq, type: row.bill_type });
const challanChoice = (row: z.infer<typeof challan>): PrintChoice => ({ id: row.id, number: row.dc_no, date: row.dc_date, year: row.fiscal_year, seq: row.dc_seq, type: null });
function choices(kind: BatchKind, rows: unknown): PrintChoice[] {
  return kind === 'invoice' ? parseRow(z.array(bill), rows).map(invoiceChoice) : parseRow(z.array(challan), rows).map(challanChoice);
}
const refuse = (text: string): never => { throw new ApiError(400, 'INVALID', text); };

const formQuery = z.object({
  type: z.enum(['supply', 'job_work']).catch('supply'),
  from: z.uuid().catch(''),
  to: z.uuid().catch(''),
  copies: z.enum(COPY_TYPES).catch('original'),
  paper: z.enum(['a4', 'a5']).catch('a4'),
});
export const readPrintForm = (query: unknown): BatchForm => formQuery.parse(query);

/** Every number of the current year, including cancelled papers (which print CANCELLED). RLS applies. */
export async function printChoices(db: SupabaseClient, kind: BatchKind, today: string): Promise<PrintChoice[]> {
  const year = financialYear(today).slice(2);
  if (kind === 'invoice') return (await readTable(db, 'invoices', columns.invoice, bill, (q) => q.eq('fiscal_year', year))).map(invoiceChoice);
  return (await readTable(db, 'deliveries', columns.challan, challan, (q) => q.eq('fiscal_year', year).not('dc_no', 'is', null))).map(challanChoice);
}

/** Count before reading any drawings; even a direct URL cannot request an unbounded print job. */
export async function printRange(db: SupabaseClient, kind: BatchKind, fromId: string, toId: string): Promise<PrintChoice[]> {
  if (!z.uuid().safeParse(fromId).success || !z.uuid().safeParse(toId).success) refuse(BATCH_SAY.start);
  const ids = [...new Set([fromId, toId])];
  const ends = kind === 'invoice'
    ? (await readTable(db, 'invoices', columns.invoice, bill, (q) => q.in('id', ids))).map(invoiceChoice)
    : (await readTable(db, 'deliveries', columns.challan, challan, (q) => q.in('id', ids).not('dc_no', 'is', null))).map(challanChoice);
  const from = ends.find((row) => row.id === fromId);
  const to = ends.find((row) => row.id === toId);
  const problem = printRangeProblem(kind, from, to);
  if (problem) refuse(problem);
  if (!from || !to) return refuse(BATCH_SAY.start);
  const rows: PrintChoice[] = [];
  let after: number | null = null;
  for (;;) {
    let query = db.from(table(kind)).select(columns[kind]).eq('fiscal_year', from.year)
      .gte(sequence(kind), from.seq).lte(sequence(kind), to.seq).order(sequence(kind)).limit(MAX_PRINT_BATCH + 1 - rows.length);
    if (kind === 'invoice') query = query.eq('bill_type', from.type);
    else query = query.not('dc_no', 'is', null);
    if (after !== null) query = query.gt(sequence(kind), after);
    const next = choices(kind, must(await query));
    if (next.length === 0) break;
    rows.push(...next);
    if (rows.length > MAX_PRINT_BATCH) refuse(BATCH_SAY.many);
    after = rows.at(-1)!.seq;
  }
  if (!rows.length || rows[0]?.id !== fromId || rows.at(-1)?.id !== toId) refuse(BATCH_SAY[kind]);
  return rows;
}

/** Existing readers and drawings, four papers at a time; all copies of a bill stay together. */
export async function printBatch(db: SupabaseClient, kind: BatchKind, fromId: string, toId: string, copies: CopyType): Promise<{ entries: PrintChoice[]; documents: PrintDocument[] }> {
  const entries = await printRange(db, kind, fromId, toId);
  const documents: PrintDocument[] = [];
  for (let i = 0; i < entries.length; i += 4) {
    const part = await Promise.all(entries.slice(i, i + 4).map(async (entry) => {
      let docs: PrintDocument[];
      if (kind === 'invoice') docs = buildDocuments(await getInvoice(db, entry.id), { documents: 'invoice', copies });
      else {
        const found = await getChallan(db, entry.id);
        docs = found.bill ? buildDocuments(await getInvoice(db, found.bill.id), { documents: 'dc', copies }) : buildChallan(found, copies);
      }
      // Single-paper drawings reuse keys: a batch gives each paper its own namespace.
      return docs.map((doc) => ({ ...doc, key: `${entry.id}-${doc.key}` }));
    }));
    documents.push(...part.flat());
  }
  return { entries, documents };
}
