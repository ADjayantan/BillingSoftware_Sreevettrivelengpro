'use client';

import { useState, type KeyboardEvent } from 'react';
import { ButtonColumn, SAVE_BUTTON } from '@/components/classic/button-column';
import { EntryBoxes, GoodsGrid, GoodsHead, GoodsScreen } from '@/components/classic/goods-boxes';
import { RowTable, type RowColumn } from '@/components/classic/row-table';
import { useFound } from '@/components/classic/use-found';
import { useGoodsKeys, useGoodsState, type GoodsBook } from '@/components/classic/use-goods-screen';
import { api } from '@/lib/api-client';
import { foundWords, type EntryButton } from '@/lib/entry-mode';
import * as g from '@/lib/goods-entry';
import { addDays } from '@/lib/india';
import { searchStuds } from '@/lib/master-search';
import * as o from '@/lib/order-form';
import type { OrderFound, OrderRow } from '@/lib/schemas/orders';

const { ORDER_SAY } = o;

const BOOK: GoodsBook<o.OrderForm, OrderFound> = {
  path: '/api/orders', no: 'order_no', words: ORDER_SAY, firstBox: 'refNo',
  blank: o.blankOrder, isBlank: o.isBlankOrder, chooseParty: o.chooseParty, changeLines: o.changeLines, newBody: o.orderNewBody, editBody: o.orderEditBody,
  numberOf: o.orderNumberOf, formOf: o.foundOrder, noOf: (order) => order.order_no, foundWords: (order) => foundWords(order.order_no), said: o.saidOrder,
};

/** Durga's grid of an order's items, and her list of saved orders (goodsCells and orderCells fill them). */
const ITEMS: readonly RowColumn[] = [
  { head: 'Item Code' }, { head: 'Item Description' }, { head: 'Qty', num: true }, { head: 'Rate', num: true }, { head: 'Value', num: true }, { head: 'Unit' }, { head: 'Ref.No' }, { head: 'Ref. Date' },
];
const ORDERS: readonly RowColumn[] = [
  { head: 'Ord No' }, { head: 'Date' }, { head: 'Code' }, { head: 'Party Name' }, { head: 'Grand Total', num: true }, { head: 'Net Amount', num: true },
];

/** Durga's Purchase Order prints nothing: her button does nothing there. */
const NO_PRINT: readonly EntryButton[] = ['print'];
const NONE_SHOWN: readonly EntryButton[] = ['edit', 'delete', 'print'];
const ITEM_BUTTONS: readonly EntryButton[] = ['update', 'delete'];
const NOTHING: readonly EntryButton[] = [];
const TERMS: ReadonlySet<string> = new Set<o.TermBox>(['discount', 'cgst', 'sgst', 'igst', 'other']);

/**
 * Durga's Purchase Order (specs/durga-order-plan.md, task 4): what a party asked for, with her Tax Details.
 * How it works is use-goods-screen.ts's, as the Delivery Challan; the Tax Details and the checks are
 * order-form.ts's. The saved orders and Tax Details share one place at the bottom, as hers.
 */
export default function ClassicOrder() {
  const [taxOpen, setTaxOpen] = useState(false);
  const s = useGoodsState(BOOK);
  const on = useGoodsKeys(BOOK, s, {
    entryProblem: (entry, lines) => g.entryProblem(entry, lines, ORDER_SAY),
    problem: (form, saved) => {
      const problem = o.orderProblem(form, s.today, saved);
      if (problem) return saved && problem.say === ORDER_SAY.noTax ? { ...problem, say: ORDER_SAY.checkTax } : problem;
      // Durga saves an order only after its Tax Details were looked at.
      return taxOpen ? null : { box: 'discount', say: ORDER_SAY.noTax };
    },
    toBox: (box) => {
      if (TERMS.has(box)) setTaxOpen(true);
    },
    onClear: () => setTaxOpen(false),
    onShown: () => setTaxOpen(true),
    askDelete: () => {
      if (s.found && !s.busy) on.ask(ORDER_SAY.deleteAsk, () => void remove(s.form.clientId), () => s.setSay(ORDER_SAY.notDeleted));
    },
  });
  const { form, shut } = s;

  async function remove(id: string): Promise<void> {
    s.setBusy(true);
    const reply = await api(`/api/orders/${id}`, 'DELETE');
    s.setBusy(false);
    if (!reply.ok) return s.setSay(`${ORDER_SAY.notDeleted}. ${on.failed(reply)}`);
    s.setListTurn((turn) => turn + 1);
    on.clear(ORDER_SAY.deleted);
  }

  function openTax(): void {
    s.setSay(null);
    on.focusBox('discount');
  }

  const priced = form.party ? { id: form.party.id, on: g.isDate(form.date) ? form.date : s.today } : null;
  return (
    <GoodsScreen s={s} on={on} name="Purchase Order">
      <div className="cinv-left">
        <GoodsHead
          s={s} on={on} name="Order" no={s.found?.doc.order_no ?? null} oldest={addDays(s.today, -366)}
          labels={{ no: 'Order Number', find: 'Find an order: its number or party', date: 'Order Date' }}
        />
        <section className="cbox citems cord-items" aria-label="Items">
          <div className="cord-entry">
            <EntryBoxes
              s={s} on={on} headings={{ ref: 'Ref.No / Date', item: 'Item Code / Description', quantity: 'Qty', rate: 'Rate' }}
              search={(q) => searchStuds(q, priced)} onPick={(stud) => s.setEntry((old) => g.takeStud(old, stud))} onNoMore={openTax}
            />
            <button type="button" className="cge-tax caqua" data-alt={shut ? undefined : 't'} disabled={shut} onClick={openTax}><span><u>T</u>ax</span></button>
          </div>
          <GoodsGrid s={s} on={on} columns={ITEMS} cells={g.goodsCells} />
        </section>
      </div>
      {taxOpen && <TaxDetails form={form} shut={shut} onTerm={(box, text) => s.setForm((old) => o.typeTerm(old, box, text))} onLast={() => on.focus(SAVE_BUTTON)} />}
      <ButtonColumn mode={s.mode} onPress={on.press} busy={s.busy} skip={['n']} without={s.finding ? NONE_SHOWN : NO_PRINT} over={s.changing ? ITEM_BUTTONS : NOTHING} />
      {!taxOpen && <SavedOrders q={s.finding ? s.findText : ''} turn={s.listTurn} today={s.today} onOpen={(id) => on.leaveTyped(() => void on.open(id))} />}
    </GoodsScreen>
  );
}

/** Durga's list of saved orders at the bottom, the newest first, or those Find looks for. */
function SavedOrders({ q, turn, today, onOpen }: { q: string; turn: number; today: string; onOpen: (id: string) => void }) {
  const { q: asked, rows, said } = useFound<OrderRow>('/api/orders', q, turn, { needsInternet: ORDER_SAY.needsInternet, none: ORDER_SAY.noOrders });
  return (
    <section className="cord-foot cord-list" data-q={asked} aria-label="Saved orders">
      <RowTable columns={ORDERS} rows={rows.map((row) => ({ key: row.id, cells: o.orderCells(row, today), title: row.order_no }))} onOpen={onOpen} />
      {said ? <p className="cnote px-2" role="status">{said}</p> : null}
    </section>
  );
}

/** Durga's Tax Details, which takes the list's place: the white boxes are typed, the grey ones worked out. */
function TaxDetails({ form, shut, onTerm, onLast }: {
  form: o.OrderForm;
  shut: boolean;
  onTerm: (box: o.TermBox, text: string) => void;
  /** Enter on Other Charges: on to Save. */
  onLast: () => void;
}) {
  const totals = o.orderTotals(form);
  const box = (name: o.TermBox, label: string, extra: { maxLength: number; onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void }) => (
    <input
      className="cfield cnum" aria-label={label} data-box={name} inputMode="decimal" autoComplete="off" disabled={shut} value={form[name]}
      onChange={(event) => onTerm(name, event.target.value)} {...extra}
    />
  );
  const figure = (label: string, value: string, className = 'cfield cro') => <output className={className} aria-label={label}>{value}</output>;
  return (
    <section className="cbox ctax cord-foot cord-tax" aria-label="Tax Details">
      <span className="ccap">Tax Details</span>
      <div className="cord-terms">
        <span className="cred">Grand Total</span>{figure('Grand Total', totals.gross, 'cfield cro cord-wide')}
        <span className="cred">Discount</span>{box('discount', 'Discount %', { maxLength: 6 })}{figure('Discount amount', totals.discount)}
        <span className="cred">Taxable Amount</span>{figure('Taxable Amount', totals.taxable, 'cfield cro cord-wide')}
      </div>
      <div className="cord-terms cord-taxes">
        <span>CGST Tax</span>{box('cgst', 'CGST %', { maxLength: 7 })}{figure('CGST amount', totals.cgst)}
        <span>SGST Tax</span>{box('sgst', 'SGST %', { maxLength: 7 })}{figure('SGST amount', totals.sgst)}
        <span>IGST Tax</span>{box('igst', 'IGST %', { maxLength: 7 })}{figure('IGST amount', totals.igst)}
      </div>
      <div className="cord-terms cord-net">
        <span className="cred">Other Charges</span>
        {box('other', 'Other Charges', {
          maxLength: 14,
          onKeyDown: (event) => {
            if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
            event.preventDefault();
            onLast();
          },
        })}
        <span className="cred">Rounded Off</span>{figure('Rounded Off', totals.roundOff)}
        <b>NET AMOUNT</b>{figure('Net Amount', totals.net, 'cnetbox')}
      </div>
    </section>
  );
}
