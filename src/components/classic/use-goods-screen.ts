'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { isEnter } from '@/components/enter-advance';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown } from '@/lib/api-client';
import { SAY, editingWords, newBillMode, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import { blankEntry, entryOf, isBlankEntry, nextEntry, putLine, takeLine, type GoodsEntry, type GoodsLine } from '@/lib/goods-entry';
import { istDate } from '@/lib/india';
import type { Customer } from '@/lib/schemas/masters';
import type { RateParty } from '@/lib/schemas/rates';
import { cursorTo } from './focus-later';
import { useAltButtons } from './use-alt-buttons';

/**
 * How Durga's Customer Order and Delivery Challan work alike (specs/durga-order-plan.md): her modes
 * (Start, New, Find, Edit), the party, the entry row and the grid under it, Find, Save and Update. What a
 * paper is comes from its own module (order-form.ts, challan-form.ts); what is drawn, from its screen.
 */

/** An order or a challan, as typed. */
export interface GoodsForm {
  /** Its one id from its first moment, so a Save sent again after a lost reply is the same one; a saved one's own. */
  clientId: string;
  party: RateParty | null;
  date: string;
  lines: GoodsLine[];
}

export interface Problem {
  /** Where the cursor goes. */
  box: string;
  say: string;
}

type Word =
  | 'clearAsk' | 'notYet' | 'party' | 'editFirst' | 'enterNumber' | 'notFound' | 'needsInternet'
  | 'saveAsk' | 'saved' | 'notSaved' | 'updateAsk' | 'modified' | 'notModified';

/** One kind of paper; `D` is a saved one, as the cloud gives it. */
export interface GoodsBook<F extends GoodsForm, D> {
  /** Its routes, and what they call its number. */
  path: string;
  no: 'order_no' | 'dc_no';
  words: Record<Word, string> & { otherParty?: string };
  blank: (clientId: string, today: string) => F;
  isBlank: (form: F) => boolean;
  chooseParty: (form: F, party: RateParty | null) => F;
  changeLines: (form: F, lines: GoodsLine[]) => F;
  newBody: (form: F) => unknown;
  editBody: (form: F) => unknown;
  /** The number typed in Find, as the cloud writes it; null for other words. */
  numberOf: (text: string, today: string) => string | null;
  formOf: (doc: D) => F;
  noOf: (doc: D) => string;
  foundWords: (doc: D) => string;
  said: (words: string, no: string, today: string) => string;
  /** The entry row's first box, after the party. */
  firstBox: string;
}

const NO_PARTY = { code: '', name: '' };
/** The find boxes are inputs inside their places. */
const AT: Record<string, string> = { party: '[data-place="party"] input', code: '[data-place="item"] input' };

export function useGoodsState<F extends GoodsForm, D>(book: GoodsBook<F, D>) {
  const [today] = useState(() => istDate(new Date()));
  const [form, setForm] = useState<F>(() => book.blank(crypto.randomUUID(), today));
  const [entry, setEntry] = useState<GoodsEntry>(() => blankEntry(today));
  /** The words in Party Code and Party Name. */
  const [partyText, setPartyText] = useState(NO_PARTY);
  /** The saved paper shown, and its form as it was opened. */
  const [found, setFound] = useState<{ doc: D; form: F } | null>(null);
  const [editing, setEditing] = useState(false);
  /** Find pressed, nothing chosen yet: the number box takes a number or a party. */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  /** Raised after a save or a delete, so the list shows it. */
  const [listTurn, setListTurn] = useState(0);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ text: string; yes: () => void; no: () => void } | null>(null);

  const typed = !book.isBlank(form) || !isBlankEntry(entry);
  const mode: EntryMode = found ? (editing ? 'edit' : 'find') : finding ? 'find' : newBillMode(!typed);
  /** A paper shown or looked for, or one on its way to the cloud: nothing is typed. */
  const shut = mode === 'find' || busy;
  return {
    today, form, setForm, entry, setEntry, partyText, setPartyText, found, setFound, editing, setEditing, finding, setFinding, findText, setFindText, listTurn, setListTurn, say, setSay,
    busy, setBusy, question, setQuestion, mode, shut,
    /** A line of the grid is in the entry row: its own Update and Delete lie over the column's. */
    changing: !shut && entry.key !== null,
  };
}
export type GoodsState<F extends GoodsForm, D> = ReturnType<typeof useGoodsState<F, D>>;

/** What a screen does its own way. */
interface Own<F> {
  /** What the entry row still lacks. */
  entryProblem: (entry: GoodsEntry, lines: readonly GoodsLine[]) => Problem | null;
  problem: (form: F, saved: boolean) => Problem | null;
  /** Before the cursor goes to a box: what hides it opens. */
  toBox?: (box: string) => void;
  /** Durga's Start, or Find: what the screen shows beside the paper goes back. */
  onClear: () => void;
  onShown?: () => void;
  /** The cursor after a line went to the grid; null for the next Item Code. */
  afterLine?: (entry: GoodsEntry, lines: readonly GoodsLine[]) => string | null;
  /** A new one is in the books. */
  onSaved?: (answer: Record<string, unknown>) => void;
  askDelete: () => void;
  print?: () => void;
}

export function useGoodsKeys<F extends GoodsForm, D>(book: GoodsBook<F, D>, s: GoodsState<F, D>, own: Own<F>) {
  const router = useRouter();
  /** Raised whenever what is shown changes: a slower answer for what was shown is dropped. */
  const shownTurn = useRef(0);
  const { words } = book;

  const focus = (selector: string): void => cursorTo(selector);
  function focusBox(box: string): void {
    own.toBox?.(box);
    focus(AT[box] ?? `[data-box="${box}"]`);
  }
  function ask(text: string, yes: () => void, no: () => void = () => undefined): void {
    const closing = (then: () => void) => () => {
      s.setQuestion(null);
      then();
    };
    s.setQuestion({ text, yes: closing(yes), no: closing(no) });
  }
  /** What went wrong with a call, in words for the screen; the database's own sentences start small. */
  const failed = (reply: { code: string; message: string }): string =>
    isDown(reply) ? words.needsInternet : reply.message.charAt(0).toUpperCase() + reply.message.slice(1);

  // The party first, as in Durga.
  useEffect(() => cursorTo('[data-place="party"] input'), []);
  // Alt+N is a new one here, as on every master; without this it would open a new bill.
  useAltN(() => askNew());
  useAltButtons();

  /** Durga's Start (or, with `find`, her Find): an empty paper, its id ready, the saved ones below. */
  function clear(say: string | null = null, find = false): void {
    shownTurn.current += 1;
    s.setForm(book.blank(crypto.randomUUID(), s.today));
    s.setEntry(blankEntry(s.today));
    s.setPartyText(NO_PARTY);
    s.setFound(null);
    s.setEditing(false);
    s.setFinding(find);
    s.setFindText('');
    own.onClear();
    s.setSay(say);
    if (find) focus('#g-no');
    else if (say) focus('[data-alt="n"]');
    else focusBox('party');
  }

  /** What was typed is not dropped without asking. */
  function leaveTyped(then: () => void): void {
    const changed = s.mode === 'new' || (s.mode === 'edit' && (s.form !== s.found?.form || !isBlankEntry(s.entry)));
    if (changed) ask(words.clearAsk, then);
    else then();
  }

  function askNew(): void {
    if (s.busy) return;
    if (s.mode === 'edit') return s.setSay(SAY.finishEdit);
    leaveTyped(() => clear());
  }

  // ---- The party ------------------------------------------------------------

  function pickParty({ id, name, party_code, state_code, is_sez }: Customer): void {
    const party: RateParty = { id, name, party_code, state_code, is_sez };
    s.setPartyText({ code: party_code ?? '', name });
    s.setForm((old) => book.chooseParty(old, party));
    s.setSay(book.chooseParty(s.form, party).lines.length < s.form.lines.length ? (words.otherParty ?? null) : null);
    focusBox(book.firstBox);
  }

  /** Words typed over a party: it is no longer chosen, and its other box empties. */
  function typeParty(box: 'code' | 'name', text: string): void {
    s.setPartyText((old) => ({ ...(s.form.party ? NO_PARTY : old), [box]: text }));
    if (s.form.party) s.setForm((old) => book.chooseParty(old, null));
  }

  /** The list beside the screen: the party of a new paper, or whose papers to find. */
  function pickFromList(customer: Customer): void {
    if (s.found || s.busy) return;
    if (s.finding) {
      s.setFindText(customer.party_code ?? customer.name);
      return focus('#g-no');
    }
    if (customer.party_code === null) return s.setSay(words.notYet);
    pickParty(customer);
  }

  // ---- The items ------------------------------------------------------------

  /** The entry row goes to the grid: the grid as it is then, or null with what is missing said. */
  function commitEntry(): GoodsLine[] | null {
    const { form, entry } = s;
    const problem = form.party === null ? { box: 'party', say: words.party } : own.entryProblem(entry, form.lines);
    if (problem) {
      s.setSay(problem.say);
      focusBox(problem.box);
      return null;
    }
    const lines = putLine(form.lines, entry);
    s.setForm(book.changeLines(form, lines));
    s.setEntry(nextEntry(entry));
    s.setSay(null);
    const next = own.afterLine?.(entry, lines) ?? null;
    if (next === null) focusBox('code');
    else focus(next);
    return lines;
  }

  function removeLine(key: number): void {
    s.setForm(book.changeLines(s.form, takeLine(s.form.lines, key)));
    if (s.entry.key === key) s.setEntry(nextEntry(s.entry));
    s.setSay(null);
    focusBox('code');
  }

  function openLine(key: number): void {
    if (s.busy) return;
    if (s.shut) return s.setSay(words.editFirst);
    const line = s.form.lines.find((one) => one.key === key);
    if (!line) return;
    s.setEntry(entryOf(line));
    s.setSay(null);
    focusBox('quantity');
  }

  /** Enter on Rate puts the line in the grid. */
  function onRateKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (!isEnter(event)) return;
    event.preventDefault();
    commitEntry();
  }

  // ---- Find, Edit, Save -----------------------------------------------------

  function show(doc: D): void {
    const form = book.formOf(doc);
    s.setFound({ doc, form });
    s.setForm(form);
    s.setEntry(blankEntry(s.today));
    s.setPartyText({ code: form.party?.party_code ?? '', name: form.party?.name ?? '' });
    s.setEditing(false);
    s.setFinding(false);
    own.onShown?.();
    s.setSay(book.foundWords(doc));
    focus('.cbtn[data-alt="e"], .cbtn[data-alt="p"]');
  }

  /** Fresh from the cloud: another PC may have changed it since the list was read. */
  async function open(id: string): Promise<void> {
    const turn = ++shownTurn.current;
    s.setBusy(true);
    const reply = await api<D>(`${book.path}/${id}`);
    s.setBusy(false);
    if (turn !== shownTurn.current) return;
    if (reply.ok) show(reply.data);
    else s.setSay(failed(reply));
  }

  /** Enter in Find: a number opens that one; other words have filled the list below, and the cursor goes to it. */
  async function find(): Promise<void> {
    if (s.busy) return;
    const text = s.findText.trim();
    if (text === '') return s.setSay(words.enterNumber);
    const no = book.numberOf(text, s.today);
    // The list of these words, not the one before it, whose row would go and take the cursor with it.
    if (no === null) return focus(`.cord-list[data-q="${CSS.escape(text)}"] tbody tr`);
    const turn = ++shownTurn.current;
    s.setBusy(true);
    const reply = await api<{ rows: Record<string, unknown>[] }>(`${book.path}?${new URLSearchParams({ q: no }).toString()}`);
    s.setBusy(false);
    if (turn !== shownTurn.current) return;
    if (!reply.ok) return s.setSay(failed(reply));
    const row = reply.data.rows.find((one) => one[book.no] === no);
    if (row) await open(String(row.id));
    else {
      s.setSay(words.notFound);
      focus('#g-no');
    }
  }

  function startEdit(): void {
    if (!s.found) return;
    const last = s.form.lines.at(-1);
    s.setEntry({ ...blankEntry(last?.refDate ?? s.today), refNo: last?.refNo ?? '' });
    s.setEditing(true);
    s.setSay(editingWords(book.noOf(s.found.doc)));
    focusBox('code');
  }

  /** Save and Update: what is in the entry row goes to the grid, then the checks, then Durga's question. */
  function askSave(): void {
    if (s.shut) return;
    const lines = isBlankEntry(s.entry) ? s.form.lines : commitEntry();
    if (!lines) return;
    const ready = lines === s.form.lines ? s.form : book.changeLines(s.form, lines);
    const saved = s.found !== null;
    const problem = own.problem(ready, saved);
    if (problem) {
      s.setSay(problem.say);
      return focusBox(problem.box);
    }
    ask(saved ? words.updateAsk : words.saveAsk, () => void save(ready, saved), () => s.setSay(saved ? words.notModified : words.notSaved));
  }

  async function save(ready: F, saved: boolean): Promise<void> {
    s.setBusy(true);
    const reply = saved
      ? await api<Record<string, unknown>>(`${book.path}/${ready.clientId}`, 'PUT', book.editBody(ready))
      : await api<Record<string, unknown>>(book.path, 'POST', book.newBody(ready));
    s.setBusy(false);
    if (!reply.ok) return s.setSay(`${saved ? words.notModified : words.notSaved}. ${failed(reply)}`);
    s.setListTurn((turn) => turn + 1);
    clear(book.said(saved ? words.modified : words.saved, String(reply.data[book.no]), s.today));
    if (!saved) own.onSaved?.(reply.data);
  }

  function cancel(): void {
    const { found } = s;
    if (s.mode === 'edit' && found) leaveTyped(() => show(found.doc));
    else leaveTyped(() => clear());
  }

  function press(button: EntryButton): void {
    // The aqua two are the line's own while one is being changed.
    if (s.changing && button === 'update') commitEntry();
    else if (s.changing && button === 'delete') removeLine(s.entry.key ?? 0);
    else if (button === 'exit') leaveTyped(() => router.push('/home'));
    else if (button === 'new') askNew();
    else if (button === 'find') {
      if (s.finding && s.findText.trim()) void find();
      else leaveTyped(() => clear(null, true));
    }
    else if (button === 'edit') startEdit();
    else if (button === 'save' || button === 'update') askSave();
    else if (button === 'delete') own.askDelete();
    else if (button === 'print') own.print?.();
    else cancel();
  }

  return { focus, focusBox, ask, failed, clear, leaveTyped, pickParty, typeParty, pickFromList, commitEntry, removeLine, openLine, onRateKey, open, find, askSave, press };
}
export type GoodsKeys<F extends GoodsForm, D> = ReturnType<typeof useGoodsKeys<F, D>>;
