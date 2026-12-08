'use client';

import { useState } from 'react';
import { distinctRates } from '@/lib/bill-draft';
import * as f from '@/lib/bill-form';
import { SAY } from '@/lib/entry-mode';
import type { InvoiceDocument } from '@/lib/schemas/invoices';
import type { Outcome, Read } from './found-bill-work';

type Work = typeof import('./found-bill-work');

/** The work loads when first used (found-bill-work.ts); a load that fails is said as Find's own need. */
const work = (): Promise<Work | null> => import('./found-bill-work').catch(() => null);
const NO_WORK: Outcome = { ok: false, say: SAY.needsInternet };

/**
 * A bill already made, on the Classic invoice (specs/durga-invoice-plan.md, step 2b). It is read,
 * changed and cancelled through the bill's own routes, as on the bill's page, never through the
 * new-bill engine, whose drafts and queue are for bills not yet issued. The screen draws `form`
 * with the boxes of a new bill; it changes only between Edit and Update.
 */
export function useFoundBill() {
  /** The bill as read, with its boxes as issued: Edit left without Update goes back to them. */
  const [shown, setShown] = useState<{ doc: InvoiceDocument; issued: f.BillForm } | null>(null);
  const [form, setFormState] = useState<f.BillForm | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  function show(read: Read): Outcome {
    if (!read.ok) return read;
    setShown({ doc: read.doc, issued: read.issued });
    setFormState(read.issued);
    setEditing(false);
    return { ok: true };
  }

  /** The bill as it is stored now. */
  async function load(id: string): Promise<Outcome> {
    const w = await work();
    return w ? show(await w.readBill(id)) : NO_WORK;
  }

  async function run(job: () => Promise<Outcome>): Promise<Outcome> {
    if (busy) return { ok: false, say: null };
    setBusy(true);
    try {
      return await job();
    } finally {
      setBusy(false);
    }
  }

  const open = (id: string): Promise<Outcome> => run(() => load(id));

  /** By its number, exactly. */
  const find = (number: string): Promise<Outcome> =>
    run(async () => {
      const w = await work();
      return w ? show(await w.findBill(number)) : NO_WORK;
    });

  const update = (): Promise<Outcome> =>
    run(async () => {
      if (!shown || !form) return { ok: false, say: null };
      const w = await work();
      if (!w) return NO_WORK;
      const saved = await w.updateBill(shown.doc, form);
      if (!saved.ok) return saved;
      // Shown again as stored; if that read fails, the screen keeps what was just saved.
      setEditing(false);
      await load(shown.doc.invoice.id);
      return { ok: true };
    });

  const cancel = (reason: string): Promise<Outcome> =>
    run(async () => {
      if (!shown) return { ok: false, say: null };
      const w = await work();
      if (!w) return NO_WORK;
      const done = await w.cancelBill(shown.doc, reason);
      if (!done.ok) return done;
      await load(shown.doc.invoice.id);
      return { ok: true };
    });

  function close(): void {
    setShown(null);
    setFormState(null);
    setEditing(false);
  }

  /** Edit left without Update: the bill as it was issued. */
  function stopEditing(): void {
    if (shown) setFormState(shown.issued);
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
    doc: shown?.doc ?? null, form, editing, busy, open, find, update, cancel, close, edit: () => setEditing(true), stopEditing,
    setForm, patch, patchLine, preview, bill, amounts, typedLines, mixedRates, buyerPays,
  };
}

export type FoundBillState = ReturnType<typeof useFoundBill>;
