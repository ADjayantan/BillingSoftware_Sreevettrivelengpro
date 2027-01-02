'use client';

import { FindInput } from '@/components/find-input';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { focusLater } from '@/components/classic/focus-later';
import { PartyList } from '@/components/classic/party-list';
import { enterAdvances } from '@/components/enter-advance';
import { Typeahead } from '@/components/typeahead';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown, type ApiResult } from '@/lib/api-client';
import type { MoneyPlan } from '@/lib/billing-math';
import { altLetter } from '@/lib/classic-keys';
import { newBillMode, shortBillNo, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import { istDate } from '@/lib/india';
import { searchCustomers } from '@/lib/master-search';
import { decimalToPaise, formatPaise, parseRupees } from '@/lib/money';
import {
  PAY_MODES, PAY_SAY, advancePostProblem, advanceSource, deleteAsk, foundRows, gridRows, payFoot, payListCells, payNumberOf,
  payProblem, paymentFound, paymentLookup, postedAsShown, postingOf, receiptPayload, saidSaved, typedPlan,
  type PayBox, type PayForm, type PayRow,
} from '@/lib/payment-screen';
import type { PayWay } from '@/lib/pay-ways';
import type { Customer } from '@/lib/schemas/masters';
import type {
  AdvanceAnswer, DeletedReceipt, PartyDues, ReceiptAnswer, ReceiptFound, ReceiptInput, ReceiptListRow, ReceiptsFound,
} from '@/lib/schemas/receipts';

/** What the screen shows besides a payment being typed. */
type Done =
  /** Saved just now: the database made the posting the grid showed (it refuses any other). */
  | { kind: 'saved'; receipt: ReceiptAnswer; plan: MoneyPlan }
  /** Advance Post just now, as the grid showed it (postedAsShown). */
  | { kind: 'posted'; answer: AdvanceAnswer; plan: MoneyPlan; source: string }
  | { kind: 'found'; found: ReceiptFound };

interface Question {
  text: string;
  yes: () => void;
  no?: () => void;
  /** Delete asks why. */
  reason?: true;
  /** While Advance Post is asked, the grid shows what it will do. */
  post?: true;
}

const PARTY_BOX = '[data-place="party"] input';
const GREY: readonly EntryButton[] = ['edit', 'print'];

/** A new payment keeps its id from the first moment: a Save sent again after a lost reply is the same payment. */
const blank = (today: string): PayForm => ({ id: crypto.randomUUID(), amount: '', date: today, mode: 'cash', reference: '' });
const rupees = (decimal: string | null | undefined): string => (decimal == null ? '' : formatPaise(decimalToPaise(decimal)));

/** What went wrong with a call, in words for the screen; the database's own sentences start small. */
function failed(reply: { code: string; message: string }): string {
  if (isDown(reply)) return PAY_SAY.needsInternet;
  return reply.message.charAt(0).toUpperCase() + reply.message.slice(1);
}
const notDone = (words: string, reason: string): string => `${words}. ${reason}`;

/** The cloud's payments: by number, party, reference or a bill they paid (GET /api/receipts). */
const search = (q: string): Promise<ApiResult<ReceiptsFound>> => api<ReceiptsFound>(`/api/receipts?${new URLSearchParams({ q: q.trim() }).toString()}`);
const duesOf = (customerId: string): Promise<ApiResult<PartyDues>> => api<PartyDues>(`/api/customers/${customerId}/dues`);

/**
 * Durga's Payment Entry (specs/durga-payment-plan.md, task 5), drawn where Classic shows. A payment is
 * typed (Start until something is), then saved and numbered by the database; Find shows one; Advance
 * Post uses the party's advance with no new money. Edit and Print stay grey: a wrong payment is
 * deleted (the owner) and typed again. Every payment lives in the cloud.
 */
export default function ClassicPayment() {
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const [today] = useState(() => istDate(new Date()));
  const [form, setForm] = useState<PayForm>(() => blank(istDate(new Date())));
  const [partyText, setPartyText] = useState('');
  /** What the party picked owes, and what its payments left; null until it is read. */
  const [dues, setDues] = useState<PartyDues | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  /** The party's advance now, beside a payment found. */
  const [advanceNow, setAdvanceNow] = useState<string | null>(null);
  /** The Payment No. box takes a number or a party to find (Find pressed, no payment chosen yet). */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [listQuery, setListQuery] = useState('');
  /** Raised after a save or a delete, so the list shows it. */
  const [listTurn, setListTurn] = useState(0);
  const [say, setSay] = useState<string | null>(null);
  /** Calls on their way: the buttons wait for every one. */
  const [waiting, setWaiting] = useState(0);
  /** A save, Advance Post or delete on its way: nothing typed may change under it. */
  const [writing, setWriting] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [reason, setReason] = useState('');
  const reasonNow = useRef(reason);
  /** Raised whenever what is shown changes: a slower answer to a read for what was shown is dropped. */
  const shownTurn = useRef(0);
  useEffect(() => {
    reasonNow.current = reason;
  });

  const busy = waiting > 0;
  const found = done?.kind === 'found' ? done.found : null;
  const saved = done?.kind === 'saved' ? done : null;
  const posted = done?.kind === 'posted' ? done : null;
  const typing = done === null && !finding;
  const empty = dues === null && form.amount.trim() === '' && form.reference.trim() === '';
  // A payment saved or found: New and Delete, as in the picture; after Advance Post, Durga's Start.
  const mode: EntryMode = saved || found ? 'find' : typing ? newBillMode(empty) : 'start';
  const canPost = typing && dues !== null && form.amount.trim() === '' && !busy && question === null;
  const advancePost = posted !== null || question?.post === true;
  const plan: MoneyPlan | null = saved ? saved.plan : posted ? posted.plan : dues === null ? null : question?.post ? postingOf(dues, 0) : typedPlan(dues, form.amount);
  const rows: PayRow[] = found ? foundRows(found) : dues && plan ? gridRows(dues, plan, advancePost) : [];
  const foot = found || !dues || !plan ? '' : payFoot(dues, plan, advancePost);

  const patch = (change: Partial<PayForm>): void => setForm((old) => ({ ...old, ...change }));
  const focus = (selector: string): void =>
    focusLater(() => page.current?.querySelector<HTMLElement>(selector), (target) => {
      if (target instanceof HTMLInputElement && target.type === 'text') target.select();
    });
  const focusBox = (box: PayBox): void => focus(box === 'party' ? PARTY_BOX : `[data-box="${box}"]`);

  async function ask<T>(call: Promise<ApiResult<T>>): Promise<ApiResult<T>> {
    setWaiting((count) => count + 1);
    try {
      return await call;
    } finally {
      setWaiting((count) => count - 1);
    }
  }

  // A payment is typed here more than anything else: the party first.
  useEffect(() => focus(PARTY_BOX), []);
  // Alt+N is a new payment; never over one half typed.
  useAltN(() => leaveTyped(startNew));
  function leaveTyped(next: () => void): void {
    if (busy || question) return;
    if (mode !== 'new' && !(typing && partyText.trim())) return next();
    setQuestion({ text: 'Clear this payment?', yes: () => { setQuestion(null); next(); } });
  }
  // Alt+A is Advance Post, as the underlined letter says.
  const postKey = useRef<() => void>(() => undefined);
  useEffect(() => {
    postKey.current = canPost ? askPost : () => undefined;
  });
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (altLetter(event) !== 'a') return;
      event.preventDefault();
      postKey.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Nothing shown, a new payment's id ready; answers still on their way are for what was. */
  function clear(): void {
    shownTurn.current += 1;
    setForm(blank(today));
    setPartyText('');
    setDues(null);
    setDone(null);
    setAdvanceNow(null);
    setFinding(false);
    setFindText('');
  }

  /** Durga's New, and Cancel: an empty payment, the party first. */
  function startNew(words: string | null = null): void {
    clear();
    setSay(words);
    focus(PARTY_BOX);
  }

  /** A party picked here, or in the list beside: what it owes, read fresh. Over a payment shown, a new one. */
  async function pickParty(party: Pick<Customer, 'id' | 'name'>): Promise<void> {
    if (!typing) clear();
    const turn = ++shownTurn.current;
    setPartyText(party.name);
    setDues(null);
    setSay(null);
    const reply = await ask(duesOf(party.id));
    if (turn !== shownTurn.current) return;
    if (!reply.ok) return setSay(failed(reply));
    setDues(reply.data);
    focusBox('amount');
  }

  /** Read again what the party owes: another PC changed it. What was typed stays. */
  async function reloadDues(customerId: string): Promise<void> {
    const turn = ++shownTurn.current;
    const reply = await ask(duesOf(customerId));
    if (turn === shownTurn.current && reply.ok) setDues(reply.data);
  }

  function askSave(): void {
    if (busy || !typing) return;
    const problem = payProblem(form, dues, today);
    if (problem) {
      setSay(problem.say);
      return focusBox(problem.box);
    }
    if (dues === null) return;
    const before = dues;
    // The posting sent is the one on the screen when Yes is pressed.
    const sent = receiptPayload(form, before);
    const shown = typedPlan(before, form.amount);
    setQuestion({
      text: PAY_SAY.saveAsk,
      yes: () => {
        setQuestion(null);
        void save(before, sent, shown);
      },
      no: () => setSay(PAY_SAY.notSaved),
    });
  }

  async function save(before: PartyDues, sent: ReceiptInput, shown: MoneyPlan): Promise<void> {
    setWriting(true);
    const reply = await ask(api<ReceiptAnswer>('/api/receipts', 'POST', sent));
    setWriting(false);
    if (!reply.ok) {
      setSay(notDone(PAY_SAY.notSaved, failed(reply)));
      // The same reference in an old entry: the cursor goes where Durga's does.
      if (reply.status === 409) focusBox('reference');
      // Its bills or advance changed on another PC: they are read again, and Save shows the new posting.
      if (reply.status === 422) void reloadDues(before.customer.id);
      return;
    }
    shownTurn.current += 1;
    setDone({ kind: 'saved', receipt: reply.data, plan: shown });
    setListTurn((turn) => turn + 1);
    setSay(saidSaved(reply.data.receipt_no, today));
    focus('[data-alt="n"]');
  }

  function askPost(): void {
    if (!canPost || dues === null) return;
    const problem = advancePostProblem(dues);
    if (problem) return setSay(problem);
    const before = dues;
    const shown = postingOf(before, 0);
    setSay(null);
    setQuestion({
      text: PAY_SAY.saveAsk,
      post: true,
      yes: () => {
        setQuestion(null);
        void post(before, shown);
      },
      no: () => setSay(PAY_SAY.notSaved),
    });
  }

  async function post(before: PartyDues, shown: MoneyPlan): Promise<void> {
    setWriting(true);
    const reply = await ask(api<AdvanceAnswer>(`/api/customers/${before.customer.id}/advance-post`, 'POST'));
    setWriting(false);
    if (!reply.ok) return setSay(failed(reply));
    setSay(PAY_SAY.posted);
    if (!postedAsShown(before, shown, reply.data)) {
      // Another PC changed this party meanwhile: what it owes now, not a posting that was not made.
      void reloadDues(before.customer.id);
      return focusBox('amount');
    }
    shownTurn.current += 1;
    setDone({ kind: 'posted', answer: reply.data, plan: shown, source: advanceSource(before, shown, today) });
    focus('[data-alt="n"]');
  }

  /** The owner's: the whole payment goes, with the reason, and every bill it was on owes again. */
  async function askDelete(): Promise<void> {
    if (busy || (!saved && !found)) return;
    let receipt: ReceiptFound;
    if (found) receipt = found;
    else if (saved) {
      // Just saved: where its money went, to say what Delete takes it off.
      const reply = await ask(api<ReceiptFound>(`/api/receipts/${saved.receipt.receipt_id}`));
      if (!reply.ok) return setSay(notDone(PAY_SAY.notDeleted, failed(reply)));
      receipt = reply.data;
    } else return;
    setReason('');
    setQuestion({
      text: deleteAsk(receipt),
      reason: true,
      yes: () => {
        const why = reasonNow.current.trim();
        setQuestion(null);
        void remove(receipt, why);
      },
      no: () => setSay(PAY_SAY.notDeleted),
    });
  }

  async function remove(receipt: ReceiptFound, why: string): Promise<void> {
    setWriting(true);
    const reply = await ask(api<DeletedReceipt>(`/api/receipts/${receipt.id}/void`, 'POST', { reason: why }));
    setWriting(false);
    if (!reply.ok) return setSay(notDone(PAY_SAY.notDeleted, failed(reply)));
    setListTurn((turn) => turn + 1);
    startNew(PAY_SAY.deleted);
  }

  function openFind(): void {
    clear();
    setFinding(true);
    setSay(null);
    focus('#c-find');
  }

  async function find(): Promise<void> {
    if (busy) return;
    const typed = findText.trim();
    if (typed === '') return setSay(PAY_SAY.enterNumber);
    const turn = ++shownTurn.current;
    const reply = await ask(search(payNumberOf(typed, today) ?? typed));
    if (turn !== shownTurn.current) return;
    if (!reply.ok) return setSay(failed(reply));
    const next = paymentLookup(typed, reply.data.rows, today);
    if ('open' in next) return open(next.open.id);
    setListQuery(next.list.toUpperCase());
    setSay(next.say);
    focus('#c-find');
  }

  /** Fresh from the cloud: the owner may have deleted it on another PC since the list was read. */
  async function open(id: string): Promise<void> {
    const turn = ++shownTurn.current;
    const reply = await ask(api<ReceiptFound>(`/api/receipts/${id}`));
    if (turn !== shownTurn.current) return;
    if (!reply.ok) return setSay(failed(reply));
    clear();
    setDone({ kind: 'found', found: reply.data });
    setSay(paymentFound(reply.data, today));
    focus('[data-alt="n"]');
    // The purple box: what the party has in advance now. Only shown, so the buttons do not wait for it
    // (while they wait they have no Alt letter, and the cursor could not go to New).
    const shown = shownTurn.current;
    const owed = await duesOf(reply.data.customer_id);
    if (shown === shownTurn.current && owed.ok) setAdvanceNow(owed.data.advance);
  }

  function openFromList(row: ReceiptListRow): void {
    if (mode === 'new') return setSay(PAY_SAY.finishNew);
    void open(row.id);
  }

  function press(button: EntryButton): void {
    if (button === 'exit') leaveTyped(() => router.push('/home'));
    else if (button === 'new') leaveTyped(startNew);
    else if (button === 'cancel') startNew();
    else if (button === 'find') {
      if (finding && findText.trim()) void find();
      else leaveTyped(openFind);
    }
    else if (button === 'save') askSave();
    else if (button === 'delete') void askDelete();
  }

  /** Enter on the reference goes to Save, and Enter there presses it. */
  function onLastKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    focus('[data-alt="s"]');
  }

  const locked = !typing || writing;
  const typedPaise = parseRupees(form.amount);
  const party = found ? { code: found.party_code ?? '', name: found.customer } : { code: dues?.customer.party_code ?? '', name: partyText };
  const amountText = typing ? form.amount : found ? rupees(found.amount) : saved && typedPaise ? formatPaise(typedPaise) : '';
  const dateText = finding ? '' : found ? found.received_on : posted ? today : form.date;
  const way = found ? found.mode : posted ? 'advance' : form.mode;
  const refText = found ? (found.reference ?? '') : posted ? posted.source : form.reference;
  const advanceText = rupees(found ? advanceNow : saved ? saved.receipt.advance : posted ? posted.answer.advance : dues?.advance);
  const numberText = found ? shortBillNo(found.receipt_no, today) : saved ? shortBillNo(saved.receipt.receipt_no, today) : typing ? 'On Save' : '';
  return (
    <form
      ref={page} className="cinv cpay" aria-label="Payment Entry" noValidate onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === 'new') askSave();
      }}
    >
      <div className="cinv-left">
        <section className="cbox cpay-head" aria-label="Payment">
          <div className="crow">
            <label className="clabel cpay-lab" htmlFor="c-find">Payment No.</label>
            {finding ? (
              <FindInput scope="payments"
                id="c-find" className="cinvno-in" aria-label="Find a payment: Payment No. or party" placeholder="Payment No. or party" data-enter-skip autoComplete="off" maxLength={60}
                value={findText} readOnly={busy} onText={setFindText}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void find();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    startNew();
                  }
                }}
              />
            ) : (
              <output id="c-find" className="cinvno" title={typing ? 'The number is given when the payment is saved' : undefined}>{numberText}</output>
            )}
            <label className="clabel" htmlFor="pay-date">Entry Date</label>
            <input
              id="pay-date" data-box="date" className="cfield cpay-date" type="date" data-enter-skip disabled={locked} max={today} value={dateText}
              onChange={(event) => patch({ date: event.target.value })}
            />
            <button type="button" className="cpay-post" disabled={!canPost} data-alt={canPost ? 'a' : undefined} onClick={askPost}>
              <span><u>A</u>dvance Post</span>
            </button>
          </div>
          <div className="crow">
            <span className="clabel cpay-lab">Party Code / Name</span>
            <input className="cfield cpay-code" aria-label="Party code" disabled value={party.code} />
            <div className="min-w-0 flex-1" data-place="party">
              {typing ? (
                <Typeahead
                  inputLabel="Party Name" text={partyText} picked={dues !== null} search={searchCustomers} disabled={writing}
                  onText={(text) => {
                    // Another party is being typed: what was read is for the one before.
                    shownTurn.current += 1;
                    setPartyText(text);
                    setDues(null);
                  }}
                  onPick={(option) => void pickParty(option.value)}
                />
              ) : (
                <input className="cfield w-full" aria-label="Party Name" disabled value={party.name} />
              )}
            </div>
          </div>
          <div className="crow">
            <label className="clabel cpay-lab" htmlFor="pay-amount">Transaction Amount</label>
            <input
              id="pay-amount" data-box="amount" className="cfield cpay-amount" inputMode="decimal" maxLength={10} autoComplete="off" disabled={locked} value={amountText}
              onChange={(event) => patch({ amount: event.target.value })}
            />
            <span className="clabel" id="pay-adv">Available Advance</span>
            <output className="cpay-adv" aria-labelledby="pay-adv">{advanceText}</output>
            <span className="cpay-for">
              <label className="clabel" htmlFor="pay-for">Payment For</label>
              <select id="pay-for" className="cfield cpay-for-box" disabled value="sales">
                <option value="sales">SALES</option>
              </select>
            </span>
          </div>
          <div className="crow">
            <label className="clabel cpay-lab" htmlFor="pay-mode">Payment Mode/Ref</label>
            <select id="pay-mode" data-box="mode" className="cfield cpay-mode" disabled={locked} value={way} onChange={(event) => patch({ mode: event.target.value as PayWay })}>
              {PAY_MODES.map((one) => <option key={one.mode} value={one.mode}>{one.label}</option>)}
              {posted ? <option value="advance">ADVANCE</option> : null}
            </select>
            <input
              data-box="reference" aria-label="Payment reference" className="cfield cpay-ref" maxLength={80} autoComplete="off" disabled={locked} value={refText}
              placeholder={typing && form.mode !== 'cash' ? 'UTR, cheque or other number' : undefined}
              onChange={(event) => patch({ reference: event.target.value.toUpperCase() })} onKeyDown={onLastKey}
            />
          </div>
        </section>

        <section className="cbox cpay-used" aria-label="Payment Used Details">
          <span className="ccap">Payment Used Details</span>
          <div className="cpay-grid">
            <table className="ctable">
              <thead>
                <tr>
                  <th>Type</th><th>Inv No</th><th>Date</th><th className="cnum">Amount</th><th className="cnum">Recd. Before</th>
                  <th className="cnum">Adj. Amt</th><th className="cnum">Adv. Amt</th><th className="cnum">Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className={row.type === 'ADVANCE' ? 'cpay-adv-row' : undefined}>
                    <td>{row.type}</td><td>{row.no}</td><td>{row.date}</td><td className="cnum">{row.amount}</td><td className="cnum">{row.before}</td>
                    <td className="cnum">{row.adjusted}</td><td className="cnum">{row.advance}</td><td className="cnum">{row.balance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cfoot">{foot ? <span className="cdelhint">{foot}</span> : <span className="cnote">{typing && dues === null ? PAY_SAY.pickParty : '\u00a0'}</span>}</div>
        </section>
        <div className="cfoot"><span className="csay" role="status">{say ?? ''}</span></div>
      </div>
      <ButtonColumn mode={mode} onPress={press} busy={busy} skip={['n']} cancelled={found?.voided ?? false} without={GREY} />
      <PartyList className="cpay-parties" picked={found?.customer_id ?? dues?.customer.id ?? null} onPick={(customer) => void pickParty(customer)} />
      <PayList query={listQuery} onQuery={setListQuery} turn={listTurn} picked={found?.id ?? saved?.receipt.receipt_id ?? null} onPick={openFromList} today={today} />
      <ConfirmDialog
        text={question?.text ?? null} onYes={() => question?.yes()}
        onNo={() => {
          setQuestion(null);
          question?.no?.();
        }}
        field={question?.reason ? { label: PAY_SAY.whyDelete, value: reason, onChange: setReason } : undefined}
      />
    </form>
  );
}

/**
 * Durga's payments under the posting: Payment No | Date | Code | Party Name | Amount, 50 newest, a
 * deleted one struck through. Its box finds by number, party, reference or a bill paid; Enter there
 * goes to the first payment. Double-click or Enter opens one.
 */
function PayList({ query, onQuery, turn, picked, onPick, today }: {
  query: string;
  onQuery: (query: string) => void;
  /** Raised when a payment was saved or deleted. */
  turn: number;
  picked: string | null;
  onPick: (row: ReceiptListRow) => void;
  today: string;
}) {
  const [rows, setRows] = useState<ReceiptListRow[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void search(payNumberOf(query, today) ?? query).then((reply) => {
        if (left) return;
        if (!reply.ok) return setSaid(failed(reply));
        setRows(reply.data.rows);
        setSaid(reply.data.rows.length === 0 ? PAY_SAY.noPayments : null);
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [query, turn, today]);

  return (
    <div className="cpay-list">
      <div className="cparties-find">
        <FindInput scope="payments" live
          aria-label="Find a payment" placeholder="Find a payment: No., party or Ref" data-enter-skip className="cfield" maxLength={60} value={query}
          onText={(text) => onQuery(text.toUpperCase())}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.ctrlKey || event.altKey) return;
            event.preventDefault();
            event.currentTarget.closest('.cpay-list')?.querySelector<HTMLElement>('tbody tr')?.focus();
          }}
        />
      </div>
      <div className="cpm-scroll">
        <table className="ctable">
          <thead><tr><th>Payment No</th><th>Date</th><th>Code</th><th>Party Name</th><th className="cnum">Amount</th></tr></thead>
          <tbody>
            {rows.map((row) => {
              const [no, date, code, name, amount] = payListCells(row, today);
              return (
                <tr
                  key={row.id} tabIndex={0} aria-selected={row.id === picked} className={row.voided ? 'cgone' : undefined} title={row.customer}
                  onDoubleClick={() => onPick(row)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    onPick(row);
                  }}
                >
                  <td>{row.voided ? <><span aria-hidden="true">✕ </span><span className="sr-only">Deleted </span></> : null}{no}</td>
                  <td>{date}</td><td>{code}</td><td className="cname">{name}</td><td className="cnum">{amount}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </div>
  );
}
