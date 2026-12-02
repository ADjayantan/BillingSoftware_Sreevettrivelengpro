'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { PartyList } from '@/components/classic/party-list';
import { enterAdvances } from '@/components/enter-advance';
import { Typeahead } from '@/components/typeahead';
import { api } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import { entryKey, entryProblem, gridLines, removeLine } from '@/lib/classic-entry';
import { altLetter } from '@/lib/classic-keys';
import { lastDateProblem, SAY, type EntryButton } from '@/lib/entry-mode';
import { addDays, taxStateCode } from '@/lib/india';
import { customerDetail, searchCustomers, searchStuds } from '@/lib/master-search';
import { formatInr, formatPaise } from '@/lib/money';
import { productCode } from '@/lib/products';
import { NewCustomer } from './new-customer';
import { SavedBill } from './saved-bill';
import { AddressBox, addLabel, Lots } from './screen';
import { TransportFields } from './transport-fields';
import type { BillEditorState } from './use-bill-editor';

/**
 * The Classic invoice: Durga's Sales Invoice Entry (specs/durga-invoice-plan.md, task 5), drawn
 * from the very editor the new look draws (the billing screen's BillSession), so only the drawing
 * differs. A bill being typed is in New mode: Save, Cancel and Exit; Find, Edit and Delete come
 * with step 2b.
 */
export default function ClassicInvoice({ s, onReopen }: {
  s: BillEditorState;
  onReopen: (form: f.BillForm, error: string) => void;
}) {
  const { form, setForm, patch, patchLine, engine, amounts, bill, preview } = s;
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  /** The line the entry row types into, when it is not the blank line at the end (a double-clicked row). */
  const [asked, setAsked] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [question, setQuestion] = useState<{ text: string; yes: () => void; no?: () => void } | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [transportOpen, setTransportOpen] = useState(false);
  const [lastIssued, setLastIssued] = useState<string | null>(null);
  const entry = entryKey(form, asked);
  const entryLine = form.lines.find((line) => line.key === entry) ?? f.blankLine(entry, form.type);
  const rows = gridLines(form, entry);
  const entryNow = useRef(entry);
  useEffect(() => {
    entryNow.current = entry;
  });
  // The grid keeps its size, as Durga's does, so the tax box stays on the screen: a line put in
  // it scrolls the grid, not the page, to show itself.
  const grid = useRef<HTMLDivElement>(null);
  const shown = useRef(rows.length);
  useEffect(() => {
    if (rows.length > shown.current) grid.current?.scrollTo({ top: grid.current.scrollHeight });
    shown.current = rows.length;
  }, [rows.length]);
  /** The entry row keeps its line from the first change: the form adds a new blank line at once, which must not take over. */
  const typeEntry = (change: (line: f.FormLine) => f.FormLine): void => {
    if (asked === null) setAsked(entry);
    patchLine(entry, change);
  };

  const focus = (selector: string): void => {
    requestAnimationFrame(() => {
      const found = page.current?.querySelector<HTMLElement>(selector);
      const target = found?.matches('input, textarea, select, button') ? found : found?.querySelector<HTMLElement>('input, textarea, select');
      target?.focus();
      if (target instanceof HTMLInputElement && target.type !== 'date') target.select();
    });
  };

  // The shared editor asks for a place; in Classic a line's boxes are those of the entry row.
  const { cursor, latest } = s;
  useEffect(() => {
    const at = cursor?.at;
    if (!at) return;
    if (at.place === 'line') {
      if (at.key !== entryNow.current) setAsked(at.key);
      focus(`[data-entry-box="${at.box}"]`);
    } else focus(at.place === 'customer' && latest.current.newCustomer ? '[data-save]' : `[data-place="${at.place}"]`);
  }, [cursor, latest]);

  // The last bill's date, for Durga's "Check Last Invoice Date": the cloud's list, newest first.
  // Offline it is not known and not checked; the database's own rules stay the last word.
  const { isOffline } = s;
  useEffect(() => {
    if (isOffline) return;
    let left = false;
    void api<{ rows: { invoice_date: string }[] }>('/api/invoices').then((reply) => {
      if (!left && reply.ok) setLastIssued(reply.data.rows[0]?.invoice_date ?? null);
    });
    return () => {
      left = true;
    };
  }, [isOffline]);

  /** Update (or Enter on the last box): the line goes to the grid if it is complete. */
  function commitEntry(): void {
    const problem = entryProblem(entryLine);
    if (problem) {
      setSay(problem.say);
      focus(`[data-entry-box="${problem.box}"]`);
      return;
    }
    setSay(null);
    setAsked(null);
    focus('[data-entry-box="text"]');
  }

  // "Clear this bill?" (Alt+N, Cancel) is asked in Durga's question box, never the browser's.
  const { askWith } = s;
  useEffect(() => {
    askWith((text, yes) => setQuestion({ text, yes: () => { setQuestion(null); yes(); } }));
    return () => askWith(null);
  }, [askWith]);

  // Alt+U is the entry row's Update, as in Durga; its data-alt keeps the Utilities menu away.
  const update = useRef<(() => void) | null>(null);
  useEffect(() => {
    update.current = s.saved ? null : commitEntry;
  });
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (altLetter(event) !== 'u' || !update.current) return;
      event.preventDefault();
      update.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function onEntryKey(event: KeyboardEvent<HTMLElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
    const box = event.target instanceof HTMLElement ? event.target.closest('[data-entry-box]')?.getAttribute('data-entry-box') : null;
    if (box === 'gst' || (box === 'rate' && entryLine.gst !== '')) {
      event.preventDefault();
      commitEntry();
    }
  }

  function askSave(): void {
    const dated = lastDateProblem(form.invoiceDate, lastIssued);
    if (dated) {
      setSay(dated);
      focus('[data-place="date"]');
      return;
    }
    setQuestion({
      text: SAY.saveAsk,
      yes: () => {
        setQuestion(null);
        void s.save();
      },
      no: () => setSay(SAY.notSaved),
    });
  }

  function press(button: EntryButton): void {
    if (button === 'save') askSave();
    else if (button === 'exit') router.push('/home');
    else if (button === 'cancel') s.clear();
  }

  if (s.saved) {
    return (
      <SavedBill
        tempId={form.tempId} engine={engine} issued={s.saved.issued} total={amounts?.grand_total_paise ?? null} onNew={() => void s.startNew()} savedWords={SAY.saved}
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

  const inState = form.customer ? taxStateCode(form.customer) === '33' : true;
  const oneRate = s.mixedRates.length === 1 ? Number(s.mixedRates[0]) : null;
  const half = oneRate === null ? '' : `${oneRate / 2}%`;
  const problem = 'problem' in preview ? preview.problem : null;
  const message = say ?? s.error ?? null;

  return (
    <form
      ref={page} data-billing className="cinv" aria-label="Sales Invoice Entry" onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        askSave();
      }}
    >
      <div className="cinv-left">
        <section className="cbox chead" aria-label="Invoice">
          <div className="crow">
            <label className="clabel" htmlFor="c-type">Invoice Type.</label>
            <select id="c-type" className="cfield w-[8rem]" data-enter-skip value={form.type} onChange={(event) => setForm((old) => f.changeType(old, event.target.value === 'job_work' ? 'job_work' : 'supply'))}>
              <option value="supply">REGULAR</option>
              <option value="job_work">LABOUR</option>
            </select>
            <span className="clabel ml-2">Invoice No.</span>
            <output className="cinvno" title="The number is given when the bill is saved">On Save</output>
            <span className="flex-1" />
            <label className="clabel" htmlFor="c-date">Date</label>
            <span data-place="date">
              <input id="c-date" className="cfield w-[8.75rem]" data-enter-skip type="date" required min={addDays(form.today, -31)} max={form.today} value={form.invoiceDate} onChange={(event) => patch({ invoiceDate: event.target.value || form.today })} />
            </span>
            <label className="clabel" htmlFor="c-due">Due</label>
            <input id="c-due" className="cfield w-[8.75rem]" data-enter-skip type="date" required min={form.invoiceDate} value={f.dueDateOf(form)} onChange={(event) => patch({ dueDate: event.target.value || null })} />
          </div>
          <div className="crow">
            <span className="clabel">Party Name</span>
            <div className="min-w-0 flex-1" data-place="customer">
              {form.newCustomer ? (
                <input className="cfield w-full" aria-label="Customer" data-enter-skip readOnly tabIndex={-1} value={form.newCustomer.name || form.customerText} />
              ) : (
                <Typeahead
                  inputLabel="Customer" autoFocus text={form.customerText} picked={form.customer !== null} search={searchCustomers}
                  add={form.customer ? undefined : { label: addLabel, onAdd: s.openNew }}
                  onText={(customerText) => {
                    if (form.customer) void s.loadLots(null);
                    patch({ customerText, customer: null });
                  }}
                  onPick={(option) => s.pickCustomer(option.value)}
                />
              )}
            </div>
            <label className="clabel" htmlFor="c-po">P.O. No.</label>
            <input id="c-po" className="cfield w-[7.5rem]" data-enter-skip maxLength={40} value={form.poNo} onChange={(event) => patch({ poNo: event.target.value })} />
            {form.poNo.trim() === '' ? null : (
              <input aria-label="P.O. date" className="cfield w-[8.75rem]" data-enter-skip type="date" max={form.today} value={form.poDate} onChange={(event) => patch({ poDate: event.target.value })} />
            )}
          </div>
          {form.customer ? <p className="cnote">{customerDetail(form.customer)}{s.onlyHere === form.customer.id ? ' · new, saved on this device' : ''}</p> : null}
          {form.customer && s.needsAddress ? (
            <AddressBox
              key={form.customer.id} customer={form.customer} engine={engine}
              onSaved={(customer) => {
                const next = { ...latest.current, customer };
                patch({ customer });
                s.setError(null);
                s.putCursor(f.firstUnfinished(next));
              }}
            />
          ) : null}
          {form.newCustomer ? (
            <NewCustomer
              key={form.newCustomer.id} value={form.newCustomer} engine={engine}
              onChange={(newCustomer) => patch({ newCustomer })} onUse={s.takeNew}
              onCancel={() => {
                s.setError(null);
                patch({ newCustomer: null });
                s.putCursor({ place: 'customer' });
              }}
            />
          ) : null}
          {isOffline ? null : (
            <div className="crow">
              <span className="clabel">Say or type</span>
              <input
                aria-label="Say or type the bill" data-enter-skip className="cfield cai flex-1" disabled={s.aiBusy} value={s.aiText}
                placeholder={s.listening ? 'Listening…' : 'Murugan, M8 x 45 MS stud, 200 pieces, 3.10 each'}
                onChange={(event) => s.setAiText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  void s.applyAiQuickFill();
                }}
              />
              <button type="button" className="csmall" aria-label="Speak the bill" disabled={s.aiBusy || s.listening} onClick={s.startVoiceMic}>Mic</button>
              <button type="button" className="csmall" disabled={s.aiBusy || s.aiText.trim() === ''} onClick={() => void s.applyAiQuickFill()}>{s.aiBusy ? 'Filling…' : 'Fill'}</button>
            </div>
          )}
          {s.aiStatus && !isOffline ? <p role="status" className="cnote">{s.aiStatus}</p> : null}
          {engine ? null : <p className="cwarn">This browser cannot keep bills. If the PC stops, an unsaved bill is lost.</p>}
          {s.noCompany ? <p className="cwarn">Bills carry your company details: fill in the Company page first.</p> : null}
        </section>

        <section className="cbox citems" aria-label="Item Details" onKeyDown={onEntryKey}>
          <span className="ccap">Item Details</span>
          <div className="centry" data-line={entry}>
            <div>
              <span className="chead-cap">Order Mode</span>
              <select aria-label="Order Mode" className="cfield" data-enter-skip disabled><option>DIRECT</option></select>
            </div>
            <div data-entry-box="text">
              <span className="chead-cap">Item Code / Description</span>
              <Typeahead
                inputLabel="Item code or description" placeholder={rows.length === 0 ? 'Product name, ID or code' : 'Next item, or Enter for charges'} text={entryLine.text} search={searchStuds}
                onText={(text) => typeEntry((old) => f.typeText(old, text, form.type))}
                onPick={(option) => typeEntry((old) => f.pickStud(old, option.value, form.type))}
                onEmptyEnter={() => {
                  if (!f.isBlank(entryLine) || rows.length === 0) return false;
                  focus('[data-place="packing"]');
                  return true;
                }}
              />
            </div>
            <label data-entry-box="quantity">
              <span className="chead-cap">Quantity</span>
              <input className="cfield cnum" inputMode="decimal" value={entryLine.quantity} onChange={(event) => typeEntry((old) => ({ ...old, quantity: event.target.value.trim() }))} />
            </label>
            <label>
              <span className="chead-cap">Unit</span>
              <select className="cfield" data-enter-skip value={entryLine.unit} onChange={(event) => typeEntry((old) => f.changeUnit(old, event.target.value === 'kg' ? 'kg' : 'pcs', form.type))}>
                <option value="pcs">pcs</option><option value="kg">kg</option>
              </select>
            </label>
            <label data-entry-box="rate">
              <span className="chead-cap">Rate</span>
              <input className="cfield cnum" inputMode="decimal" value={entryLine.rate} onChange={(event) => typeEntry((old) => ({ ...old, rate: event.target.value.trim() }))} />
            </label>
            <label>
              <span className="chead-cap">HSN</span>
              <input className="cfield" data-enter-skip inputMode="numeric" value={entryLine.hsn} onChange={(event) => typeEntry((old) => ({ ...old, hsn: event.target.value.trim() }))} />
            </label>
            <label data-entry-box="gst">
              <span className="chead-cap">GST %</span>
              {/* Enter stops here only while it is empty: a person has to type it. */}
              <input className={`cfield cnum ${entryLine.gst === '' && !f.isBlank(entryLine) ? 'cdue' : ''}`} data-enter-skip={entryLine.gst === '' ? undefined : true} inputMode="decimal" value={entryLine.gst} onChange={(event) => typeEntry((old) => f.typeGst(old, event.target.value))} />
            </label>
            <button type="button" className="cupdate" data-alt="u" onClick={commitEntry}><span><u>U</u>pdate</span></button>
          </div>
          <div className="cgrid" ref={grid}>
            <table className="ctable">
              <thead>
                <tr><th className="w-8">#</th><th className="w-24">Item Code</th><th>Description</th><th className="cnum">Qty</th><th>Unit</th><th className="cnum">Rate</th><th className="cnum">Value</th><th>HSN</th><th className="cnum">GST %</th></tr>
              </thead>
              <tbody>
                {rows.map((line, i) => {
                  const position = s.typedLines.indexOf(line);
                  const computed = position >= 0 ? bill?.detail.lines[position] : undefined;
                  return (
                    <tr
                      key={line.key} tabIndex={0} aria-selected={chosen === line.key}
                      onClick={() => setChosen(line.key)}
                      onDoubleClick={() => {
                        setAsked(line.key);
                        setSay(null);
                        focus('[data-entry-box="quantity"]');
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Delete') {
                          event.preventDefault();
                          setForm((old) => removeLine(old, line.key));
                          setChosen(null);
                        } else if (event.key === 'Enter') {
                          event.preventDefault();
                          setAsked(line.key);
                          focus('[data-entry-box="quantity"]');
                        }
                      }}
                    >
                      <td>{i + 1}</td>
                      <td>{line.stud && line.stud.product_no > 0 ? productCode(line.stud.product_no) : ''}</td>
                      <td>{line.text}{s.marginAlerts[line.key] ? <b className="ctinywarn" title={s.marginAlerts[line.key]}> ⚠ low rate</b> : null}</td>
                      <td className="cnum">{line.quantity}</td>
                      <td>{line.unit}</td>
                      <td className="cnum">{line.rate}</td>
                      <td className="cnum">{computed ? formatPaise(computed.line_total_paise) : ''}</td>
                      <td>{line.hsn}</td>
                      <td className="cnum">{line.gst}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="cfoot">
            <span className="cdelhint">{SAY.deleteKey}</span>
            {message ? <span role="status" className="csay">{message}</span> : <span className="cnote">Double-click a row to change it</span>}
          </div>
        </section>

        {form.type === 'job_work' ? <div className="cbox"><Lots form={form} onChange={s.patchReturn} /></div> : null}

        <section className="cbox ctax" aria-label="Tax Details" data-place="packing">
          <span className="ccap">Tax Details</span>
          <div className="ctaxgrid">
            <div className="ckv">
              <span className="cred">Grand Total</span><output className="cfield cro cnum">{amounts ? formatPaise(amounts.subtotal_paise) : ''}</output>
              <label className="cred" htmlFor="c-pack">Packing</label><input id="c-pack" className="cfield cnum" inputMode="decimal" placeholder="0" value={form.packing} onChange={(event) => patch({ packing: event.target.value })} />
              <label className="cred" htmlFor="c-freight">Freight Amt</label><input id="c-freight" className="cfield cnum" inputMode="decimal" placeholder="0" value={form.freight} onChange={(event) => patch({ freight: event.target.value })} />
              <span className="cred">Taxable Amt</span><output className="cfield cro cnum">{amounts ? formatPaise(amounts.taxable_value_paise) : ''}</output>
            </div>
            <div className="ckv">
              <label htmlFor="c-paidby">Freight by</label>
              <select id="c-paidby" className="cfield" data-enter-skip value={form.freightPaidBy} onChange={(event) => patch({ freightPaidBy: event.target.value === 'buyer_to_pay' ? 'buyer_to_pay' : 'seller' })}>
                <option value="seller">We pay, on bill</option><option value="buyer_to_pay">Customer pays</option>
              </select>
              <label htmlFor="c-paid">Received now</label>
              <div className="flex gap-1.5">
                <input id="c-paid" className="cfield cnum min-w-0 flex-1" inputMode="decimal" value={form.paid} onChange={(event) => patch({ paid: event.target.value })} />
                {form.paid.trim() === '' ? null : (
                  <select aria-label="How it came" className="cfield" value={form.paidMode} onChange={(event) => patch({ paidMode: event.target.value })}>
                    <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank</option><option value="cheque">Cheque</option>
                  </select>
                )}
              </div>
              <span>Transport</span>
              <button type="button" className="csmall text-left" aria-expanded={transportOpen || s.showMore} onClick={() => setTransportOpen((open) => !open)}>
                {f.hasDispatchDetails(form) ? 'Vehicle, driver, LR: filled' : 'Vehicle, driver, LR, note'}
              </button>
              <span className="cstate col-span-2"><span>{inState ? '◉' : '○'} TN Sales</span><span>{inState ? '○' : '◉'} Other State Sales</span></span>
            </div>
            <div>
              {inState ? (
                <div className="cgst">
                  <span>CGST</span><output className="cfield cro cnum">{half}</output><output className="cfield cro cnum">{amounts ? formatPaise(amounts.cgst_paise) : ''}</output>
                  <span>SGST</span><output className="cfield cro cnum">{half}</output><output className="cfield cro cnum">{amounts ? formatPaise(amounts.sgst_paise) : ''}</output>
                </div>
              ) : (
                <div className="cgst cigst">
                  <span>IGST</span><output className="cfield cro cnum">{oneRate === null ? '' : `${oneRate}%`}</output><output className="cfield cro cnum">{amounts ? formatPaise(amounts.igst_paise) : ''}</output>
                </div>
              )}
              <div className="crow justify-end">
                <span className="cred">Rounded Off</span><output className="cfield cro cnum w-[7.5rem]">{amounts && amounts.round_off_paise !== 0 ? formatPaise(amounts.round_off_paise) : ''}</output>
              </div>
              <div className="cnet">
                <b>NET AMOUNT</b>
                <output aria-label="Bill total" aria-live="polite">{amounts ? formatInr(amounts.grand_total_paise) : '₹ —'}</output>
              </div>
              {amounts && problem ? <p className="csay">{problem}</p> : null}
            </div>
          </div>
          {transportOpen || s.showMore ? (
            <div className="ctransport">
              <TransportFields value={f.transportOf(form)} onChange={(transport) => setForm((old) => f.changeTransport(old, transport))} />
              <label className="flex items-center gap-2">Note on bill <input className="cfield flex-1" maxLength={1000} value={form.notes} onChange={(event) => patch({ notes: event.target.value })} /></label>
              {s.buyerPays || form.freight.trim() === '' ? null : (
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.deliveryTaxable} onChange={(event) => patch({ deliveryTaxable: event.target.checked })} /> GST on freight</label>
              )}
            </div>
          ) : null}
        </section>
      </div>

      <ButtonColumn mode="new" onPress={press} busy={s.busy} skip={['n']} />
      <PartyList
        picked={form.customer?.id ?? null}
        onPick={(customer) => {
          s.pickCustomer(customer);
          focus('[data-entry-box="text"]');
        }}
      />
      <ConfirmDialog
        text={question?.text ?? null} onYes={() => question?.yes()}
        onNo={() => {
          setQuestion(null);
          question?.no?.();
        }}
      />
    </form>
  );
}
