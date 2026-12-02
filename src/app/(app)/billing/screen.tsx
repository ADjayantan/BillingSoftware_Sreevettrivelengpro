'use client';

import Link from 'next/link';
import { Component, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { Field, Notice } from '@/components/field';
import { Icon } from '@/components/icon';
import { Typeahead } from '@/components/typeahead';
import { addressSaved } from '@/lib/add-customer';
import * as f from '@/lib/bill-form';
import { classicNow, onLookChange } from '@/lib/device-look';
import { addDays, formatDate, formatTime, istDate } from '@/lib/india';
import { customerDetail, searchCustomers, searchStuds } from '@/lib/master-search';
import { decimalToPaise, formatInr, formatPaise, formatRupees, rupeesInWords, trimZeros } from '@/lib/money';
import { offlineEngine, type OfflineEngine } from '@/lib/offline';
import { productCode } from '@/lib/products';
import type { Customer } from '@/lib/schemas/masters';
import { NewCustomer } from './new-customer';
import { SavedBill } from './saved-bill';
import { TransportFields } from './transport-fields';
import { useBillEditor, type BillEditorState, type Opened } from './use-bill-editor';

/** One id per bill, from the first moment, kept through crashes, retries and edits. */
const mintId = (): string => `OFFLINE-${crypto.randomUUID()}`;
const mintForm = (type: f.BillType = 'supply'): f.BillForm => f.newBill(mintId(), istDate(new Date()), type);

/**
 * Rendered only in the browser, once this PC's store has been read: the page itself is static,
 * so it opens with no cloud and no internet.
 */
export function BillingScreen() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const release = useRef<() => void>(() => undefined);

  useEffect(() => {
    let left = false;
    void (async () => {
      const wanted = new URLSearchParams(window.location.search).get('bill');
      const engine = await offlineEngine();
      const fresh = mintForm();
      let form: f.BillForm | null = null;
      let restoredAt: number | null = null;
      if (engine) {
        const draft = await engine.openDraft(wanted, fresh.tempId).catch(() => null);
        if (left) return draft?.release();
        if (draft) release.current = draft.release;
        form = draft?.record ? f.reviveForm(draft.record.form, fresh.today) : null;
        restoredAt = form ? (draft?.record?.updated_at ?? null) : null;
      }
      if (left) return;
      if (wanted) window.history.replaceState(null, '', '/billing');
      setOpened({ turn: 0, form: form ?? fresh, engine, restoredAt });
    })();
    return () => {
      left = true;
      release.current();
      release.current = () => undefined;
    };
  }, []);

  async function show(form: f.BillForm, error?: string): Promise<void> {
    release.current();
    release.current = opened?.engine ? await opened.engine.newDraftLock(form.tempId) : () => undefined;
    setOpened((old) => ({ turn: (old?.turn ?? 0) + 1, form, engine: old?.engine ?? null, restoredAt: null, ...(error ? { error } : {}) }));
  }

  if (!opened) return <><h1 className="page-title">New bill</h1><p className="text-muted" role="status">Opening…</p></>;
  return (
    <BillSession
      key={opened.turn} opened={opened}
      onNew={(type) => void show(mintForm(type))} onReopen={(form, error) => void show(form, error)}
    />
  );
}

/**
 * One bill, one editor for its whole life, whichever look draws it. The look can change in the
 * middle of a bill (the switch, or a window snapped to half the screen): only the drawing changes.
 * An editor started again from `opened` would show the bill as it was opened, and its next
 * keystroke would save that over everything typed since.
 */
function BillSession({ opened, onNew, onReopen }: {
  opened: Opened;
  onNew: (type: f.BillType) => void;
  onReopen: (form: f.BillForm, error: string) => void;
}) {
  const s = useBillEditor(opened, onNew);
  const classic = useSyncExternalStore(onLookChange, classicNow, () => false);
  const newLook = <BillEditor s={s} onReopen={onReopen} />;
  if (!classic) return newLook;
  // Durga's look loads only where it shows. If it cannot load (offline before its first use on
  // this PC), the new-look editor opens on the same bill, so billing never stops.
  return (
    <LoadOrElse fallback={newLook}>
      <Suspense fallback={<p className="text-muted" role="status">Opening…</p>}>
        <ClassicInvoice s={s} onReopen={onReopen} />
      </Suspense>
    </LoadOrElse>
  );
}

const ClassicInvoice = lazy(() => import('./classic-invoice'));

/** Shows `fallback` when what is inside could not load or broke. */
class LoadOrElse extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function BillEditor({ s, onReopen }: {
  s: BillEditorState;
  /** A refused bill comes back to the form, under its own id. */
  onReopen: (form: f.BillForm, error: string) => void;
}) {
  const {
    engine, restoredAt, form, setForm, patch, patchLine, patchReturn, error, setError, busy, restored, setRestored, saved,
    onlyHere, setMoreOpen, noCompany, aiText, setAiText, aiBusy, aiStatus, listening, isOffline, latest, cursor, putCursor,
    loadLots, pickCustomer, takeNew, openNew, startNew, clear, glance, sameAgain, preview, bill, amounts, typedLines,
    mixedRates, buyerPays, needsAddress, showMore, marginAlerts, applyAiQuickFill, startVoiceMic, save,
  } = s;
  const page = useRef<HTMLFormElement>(null);

  // Moved after the render, so a box that has just appeared can take it.
  useEffect(() => {
    if (!cursor) return;
    const { at } = cursor;
    const found = page.current?.querySelector<HTMLElement>(
      at.place === 'line' ? `[data-line="${at.key}"] [data-box="${at.box}"]`
      : at.place === 'customer' && latest.current.newCustomer ? '[data-save]'
      : `[data-place="${at.place}"]`,
    );
    const target = found?.matches('input, textarea, button') ? found : found?.querySelector<HTMLElement>('input, textarea');
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  }, [cursor, latest]);

  if (saved) {
    return (
      <SavedBill
        tempId={form.tempId} engine={engine} issued={saved.issued} total={amounts?.grand_total_paise ?? null} onNew={() => void startNew()}
        onRejected={async (message) => {
          await engine?.reopen(form.tempId);
          onReopen(form, message);
        }}
        onFixCustomer={async (customer, message) => {
          await engine?.reopen(form.tempId);
          onReopen({ ...form, customer: null, customerText: customer.name, newCustomer: customer }, message);
        }}
      />
    );
  }

  return (
    <form ref={page} data-billing onSubmit={(event) => void save(event)} onKeyDown={enterAdvances} aria-label="New bill" className="pb-24 lg:pb-0">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="page-title">New bill</h1>
          <p className="mt-0.5 text-[14.5px] text-muted">{engine ? 'Kept on this device while you type' : 'Not kept on this device'}</p>
        </div>
        <div role="group" aria-label="Kind of bill" className="ml-auto inline-flex rounded-[3px] border border-line-2 p-[3px]">
          {([['supply', 'Sale'], ['job_work', 'Job work']] as const).map(([type, label]) => (
            <button
              key={type} type="button" aria-pressed={form.type === type} onClick={() => setForm((old) => f.changeType(old, type))}
              className={`min-h-10 cursor-pointer rounded-[2px] px-4.5 text-[13.5px] font-semibold tracking-[0.06em] uppercase ${form.type === type ? 'bg-slate text-white' : 'text-ink-2 hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-2.5 *:last:mb-3.5 empty:hidden">
        {engine ? null : <Notice tone="warn">This browser cannot keep bills. If the PC stops, an unsaved bill is lost. Use a normal window, not a private one.</Notice>}
        {noCompany ? <Notice tone="warn">Bills carry your company details. <Link className="underline" href="/company">Fill them in first</Link>.</Notice> : null}
        {restored ? (
          <p role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[3px] border-l-[3px] border-paid bg-paid-bg px-3.5 py-2.5 text-paid">
            <span className="font-semibold">Here is the bill you did not finish{restoredAt ? ` (${formatTime(restoredAt)})` : ''}.</span>
            <button type="button" className="cursor-pointer font-semibold underline" onClick={() => setRestored(false)}>Go on</button>
            <button type="button" className="cursor-pointer font-semibold underline" onClick={clear}>Start a new one</button>
          </p>
        ) : null}
      </div>
      <section className={`mb-4.5 ${isOffline ? 'max-sm:hidden' : ''}`} aria-label="Say or type the bill">
        <div className="find-box h-auto gap-1.5 py-1 pr-1.5 pl-1.5">
          <button type="button" className="grid size-10 flex-none cursor-pointer place-items-center rounded-full text-slate hover:bg-soft disabled:opacity-40" disabled={isOffline || aiBusy || listening} onClick={startVoiceMic} aria-label="Speak the bill"><Icon name="mic" /></button>
          <input
            aria-label="Say or type the bill" data-enter-skip className="min-h-10 min-w-0 flex-1 bg-transparent text-[15.5px] outline-none placeholder:text-muted" disabled={isOffline || aiBusy} value={aiText}
            placeholder={isOffline ? 'This needs internet. Type the bill below.' : listening ? 'Listening…' : 'Say or type it: Murugan, M8 x 45 MS stud, 200 pieces, 3.10 each'}
            onChange={(event) => setAiText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void applyAiQuickFill();
            }}
          />
          <button type="button" className="btn btn-small rounded-full" disabled={isOffline || aiBusy || aiText.trim() === ''} onClick={() => void applyAiQuickFill()}>{aiBusy ? 'Filling…' : 'Fill bill'}</button>
        </div>
        {aiStatus && !isOffline ? <p role="status" className="px-4 pt-1.5 text-sm text-muted">{aiStatus}</p> : null}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_336px]">
        <div className="card divide-y divide-line p-0">
          <section className="px-5 pt-4.5 pb-5" aria-label="Customer">
            <Step no={1} done={form.customer !== null}>Customer</Step>
            <div data-place="customer">
              {form.newCustomer ? (
                <Field label="Customer" hint="Fill in the new customer below">
                  <input className="field" data-enter-skip readOnly tabIndex={-1} value={form.newCustomer.name || form.customerText} />
                </Field>
              ) : (
                <Field label="Customer" hint={form.customer ? `${customerDetail(form.customer)}${onlyHere === form.customer.id ? ' · new, saved on this device' : ''}` : 'Type a name, phone or GSTIN'}>
                  <Typeahead
                    inputLabel="Customer" autoFocus text={form.customerText} picked={form.customer !== null} search={searchCustomers}
                    add={form.customer ? undefined : { label: addLabel, onAdd: openNew }}
                    onText={(customerText) => {
                      if (form.customer) void loadLots(null);
                      patch({ customerText, customer: null });
                    }}
                    onPick={(option) => pickCustomer(option.value)}
                  />
                </Field>
              )}
              {form.customer || form.newCustomer || form.customerText.trim() === '' ? null : (
                <button type="button" className="btn mt-2 text-left text-accent" onClick={() => openNew(form.customerText)}>{addLabel(form.customerText.trim())}</button>
              )}
            </div>
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(9.6rem,100%),1fr))] gap-3">
              <Field label="Date"><input className="field" data-enter-skip type="date" required min={addDays(form.today, -31)} max={form.today} value={form.invoiceDate} onChange={(event) => patch({ invoiceDate: event.target.value || form.today })} /></Field>
              <Field label="Due"><input className="field" data-enter-skip type="date" required min={form.invoiceDate} value={f.dueDateOf(form)} onChange={(event) => patch({ dueDate: event.target.value || null })} /></Field>
              <Field label="P.O. No."><input className="field" data-enter-skip maxLength={40} placeholder="If there is one" value={form.poNo} onChange={(event) => patch({ poNo: event.target.value })} /></Field>
              {form.poNo.trim() === '' ? null : (
                <Field label="P.O. date"><input className="field" data-enter-skip={form.poDate === '' ? undefined : true} type="date" max={form.today} value={form.poDate} onChange={(event) => patch({ poDate: event.target.value })} /></Field>
              )}
            </div>
            {form.customer && needsAddress ? (
              <AddressBox
                key={form.customer.id} customer={form.customer} engine={engine}
                onSaved={(customer) => {
                  const next = { ...latest.current, customer };
                  patch({ customer });
                  setError(null);
                  putCursor(f.firstUnfinished(next));
                }}
              />
            ) : null}
            {form.newCustomer ? (
              <div className="mt-3">
                <NewCustomer
                  key={form.newCustomer.id} value={form.newCustomer} engine={engine}
                  onChange={(newCustomer) => patch({ newCustomer })} onUse={takeNew}
                  onCancel={() => {
                    setError(null);
                    patch({ newCustomer: null });
                    putCursor({ place: 'customer' });
                  }}
                />
              </div>
            ) : null}
          </section>

          <section className="px-5 pt-4.5 pb-5" aria-label="Items">
            <Step no={2} done={amounts !== null} note="Enter goes on">Items</Step>
            {glance?.last && glance.last.lines.length > 0 && typedLines.length === 0 ? (
              <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[3px] border border-[#ece2c9] bg-soft py-2 pr-2 pl-3.5 text-[15px] text-ink-2">
                <span className="min-w-0 flex-1">Last bill, {formatDate(glance.last.invoice_date)}: <b>{glance.last.lines.length} item{glance.last.lines.length === 1 ? '' : 's'}, {formatRupees(decimalToPaise(glance.last.grand_total))}</b></span>
                <button type="button" className="btn btn-small" onClick={sameAgain}>Same items again</button>
              </p>
            ) : null}
            <div aria-hidden className={`mb-1.5 hidden gap-2 text-[13px] font-semibold text-muted lg:grid ${LINE_COLUMNS}`}>
              <span>Product</span><span className="num">Qty</span><span>Unit</span><span className="num">Rate ₹</span><span className="num">Amount ₹</span><span />
            </div>
            {form.lines.map((line, i) => {
              const other = f.supporting(line);
              const position = typedLines.indexOf(line);
              const computed = position >= 0 ? bill?.detail.lines[position] : undefined;
              const about = [
                line.stud && line.stud.product_no > 0 ? productCode(line.stud.product_no) : null,
                other.weightKg ? `${trimZeros(Number(other.weightKg).toFixed(3))} kg` : other.pieces ? `about ${other.pieces} pcs` : null,
              ].filter(Boolean).join(' · ');
              const named = (name: string): string => `${name}, line ${i + 1}`;
              const blank = f.isBlank(line);
              return (
                <div key={line.key} data-line={line.key} className={`grid grid-cols-6 items-start gap-x-2 gap-y-1.5 border-t border-line py-2.5 md:grid-cols-[6rem_5.4rem_7rem_minmax(0,1fr)_2.6rem] ${LINE_COLUMNS}`}>
                  <Cell name="Product" box="text" className="col-span-5 md:col-span-4 lg:col-span-1">
                    <Typeahead
                      inputLabel={named('Product or ID')} placeholder={i === 0 ? 'Product name, ID or code' : 'Next item, or Enter to finish'} text={line.text} search={searchStuds}
                      onText={(text) => patchLine(line.key, (old) => f.typeText(old, text, form.type))}
                      onPick={(option) => patchLine(line.key, (old) => f.pickStud(old, option.value, form.type))}
                      onEmptyEnter={() => {
                        if (!blank || i === 0) return false;
                        putCursor({ place: 'packing' });
                        return true;
                      }}
                    />
                  </Cell>
                  <Cell name="Qty" box="quantity" className="col-span-2 md:col-span-1 md:row-start-2 lg:col-start-2 lg:row-start-1">
                    <input aria-label={named('Qty')} placeholder="Qty" className="field num px-2.5" inputMode="decimal" value={line.quantity} onChange={(event) => patchLine(line.key, (old) => ({ ...old, quantity: event.target.value.trim() }))} />
                  </Cell>
                  <Cell name="Unit" className="col-span-2 md:col-span-1 md:row-start-2 lg:col-start-3 lg:row-start-1">
                    <select aria-label={named('Unit')} data-enter-skip className="field px-2" value={line.unit} onChange={(event) => patchLine(line.key, (old) => f.changeUnit(old, event.target.value === 'kg' ? 'kg' : 'pcs', form.type))}>
                      <option value="pcs">pcs</option><option value="kg">kg</option>
                    </select>
                  </Cell>
                  <Cell name="Rate ₹" box="rate" className="col-span-2 md:col-span-1 md:row-start-2 lg:col-start-4 lg:row-start-1">
                    <input aria-label={named('Rate ₹')} placeholder="Rate" className="field num px-2.5" inputMode="decimal" value={line.rate} onChange={(event) => patchLine(line.key, (old) => ({ ...old, rate: event.target.value.trim() }))} />
                  </Cell>
                  <div className={`col-span-6 flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted md:col-span-full md:row-start-3 lg:row-start-2 ${blank && i > 0 ? 'hidden' : 'flex'}`}>
                    {about ? <span>{about}</span> : null}
                    <label className="flex items-center gap-1.5">HSN
                      <input aria-label={named('HSN/SAC')} data-enter-skip className="field min-h-9 w-[6.4rem] px-2 py-1 text-[15px]" inputMode="numeric" value={line.hsn} onChange={(event) => patchLine(line.key, (old) => ({ ...old, hsn: event.target.value.trim() }))} />
                    </label>
                    <label data-box="gst" className={`flex items-center gap-1.5 ${line.gst === '' && !blank ? 'font-semibold text-due' : ''}`}>GST %
                      {/* Enter stops here only while it is empty: a person has to type it. */}
                      <input aria-label={named('GST %')} data-enter-skip={line.gst === '' ? undefined : true} className={`field num min-h-9 w-[4.2rem] px-2 py-1 text-[15px] ${line.gst === '' && !blank ? 'border-due bg-due-bg' : ''}`} inputMode="decimal" value={line.gst} onChange={(event) => patchLine(line.key, (old) => f.typeGst(old, event.target.value))} />
                    </label>
                    {marginAlerts[line.key] ? <span role="status" className="flex items-center gap-1.5 font-semibold text-due"><Icon name="alert" className="size-4" />{marginAlerts[line.key]}</span> : null}
                  </div>
                  <Cell name="Amount ₹" className={`col-span-6 max-md:items-baseline max-md:justify-between ${blank ? 'max-md:hidden' : 'max-md:flex'} md:col-span-1 md:col-start-4 md:row-start-2 lg:col-start-5 lg:row-start-1`}>
                    <output aria-label={named('Amount')} className="num flex min-h-11.5 items-center justify-end text-[17px] font-semibold max-md:min-h-0">{computed ? formatPaise(computed.line_total_paise) : ''}</output>
                  </Cell>
                  <div className="col-start-6 row-start-1 max-md:pt-6 md:col-start-5 lg:col-start-6">
                    {blank ? null : (
                      <button type="button" aria-label={`Remove line ${i + 1}`} className="grid min-h-11.5 w-full cursor-pointer place-items-center rounded-lg text-muted hover:bg-warn-bg hover:text-warn" onClick={() => setForm((old) => ({ ...old, lines: f.withTrailingBlank(old.lines.filter((other_) => other_.key !== line.key), old.type) }))}>✕</button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>

          {form.type === 'job_work' ? <Lots form={form} onChange={patchReturn} /> : null}

          <section data-place="packing" className="px-5 pt-4.5 pb-5" aria-label="Packing and delivery">
            <Step no={3} done={amounts !== null} note="Optional · ₹0 by default">Packing and delivery</Step>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Packing ₹" hint="Optional · ₹0 if left blank"><input className="field num" inputMode="decimal" placeholder="0" value={form.packing} onChange={(event) => patch({ packing: event.target.value })} /></Field>
              <Field label="Freight ₹" hint={buyerPays ? 'Optional · ₹0 if left blank (on challan only)' : 'Optional · ₹0 if left blank'}><input className="field num" inputMode="decimal" placeholder="0" value={form.freight} onChange={(event) => patch({ freight: event.target.value })} /></Field>
              <Field label="Who pays the freight">
                <select className="field" value={form.freightPaidBy} onChange={(event) => patch({ freightPaidBy: event.target.value === 'buyer_to_pay' ? 'buyer_to_pay' : 'seller' })}>
                  <option value="seller">We pay, add to bill</option><option value="buyer_to_pay">Customer pays the driver</option>
                </select>
              </Field>
              {buyerPays || form.freight.trim() === '' ? null : (
                <label className="flex items-center gap-2.5"><input className="size-5 accent-accent" type="checkbox" checked={form.deliveryTaxable} onChange={(event) => patch({ deliveryTaxable: event.target.checked })} /> GST on freight</label>
              )}
              {mixedRates.length > 1 ? (
                <Field label="GST on charges">
                  <select className="field" value={form.chargesRate} onChange={(event) => patch({ chargesRate: event.target.value })}>
                    <option value="">Highest on the bill</option>
                    {mixedRates.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
                  </select>
                </Field>
              ) : null}
              {showMore ? (
                <>
                  <TransportFields value={f.transportOf(form)} onChange={(transport) => setForm((old) => f.changeTransport(old, transport))} />
                  <Field label="Note on bill" className="sm:col-span-2"><input className="field" maxLength={1000} value={form.notes} onChange={(event) => patch({ notes: event.target.value })} /></Field>
                </>
              ) : (
                <button type="button" className="btn sm:col-span-2 lg:col-span-3" aria-expanded={false} onClick={() => setMoreOpen(true)}>Vehicle, driver, LR, note</button>
              )}
            </div>
          </section>
        </div>

        <aside className="card bill-total overflow-hidden bg-sunken p-0" aria-label="Total">
          <div className="border-b border-line bg-card px-5 pt-4 pb-4.5">
            <p className="small-head">Bill total</p>
            <output aria-label="Bill total" aria-live="polite" className="mt-1 mb-0.5 block text-[36px] leading-tight font-semibold wrap-anywhere" style={{ fontFamily: 'var(--font-display)' }}>{amounts ? formatInr(amounts.grand_total_paise) : '₹ —'}</output>
            <p className="text-[13.5px] text-muted">{amounts ? rupeesInWords(amounts.grand_total_paise) : 'problem' in preview ? preview.problem : ''}</p>
          </div>
          <div className="grid gap-3.5 p-5">
            {amounts ? (
              <div className="grid gap-1.5 text-[15.5px]">
                <Sum label="Items" paise={amounts.subtotal_paise} />
                {amounts.taxable_value_paise === amounts.subtotal_paise ? null : <Sum label="With charges" paise={amounts.taxable_value_paise} />}
                {amounts.igst_paise > 0 ? <Sum label="IGST" paise={amounts.igst_paise} /> : <><Sum label="CGST" paise={amounts.cgst_paise} /><Sum label="SGST" paise={amounts.sgst_paise} /></>}
                {amounts.round_off_paise === 0 ? null : <Sum label="Round-off" paise={amounts.round_off_paise} />}
                {amounts.dc_to_pay_paise > 0 ? <Sum label="Customer pays the driver" paise={amounts.dc_to_pay_paise} /> : null}
              </div>
            ) : null}
            {amounts && 'problem' in preview ? <p className="font-semibold text-warn">{preview.problem}</p> : null}
            {(() => {
              const oldBalancePaise = glance ? decimalToPaise(glance.balance) : form.customer ? decimalToPaise(form.customer.opening_balance) : 0;
              return oldBalancePaise > 0 ? (
                <p className="flex items-center gap-2 rounded-[3px] border-l-[3px] border-due bg-due-bg px-3 py-2 text-sm font-semibold text-due"><Icon name="clock" className="size-[18px]" />Old balance of this customer {formatRupees(oldBalancePaise)}</p>
              ) : null;
            })()}
            <div className="flex items-end gap-2">
              <Field label="Received now ₹" className="flex-1"><input className="field num" inputMode="decimal" value={form.paid} onChange={(event) => patch({ paid: event.target.value })} /></Field>
              {form.paid.trim() === '' ? null : (
                <select aria-label="How it came" className="field w-auto" value={form.paidMode} onChange={(event) => patch({ paidMode: event.target.value })}>
                  <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank</option><option value="cheque">Cheque</option>
                </select>
              )}
            </div>
            {error ? <Notice tone="warn">{error}</Notice> : null}
            <button className="btn btn-primary min-h-13 max-lg:hidden" type="submit" disabled={busy}>{busy ? 'Saving…' : <>Save bill<kbd className="kbd">Ctrl Enter</kbd></>}</button>
            <button className="more-link mx-auto cursor-pointer py-1 text-muted hover:text-warn" type="button" onClick={clear}>Clear</button>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card px-4 py-2.5 side:px-7 lg:hidden">
        {error ? <div className="mb-2"><Notice tone="warn">{error}</Notice></div> : null}
        <div className="flex items-center gap-3">
          <b className="min-w-0 flex-1 text-[26px] leading-tight font-semibold wrap-anywhere" style={{ fontFamily: 'var(--font-display)' }}>{amounts ? formatInr(amounts.grand_total_paise) : '₹ —'}</b>
          <button className="btn btn-primary min-h-12 px-6" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save bill'}</button>
        </div>
      </div>
    </form>
  );
}

const LINE_COLUMNS = 'lg:grid-cols-[minmax(0,1fr)_5.2rem_4.4rem_6rem_6.6rem_2.2rem]';

function Step({ no, done = false, note, children }: { no: number; done?: boolean; note?: string; children: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center gap-2.5">
      <span aria-hidden className={`grid size-6.5 flex-none place-items-center rounded-full border text-[12.5px] font-bold ${done ? 'border-slate bg-slate text-white' : 'border-slate text-slate'}`}>{done ? '✓' : no}</span>
      <h2 className="card-title text-[19px]">{children}</h2>
      {note ? <small className="ml-auto text-[13.5px] text-muted max-side:hidden">{note}</small> : null}
    </div>
  );
}

// Shared with the Classic invoice (classic-invoice.tsx), like AddressBox and Lots below.
export const addLabel = (typed: string): string => `+ Add ‘${typed}’ as new customer`;

/** Rule 46, where it is needed: the bill stays as it is, and the customer gets the address for good. */
export function AddressBox({ customer, engine, onSaved }: { customer: Customer; engine: OfflineEngine | null; onSaved: (customer: Customer) => void }) {
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(): Promise<void> {
    if (busy) return;
    if (address.trim() === '') return setProblem('Type the address');
    setBusy(true);
    const result = await addressSaved(customer, address, engine).catch(() => ({ problem: 'The address could not be kept. Try again.' }));
    setBusy(false);
    if ('customer' in result) onSaved(result.customer);
    else setProblem(result.problem);
  }

  return (
    <div
      className="mt-3 flex flex-wrap items-end gap-2"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        void save();
      }}
    >
      <Field label={`Address of ${customer.name}`} hint="Needed on a bill of ₹50,000 or more" error={problem} className="min-w-64 flex-1">
        <textarea data-place="address" data-enter-skip className="field" rows={2} maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} />
      </Field>
      <button type="button" className="btn mb-7" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save address'}</button>
    </div>
  );
}

/** A named box of a bill line. On a wide screen the names stand once, above the first line. */
function Cell({ name, box, className = '', children }: { name: string; box?: f.LineBox; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`} data-box={box}>
      <span aria-hidden className="mb-1 block text-[13px] font-semibold text-muted lg:hidden">{name}</span>
      {children}
    </div>
  );
}

function Sum({ label, paise }: { label: string; paise: number }) {
  return <div className="flex justify-between gap-3"><span>{label}</span><span className="tabular-nums">{formatPaise(paise)}</span></div>;
}

export function Lots({ form, onChange }: { form: f.BillForm; onChange: (lotId: string, change: Partial<f.FormReturn>) => void }) {
  if (!form.customer) return null;
  return (
    <section className="grid gap-3 px-4.5 pt-4 pb-4.5" aria-label="Customer material going back">
      <h2 className="card-title text-base">Material going back</h2>
      {form.lots.length === 0 ? (
        <p className="text-muted">No material of this customer is here. <Link className="underline" href="/job-work?new">Material came in</Link></p>
      ) : null}
      {form.lots.map((lot) => {
        const entry = form.returns[lot.id] ?? f.blankReturn;
        const after = f.returnBalance(lot, entry);
        const touched = entry.returned !== '' || entry.scrap !== '';
        return (
          <div key={lot.id} className="grid grid-cols-2 items-end gap-2 border-b border-line pb-3 last:border-0 last:pb-0 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr]">
            <div className="col-span-2 self-center sm:col-span-3 lg:col-span-1">
              <p className="font-semibold">Party DC {lot.party_dc_no} · {lot.material_grade}</p>
              <p className="text-sm text-muted">Holding {lot.balance_weight_kg} of {lot.inward_weight_kg} kg</p>
            </div>
            <Field label="Return kg"><input className="field num" inputMode="decimal" aria-label={`Return kg for ${lot.party_dc_no}`} value={entry.returned} onChange={(event) => onChange(lot.id, { returned: event.target.value.trim() })} /></Field>
            <Field label="Scrap kg"><input className="field num" inputMode="decimal" aria-label={`Scrap kg for ${lot.party_dc_no}`} value={entry.scrap} onChange={(event) => onChange(lot.id, { scrap: event.target.value.trim() })} /></Field>
            <Field label="Pieces"><input className="field num" data-enter-skip inputMode="numeric" aria-label={`Pieces for ${lot.party_dc_no}`} value={entry.pieces} onChange={(event) => onChange(lot.id, { pieces: event.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Goods value ₹"><input className="field num" data-enter-skip inputMode="decimal" aria-label={`Goods value for ${lot.party_dc_no}`} value={entry.value} onChange={(event) => onChange(lot.id, { value: event.target.value.trim() })} /></Field>
            <label className="flex min-h-12 items-center gap-2">
              <input className="size-5" data-enter-skip type="checkbox" checked={entry.close} disabled={!touched} onChange={(event) => onChange(lot.id, { close: event.target.checked })} /> Close lot
            </label>
            {touched ? (
              <p className={`col-span-2 text-sm sm:col-span-3 lg:col-span-6 ${after?.over_returned ? 'font-semibold text-warn' : 'text-muted'}`}>
                {after === null ? 'Check the weights' : after.over_returned ? `${after.balance_kg} kg: more than came in` : `Balance after this challan: ${after.balance_kg} kg`}
              </p>
            ) : null}
            {entry.close && after && !after.within_tolerance ? (
              <Field label="Why close with this balance?" className="col-span-2 sm:col-span-3 lg:col-span-6"><input className="field" required minLength={3} maxLength={300} value={entry.reason} onChange={(event) => onChange(lot.id, { reason: event.target.value })} /></Field>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
