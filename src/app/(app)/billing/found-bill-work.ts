import { api, isDown } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import { formFromInvoice } from '@/lib/bill-reopen';
import { exactBill } from '@/lib/classic-entry';
import { SAY } from '@/lib/entry-mode';
import type { BillsFound } from '@/lib/schemas/home';
import type { InvoiceDocument } from '@/lib/schemas/invoices';

/**
 * The work on a bill already made (use-found-bill.ts): read, changed and cancelled through the bill's
 * own routes. It loads when first used, so the billing page stays within its 170 KB
 * (specs/durga-everywhere-plan.md, Task 5): Find needs the cloud anyway.
 */

/** How a request ended: done, or a sentence for the message line (null: nothing to say). */
export type Outcome = { ok: true } | { ok: false; say: string | null };

/** A bill as it is stored now, and the boxes it fills as issued. */
export type Read = { ok: true; doc: InvoiceDocument; issued: f.BillForm } | { ok: false; say: string | null };

const why = (result: { code: string; message: string }): string => (isDown(result) ? SAY.needsInternet : result.message);

export async function readBill(id: string): Promise<Read> {
  const reply = await api<InvoiceDocument>(`/api/invoices/${id}`);
  if (!reply.ok) return { ok: false, say: why(reply) };
  return { ok: true, doc: reply.data, issued: formFromInvoice(reply.data) };
}

/** By its number, exactly: the bills search matches part of a number. */
export async function findBill(number: string): Promise<Read> {
  const reply = await api<BillsFound>(`/api/invoices?q=${encodeURIComponent(number)}`);
  if (!reply.ok) return { ok: false, say: why(reply) };
  const row = exactBill(reply.data.rows, number);
  return row ? readBill(row.id) : { ok: false, say: SAY.notFound };
}

/** Update: the server composes the bill again and refuses a total it did not make. */
export async function updateBill(doc: InvoiceDocument, form: f.BillForm): Promise<Outcome> {
  const preview = f.previewBill(form);
  if ('problem' in preview || !preview.bill) return { ok: false, say: 'problem' in preview ? preview.problem : 'Check the bill' };
  const saved = await api(`/api/invoices/${doc.invoice.id}`, 'PUT', f.toEditDraft(form, preview.bill));
  return saved.ok ? { ok: true } : { ok: false, say: why(saved) };
}

/** A bill is never deleted (GST): cancelled with its reason, it keeps its number. */
export async function cancelBill(doc: InvoiceDocument, reason: string): Promise<Outcome> {
  const done = await api(`/api/invoices/${doc.invoice.id}/cancel`, 'POST', { reason });
  return done.ok ? { ok: true } : { ok: false, say: why(done) };
}
