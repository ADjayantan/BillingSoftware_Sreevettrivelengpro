'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { isEnter } from '@/components/enter-advance';
import { Field } from '@/components/field';
import * as f from '@/lib/bill-form';
import { grossOf, hasExtras, taxBoxes, typeTax } from '@/lib/classic-entry';
import { istClock } from '@/lib/india';
import { decimalToPaise, formatInr, formatPaise } from '@/lib/money';
import { TransportFields } from './transport-fields';
import type { BillEditorState } from './use-bill-editor';
import type { InvoiceState } from './use-invoice';

/** This PC's clock, in India's time: Durga's Prepared and Dispatched until somebody types there. */
function useClock(): string {
  const [now, setNow] = useState(() => istClock(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNow(istClock(new Date())), 20_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** A figure of the bill: worked out, never typed. */
function Amount({ name, paise, className = '' }: { name: string; paise: number | null | undefined; className?: string }) {
  return <output className={`cfield cro cnum ${className}`} aria-label={name}>{paise === null || paise === undefined ? '' : formatPaise(paise)}</output>;
}

/** A tax % box: what is typed while the cursor is in it ("2." on the way to 2.5), else what the items have. */
function PercentBox({ name, box, value, due, disabled, onType, onEnter }: {
  name: string;
  box: string;
  value: string;
  /** Somebody has to type it. */
  due: boolean;
  disabled: boolean;
  onType: (typed: string) => void;
  onEnter?: (() => void) | undefined;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      className={`cfield cnum ${due ? 'cdue' : ''}`} aria-label={name} data-box={box} inputMode="decimal" autoComplete="off" maxLength={6} disabled={disabled} value={typed ?? value}
      onChange={(event) => {
        setTyped(event.target.value);
        onType(event.target.value);
      }}
      onBlur={() => setTyped(null)}
      onKeyDown={(event) => {
        if (!onEnter || !isEnter(event)) return;
        event.preventDefault();
        onEnter();
      }}
    />
  );
}

/**
 * Durga's Tax Details (specs/durga-order-plan.md, task 6): her boxes, and nothing else. What StudFlow has and she has
 * not (`children`) is behind the small button, until something is typed there.
 */
export function TaxBox({ form, shut, isFound, preview, patch, setForm, onLast, extrasOpen, onExtras, children }: {
  form: f.BillForm;
  /** Shown, not typed in. */
  shut: boolean;
  /** A bill already made: its Prepared and Dispatched are what the books have, not the clock. */
  isFound: boolean;
  preview: ReturnType<typeof f.previewBill>;
  patch: (change: Partial<f.BillForm>) => void;
  setForm: (change: (old: f.BillForm) => f.BillForm) => void;
  /** Enter in the last tax box. */
  onLast: () => void;
  extrasOpen: boolean;
  onExtras: () => void;
  children?: ReactNode;
}) {
  const now = useClock();
  const detail = preview.bill?.detail;
  const amounts = detail?.amounts;
  const problem = 'problem' in preview ? preview.problem : null;
  const tax = taxBoxes(form);
  const due = form.lines.some((line) => !f.isBlank(line)) && tax.mixed.length === 0 && (tax.home ? tax.cgst : tax.igst) === '';
  const extras = extrasOpen || hasExtras(form);

  // Show all three heads. Only the applicable rate fields can change the invoice.
  const taxRow = (box: 'cgst' | 'sgst' | 'igst', paise: number | undefined): ReactNode => {
    const name = box.toUpperCase();
    const applies = box === 'igst' ? !tax.home : tax.home;
    return (
      <div className={applies ? 'csi-tax-row' : 'csi-tax-row csi-tax-off'}>
        <span>{name} %</span>
        <PercentBox
          key={applies ? 'active' : 'inactive'} name={name + ' Tax %'} box={box} value={applies ? tax[box] : ''}
          due={applies && due} disabled={shut || !applies}
          onType={(typed) => setForm((old) => typeTax(old, box, typed))}
          onEnter={box === 'cgst' ? undefined : onLast}
        />
        <Amount name={name + ' Tax'} paise={paise} />
      </div>
    );
  };
  const clock = (name: string, key: 'preparedAt' | 'dispatchedAt'): ReactNode => (
    <>
      <label htmlFor={`c-${key}`}>{name}</label>
      <input id={`c-${key}`} className="cfield" aria-label={name} type="datetime-local" disabled={shut} value={form[key] ?? (isFound ? '' : now)} onChange={(event) => patch({ [key]: event.target.value || null })} />
    </>
  );
  return (
    <section className="cbox ctax csi-tax" aria-label="Tax Details">
      <span className="ccap">Tax Details</span>
      <button type="button" className="csi-more" aria-expanded={extras} onClick={onExtras}>Due date, packing, received, note ▾</button>
      <div className="csi-taxgrid">
        <div className="ckv">
          <span className="cred">Grand Total</span><Amount name="Grand Total" paise={grossOf(form)} />
          <label className="cred" htmlFor="c-disc">Discount</label>
          <span className="csi-disc">
            <input id="c-disc" className="cfield cnum" aria-label="Discount %" data-box="discount" inputMode="decimal" autoComplete="off" maxLength={6} disabled={shut} value={form.discount} onChange={(event) => patch({ discount: event.target.value })} />
            <Amount name="Discount" paise={detail?.discount_paise || null} />
          </span>
          <label className="cred" htmlFor="c-freight">Freight Amt</label>
          <input id="c-freight" className="cfield cnum" inputMode="decimal" autoComplete="off" maxLength={14} disabled={shut} value={form.freight} onChange={(event) => patch({ freight: event.target.value })} />
          <span className="cred">Taxable Amt</span><Amount name="Taxable Amt" paise={amounts?.taxable_value_paise} />
        </div>
        <div className="ckv csi-mid">
          <label htmlFor="c-carrier">Transport</label>
          <input id="c-carrier" className="cfield" autoComplete="off" maxLength={80} disabled={shut} value={form.carrier} onChange={(event) => patch({ carrier: event.target.value })} />
          {clock('Prepared', 'preparedAt')}
          {clock('Dispatched', 'dispatchedAt')}
          {/* It follows the party. */}
          <span className="cstate"><span>{tax.home ? '◉' : '○'} TN Sales</span><span>{tax.home ? '○' : '◉'} Other State Sales</span></span>
        </div>
        <div>
          <div className={tax.home ? 'cgst' : 'cgst cigst'} role="group" aria-label="GST rates and amounts">
            {taxRow('cgst', amounts?.cgst_paise)}
            {taxRow('sgst', amounts?.sgst_paise)}
            {taxRow('igst', amounts?.igst_paise)}
          </div>
          {tax.mixed.length > 1 ? <p className="cnote">{`Items at ${tax.mixed.map((rate) => `${rate}%`).join(' and ')} GST`}</p> : null}
          <div className="crow justify-end"><span className="cred">Rounded Off</span><Amount name="Rounded Off" paise={amounts?.round_off_paise} className="w-[7.5rem]" /></div>
          <div className="cnet"><b>NET AMOUNT</b><output aria-label="Bill total" aria-live="polite">{amounts ? formatInr(amounts.grand_total_paise) : '₹ —'}</output></div>
          {amounts && problem ? <p className="csay">{problem}</p> : null}
        </div>
      </div>
      {extras ? children : null}
    </section>
  );
}

/** What StudFlow's bill has and Durga's has not. A bill already made keeps its payments and its vehicle: those have their own screens. */
export function InvoiceExtras({ s, i }: { s: BillEditorState; i: InvoiceState }) {
  const { form, patch, shut, isFound } = i;
  const buyerPays = form.freightPaidBy === 'buyer_to_pay';
  return (
    <div className="csi-extras">
      <Field label="Due date">
        <input id="c-due" className="field" data-enter-skip type="date" disabled={shut} min={form.invoiceDate} value={f.dueDateOf(form)} onChange={(event) => patch({ dueDate: event.target.value || null })} />
      </Field>
      <Field label="Packing ₹">
        <input id="c-pack" className="field cnum" data-enter-skip inputMode="decimal" maxLength={14} disabled={shut} value={form.packing} onChange={(event) => patch({ packing: event.target.value })} />
      </Field>
      <Field label="Freight by">
        <select id="c-paidby" className="field" data-enter-skip disabled={shut} value={form.freightPaidBy} onChange={(event) => patch({ freightPaidBy: event.target.value === 'buyer_to_pay' ? 'buyer_to_pay' : 'seller' })}>
          <option value="seller">We pay, on bill</option><option value="buyer_to_pay">Customer pays</option>
        </select>
      </Field>
      {isFound ? (
        <Field label="Received"><output className="field cro">{formatPaise(decimalToPaise(i.found.doc?.invoice.amount_paid ?? '0'))}</output></Field>
      ) : (
        <div className="csi-paid">
          <Field label="Received now ₹">
            <input id="c-paid" className="field cnum" data-enter-skip inputMode="decimal" maxLength={14} disabled={shut} value={form.paid} onChange={(event) => patch({ paid: event.target.value })} />
          </Field>
          <Field label="How it came">
            <select id="c-paidmode" className="field" data-enter-skip disabled={shut} value={form.paidMode} onChange={(event) => patch({ paidMode: event.target.value })}>
              <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank</option><option value="cheque">Cheque</option>
            </select>
          </Field>
        </div>
      )}
      <Field label="Note on bill" className="col-span-3">
        <input id="c-note" className="field" data-enter-skip maxLength={1000} disabled={shut} value={form.notes} onChange={(event) => patch({ notes: event.target.value })} />
      </Field>
      {buyerPays || form.freight.trim() === '' ? null : (
        <label className="csi-tick"><input type="checkbox" data-enter-skip disabled={shut} checked={form.deliveryTaxable} onChange={(event) => patch({ deliveryTaxable: event.target.checked })} /> GST on freight</label>
      )}
      {isFound ? null : <TransportFields value={f.transportOf(form)} onChange={(transport) => i.setForm((old) => f.changeTransport(old, transport))} />}
      {isFound || s.isOffline ? null : <SayOrType s={s} shut={shut} />}
    </div>
  );
}

/** The bill said or typed in one line: the AI fills its boxes, and a person looks at them before Save. */
function SayOrType({ s, shut }: { s: BillEditorState; shut: boolean }) {
  const busy = shut || s.aiBusy;
  return (
    <div className="col-span-full">
      <div className="crow">
        <span className="clabel">Say or type</span>
        <input
          aria-label="Say or type the bill" data-enter-skip className="cfield flex-1" disabled={busy} value={s.aiText} placeholder={s.listening ? 'Listening…' : 'Murugan, M8 x 45 MS stud, 200 pieces, 3.10 each'}
          onChange={(event) => s.setAiText(event.target.value)}
          onKeyDown={(event) => {
            if (!isEnter(event)) return;
            event.preventDefault();
            void s.applyAiQuickFill();
          }}
        />
        <button type="button" className="csmall" aria-label="Speak the bill" disabled={busy || s.listening} onClick={s.startVoiceMic}>Mic</button>
        <button type="button" className="csmall" disabled={busy || s.aiText.trim() === ''} onClick={() => void s.applyAiQuickFill()}>{s.aiBusy ? 'Filling…' : 'Fill'}</button>
      </div>
      {s.aiStatus ? <p role="status" className="cnote">{s.aiStatus}</p> : null}
    </div>
  );
}
