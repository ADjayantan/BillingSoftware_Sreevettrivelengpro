'use client';

import { useRef, useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { enterAdvances } from '@/components/enter-advance';
import { useAltButtons } from '@/components/classic/use-alt-buttons';
import { durgaDate } from '@/lib/report-doc';
import { BATCH_SAY, COPY_LABELS, COPY_TYPES, MAX_PRINT_BATCH, batchPrintPath, printChoicesFor, printRangeProblem, startBatchForm, type BatchForm, type BatchKind, type PrintChoice } from '@/lib/print-batch-form';

/** Durga's two range screens; the existing print page draws the selected range in one packet. */
export function PrintRange({ kind, choices, initial }: { kind: BatchKind; choices: readonly PrintChoice[]; initial?: Partial<BatchForm> }) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(() => startBatchForm(kind, choices, initial));
  const [pending, startTransition] = useTransition();
  const [say, setSay] = useState('');
  const rows = printChoicesFor(kind, form.type, choices);
  useAltButtons();

  function changeType(type: BatchForm['type']): void {
    const next = printChoicesFor(kind, type, choices);
    setForm((old) => ({ ...old, type, from: next[0]?.id ?? '', to: next.at(-1)?.id ?? '' }));
    setSay('');
  }
  function show(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending) return;
    const from = rows.find((row) => row.id === form.from);
    const to = rows.find((row) => row.id === form.to);
    const problem = !rows.length ? BATCH_SAY[kind] : printRangeProblem(kind, from, to);
    const count = from && to ? rows.filter((row) => row.year === from.year && row.seq >= from.seq && row.seq <= to.seq).length : 0;
    if (problem || count > MAX_PRINT_BATCH) {
      setSay(problem ?? BATCH_SAY.many);
      ref.current?.querySelector<HTMLSelectElement>('[data-box="from"]')?.focus();
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const address = batchPrintPath(kind, form, submitter instanceof HTMLButtonElement && submitter.dataset.action === 'print');
    startTransition(() => router.push(address));
  }
  const range = (box: 'from' | 'to', label: string) => (
    <label className="cprint-field">
      <span>{label}</span>
      <select className="cfield" data-box={box} disabled={pending} value={form[box]} onChange={(event) => { setForm((old) => ({ ...old, [box]: event.target.value })); setSay(''); }}>
        {!rows.length && <option value=""> </option>}
        {rows.map((row) => <option key={row.id} value={row.id} title={durgaDate(row.date)}>{row.number}</option>)}
      </select>
    </label>
  );
  return (
    <section className="cprint" data-kind={kind} aria-label={kind === 'invoice' ? 'Invoice Print' : 'DC Print'}>
      <h1>{kind === 'invoice' ? 'SALES INVOICE REPORT' : 'DC Print'}</h1>
      {kind === 'invoice' && <Link href="/invoices" className="cprint-list">Bill list</Link>}
      <form ref={ref} className="cprint-band" onSubmit={show} onKeyDown={enterAdvances}>
        {kind === 'invoice' && <label className="cprint-field cprint-type"><span>Type</span><select className="cfield" disabled={pending} value={form.type} onChange={(event) => changeType(event.target.value as BatchForm['type'])}><option value="supply">REGULAR</option><option value="job_work">LABOUR</option></select></label>}
        {range('from', 'From')}{range('to', 'To')}
        <label className="cprint-field cprint-copy"><span>Copy Type</span><select className="cfield" disabled={pending} value={form.copies} onChange={(event) => setForm((old) => ({ ...old, copies: event.target.value as BatchForm['copies'] }))}>{COPY_TYPES.map((copy) => <option key={copy} value={copy}>{COPY_LABELS[copy]}</option>)}</select></label>
        <label className="cprint-field cprint-paper"><span>Paper</span><select className="cfield" disabled={pending} value={form.paper} onChange={(event) => setForm((old) => ({ ...old, paper: event.target.value as BatchForm['paper'] }))}><option value="a4">A4</option><option value="a5">A5</option></select></label>
        <div className="cprint-buttons">
          <button type="submit" disabled={pending} data-alt="s" data-action="screen"><u>S</u>creen</button>
          <button type="submit" disabled={pending} data-alt="p" data-action="print"><u>P</u>rint</button>
        </div>
      </form>
      <p className="cprint-say" role="status">{pending ? 'Loading pages…' : say || '\u00a0'}</p>
      <div className="cprint-window"><p>Choose From and To, then Screen to see the pages, or Print to send them together.</p></div>
      <p className="cnote">Up to {MAX_PRINT_BATCH} entries at a time. Cancelled entries print with CANCELLED across them.</p>
    </section>
  );
}
