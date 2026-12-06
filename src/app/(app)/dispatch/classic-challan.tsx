'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { focusLater } from '@/components/classic/focus-later';
import { enterAdvances } from '@/components/enter-advance';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown, type ApiResult } from '@/lib/api-client';
import {
  DC_SAY, challanEditing, challanFoot, challanFound, challanLines, challanLookup, deleteWithBill, deliverTo, dispatchChanges,
  dispatchFromDelivery, dispatchProblem, freightWords, type DispatchBox, type DispatchForm, type DispatchPatch,
} from '@/lib/challan-screen';
import { shortBillNo } from '@/lib/classic-entry';
import { SAY, type EntryButton, type EntryMode } from '@/lib/entry-mode';
import { STEP } from '@/lib/goods-steps';
import { istDate } from '@/lib/india';
import type { ChallanDocument, ChallanRow, ChallansFound } from '@/lib/schemas/invoices';
import { MODES } from '../billing/transport-fields';

type Delivery = ChallanDocument['delivery'];

const STEPS = Object.keys(STEP) as Delivery['status'][];
const NOTHING: DispatchForm = { mode: 'own_vehicle', vehicle: '', driver: '', phone: '', lr: '', status: 'pending' };

/** What went wrong with a call, in words for the screen. */
const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? DC_SAY.needsInternet : reply.message);
const notDone = (words: string, reason: string): string => `${words}. ${reason}`;

/** The cloud's own search: a DC number, a party code, or a bill's words (GET /api/deliveries). */
const search = (q: string): Promise<ApiResult<ChallansFound>> => api<ChallansFound>(`/api/deliveries?${new URLSearchParams({ q: q.trim() }).toString()}`);

/**
 * Durga's Delivery Challan (specs/durga-dc-plan.md, task 3), drawn where Classic shows. A challan
 * comes with its bill, so there is no New mode here: Start, Find (a challan shown) and Edit, which
 * changes only how the goods go and where they are. Every challan lives in the cloud.
 */
export default function ClassicChallan() {
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const [today] = useState(() => istDate(new Date()));
  /** The challan found; null at Start. */
  const [shown, setShown] = useState<ChallanDocument | null>(null);
  const [form, setForm] = useState<DispatchForm>(NOTHING);
  const [editing, setEditing] = useState(false);
  /** The DC No. box takes a number or a party to find (Find pressed, no challan chosen yet). */
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [listQuery, setListQuery] = useState('');
  /** Raised after an update, so the list shows where the goods are now. */
  const [listTurn, setListTurn] = useState(0);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ text: string; yes: () => void; no?: () => void } | null>(null);

  const mode: EntryMode = shown ? (editing ? 'edit' : 'find') : 'start';
  const cancelled = shown !== null && shown.invoice.cancelled_at !== null;
  const patch = (change: Partial<DispatchForm>): void => setForm((old) => ({ ...old, ...change }));

  const focus = (selector: string): void =>
    focusLater(() => page.current?.querySelector<HTMLElement>(selector), (target) => {
      if (target instanceof HTMLInputElement && target.type !== 'radio') target.select();
    });
  const focusBox = (box: DispatchBox): void => focus(`[data-box="${box}"]`);

  // Find first: a challan is found here more than anything else.
  useEffect(() => focus('[data-alt="f"]'), []);
  // Alt+N is a new bill, which brings its challan; never while a change is half made.
  useAltN(() => askNew());

  /** Back to Durga's Start: nothing shown. */
  function toStart(words: string | null = null): void {
    setShown(null);
    setForm(NOTHING);
    setEditing(false);
    setFinding(false);
    setFindText('');
    setSay(words);
    focus('[data-alt="f"]');
  }

  function showChallan(doc: ChallanDocument, words: string): void {
    setShown(doc);
    setForm(dispatchFromDelivery(doc.delivery));
    setEditing(false);
    setFinding(false);
    setFindText('');
    setSay(words);
    // Edit next, as in Durga; Print when the bill is cancelled.
    focus('[data-alt="e"], [data-alt="p"]');
  }

  function askNew(): void {
    if (editing) return setSay(SAY.finishEdit);
    router.push('/billing');
  }

  function openFind(): void {
    setShown(null);
    setForm(NOTHING);
    setEditing(false);
    setFinding(true);
    setFindText('');
    setSay(null);
    focus('#c-find');
  }

  async function find(): Promise<void> {
    const typed = findText.trim();
    if (typed === '') return setSay(DC_SAY.enterNumber);
    setBusy(true);
    const reply = await search(typed);
    setBusy(false);
    if (!reply.ok) return setSay(failed(reply));
    const next = challanLookup(typed, reply.data.rows, today);
    if ('open' in next) return open(next.open.id);
    setListQuery(next.list.toUpperCase());
    setSay(next.say);
  }

  /** Fresh from the cloud: another PC may have moved the goods since the list was read. */
  async function open(id: string): Promise<void> {
    setBusy(true);
    const reply = await api<ChallanDocument>(`/api/deliveries/${id}`);
    setBusy(false);
    if (reply.ok) showChallan(reply.data, challanFound(reply.data));
    else setSay(failed(reply));
  }

  function openFromList(row: ChallanRow): void {
    if (editing) return setSay(SAY.finishEdit);
    void open(row.id);
  }

  function startEdit(): void {
    if (!shown || cancelled) return;
    setEditing(true);
    setSay(challanEditing(shown.delivery.dc_no));
    focusBox('mode');
  }

  function askUpdate(): void {
    if (!shown || busy) return;
    const problem = dispatchProblem(form);
    if (problem) {
      setSay(problem.say);
      return focusBox(problem.box);
    }
    const changes = dispatchChanges(shown.delivery, form);
    if (Object.keys(changes).length === 0) return showChallan(shown, DC_SAY.nothingChanged);
    const doc = shown;
    setQuestion({
      text: SAY.updateAsk,
      yes: () => {
        setQuestion(null);
        void update(doc, changes);
      },
      no: () => setSay(DC_SAY.notModified),
    });
  }

  /** Only what changed here goes (dispatchChanges): another PC's change to the rest stays. */
  async function update(doc: ChallanDocument, changes: DispatchPatch): Promise<void> {
    setBusy(true);
    const reply = await api<Delivery>(`/api/deliveries/${doc.delivery.id}`, 'PATCH', changes);
    setBusy(false);
    if (!reply.ok) return setSay(notDone(DC_SAY.notModified, failed(reply)));
    setListTurn((turn) => turn + 1);
    showChallan({ ...doc, delivery: reply.data }, DC_SAY.modified);
  }

  /** A challan is never deleted alone: GST keeps it with its bill, and cancelling the bill cancels both. */
  function askDelete(): void {
    if (!shown) return;
    const bill = shown.invoice;
    setQuestion({
      text: deleteWithBill(bill.invoice_no),
      yes: () => {
        setQuestion(null);
        router.push(`/invoices/${bill.id}`);
      },
      no: () => setSay(DC_SAY.notDeleted),
    });
  }

  /** The challan's three copies on A4; A5 is one click on the print page. */
  function askPrint(): void {
    if (!shown) return;
    const id = shown.invoice.id;
    setQuestion({
      text: SAY.printAsk,
      yes: () => {
        setQuestion(null);
        router.push(`/invoices/${id}/print?paper=a4&docs=dc&copies=all`);
      },
    });
  }

  function cancel(): void {
    // In Edit: the challan as it was, nothing sent.
    if (editing && shown) return showChallan(shown, challanFound(shown));
    toStart();
  }

  function press(button: EntryButton): void {
    if (button === 'exit') router.push('/home');
    else if (button === 'new') askNew();
    else if (button === 'find') openFind();
    else if (button === 'edit') startEdit();
    else if (button === 'update') askUpdate();
    else if (button === 'delete') askDelete();
    else if (button === 'print') askPrint();
    else if (button === 'cancel') cancel();
  }

  /** Enter on Where it is goes to Update, and Enter there presses it. */
  function onLastKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    focus('[data-alt="u"]');
  }

  const lines = shown ? challanLines(shown) : [];
  const box = (name: DispatchBox, label: string, extra: { maxLength: number; placeholder?: string; type?: string; className?: string }) => (
    <>
      <label className="clabel" htmlFor={`dc-${name}`}>{label}</label>
      <input
        id={`dc-${name}`} data-box={name} className={`cfield ${extra.className ?? ''}`} type={extra.type ?? 'text'} maxLength={extra.maxLength} placeholder={editing ? extra.placeholder : undefined}
        autoComplete="off" disabled={!editing} value={form[name]} onChange={(event) => patch({ [name]: event.target.value })}
      />
    </>
  );
  return (
    <form
      ref={page} className="cinv cdc" aria-label="Delivery Challan" noValidate onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === 'edit') askUpdate();
      }}
    >
      <div className="cinv-left">
        <section className="cbox cdc-head" aria-label="Challan">
          {/* Each label goes with its box: at 1024 px Bill No. moves to a line of its own, whole. */}
          <div className="crow cdc-top">
            <span className="cdc-pair">
              <label className="clabel" htmlFor="c-find">DC No.</label>
              {finding ? (
                <input
                  id="c-find" className="cinvno-in" aria-label="Find a challan: DC No. or party" placeholder="DC No. or party" data-enter-skip autoComplete="off" maxLength={60} value={findText}
                  onChange={(event) => setFindText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void find();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      toStart();
                    }
                  }}
                />
              ) : (
                <output id="c-find" className="cinvno">{shown?.delivery.dc_no ?? ''}</output>
              )}
            </span>
            <span className="cdc-pair">
              <label className="clabel" htmlFor="dc-date">Date</label>
              <input id="dc-date" className="cfield cdc-date" type="date" disabled value={shown?.delivery.dc_date ?? ''} />
            </span>
            <span className="cdc-pair">
              <span className="clabel">Bill No.</span>
              {shown ? (
                <Link className="cinvno cdc-bill" href={`/invoices/${shown.invoice.id}`} prefetch={false} title="Open the bill">{shown.invoice.invoice_no}</Link>
              ) : (
                <output className="cinvno cdc-bill" />
              )}
            </span>
          </div>
          <div className="crow">
            <label className="clabel" htmlFor="dc-party">Party Code / Name</label>
            <input className="cfield cdc-code" aria-label="Party code" disabled value={shown?.party_code ?? ''} />
            <input id="dc-party" className="cfield cdc-party" disabled value={shown?.invoice.customer_snapshot.name ?? ''} />
          </div>
          <p className="cnote cdc-to">{shown ? <>Deliver to: {deliverTo(shown)}</> : ' '}</p>
        </section>

        <section className="cbox cdc-items" aria-label="Item Details">
          <span className="ccap">Item Details</span>
          <div className="cdc-grid">
            <table className="ctable">
              <thead>
                <tr><th className="w-8">#</th><th className="w-[5.25rem]">Item Code</th><th>Description</th><th className="cnum">Qty</th><th>Unit</th><th className="cnum">Kg</th><th className="cnum">Rate</th><th className="cnum">Value</th><th>HSN</th></tr>
              </thead>
              <tbody>
                {lines.map((line, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td><td>{line.code}</td><td className="cdc-desc" title={line.description}>{line.description}</td><td className="cnum">{line.qty}</td><td>{line.unit}</td>
                    <td className="cnum">{line.kg}</td><td className="cnum">{line.rate}</td><td className="cnum">{line.value}</td><td>{line.hsn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cfoot">{shown ? <span className="cdelhint">{challanFoot(shown)}</span> : <span className="cnote">The goods come from the bill</span>}</div>
        </section>

        <section className="cbox cdc-send" aria-label="Dispatch Details">
          <span className="ccap">Dispatch Details</span>
          <div className="cdc-send-grid">
            <label className="clabel" htmlFor="dc-mode">Mode</label>
            <select id="dc-mode" data-box="mode" className="cfield" disabled={!editing} value={form.mode} onChange={(event) => patch({ mode: event.target.value as DispatchForm['mode'] })}>
              {MODES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            {box('vehicle', 'Vehicle No', { maxLength: 20, placeholder: 'TN38AB1234', className: 'uppercase' })}
            {box('driver', 'Driver', { maxLength: 80 })}
            {box('phone', 'Driver Phone', { maxLength: 20, type: 'tel' })}
            {box('lr', 'LR No', { maxLength: 40 })}
            <span className="clabel">Freight</span>
            <output className="cfield cdc-out" aria-label="Freight">{shown ? freightWords(shown.delivery) : ''}</output>
          </div>
          <div className="crow cdc-where">
            <span className="clabel" id="dc-where">Where it is</span>
            <div className="cdc-steps" role="radiogroup" aria-labelledby="dc-where">
              {STEPS.map((step) => (
                <label key={step}>
                  {/* Enter, like Tab, lands on the step that is checked; the arrows move between them. */}
                  <input
                    type="radio" name="dc-step" data-box={step === form.status ? 'status' : undefined} data-enter-skip={step === form.status ? undefined : true} value={step} disabled={!editing}
                    checked={shown !== null && form.status === step} onChange={() => patch({ status: step })} onKeyDown={onLastKey}
                  />
                  <span aria-hidden="true">{STEP[step].sign}</span> {STEP[step].text}
                </label>
              ))}
            </div>
          </div>
        </section>
        <div className="cfoot"><span className="csay" role="status">{say ?? ''}</span></div>
      </div>
      <ButtonColumn mode={mode} onPress={press} busy={busy} skip={['n']} cancelled={cancelled} />
      <ChallanList query={listQuery} onQuery={setListQuery} turn={listTurn} picked={shown?.delivery.id ?? null} onPick={openFromList} today={today} />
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

/**
 * Durga's list beside the challan: DC No | Date | Party | Where, 50 newest, a cancelled bill's
 * struck through. Its box finds by DC number, party code, or a bill's words; Enter there goes to
 * the first challan. Double-click or Enter opens one.
 */
function ChallanList({ query, onQuery, turn, picked, onPick, today }: {
  query: string;
  onQuery: (query: string) => void;
  /** Raised when a challan was changed. */
  turn: number;
  picked: string | null;
  onPick: (row: ChallanRow) => void;
  today: string;
}) {
  const [rows, setRows] = useState<ChallanRow[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      void search(query).then((reply) => {
        if (left) return;
        if (!reply.ok) return setSaid(failed(reply));
        setRows(reply.data.rows);
        setSaid(reply.data.rows.length === 0 ? DC_SAY.noChallans : null);
      });
    }, 150);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [query, turn]);

  return (
    <div className="cparties cbills cdc-list">
      <div className="cparties-find">
        <input
          aria-label="Find a challan" placeholder="Find a challan: No. or party" data-enter-skip className="cfield" maxLength={60} value={query}
          onChange={(event) => onQuery(event.target.value.toUpperCase())}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.ctrlKey || event.altKey) return;
            event.preventDefault();
            event.currentTarget.closest('.cdc-list')?.querySelector<HTMLElement>('tbody tr')?.focus();
          }}
        />
      </div>
      <div className="cpm-scroll">
        <table className="ctable">
          <thead><tr><th>DC No</th><th>Date</th><th>Party</th><th>Where</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id} tabIndex={0} aria-selected={row.id === picked} className={row.cancelled ? 'cgone' : undefined} title={row.customer}
                onDoubleClick={() => onPick(row)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  onPick(row);
                }}
              >
                <td>{shortBillNo(row.dc_no, today)}</td>
                <td>{row.dc_date.slice(8, 10)}-{row.dc_date.slice(5, 7)}</td>
                <td className="cname">{row.customer.toUpperCase()}</td>
                <td>
                  {row.cancelled
                    ? <><span aria-hidden="true">✕ </span>Cancelled</>
                    : <><span aria-hidden="true">{STEP[row.status].sign} </span>{STEP[row.status].text}</>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </div>
  );
}
