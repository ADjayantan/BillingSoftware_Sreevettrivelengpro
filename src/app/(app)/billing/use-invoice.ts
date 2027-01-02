'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cursorTo } from '@/components/classic/focus-later';
import { useAltButtons } from '@/components/classic/use-alt-buttons';
import { usePending } from '@/components/classic/use-pending';
import { useAltN } from '@/components/use-alt-n';
import { api } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import * as e from '@/lib/classic-entry';
import { editingWords, findTarget, foundWords, newBillMode, SAY, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import { groupItems, searchStuds, type Option, type OptionPage } from '@/lib/master-search';
import { paiseToDecimal } from '@/lib/money';
import { pendingLeft, pendingMatches, pendingOption } from '@/lib/pending';
import type { FoundBill } from '@/lib/schemas/home';
import type { Customer, StudItem } from '@/lib/schemas/masters';
import type { PendingRow } from '@/lib/schemas/orders';
import type { BillEditorState, Issued } from './use-bill-editor';
import { useFoundBill } from './use-found-bill';

const { BILL_SAY } = e;

/** Durga's question. */
interface Question {
  text: string;
  yes: () => void;
  no: () => void;
  /** It also asks for a reason. */
  asksWhy?: boolean;
}

/** Where each box is: the find boxes are inputs inside their places, and tax starts at the first applicable rate. */
const BOX: Record<string, string> = {
  party: '[data-place="party"] input', newParty: '[data-save]', address: '[data-place="address"]', code: '[data-place="item"] input', tax: '[data-box="cgst"]:enabled, [data-box="igst"]:enabled',
};
const cursorOn = (box: string): void => cursorTo(BOX[box] ?? `[data-box="${box}"]`);
const FIRST_PENDING = '.cpend tbody tr';

/** What did not happen, in Durga's words, then why when there is a reason. */
const notDone = (words: string, reason: string | null): string => (reason ? `${words}. ${reason}` : words);

const productOf = (line: f.FormLine): string | null => line.stud?.id ?? line.savedStudId ?? null;

/**
 * How Durga's Sales Invoice works (specs/durga-invoice-plan.md, specs/durga-order-plan.md): her modes (Start, New,
 * Find, Edit), the party, the Order Modes and what is pending in them, Save, Find, Edit and Delete. A
 * new bill is the editor's (use-bill-editor.ts); a bill already made is use-found-bill.ts's, drawn with
 * the same boxes. What is drawn: invoice-head.tsx, invoice-items.tsx, invoice-tax.tsx.
 */
export function useInvoice(s: BillEditorState) {
  const found = useFoundBill();
  const router = useRouter();
  /** Find pressed, no bill chosen yet: the number box takes a number or a party. */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  /** Raised when a bill was changed or cancelled, so the list shows it. */
  const [listTurn, setListTurn] = useState(0);
  /** The words in Party Code while no party is chosen; Party Name's are the bill's own. */
  const [partyCode, setPartyCode] = useState('');
  /** The line the entry row types into, when it is not the blank one at the end. */
  const [asked, setAsked] = useState<number | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  /** Durga's Rate Generation, of this item. */
  const [rateOf, setRateOf] = useState<StudItem | null>(null);
  /** The tax box was asked for before anything was typed: it takes the list's place. */
  const [taxOpen, setTaxOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [reason, setReason] = useState('');
  /** The reason as it is now: the question's Yes was drawn before it was typed. */
  const why = useRef('');
  const [say, setSay] = useState<string | null>(s.said);
  const [lastIssued, setLastIssued] = useState<string | null>(null);

  // What the boxes show: the new bill, or the bill found.
  const v = found.form && found.preview
    ? { form: found.form, setForm: found.setForm, patch: found.patch, patchLine: found.patchLine, preview: found.preview, bill: found.bill }
    : { form: s.form, setForm: s.setForm, patch: s.patch, patchLine: s.patchLine, preview: s.preview, bill: s.bill };
  const { form } = v;
  const isFound = found.form !== null;
  const { isOffline } = s;
  const today = s.form.today;
  const cancelled = (found.doc?.invoice.cancelled_at ?? null) !== null;
  const busy = s.busy || s.aiBusy || !!s.aiChoice || found.busy;
  const mode: EntryMode = isFound ? (found.editing ? 'edit' : 'find') : finding ? 'find' : newBillMode(f.isEmptyForm(s.form));
  /** A bill shown or looked for, or one on its way: nothing is typed. */
  const shut = mode === 'find' || busy;

  const entry = e.entryKey(form, asked);
  const typedLine = form.lines.find((line) => line.key === entry) ?? f.blankLine(entry, form.type);
  /** On a bill found the entry row is empty until Edit: not the blank line's Ref No and GST %. */
  const line = mode === 'find' ? { ...f.blankLine(entry, form.type), hsn: '' } : typedLine;
  const rows = e.gridLines(form, entry);
  const lineTyped = !f.isBlank(typedLine) || typedLine.code.trim() !== '';

  // ---- What is pending ------------------------------------------------------

  const ordering = !shut && typedLine.mode !== 'DIRECT';
  const pending = usePending(
    ordering ? (form.customer?.id ?? null) : null, typedLine.mode === 'ORDER' ? 'ORDER' : 'DC', found.doc?.invoice.id ?? null, BILL_SAY.pendingNeedsInternet,
  );
  const pendingRows = pendingLeft(pending.rows ?? [], e.heldSources(form, entry));
  const showsPending = ordering && form.customer !== null && pendingOpen;

  // ---- The cursor -----------------------------------------------------------

  // The party first, as in Durga.
  useEffect(() => {
    if (s.said) cursorTo('[data-alt="n"]');
    else cursorOn('party');
  }, [s.said]);

  // The editor asks for a place (a new customer saved, the bill refused): a line's boxes are the entry row's.
  const { cursor, latest } = s;
  const entryNow = useRef(entry);
  useEffect(() => {
    entryNow.current = entry;
  });
  useEffect(() => {
    const at = cursor?.at;
    if (!at) return;
    const bill = latest.current;
    if (at.place === 'customer') cursorOn(bill.newCustomer ? 'newParty' : 'party');
    else if (at.place !== 'line') cursorOn(at.place === 'address' ? 'address' : 'discount');
    else {
      if (at.key !== entryNow.current) setAsked(at.key);
      cursorOn(bill.lines.every(f.isBlank) ? 'mode' : at.box === 'text' ? 'code' : at.box === 'gst' ? 'tax' : at.box);
    }
  }, [cursor, latest]);

  function goTo(place: e.SavePlace): void {
    if (place.at === 'line') setAsked(place.key);
    cursorOn(place.at === 'line' ? place.box : place.at);
  }

  // ---- The last bill's date, and the editor's own question --------------------

  // For Durga's "Check Last Invoice Date": the cloud's list, newest first. Offline it is not known and
  // not checked; the database's own rules stay the last word.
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

  function ask(text: string, yes: () => void, no: () => void = () => undefined, asksWhy = false): void {
    const closing = (then: () => void) => () => {
      setQuestion(null);
      then();
    };
    setQuestion({ text, yes: closing(yes), no: closing(no), asksWhy });
  }

  // "Clear this bill?" (Alt+N, Cancel) is asked in Durga's question box, never the browser's.
  const { askWith } = s;
  useEffect(() => {
    askWith((text, yes) => setQuestion({ text, yes: () => { setQuestion(null); yes(); }, no: () => setQuestion(null) }));
    return () => askWith(null);
  }, [askWith]);

  // A bill being changed is not dropped for a new one.
  useAltN(() => {
    if (busy) return;
    if (s.saved) void s.startNew();
    else if (found.editing) setSay(SAY.finishEdit);
    else newInvoice();
  });
  useAltButtons();

  // ---- The party ------------------------------------------------------------

  function pickParty(customer: Customer): void {
    const lost = f.takeCustomer(form, customer).lines.length < form.lines.length;
    s.pickCustomer(customer);
    setPartyCode('');
    setSay(lost ? BILL_SAY.otherParty : null);
    cursorOn('mode');
  }

  /** Words typed over a party: it is no longer chosen, and its other box empties. */
  function typeParty(box: 'code' | 'name', text: string): void {
    if (form.customer) void s.loadLots(null);
    setPartyCode(box === 'code' ? text : '');
    s.patch({ customer: null, customerText: box === 'name' ? text : form.customer ? '' : form.customerText });
  }

  /** The list beside the screen: the party of a new bill, or whose bills to find. */
  function pickFromList(customer: Customer): void {
    if (isFound || busy) return;
    if (!finding) return pickParty(customer);
    setFindText(customer.party_code ?? customer.name);
    cursorTo('#g-no');
  }

  // ---- The entry row --------------------------------------------------------

  /** The entry row keeps its line from the first change: the form adds a new blank line at once, which must not take over. */
  function typeEntry(change: (old: f.FormLine) => f.FormLine): void {
    if (asked === null) setAsked(entry);
    v.patchLine(entry, change);
  }

  function chooseMode(next: f.OrderMode): void {
    typeEntry((old) => e.typeMode(old, next, form.type));
    setPendingOpen(next !== 'DIRECT');
    setSay(next !== 'DIRECT' && !form.customer ? BILL_SAY.party : null);
  }

  const priced =
    form.customer && /^\d{4}-\d{2}-\d{2}$/.test(form.invoiceDate)
      ? { id: form.customer.id, on: form.invoiceDate }
      : null;
  const search = isFound ? (q: string) => searchStuds(q, priced) : s.searchGoods;
  const searchItems = async (q: string, group?: string): Promise<Option<StudItem | PendingRow>[] | OptionPage<StudItem | PendingRow>> => {
    if (typedLine.mode !== 'DIRECT') return pendingMatches(pendingRows, typedLine.refNo, q).map(pendingOption);
    return group ? groupItems(q, group, priced) : search(q);
  };

  function pickItem(item: StudItem | PendingRow): void {
    if ('source_id' in item) takeRow(item);
    else typeEntry((old) => f.pickStud(old, item, form.type));
    setSay(null);
    cursorOn('quantity');
  }

  /** A pending line in the entry row; then its product, for the weight of its pieces, its size and the low-rate warning. */
  function takeRow(row: PendingRow): void {
    const party = form.customer?.id;
    if (party === undefined) return;
    typeEntry((old) => e.takePending(old, row, party, form.type));
    const { patchLine } = v;
    void searchStuds(row.item_code).then((options) => {
      const stud = options.find(({ value }) => value.id === row.stud_item_id)?.value;
      if (stud) patchLine(entry, (old) => (old.source?.id === row.source_id ? { ...old, stud } : old));
    });
  }

  function openPending(id: string): void {
    const row = pendingRows.find(({ source_id }) => source_id === id);
    if (row) pickItem(row);
  }

  /** What the entry row still lacks is said, and the cursor goes there; true when the line is whole. */
  function lineWhole(): boolean {
    const problem = typedLine.mode !== 'DIRECT' && !form.customer ? { box: 'party', say: BILL_SAY.party } : e.entryProblem(typedLine, form.lines, pending.rows);
    if (!problem) return true;
    setSay(problem.say);
    cursorOn(problem.box);
    return false;
  }

  /** The item's Update (or Enter on Rate): the line goes to the grid; then the next pending one, or the tax box after the last. */
  function putLine(): void {
    if (shut || !lineWhole()) return;
    setAsked(null);
    setRateOf(null);
    setSay(null);
    const left = pendingLeft(pending.rows ?? [], form.lines.map(({ source }) => source?.id));
    if (typedLine.mode === 'DIRECT') cursorOn('code');
    else if (left.length === 0) openTax();
    else if (pendingOpen) cursorTo(FIRST_PENDING);
    else cursorOn('code');
  }

  /** The Delete key on a row of the grid, or the item's Delete for the one in the entry row. */
  function removeLine(key: number): void {
    if (busy) return;
    if (shut) return setSay(SAY.editFirst);
    v.setForm((old) => e.removeLine(old, key));
    if (key === entry) setAsked(null);
    setRateOf(null);
    setSay(null);
    cursorOn('code');
  }

  /** A row of the grid back in the entry row. */
  function openLine(key: number): void {
    if (busy) return;
    if (shut) return setSay(SAY.editFirst);
    setAsked(key);
    setRateOf(null);
    setSay(null);
    cursorOn('quantity');
  }

  /** Enter on an empty Item Code: no more items, or the first of those that are pending. */
  function noMoreItems(): boolean {
    if (lineTyped) return false;
    if (rows.length > 0) openTax();
    else if (showsPending && pendingRows.length > 0) cursorTo(FIRST_PENDING);
    else return false;
    return true;
  }

  // ---- Rate Generation ------------------------------------------------------

  const rateBox = !shut && rateOf && rateOf.id === productOf(typedLine) ? rateOf : null;

  async function openRate(): Promise<void> {
    const id = productOf(typedLine);
    if (id === null) {
      setSay(SAY.checkItem);
      return cursorOn('code');
    }
    const stud = typedLine.stud ?? (await searchStuds(typedLine.code)).find(({ value }) => value.id === id)?.value;
    if (!stud?.length_mm) return setSay(stud ? BILL_SAY.noLength : SAY.needsInternet);
    setSay(null);
    setPendingOpen(false);
    setRateOf(stud);
    cursorOn('rateSize');
  }

  function closeRate(): void {
    setRateOf(null);
    cursorOn('rate');
  }

  /** Rate Generation's Modify: its new rate on the line. */
  function takeRate(paise: number | null): void {
    if (paise === null) {
      setSay(SAY.enterRate);
      return cursorOn('rateSize');
    }
    typeEntry((old) => ({ ...old, rate: paiseToDecimal(paise) }));
    setSay(null);
    closeRate();
  }

  /** Escape: what lies over the grid goes, Rate Generation first. */
  function closeBoxes(): void {
    if (rateBox) return closeRate();
    if (!showsPending) return;
    setPendingOpen(false);
    cursorOn('code');
  }

  /** Durga's Tax: the tax box, in the list's place, and nothing over the grid. */
  function openTax(): void {
    setTaxOpen(true);
    setPendingOpen(false);
    setRateOf(null);
    cursorOn('discount');
  }

  /** The small button of the tax box: StudFlow's own boxes under Durga's, which a small window has below its edge. */
  function toggleExtras(): void {
    setExtrasOpen(!extrasOpen);
    if (extrasOpen) return;
    requestAnimationFrame(() => document.querySelector('.csi-extras')?.scrollIntoView({ block: 'nearest' }));
    cursorTo('#c-due');
  }

  // ---- Save and Update ------------------------------------------------------

  /** The bill may go; else what it lacks is said, and the cursor is there. */
  function ready(): boolean {
    if (lineTyped && !lineWhole()) return false;
    const problem = e.saveProblem(form, { isNew: !isFound, lastIssued });
    if (problem) {
      setSay(problem.say);
      goTo(problem.place);
      return false;
    }
    setAsked(null);
    setSay(null);
    return true;
  }

  function askSave(): void {
    if ((mode !== 'new' && mode !== 'edit') || busy || !ready()) return;
    if (mode === 'new') return ask(SAY.saveAsk, () => void s.save(), () => setSay(SAY.notSaved));
    ask(SAY.updateAsk, () => void update(), () => setSay(SAY.notModified));
  }

  async function update(): Promise<void> {
    const done = await found.update();
    if (done.ok) setListTurn((turn) => turn + 1);
    setSay(done.ok ? SAY.modified : notDone(SAY.notModified, done.say));
  }

  /** The number has come: Durga asks whether to print; then the next bill. */
  function onIssued({ invoice_id, invoice_no, dc_no }: Issued): void {
    ask(SAY.printAsk, () => router.push(e.printAddress(invoice_id, dc_no)), () => void s.startNew(e.saidBill(invoice_no, today)));
  }

  // ---- Find, Edit, Delete, Print --------------------------------------------

  /** What the screen shows beside the bill goes back. */
  function reset(): void {
    setFinding(false);
    setFindText('');
    setPartyCode('');
    setAsked(null);
    setPendingOpen(false);
    setRateOf(null);
    setTaxOpen(false);
    setExtrasOpen(false);
    setSay(null);
  }

  /** Durga's Start: an empty new bill. */
  function clear(): void {
    found.close();
    reset();
    cursorOn('party');
  }

  function newInvoice(): void {
    if (!f.isEmptyForm(s.form)) return s.clear();
    if (partyCode.trim()) return ask('Clear this bill?', clear);
    clear();
  }

  function openFind(): void {
    if (isOffline) return setSay(SAY.needsInternet);
    found.close();
    reset();
    setFinding(true);
    cursorTo('#g-no');
  }

  function shown(number: string): void {
    reset();
    setSay(foundWords(number));
    // Edit next, as in Durga; a cancelled bill has only Print.
    cursorTo('.cbtn[data-alt="e"], .cbtn[data-alt="p"]');
  }

  /** Enter in Find: a number opens that bill; other words have filled the list below, and the cursor goes to it. */
  async function findBill(): Promise<void> {
    if (busy) return;
    const target = findTarget(findText, today);
    if (!target) return setSay(SAY.enterNumber);
    // The list of these words, not the one before it, whose row would go and take the cursor with it.
    if ('search' in target) return cursorTo(`.cord-list[data-q="${CSS.escape(target.search)}"] tbody tr`);
    const done = await found.find(target.number);
    if (done.ok) shown(target.number);
    else {
      setSay(done.say);
      cursorTo('#g-no');
    }
  }

  async function openBill(row: FoundBill): Promise<void> {
    const done = await found.open(row.id);
    if (done.ok) shown(row.invoice_no);
    else setSay(done.say);
  }

  function startEdit(): void {
    if (!found.doc) return;
    if (isOffline) return setSay(SAY.needsInternet);
    found.edit();
    setSay(editingWords(found.doc.invoice.invoice_no));
    cursorOn('code');
  }

  /** Delete cancels: a GST bill keeps its number, with the reason. */
  function askDelete(): void {
    if (isOffline) return setSay(SAY.needsInternet);
    typeReason('');
    ask(SAY.deleteAsk, () => void cancelBill(), () => setSay(SAY.notCancelled), true);
  }

  function typeReason(typed: string): void {
    why.current = typed;
    setReason(typed);
  }

  async function cancelBill(): Promise<void> {
    const done = await found.cancel(why.current.trim());
    if (done.ok) setListTurn((turn) => turn + 1);
    setSay(done.ok ? SAY.cancelled : notDone(SAY.notCancelled, done.say));
  }

  function askPrint(): void {
    const { doc } = found;
    if (!doc) return;
    if (isOffline) return setSay(SAY.needsInternet);
    ask(SAY.printAsk, () => router.push(e.printAddress(doc.invoice.id, doc.delivery?.dc_no ?? null)));
  }

  function cancel(): void {
    if (!found.editing) return isFound || finding ? clear() : s.clear();
    // Cancel in Edit: the bill as it was, nothing sent.
    found.stopEditing();
    setAsked(null);
    setRateOf(null);
    setSay(found.doc ? foundWords(found.doc.invoice.invoice_no) : null);
  }

  function press(button: EntryButton): void {
    if (button === 'exit') router.push('/home');
    else if (button === 'new') newInvoice();
    else if (button === 'find') {
      if (finding && findText.trim()) void findBill();
      else if (partyCode.trim()) ask('Clear the typed party code and find a bill?', openFind);
      else openFind();
    }
    else if (button === 'save' || button === 'update') askSave();
    else if (button === 'edit') startEdit();
    else if (button === 'delete') askDelete();
    else if (button === 'print') askPrint();
    else cancel();
  }

  // Clear the missing-tax warning as soon as the corrected invoice calculates.
  const message = say === BILL_SAY.tax && !('problem' in v.preview) ? null : say;
  return {
    ...v, found, isFound, cancelled, mode, shut, busy, today, finding, findText, setFindText, listTurn, partyCode, entry, line, rows, pending, pendingRows, ordering, showsPending, rateBox, extrasOpen, toggleExtras,
    /** What lies at the bottom: the tax box, or the saved bills. */
    showsTax: isFound || (!finding && (mode !== 'start' || taxOpen)),
    question, reason, typeReason, message: message ?? (isFound ? null : s.error), lineTyped,
    ask, press, pickParty, typeParty, pickFromList, typeEntry, chooseMode, showPending: () => setPendingOpen(true), searchItems, pickItem, openPending, putLine,
    removeLine, openLine, noMoreItems, openRate, closeRate, closeBoxes, takeRate, openTax, askSave, onIssued, clear, findBill, openBill,
  };
}

export type InvoiceState = ReturnType<typeof useInvoice>;
