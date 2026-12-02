'use client';

import { useState } from 'react';
import { api, isDown } from '@/lib/api-client';
import { distinctRates } from '@/lib/bill-draft';
import * as f from '@/lib/bill-form';
import { exactBill } from '@/lib/classic-entry';
import { SAY } from '@/lib/entry-mode';
import type { BillsFound } from '@/lib/schemas/home';
import type { InvoiceDocument } from '@/lib/schemas/invoices';

/** How a request ended: done, or a sentence for the message line (null: nothing to say). */
export type Outcome = { ok: true } | { ok: false; say: string | null };

/**
 * A bill already made, on the Classic invoice (specs/durga-invoice-plan.md, step 2b). It is read,
 * changed and cancelled through the bill's own routes, as on the bill's page, never through the
 * new-bill engine, whose drafts and queue are for bills not yet issued. The screen draws `form`
 * with the boxes of a new bill; it changes only between Edit and Update.
 */
export function useFoundBill() {
  const [doc, setDoc] = useState<InvoiceDocument | null>(null);
  const [form, setFormState] = useState<f.BillForm | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const why = (result: { code: string; message: string }): string => (isDown(result) ? SAY.needsInternet : result.message);

  /** The bill as it is stored now. */
  async function load(id: string): Promise<Outcome> {
    const reply = await api<InvoiceDocument>(`/api/invoices/${id}`);
    if (!reply.ok) return { ok: false, say: why(reply) };
    setDoc(reply.data);
    setFormState(f.formFromInvoice(reply.data));
    setEditing(false);
    return { ok: true };
  }

  async function run(work: () => Promise<Outcome>): Promise<Outcome> {
    if (busy) return { ok: false, say: null };
    setBusy(true);
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  }

  const open = (id: string): Promise<Outcome> => run(() => load(id));

  /** By its number, exactly: the bills search matches part of a number. */
  const find = (number: string): Promise<Outcome> =>
    run(async () => {
      const reply = await api<BillsFound>(`/api/invoices?q=${encodeURIComponent(number)}`);
      if (!reply.ok) return { ok: false, say: why(reply) };
      const row = exactBill(reply.data.rows, number);
      return row ? load(row.id) : { ok: false, say: SAY.notFound };
    });

  /** Update: the server composes the bill again and refuses a total it did not make. */
  const update = (): Promise<Outcome> =>
    run(async () => {
      if (!doc || !form) return { ok: false, say: null };
      const preview = f.previewBill(form);
      if ('problem' in preview || !preview.bill) return { ok: false, say: 'problem' in preview ? preview.problem : 'Check the bill' };
      const saved = await api(`/api/invoices/${doc.invoice.id}`, 'PUT', f.toEditDraft(form, preview.bill));
      if (!saved.ok) return { ok: false, say: why(saved) };
      // Shown again as stored; if that read fails, the screen keeps what was just saved.
      setEditing(false);
      await load(doc.invoice.id);
      return { ok: true };
    });

  /** A bill is never deleted (GST): cancelled with its reason, it keeps its number. */
  const cancel = (reason: string): Promise<Outcome> =>
    run(async () => {
      if (!doc) return { ok: false, say: null };
      const done = await api(`/api/invoices/${doc.invoice.id}/cancel`, 'POST', { reason });
      if (!done.ok) return { ok: false, say: why(done) };
      await load(doc.invoice.id);
      return { ok: true };
    });

  function close(): void {
    setDoc(null);
    setFormState(null);
    setEditing(false);
  }

  /** Edit left without Update: the bill as it was issued. */
  function stopEditing(): void {
    if (doc) setFormState(f.formFromInvoice(doc));
    setEditing(false);
  }

  const setForm = (next: (old: f.BillForm) => f.BillForm): void => setFormState((old) => (old ? next(old) : old));
  const patch = (part: Partial<f.BillForm>): void => setForm((old) => ({ ...old, ...part }));
  const patchLine = (key: number, change: (line: f.FormLine) => f.FormLine): void =>
    setForm((old) => ({ ...old, lines: f.withTrailingBlank(old.lines.map((line) => (line.key === key ? change(line) : line)), old.type) }));

  const preview = form ? f.previewBill(form) : null;
  const bill = preview?.bill ?? null;
  const amounts = bill?.detail.amounts ?? null;
  const typedLines = form ? form.lines.filter((line) => !f.isBlank(line)) : [];
  const mixedRates = distinctRates(typedLines.filter((line) => line.gst !== '').map((line) => ({ gst_rate: line.gst })));
  const buyerPays = form?.freightPaidBy === 'buyer_to_pay';

  return {
    doc, form, editing, busy, open, find, update, cancel, close, edit: () => setEditing(true), stopEditing,
    setForm, patch, patchLine, preview, bill, amounts, typedLines, mixedRates, buyerPays,
  };
}

export type FoundBillState = ReturnType<typeof useFoundBill>;
