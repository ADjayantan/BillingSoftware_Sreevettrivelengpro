'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ButtonColumn, SAVE_BUTTON } from '@/components/classic/button-column';
import { EntryBoxes, GoodsGrid, GoodsHead, GoodsScreen } from '@/components/classic/goods-boxes';
import { RowTable, type RowColumn } from '@/components/classic/row-table';
import { useFound } from '@/components/classic/use-found';
import { useGoodsKeys, useGoodsState, type GoodsBook, type GoodsKeys } from '@/components/classic/use-goods-screen';
import { usePending } from '@/components/classic/use-pending';
import { api } from '@/lib/api-client';
import * as c from '@/lib/challan-form';
import { DISPATCH_SAY } from '@/lib/dispatch-form';
import { unitWord } from '@/lib/durga-text';
import { SAY, type EntryButton } from '@/lib/entry-mode';
import * as g from '@/lib/goods-entry';
import { addDays } from '@/lib/india';
import { searchStuds, type Option } from '@/lib/master-search';
import { pendingCells, pendingLeft, pendingMatches, pendingOption, pendingRefs } from '@/lib/pending';
import type { StudItem } from '@/lib/schemas/masters';
import type { ChallanFound, ChallanRow, PendingRow } from '@/lib/schemas/orders';
import { DispatchDetails } from './dispatch-details';

const { DC_SAY } = c;

const BOOK: GoodsBook<c.ChallanForm, ChallanFound> = {
  path: '/api/deliveries', no: 'dc_no', words: DC_SAY, firstBox: 'mode',
  blank: c.blankChallan, isBlank: c.isBlankChallan, chooseParty: c.chooseParty, changeLines: (form, lines) => ({ ...form, lines }), newBody: c.challanNewBody, editBody: c.challanEditBody,
  numberOf: c.challanNumberOf, formOf: c.foundChallan, noOf: (found) => found.delivery.dc_no, foundWords: c.challanFoundWords, said: c.saidChallan,
};

/** Durga's grid, her Pending Details and her list of saved challans (challanCells, pendingCells and challanRowCells fill them). */
const ITEMS: readonly RowColumn[] = [
  { head: 'Item Code' }, { head: 'Item Description' }, { head: 'Qty', num: true }, { head: 'Rate', num: true }, { head: 'Value', num: true }, { head: 'Unit' }, { head: 'Ref.No' }, { head: 'Ref. Date' },
  { head: 'Order Mode' }, { head: 'HSN No' }, { head: 'Order No' }, { head: 'Order Date' }, { head: 'Order Qty', num: true },
];
const PENDING: readonly RowColumn[] = [
  { head: 'No' }, { head: 'Date' }, { head: 'Item Code' }, { head: 'Description' }, { head: 'Qty', num: true }, { head: 'Pending', num: true }, { head: 'Rate', num: true }, { head: 'Unit' }, { head: 'Order No' },
];
const CHALLANS: readonly RowColumn[] = [{ head: 'DC No' }, { head: 'Date' }, { head: 'Code' }, { head: 'Party Name' }];

const NONE_SHOWN: readonly EntryButton[] = ['edit', 'delete', 'print'];
/** A job-work bill's own challan: its items are the bill's. */
const THE_BILLS: readonly EntryButton[] = ['edit'];
const ITEM_BUTTONS: readonly EntryButton[] = ['update', 'delete'];
const NOTHING: readonly EntryButton[] = [];

/**
 * Durga's Delivery Challan (specs/durga-order-plan.md, task 5): goods that go before their bill, DIRECT or
 * from the party's pending orders (ORDER). How it works is use-goods-screen.ts's, as the Customer
 * Order; the Order Modes and the checks are challan-form.ts's.
 */
export default function ClassicChallan() {
  const router = useRouter();
  /** Durga's Pending Details lie over the grid in ORDER mode, until Finish. */
  const [pendingOpen, setPendingOpen] = useState(true);
  /** How a saved challan's goods go, in the list's place. */
  const [sendOpen, setSendOpen] = useState(false);
  /** Why a challan is cancelled; null while it is not asked. */
  const [reason, setReason] = useState<string | null>(null);
  /** The reason as it is now: the question's Yes was drawn before it was typed. */
  const why = useRef('');

  const s = useGoodsState(BOOK);
  const { form, entry, shut } = s;
  const doc = s.found?.doc ?? null;
  const ordering = !shut && entry.mode === 'ORDER';
  const pending = usePending(ordering ? (form.party?.id ?? null) : null, 'ORDER', doc?.delivery.id ?? null, DC_SAY.needsInternet);
  const leftOver = (lines: readonly g.GoodsLine[], changing: number | null): PendingRow[] =>
    pendingLeft(pending.rows ?? [], lines.map((line) => (line.key === changing ? null : line.source?.id)));
  const rows = leftOver(form.lines, entry.key);

  const on: GoodsKeys<c.ChallanForm, ChallanFound> = useGoodsKeys(BOOK, s, {
    entryProblem: (typed, lines) => c.entryProblem(typed, lines, pending.rows),
    problem: (ready, saved) => c.challanProblem(ready, s.today, saved),
    onClear: () => {
      setPendingOpen(true);
      setSendOpen(false);
    },
    onShown: () => setSendOpen(false),
    // An order's next line, while it has one; then Save.
    afterLine: (typed, lines) => {
      if (typed.mode !== 'ORDER') return null;
      return leftOver(lines, null).length > 0 && pendingOpen ? '.cpend tbody tr' : SAVE_BUTTON;
    },
    onSaved: (answer) => on.ask(SAY.printAsk, () => print(String(answer.delivery_id)), () => on.focus('[data-alt="n"]')),
    askDelete,
    print: () => {
      if (doc) print(doc.delivery.id);
    },
  });

  const print = (id: string): void => router.push(`/invoices/${id}/print?challan=1&paper=a4&copies=all`);

  /** Durga's Delete cancels, with the reason: GST keeps the number. A job-work bill's challan goes with its bill. */
  function askDelete(): void {
    if (!doc || s.busy) return;
    const { bill, delivery } = doc;
    const no = (): void => s.setSay(DC_SAY.notDeleted);
    if (bill) return on.ask(c.deleteWithBill(bill.invoice_no), () => router.push(`/invoices/${bill.id}`), no);
    typeReason('');
    s.setQuestion({
      text: DC_SAY.deleteAsk,
      yes: () => {
        s.setQuestion(null);
        setReason(null);
        void remove(delivery.id, why.current.trim());
      },
      no: () => {
        s.setQuestion(null);
        setReason(null);
        no();
      },
    });
  }

  function typeReason(typed: string): void {
    why.current = typed;
    setReason(typed);
  }

  async function remove(id: string, because: string): Promise<void> {
    s.setBusy(true);
    const reply = await api(`/api/deliveries/${id}`, 'DELETE', { reason: because });
    s.setBusy(false);
    if (!reply.ok) return s.setSay(`${DC_SAY.notDeleted}. ${on.failed(reply)}`);
    s.setListTurn((turn) => turn + 1);
    on.clear(DC_SAY.deleted);
  }

  function chooseMode(mode: g.GoodsEntry['mode']): void {
    s.setEntry((old) => c.typeMode(old, mode));
    setPendingOpen(true);
    s.setSay(mode === 'ORDER' && !form.party ? DC_SAY.party : null);
  }

  /** Durga's Finish: no more items. */
  function finish(): void {
    setPendingOpen(false);
    on.focus(SAVE_BUTTON);
  }

  const priced = form.party ? { id: form.party.id, on: g.isDate(form.date) ? form.date : s.today } : null;
  const search = async (q: string): Promise<Option<StudItem | PendingRow>[]> =>
    entry.mode === 'ORDER' ? pendingMatches(rows, entry.refNo, q).map(pendingOption) : searchStuds(q, priced);
  function takeOrder(row: PendingRow): void {
    if (form.party) s.setEntry(c.takePending(entry, row, form.party.id));
  }
  return (
    <GoodsScreen
      s={s} on={on} name="Delivery Challan" className="cdc"
      reason={reason === null ? undefined : { label: 'Why is it cancelled?', value: reason, onChange: typeReason }}
    >
      <div className="cinv-left">
        <GoodsHead
          s={s} on={on} name="Challan" no={doc?.delivery.dc_no ?? null} oldest={addDays(s.today, -31)}
          labels={{ no: 'No.', find: 'Find a challan: its number or party', date: 'Date' }}
        />
        <section className="cbox citems cord-items" aria-label="Items">
          <div className="cord-entry">
            <label className="cde-mode">
              <span className="chead-cap">Order Mode</span>
              <select
                className="cfield" aria-label="Order Mode" data-box="mode" disabled={shut} value={entry.mode} onChange={(event) => chooseMode(event.target.value === 'ORDER' ? 'ORDER' : 'DIRECT')}
                onFocus={() => setPendingOpen(true)}
              >
                <option>DIRECT</option>
                <option>ORDER</option>
              </select>
            </label>
            <EntryBoxes
              s={s} on={on} headings={{ ref: 'Ref. No / Date', item: 'Item Code / Description', quantity: 'Quantity', rate: 'Rate' }}
              refs={ordering ? pendingRefs(rows) : undefined} search={search} onNoMore={finish}
              onPick={(picked) => {
                if ('source_id' in picked) takeOrder(picked);
                else s.setEntry((old) => g.takeStud(old, picked));
              }}
            />
            <span className="cde-unit cde-fact">Unit <output aria-label="Unit">{entry.item ? unitWord(entry.item.unit) : ''}</output></span>
            <span className="cde-hsn cde-fact">HSN No. <output aria-label="HSN No">{entry.item?.hsn ?? ''}</output></span>
            <button type="button" className="cfinish" data-alt={shut ? undefined : 'h'} disabled={shut} onClick={finish}><span>Finis<u>h</u></span></button>
          </div>
          <GoodsGrid
            s={s} on={on} columns={ITEMS} cells={(line) => c.challanCells(line, s.today)}
            over={ordering && form.party && pendingOpen ? (
              <section className="cpend" aria-label="Pending Details">
                <span className="ccap">Pending Details</span>
                <div className="cpend-scroll">
                  <RowTable
                    columns={PENDING} rows={rows.map((row) => ({ key: row.source_id, cells: pendingCells(row, s.today) }))} picked={entry.source?.id ?? null}
                    onOpen={(id) => {
                      const row = rows.find((one) => one.source_id === id);
                      if (!row) return;
                      takeOrder(row);
                      s.setSay(null);
                      on.focusBox('quantity');
                    }}
                  />
                  {pending.said || pending.rows?.length === 0 ? <p className="cnote px-2" role="status">{pending.said ?? DC_SAY.noPending}</p> : null}
                </div>
              </section>
            ) : null}
          >
            {doc ? <button type="button" className="csmall ml-auto" aria-expanded={sendOpen} onClick={() => setSendOpen(!sendOpen)}>Vehicle, where it is</button> : null}
          </GoodsGrid>
        </section>
      </div>
      <ButtonColumn
        mode={s.mode} onPress={on.press} busy={s.busy} skip={['n']} cancelled={doc?.cancelled ?? false}
        without={s.finding ? NONE_SHOWN : doc?.bill ? THE_BILLS : NOTHING} over={s.changing ? ITEM_BUTTONS : NOTHING}
      />
      {doc && s.found && sendOpen ? (
        <DispatchDetails
          key={doc.delivery.id} delivery={doc.delivery} shut={doc.cancelled} failed={on.failed} onSaid={s.setSay}
          onSaved={(delivery) => {
            s.setFound((old) => (old ? { ...old, doc: { ...old.doc, delivery: { ...old.doc.delivery, ...delivery, dc_no: old.doc.delivery.dc_no } } } : null));
            s.setSay(DISPATCH_SAY.saved);
          }}
        />
      ) : (
        <SavedChallans q={s.finding ? s.findText : ''} turn={s.listTurn} today={s.today} picked={doc?.delivery.id ?? null} onOpen={(id) => on.leaveTyped(() => void on.open(id))} />
      )}
    </GoodsScreen>
  );
}

/** Durga's list of saved challans at the bottom, the newest first, or those Find looks for; a cancelled one struck through. */
function SavedChallans({ q, turn, today, picked, onOpen }: { q: string; turn: number; today: string; picked: string | null; onOpen: (id: string) => void }) {
  const { q: asked, rows, said } = useFound<ChallanRow>('/api/deliveries', q, turn, { needsInternet: DC_SAY.needsInternet, none: DC_SAY.noChallans });
  return (
    <section className="cord-foot cord-list" data-q={asked} aria-label="Saved challans">
      <RowTable columns={CHALLANS} rows={rows.map((row) => ({ key: row.id, cells: c.challanRowCells(row, today), gone: row.cancelled, title: row.dc_no }))} picked={picked} onOpen={onOpen} />
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </section>
  );
}
