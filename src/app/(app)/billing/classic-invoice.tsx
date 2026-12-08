'use client';

import { useRouter } from 'next/navigation';
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { focusLater } from '@/components/classic/focus-later';
import { PartyList } from '@/components/classic/party-list';
import { enterAdvances } from '@/components/enter-advance';
import { LoadOrElse } from '@/components/load-or-else';
import { Typeahead } from '@/components/typeahead';
import { api } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import { entryKey, entryProblem, gridLines, removeLine } from '@/lib/classic-entry';
import { altLetter } from '@/lib/classic-keys';
import { editingWords, findTarget, foundWords, lastDateProblem, newBillMode, SAY, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import { addDays, taxStateCode } from '@/lib/india';
import { customerDetail, searchCustomers, searchStuds } from '@/lib/master-search';
import { decimalToPaise, formatInr, formatPaise } from '@/lib/money';
import { productCode } from '@/lib/products';
import { NewCustomer } from './new-customer';
import { SavedBill } from './saved-bill';
import { AddressBox, addLabel, Lots } from './bill-parts';
import { TransportFields } from './transport-fields';
import type { BillEditorState } from './use-bill-editor';
import { useFoundBill } from './use-found-bill';

// Her list of bills shows only while a bill is looked for, and Find needs the cloud anyway: it loads
// when first shown, so the billing page carries less (/billing ≤ 170 KB, specs/durga-everywhere-plan.md).
const BillList = lazy(() => import('@/components/classic/bill-list').then((list) => ({ default: list.BillList })));

/** What did not happen, in Durga's words, then why when there is a reason. */
const notDone = (words: string, reason: string | null): string => (reason ? `${words}. ${reason}` : words);

const NO_ALERTS: Record<number, string> = {};

/**
 * The Classic invoice: Durga's Sales Invoice Entry (specs/durga-invoice-plan.md). A new bill is drawn
 * from the very editor the new look draws (the billing screen's BillSession), so only the drawing
 * differs. A bill already made (Find, step 2b) is drawn with the same boxes from useFoundBill, which
 * reads, changes and cancels it through the bill's own routes. Durga's modes: Start (an empty new
 * bill, or a bill being looked for), New, Find and Edit.
 */
export default function ClassicInvoice({ s, onReopen }: {
  s: BillEditorState;
  onReopen: (form: f.BillForm, error: string) => void;
}) {
  const found = useFoundBill();
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  /** The Invoice No. box takes a number to find (Find pressed, no bill chosen yet). */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [reason, setReason] = useState('');
  const reasonNow = useRef(reason);
  useEffect(() => {
    reasonNow.current = reason;
  });

  // What the boxes show: the new bill, or the bill found.
  const v = found.form && found.preview
    ? { form: found.form, setForm: found.setForm, patch: found.patch, patchLine: found.patchLine, preview: found.preview, bill: found.bill, amounts: found.amounts, typedLines: found.typedLines, mixedRates: found.mixedRates, buyerPays: found.buyerPays }
    : s;
  const { form, setForm, patch, patchLine, amounts, bill, preview } = v;
  const isFound = found.form !== null;
  const cancelled = (found.doc?.invoice.cancelled_at ?? null) !== null;
  const mode: EntryMode = isFound ? (found.editing ? 'edit' : 'find') : finding ? 'start' : newBillMode(f.isEmptyForm(s.form));
  /** Nothing changes until Edit, as in Durga; nor while a bill is being looked for. */
  const readOnly = mode === 'find' || finding;
  /** A bill already made keeps what GST keeps: its number, date, party and type. */
  const locked = isFound;

  /** The line the entry row types into, when it is not the blank line at the end (a double-clicked row). */
  const [asked, setAsked] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [question, setQuestion] = useState<{ text: string; yes: () => void; no?: () => void; reason?: boolean } | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [transportOpen, setTransportOpen] = useState(false);
  const [lastIssued, setLastIssued] = useState<string | null>(null);
  const entry = entryKey(form, asked);
  const entryLine = form.lines.find((line) => line.key === entry) ?? f.blankLine(entry, form.type);
  /** What the entry row shows: on a found bill, before Edit, nothing (not the blank line's HSN or carried GST %). */
  const shownEntry = mode === 'find' ? { ...entryLine, text: '', quantity: '', rate: '', hsn: '', gst: '' } : entryLine;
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

  const focus = (selector: string): void =>
    focusLater(
      () => {
        const place = page.current?.querySelector<HTMLElement>(selector);
        return place?.matches('input, textarea, select, button') ? place : place?.querySelector<HTMLElement>('input, textarea, select');
      },
      (target) => {
        if (target instanceof HTMLInputElement && target.type !== 'date') target.select();
      },
    );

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

  // Alt+U is the entry row's Update, as in Durga; its data-alt keeps the Utilities menu away. In
  // Edit, with nothing typed in the entry row, it is the column's Update: the bill itself.
  const update = useRef<(() => void) | null>(null);
  useEffect(() => {
    update.current = s.saved || readOnly ? null : mode === 'edit' && f.isBlank(entryLine) ? askUpdate : commitEntry;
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

  /** Back to an empty new bill: Durga's Start. */
  function backToNew(): void {
    found.close();
    setFinding(false);
    setFindText('');
    setListQuery('');
    setAsked(null);
    setChosen(null);
    setSay(null);
    setTransportOpen(false);
    focus('[data-place="customer"]');
  }

  function openFind(): void {
    if (isOffline) return setSay(SAY.needsInternet);
    found.close();
    setFinding(true);
    setFindText('');
    setListQuery('');
    setSay(null);
    focus('#c-find');
  }

  function showFound(number: string): void {
    setFinding(false);
    setFindText('');
    setAsked(null);
    setChosen(null);
    setTransportOpen(false);
    setSay(foundWords(number));
    // Edit next, as in Durga; a cancelled bill has only Print.
    focus('[data-alt="e"], [data-alt="p"]');
  }

  async function findNumber(): Promise<void> {
    const target = findTarget(findText, s.form.today);
    if (!target) return setSay(SAY.enterNumber);
    if ('search' in target) {
      setListQuery(target.search);
      return setSay(null);
    }
    const done = await found.find(target.number);
    if (done.ok) showFound(target.number);
    else setSay(done.say);
  }

  async function openFromList(id: string, number: string): Promise<void> {
    if (found.editing) return setSay(SAY.finishEdit);
    const done = await found.open(id);
    if (done.ok) showFound(number);
    else setSay(done.say);
  }

  function startEdit(): void {
    if (!found.doc) return;
    if (isOffline) return setSay(SAY.needsInternet);
    found.edit();
    setSay(editingWords(found.doc.invoice.invoice_no));
    focus('[data-entry-box="text"]');
  }

  function askUpdate(): void {
    setQuestion({
      text: SAY.updateAsk,
      yes: () => {
        setQuestion(null);
        void found.update().then((done) => {
          setAsked(null);
          setSay(done.ok ? SAY.modified : notDone(SAY.notModified, done.say));
        });
      },
      no: () => setSay(SAY.notModified),
    });
  }

  /** Delete cancels: a GST bill keeps its number, with the reason. */
  function askDelete(): void {
    if (isOffline) return setSay(SAY.needsInternet);
    setReason('');
    setQuestion({
      text: SAY.deleteAsk,
      reason: true,
      yes: () => {
        const why = reasonNow.current.trim();
        setQuestion(null);
        void found.cancel(why).then((done) => setSay(done.ok ? SAY.cancelled : notDone(SAY.notCancelled, done.say)));
      },
      no: () => setSay(SAY.notCancelled),
    });
  }

  /** The three copies of Rule 48, on A4; A5 is one click on the print page. */
  function askPrint(): void {
    const id = found.doc?.invoice.id;
    if (!id) return;
    if (isOffline) return setSay(SAY.needsInternet);
    setQuestion({
      text: SAY.printAsk,
      yes: () => {
        setQuestion(null);
        router.push(`/invoices/${id}/print?paper=a4&docs=invoice&copies=all`);
      },
    });
  }

  function press(button: EntryButton): void {
    if (button === 'exit') router.push('/home');
    else if (button === 'new') backToNew();
    else if (button === 'find') openFind();
    else if (button === 'save') askSave();
    else if (button === 'edit') startEdit();
    else if (button === 'update') askUpdate();
    else if (button === 'delete') askDelete();
    else if (button === 'print') askPrint();
    else if (found.editing) {
      // Cancel in Edit: the bill as it was, nothing sent.
      found.stopEditing();
      setAsked(null);
      setSay(found.doc ? foundWords(found.doc.invoice.invoice_no) : null);
    } else if (isFound || finding) backToNew();
    else s.clear();
  }

  if (s.saved) {
    return (
      <SavedBill
        tempId={s.form.tempId} engine={s.engine} issued={s.saved.issued} total={s.amounts?.grand_total_paise ?? null} onNew={() => void s.startNew()} savedWords={SAY.saved}
        onRejected={async (message) => {
          await s.engine?.reopen(s.form.tempId);
          onReopen(s.form, message);
        }}
        onFixCustomer={async (customer, message) => {
          await s.engine?.reopen(s.form.tempId);
          onReopen({ ...s.form, customer: null, customerText: customer.name, newCustomer: customer }, message);
        }}
      />
    );
  }

  const inState = form.customer ? taxStateCode(form.customer) === '33' : true;
  const oneRate = v.mixedRates.length === 1 ? Number(v.mixedRates[0]) : null;
  const half = oneRate === null ? '' : `${oneRate / 2}%`;
  const problem = 'problem' in preview ? preview.problem : null;
  const alerts = isFound ? NO_ALERTS : s.marginAlerts;
  const message = say ?? (isFound ? null : s.error) ?? null;
  const showsTransport = transportOpen || (!isFound && f.hasDispatchDetails(s.form));

  return (
    <form
      ref={page} data-billing className="cinv" aria-label="Sales Invoice Entry" onKeyDown={enterAdvances} data-finding={finding ? '' : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === 'edit') askUpdate();
        else if (mode === 'new') askSave();
      }}
    >
      <div className="cinv-left">
        <section className="cbox chead" aria-label="Invoice">
          <div className="crow">
            <label className="clabel" htmlFor="c-type">Invoice Type.</label>
            <select id="c-type" className="cfield w-[7rem]" data-enter-skip disabled={readOnly || locked} value={form.type} onChange={(event) => setForm((old) => f.changeType(old, event.target.value === 'job_work' ? 'job_work' : 'supply'))}>
              <option value="supply">REGULAR</option>
              <option value="job_work">LABOUR</option>
            </select>
            <span className="clabel ml-2">Invoice No.</span>
            {finding ? (
              <input
                id="c-find" className="cfield cinvno-in" aria-label="Invoice No." placeholder="No. or party" data-enter-skip autoComplete="off" value={findText}
                onChange={(event) => setFindText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void findNumber();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    backToNew();
                  }
                }}
              />
            ) : (
              <output className="cinvno" title={isFound ? undefined : 'The number is given when the bill is saved'}>{found.doc?.invoice.invoice_no ?? 'On Save'}</output>
            )}
            <span className="flex-1" />
            <label className="clabel" htmlFor="c-date">Date</label>
            <span data-place="date">
              <input id="c-date" className="cfield w-[8.5rem]" data-enter-skip type="date" required disabled={readOnly || locked} min={addDays(form.today, -31)} max={form.today} value={form.invoiceDate} onChange={(event) => patch({ invoiceDate: event.target.value || form.today })} />
            </span>
            <label className="clabel" htmlFor="c-due">Due</label>
            <input id="c-due" className="cfield w-[8.5rem]" data-enter-skip type="date" required disabled={readOnly} min={form.invoiceDate} value={f.dueDateOf(form)} onChange={(event) => patch({ dueDate: event.target.value || null })} />
          </div>
          <div className="crow">
            <span className="clabel">Party Name</span>
            <div className="min-w-0 flex-1" data-place="customer">
              {isFound || form.newCustomer ? (
                <input className="cfield w-full" aria-label="Customer" data-enter-skip readOnly tabIndex={-1} disabled={isFound} value={form.newCustomer?.name || form.customerText} />
              ) : (
                <Typeahead
                  inputLabel="Customer" autoFocus text={form.customerText} picked={form.customer !== null} search={searchCustomers} disabled={readOnly}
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
            <input id="c-po" className="cfield w-[7.5rem]" data-enter-skip disabled={readOnly} maxLength={40} value={form.poNo} onChange={(event) => patch({ poNo: event.target.value })} />
            {form.poNo.trim() === '' ? null : (
              <input aria-label="P.O. date" className="cfield w-[8.5rem]" data-enter-skip type="date" disabled={readOnly} max={form.today} value={form.poDate} onChange={(event) => patch({ poDate: event.target.value })} />
            )}
          </div>
          {form.customer ? <p className="cnote">{customerDetail(form.customer)}{!isFound && s.onlyHere === form.customer.id ? ' · new, saved on this device' : ''}</p> : null}
          {cancelled ? <p className="cwarn">✕ Cancelled{found.doc?.invoice.cancellation_reason ? `: ${found.doc.invoice.cancellation_reason}` : ''}</p> : null}
          {!isFound && form.customer && s.needsAddress ? (
            <AddressBox
              key={form.customer.id} customer={form.customer} engine={s.engine}
              onSaved={(customer) => {
                const next = { ...latest.current, customer };
                patch({ customer });
                s.setError(null);
                s.putCursor(f.firstUnfinished(next));
              }}
            />
          ) : null}
          {!isFound && form.newCustomer ? (
            <NewCustomer
              key={form.newCustomer.id} value={form.newCustomer} engine={s.engine}
              onChange={(newCustomer) => patch({ newCustomer })} onUse={s.takeNew}
              onCancel={() => {
                s.setError(null);
                patch({ newCustomer: null });
                s.putCursor({ place: 'customer' });
              }}
            />
          ) : null}
          {isOffline || isFound || finding ? null : (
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
          {s.aiStatus && !isOffline && !isFound ? <p role="status" className="cnote">{s.aiStatus}</p> : null}
          {s.engine || isFound ? null : <p className="cwarn">This browser cannot keep bills. If the PC stops, an unsaved bill is lost.</p>}
          {s.noCompany && !isFound ? <p className="cwarn">Bills carry your company details: fill in the Company page first.</p> : null}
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
                inputLabel="Item code or description" placeholder={rows.length === 0 ? 'Product name, ID or code' : 'Next item, or Enter for charges'} text={shownEntry.text} search={isFound ? searchStuds : s.searchGoods} disabled={readOnly}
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
              <input className="cfield cnum" inputMode="decimal" disabled={readOnly} value={shownEntry.quantity} onChange={(event) => typeEntry((old) => ({ ...old, quantity: event.target.value.trim() }))} />
            </label>
            <label>
              <span className="chead-cap">Unit</span>
              <select className="cfield" data-enter-skip disabled={readOnly} value={entryLine.unit} onChange={(event) => typeEntry((old) => f.changeUnit(old, event.target.value === 'kg' ? 'kg' : 'pcs', form.type))}>
                <option value="pcs">pcs</option><option value="kg">kg</option>
              </select>
            </label>
            <label data-entry-box="rate">
              <span className="chead-cap">Rate</span>
              <input className="cfield cnum" inputMode="decimal" disabled={readOnly} value={shownEntry.rate} onChange={(event) => typeEntry((old) => ({ ...old, rate: event.target.value.trim() }))} />
            </label>
            <label>
              <span className="chead-cap">HSN</span>
              <input className="cfield" data-enter-skip inputMode="numeric" disabled={readOnly} value={shownEntry.hsn} onChange={(event) => typeEntry((old) => ({ ...old, hsn: event.target.value.trim() }))} />
            </label>
            <label data-entry-box="gst">
              <span className="chead-cap">GST %</span>
              {/* Enter stops here only while it is empty: a person has to type it. */}
              <input className={`cfield cnum ${entryLine.gst === '' && !f.isBlank(entryLine) ? 'cdue' : ''}`} data-enter-skip={entryLine.gst === '' ? undefined : true} inputMode="decimal" disabled={readOnly} value={shownEntry.gst} onChange={(event) => typeEntry((old) => f.typeGst(old, event.target.value))} />
            </label>
            <button type="button" className="cupdate" data-alt="u" disabled={readOnly} onClick={commitEntry}><span><u>U</u>pdate</span></button>
          </div>
          <div className="cgrid" ref={grid}>
            <table className="ctable">
              <thead>
                <tr><th className="w-8">#</th><th className="w-24">Item Code</th><th>Description</th><th className="cnum">Qty</th><th>Unit</th><th className="cnum">Rate</th><th className="cnum">Value</th><th>HSN</th><th className="cnum">GST %</th></tr>
              </thead>
              <tbody>
                {rows.map((line, i) => {
                  const position = v.typedLines.indexOf(line);
                  const computed = position >= 0 ? bill?.detail.lines[position] : undefined;
                  return (
                    <tr
                      key={line.key} tabIndex={0} aria-selected={chosen === line.key}
                      onClick={() => setChosen(line.key)}
                      onDoubleClick={() => {
                        if (readOnly) return setSay(SAY.editFirst);
                        setAsked(line.key);
                        setSay(null);
                        focus('[data-entry-box="quantity"]');
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== 'Delete' && event.key !== 'Enter') return;
                        event.preventDefault();
                        if (readOnly) return setSay(SAY.editFirst);
                        if (event.key === 'Delete') {
                          setForm((old) => removeLine(old, line.key));
                          setChosen(null);
                        } else {
                          setAsked(line.key);
                          focus('[data-entry-box="quantity"]');
                        }
                      }}
                    >
                      <td>{i + 1}</td>
                      <td>{line.stud && line.stud.product_no > 0 ? productCode(line.stud.product_no) : ''}</td>
                      <td>{line.text}{alerts[line.key] ? <b className="ctinywarn" title={alerts[line.key]}> ⚠ low rate</b> : null}</td>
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

        {form.type === 'job_work' && !isFound ? <div className="cbox"><Lots form={form} onChange={s.patchReturn} /></div> : null}

        <section className="cbox ctax" aria-label="Tax Details" data-place="packing">
          <span className="ccap">Tax Details</span>
          <div className="ctaxgrid">
            <div className="ckv">
              <span className="cred">Grand Total</span><output className="cfield cro cnum">{amounts ? formatPaise(amounts.subtotal_paise) : ''}</output>
              <label className="cred" htmlFor="c-pack">Packing</label><input id="c-pack" className="cfield cnum" inputMode="decimal" placeholder="0" disabled={readOnly} value={form.packing} onChange={(event) => patch({ packing: event.target.value })} />
              <label className="cred" htmlFor="c-freight">Freight Amt</label><input id="c-freight" className="cfield cnum" inputMode="decimal" placeholder="0" disabled={readOnly} value={form.freight} onChange={(event) => patch({ freight: event.target.value })} />
              <span className="cred">Taxable Amt</span><output className="cfield cro cnum">{amounts ? formatPaise(amounts.taxable_value_paise) : ''}</output>
            </div>
            <div className="ckv">
              <label htmlFor="c-paidby">Freight by</label>
              <select id="c-paidby" className="cfield" data-enter-skip disabled={readOnly} value={form.freightPaidBy} onChange={(event) => patch({ freightPaidBy: event.target.value === 'buyer_to_pay' ? 'buyer_to_pay' : 'seller' })}>
                <option value="seller">We pay, on bill</option><option value="buyer_to_pay">Customer pays</option>
              </select>
              {isFound ? (
                <>
                  {/* Money received is recorded on the bill's page (receipts), not by Edit. */}
                  <span>Received</span><output className="cfield cro cnum">{formatPaise(decimalToPaise(found.doc?.invoice.amount_paid ?? '0'))}</output>
                </>
              ) : (
                <>
                  <label htmlFor="c-paid">Received now</label>
                  <div className="flex gap-1.5">
                    <input id="c-paid" className="cfield cnum min-w-0 flex-1" inputMode="decimal" disabled={readOnly} value={form.paid} onChange={(event) => patch({ paid: event.target.value })} />
                    {form.paid.trim() === '' ? null : (
                      <select aria-label="How it came" className="cfield" value={form.paidMode} onChange={(event) => patch({ paidMode: event.target.value })}>
                        <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank</option><option value="cheque">Cheque</option>
                      </select>
                    )}
                  </div>
                </>
              )}
              {/* A bill already made keeps its dispatch (the challan's own screen); its note can change. */}
              <span>{isFound ? 'Note' : 'Transport'}</span>
              <button type="button" className="csmall text-left" disabled={readOnly} aria-expanded={showsTransport} onClick={() => setTransportOpen((open) => !open)}>
                {isFound ? 'Note on bill' : f.hasDispatchDetails(form) ? 'Vehicle, driver, LR: filled' : 'Vehicle, driver, LR, note'}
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
          {showsTransport ? (
            <div className="ctransport">
              {isFound ? null : <TransportFields value={f.transportOf(form)} onChange={(transport) => setForm((old) => f.changeTransport(old, transport))} />}
              <label className="flex items-center gap-2">Note on bill <input className="cfield flex-1" maxLength={1000} disabled={readOnly} value={form.notes} onChange={(event) => patch({ notes: event.target.value })} /></label>
              {v.buyerPays || form.freight.trim() === '' ? null : (
                <label className="flex items-center gap-2"><input type="checkbox" disabled={readOnly} checked={form.deliveryTaxable} onChange={(event) => patch({ deliveryTaxable: event.target.checked })} /> GST on freight</label>
              )}
            </div>
          ) : null}
        </section>
      </div>

      <ButtonColumn mode={mode} cancelled={cancelled} onPress={press} busy={s.busy || found.busy} skip={mode === 'edit' ? ['n', 'u'] : ['n']} />
      {finding || isFound ? (
        <LoadOrElse fallback={<p className="csay" role="alert">{SAY.needsInternet}</p>}>
          <Suspense>
            <BillList
              query={listQuery} onQuery={setListQuery} picked={found.doc?.invoice.id ?? null} today={s.form.today}
              onPick={(row) => void openFromList(row.id, row.invoice_no)}
            />
          </Suspense>
        </LoadOrElse>
      ) : (
        <PartyList
          picked={form.customer?.id ?? null}
          onPick={(customer) => {
            s.pickCustomer(customer);
            focus('[data-entry-box="text"]');
          }}
        />
      )}
      <ConfirmDialog
        text={question?.text ?? null} onYes={() => question?.yes()}
        onNo={() => {
          setQuestion(null);
          question?.no?.();
        }}
        field={question?.reason ? { label: SAY.whyCancel, value: reason, onChange: setReason } : undefined}
      />
    </form>
  );
}
