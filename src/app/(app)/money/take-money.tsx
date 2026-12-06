'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { Field, Notice } from '@/components/field';
import { Icon } from '@/components/icon';
import { MoneyFields, type MoneyForm } from '@/components/money-fields';
import { Typeahead } from '@/components/typeahead';
import { api } from '@/lib/api-client';
import { formatDate, istDate } from '@/lib/india';
import { searchCustomers } from '@/lib/master-search';
import { decimalToPaise, formatInr } from '@/lib/money';
import { advanceWords, easyWords, goesTo, moneyProblem, owesHint, postedWords, savedWords, type GoesLine } from '@/lib/money-in';
import { PAY_SAY, postingOf, receiptPayload, typedPlan, type PayBox, type PayForm } from '@/lib/payment-screen';
import type { AdvanceAnswer, PartyDues, ReceiptAnswer } from '@/lib/schemas/receipts';

const blankForm = (mode: MoneyForm['mode']): MoneyForm => ({ amount: '', mode, receivedOn: istDate(new Date()), reference: '', settles: false });

/** Where a payment, or the advance, would go: line by line, then what is owed after it. */
function Goes({ title, lines, foot }: { title: string; lines: readonly GoesLine[]; foot: string }) {
  return (
    <section aria-label={title} className="rounded-[3px] border border-line">
      <h3 className="border-b border-line px-3.5 py-2 text-[13.5px] font-semibold text-ink-2">{title}</h3>
      <ul>
        {lines.map((line) => (
          <li key={line.key} className="flex items-baseline gap-3 border-b border-line px-3.5 py-2 last:border-0">
            <span className="min-w-0 flex-1"><b className="font-semibold wrap-anywhere">{line.label}</b><small className="block text-[13px] text-muted">{line.note}</small></span>
            <b className="font-bold whitespace-nowrap">{line.amount}</b>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-3.5 py-2 text-[14.5px] text-ink-2" aria-live="polite">{foot}</p>
    </section>
  );
}

/** What a customer owes, in the order a payment clears it, and the advance it has. */
function Owes({ dues }: { dues: PartyDues }) {
  const opening = decimalToPaise(dues.opening.due);
  const advance = advanceWords(dues);
  const rows = [
    ...(opening > 0 ? [{ key: 'opening', label: 'Opening balance', note: 'From before StudFlow', paise: opening }] : []),
    ...dues.bills.map((bill) => ({
      key: bill.id, label: bill.invoice_no, note: `${formatDate(bill.invoice_date)}${bill.bill_type === 'job_work' ? ' · Job work' : ''}`, paise: decimalToPaise(bill.due),
    })),
  ];
  if (rows.length === 0 && !advance) return null;
  return (
    <section aria-label="What is owed" className="grid gap-2">
      {rows.length > 0 ? (
        <div>
          <div className="mb-1 flex flex-wrap items-baseline gap-x-3"><h3 className="text-[13.5px] font-semibold text-ink-2">What is owed</h3><small className="text-[13px] text-muted">A payment clears it from the top</small></div>
          {/* Scrolls when a customer has many bills; it can take the keyboard to scroll. */}
          <ul className="max-h-80 overflow-y-auto rounded-[3px] border border-line" tabIndex={0} aria-label="Bills and balance still to pay">
            {rows.map((row) => (
              <li key={row.key} className="flex items-baseline gap-3 border-b border-line px-3.5 py-2.5 last:border-0">
                <span className="min-w-0 flex-1"><b className="font-semibold wrap-anywhere">{row.label}</b><small className="block text-[13px] text-muted">{row.note}</small></span>
                <b className="font-bold whitespace-nowrap">{formatInr(row.paise)}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {advance ? <p className="text-ink-2">{advance}</p> : null}
    </section>
  );
}

/**
 * Money that came in from a customer (specs/durga-payment-plan.md, task 6): what it owes, where the
 * money goes, and Save. The posting is the Classic screen's, so the database checks both alike, and
 * numbers the payment.
 */
export function TakeMoney() {
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const [text, setText] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [dues, setDues] = useState<PartyDues | null>(null);
  const [form, setForm] = useState<MoneyForm>(() => blankForm('upi'));
  /** "Use the advance now" was pressed: where the advance goes is shown, with Yes and Not now. */
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const asked = useRef(0);
  // Made when a customer is picked and kept by every retry: a Save sent again after a lost reply is the same payment.
  const paymentId = useRef('');

  function focusBox(box: PayBox): void {
    page.current?.querySelector<HTMLInputElement>(box === 'party' ? 'input[role="combobox"]' : `input[name="${box}"]`)?.focus();
  }

  function clear(): void {
    asked.current += 1;
    setCustomerId(null);
    setDues(null);
    setAsking(false);
    setError(null);
  }

  /** What the customer owes, read fresh. What was typed stays. */
  async function readDues(id: string): Promise<void> {
    const ticket = ++asked.current;
    const reply = await api<PartyDues>(`/api/customers/${id}/dues`);
    if (ticket !== asked.current) return; // another customer was picked meanwhile
    if (!reply.ok) return setError(easyWords(reply.message));
    setDues(reply.data);
  }

  function pick(id: string): void {
    clear();
    setCustomerId(id);
    setSaved(null);
    setForm((now) => blankForm(now.mode));
    paymentId.current = crypto.randomUUID();
    void readDues(id);
  }

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy || asking) return;
    const typed: PayForm = { id: paymentId.current, amount: form.amount, date: form.receivedOn, mode: form.mode, reference: form.reference };
    const problem = moneyProblem(typed, dues, istDate(new Date()));
    if (problem) {
      setError(problem.say);
      return focusBox(problem.box);
    }
    if (dues === null) return;
    const before = dues;
    // The posting sent is the one "Where it goes" shows; the database refuses any other.
    const sent = receiptPayload(typed, before);
    setBusy(true);
    setError(null);
    const reply = await api<ReceiptAnswer>('/api/receipts', 'POST', sent);
    setBusy(false);
    if (!reply.ok) {
      setError(easyWords(reply.message));
      if (reply.message === PAY_SAY.referenceUsed) focusBox('reference');
      // Its bills or advance changed on another device: read again, and Save sends the new posting.
      if (reply.status === 422) void readDues(before.customer.id);
      // Saved before, by a Save whose reply was lost: it is in the list now.
      if (reply.status === 409) router.refresh();
      return;
    }
    setSaved(savedWords(reply.data, decimalToPaise(sent.amount), before.customer.name));
    setText('');
    clear();
    setForm((now) => blankForm(now.mode));
    setRound((count) => count + 1);
    router.refresh();
  }

  /** Durga's Advance Post: what is left of the customer's payments goes on what it owes. No new money. */
  async function applyAdvance(): Promise<void> {
    if (dues === null || busy) return;
    const before = dues;
    setBusy(true);
    setError(null);
    const reply = await api<AdvanceAnswer>(`/api/customers/${before.customer.id}/advance-post`, 'POST');
    setBusy(false);
    setAsking(false);
    if (!reply.ok) return setError(easyWords(reply.message));
    setSaved(postedWords(reply.data, before.customer.name));
    void readDues(before.customer.id);
    router.refresh();
  }

  const canUseAdvance = dues !== null && decimalToPaise(dues.advance) > 0 && decimalToPaise(dues.due) > 0 && form.amount.trim() === '';
  const goes = dues && !asking ? goesTo(dues, typedPlan(dues, form.amount)) : null;
  const advanceGoes = dues && asking ? goesTo(dues, postingOf(dues, 0)) : null;
  return (
    <form ref={page} onSubmit={(event) => void save(event)} onKeyDown={enterAdvances} className="card mb-4 grid gap-4" aria-label="Write down money">
      {saved ? <Notice>{saved}</Notice> : null}
      <Field label="Who paid">
        <Typeahead
          key={round} inputLabel="Who paid" autoFocus placeholder="Customer name, phone or GSTIN" text={text} picked={customerId !== null} search={searchCustomers}
          onText={(value) => {
            setText(value);
            clear();
          }}
          onPick={(option) => {
            setText(option.label);
            pick(option.value.id);
          }}
        />
      </Field>
      {customerId !== null && dues === null && error === null ? <p className="text-muted" role="status">Looking at what is owed…</p> : null}
      {dues ? <Owes dues={dues} /> : null}
      {canUseAdvance && !asking ? (
        <button type="button" className="btn justify-self-start" disabled={busy} onClick={() => setAsking(true)}><Icon name="wallet" />Use the advance now</button>
      ) : null}
      {advanceGoes ? (
        <div className="grid gap-3">
          <Goes title="Where the advance goes" lines={advanceGoes.lines} foot={advanceGoes.foot} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary min-h-12" disabled={busy} onClick={() => void applyAdvance()}><Icon name="check" />{busy ? 'Saving…' : 'Yes, use it'}</button>
            <button type="button" className="btn min-h-12" disabled={busy} onClick={() => setAsking(false)}>Not now</button>
          </div>
        </div>
      ) : null}
      {dues && !asking ? (
        <MoneyFields
          value={form} hint={owesHint(dues)}
          onChange={(next) => {
            setForm(next);
            setError(null);
          }}
          between={goes && goes.lines.length > 0 ? <Goes title="Where it goes" lines={goes.lines} foot={goes.foot} /> : undefined}
        />
      ) : null}
      {error ? <Notice tone="warn">{error}</Notice> : null}
      {dues && !asking ? <button className="btn btn-primary min-h-13" type="submit" disabled={busy}><Icon name="check" />{busy ? 'Saving…' : 'Save'}</button> : null}
    </form>
  );
}
