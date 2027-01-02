'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { ButtonColumn } from '@/components/classic/button-column';
import { ConfirmDialog } from '@/components/classic/confirm-dialog';
import { focusLater } from '@/components/classic/focus-later';
import { enterAdvances } from '@/components/enter-advance';
import { Typeahead } from '@/components/typeahead';
import { useAltN } from '@/components/use-alt-n';
import { api, isDown, type ApiResult } from '@/lib/api-client';
import type { EntryButton, EntryMode } from '@/lib/entry-mode';
import { istDate } from '@/lib/india';
import { searchCustomers, searchStuds, type Option } from '@/lib/master-search';
import { findSuggestions, rememberFind } from '@/lib/find-history';
import { productCode, productName } from '@/lib/products';
import {
  billTakes, blankRate, foundRate, isBlankRate, RATE_SAY, rateCells, rateFigures, rateInput, rateProblem, rateRefusal, rateTerms, takeItem, takeParty,
  typeTax, withSign, type RateBox, type RateForm,
} from '@/lib/rate-form';
import type { Customer, StudItem } from '@/lib/schemas/masters';
import type { PartyRateRow } from '@/lib/schemas/rates';

/** A page of GET /api/party-rates: one item's rates for every party. */
interface RatesFound {
  rows: PartyRateRow[];
  hasMore: boolean;
}

/** Durga's Rate Master has no Edit, Update or Print: a wrong rate is deleted and typed again. */
const HIDDEN: readonly EntryButton[] = ['edit', 'update', 'print'];
/** On Find, Delete lights only once a rate is shown. */
const NO_RATE_SHOWN: readonly EntryButton[] = ['delete'];
const ALL_THERE: readonly EntryButton[] = [];

/** Durga's 21 columns (rate-form.ts's rateCells fills them), and those that hold figures. */
const HEADS = [
  'P Code', 'Party Name', 'Rate', 'Date', 'Discount', 'Net Amount', 'Itemcode', 'Description', 'S Unit', 'P Unit', 'Conv',
  'Disc Amt', 'CGST', 'CGST Amt', 'SGST', 'SGST Amt', 'IGST', 'IGST Amt', 'Packing Amt', 'Trans Amt', 'Rndoff',
] as const;
const FIGURES = new Set([2, 4, 5, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);

/** Where the cursor goes for a box: the two find boxes are inputs inside their places. */
const AT: Partial<Record<RateBox, string>> = { item: '[data-place="item"] input', party: '[data-place="party"] input' };

const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? RATE_SAY.needsInternet : reply.message);

const readRates = (item: StudItem, page: number): Promise<ApiResult<RatesFound>> =>
  api<RatesFound>(`/api/party-rates?${new URLSearchParams({ item: item.id, page: String(page) }).toString()}`);

// Recheck the saved IDs against the current master before offering any rates.
async function recentItems(): Promise<Option<StudItem>[]> {
  const rows = await Promise.all(findSuggestions('rate-items', '').map(async ({ text, count }) => {
    const match = (await searchStuds(text)).find(({ value }) => productCode(value.product_no) === text);
    if (match) return { ...match, detail: (count > 1 ? 'Frequent' : 'Recent') + ' · ' + match.value.sku_code };
  }));
  return rows.flatMap((row) => row ? [row] : []);
}

/** Only a party the cloud has: one saved on this PC alone has no code yet, and no rate can name it. */
const searchParties = async (q: string): Promise<Option<Customer>[]> => (await searchCustomers(q)).filter(({ value }) => value.party_code !== null);

/**
 * Durga's Rate Master (specs/durga-rate-plan.md, task 4): a rate per item, party, Store Unit and date, with
 * her discount, taxes, charges and Net Rate / Unit; under it the item's rates for every party. Its modes
 * are Start (nothing typed), New and Find (an item's rates listed, or one of them shown, closed). Every
 * figure is billing-math's (through rate-form.ts); the checks before Save are rate-form.ts's, and the route
 * has the last word. No Edit: a wrong rate is deleted and typed again.
 */
export default function ClassicRate() {
  const router = useRouter();
  const page = useRef<HTMLFormElement>(null);
  const [today] = useState(() => istDate(new Date()));
  const [form, setForm] = useState<RateForm>(() => blankRate(today));
  const [itemText, setItemText] = useState('');
  const [partyText, setPartyText] = useState('');
  /** The rate opened from the list or just saved, shown closed; null while one is typed or looked for. */
  const [shown, setShown] = useState<PartyRateRow | null>(null);
  /** Find pressed: the description box takes the item whose rates to list. */
  const [finding, setFinding] = useState(false);
  /** The item whose rates the list shows. */
  const [listed, setListed] = useState<StudItem | null>(null);
  const [rates, setRates] = useState<PartyRateRow[]>([]);
  const [ratesPage, setRatesPage] = useState(1);
  const [more, setMore] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ text: string; yes: () => void } | null>(null);
  /** The item chosen this moment: a box left with words that are no item is told so on the spot. */
  const itemNow = useRef<StudItem | null>(null);
  /** Raised for each reading of the list: an older answer is for an item no longer chosen. */
  const listTurn = useRef(0);

  const mode: EntryMode = shown || finding ? 'find' : isBlankRate(form) ? 'start' : 'new';
  /** A rate shown, or one being looked for: nothing is typed, as in Durga. */
  const shut = mode === 'find';
  const figures = rateFigures(rateTerms(form));
  const patch = (change: Partial<RateForm>): void => setForm((old) => ({ ...old, ...change }));

  const focus = (selector: string): void =>
    focusLater(() => page.current?.querySelector<HTMLElement>(selector), (target) => {
      if (target instanceof HTMLInputElement && target.type !== 'date') target.select();
    });
  const focusBox = (box: RateBox): void => focus(AT[box] ?? `[data-box="${box}"]`);

  // Alt+N is a new rate here, as on every master; without this it would open a new bill.
  useAltN(() => askNew());

  /** Durga's Start (or, with `find`, Find): nothing chosen or typed, the date today, the list empty. */
  function clear(find: boolean, words: string | null = null): void {
    listTurn.current += 1;
    itemNow.current = null;
    setShown(null);
    setFinding(find);
    setForm(blankRate(today));
    setItemText('');
    setPartyText('');
    setListed(null);
    setRates([]);
    setMore(false);
    setSay(words);
    focusBox('item');
  }

  /** A new rate being typed is not dropped without asking. */
  function leaveTyped(then: () => void): void {
    if (mode !== 'new' && (shown || finding || (!itemText.trim() && !partyText.trim()))) return then();
    setQuestion({
      text: RATE_SAY.clearAsk,
      yes: () => {
        setQuestion(null);
        then();
      },
    });
  }

  function askNew(): void {
    leaveTyped(() => clear(false));
  }

  /** The item's rates for every party; on Find the cursor goes to the first, or Durga says there are none. */
  async function listRates(item: StudItem, onFind: boolean): Promise<void> {
    const turn = ++listTurn.current;
    const reply = await readRates(item, 1);
    if (turn !== listTurn.current) return;
    if (!reply.ok) return setSay(failed(reply));
    setListed(item);
    setRates(reply.data.rows);
    setRatesPage(1);
    setMore(reply.data.hasMore);
    if (!onFind) return;
    if (reply.data.rows.length === 0) {
      setSay(RATE_SAY.noRates);
      focusBox('item');
    } else focus('.crate-list tbody tr');
  }

  async function moreRates(): Promise<void> {
    const item = listed;
    if (!item) return;
    const turn = listTurn.current;
    const reply = await readRates(item, ratesPage + 1);
    if (turn !== listTurn.current) return;
    if (!reply.ok) return setSay(failed(reply));
    setRates((old) => [...old, ...reply.data.rows]);
    setRatesPage(ratesPage + 1);
    setMore(reply.data.hasMore);
  }

  function pickItem(item: StudItem): void {
    if (finding) rememberFind('rate-items', productCode(item.product_no));
    itemNow.current = item;
    setItemText(productName(item));
    setSay(null);
    // On Find only the item is chosen; on a new rate it brings its unit and, with the party, the taxes.
    setForm((old) => (finding ? { ...old, item } : takeItem(old, item)));
    void listRates(item, finding);
  }

  /** Words typed over the item: it is no longer chosen. */
  function typeItem(text: string): void {
    setItemText(text);
    if (!itemNow.current) return;
    itemNow.current = null;
    patch({ item: null });
  }

  /** Enter on words that are no item: Durga says so and the cursor stays. */
  function onItemKey(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Enter' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (itemNow.current || !(event.target instanceof HTMLInputElement) || event.target.value.trim() === '') return;
    event.preventDefault();
    setSay(RATE_SAY.wrongItem);
  }

  /** Leaving the description box for another box with words that are no item: the same, and back to it. */
  function onItemBlur(event: FocusEvent<HTMLDivElement>): void {
    const next = event.relatedTarget;
    if (itemNow.current || !(next instanceof HTMLElement) || !next.closest('.cinv-left')) return;
    if (!(event.target instanceof HTMLInputElement) || event.target.value.trim() === '') return;
    setSay(RATE_SAY.wrongItem);
    focusBox('item');
  }

  function pickParty(customer: Customer): void {
    setPartyText(customer.name);
    const { id, name, party_code, state_code, is_sez } = customer;
    setForm((old) => takeParty(old, { id, name, party_code, state_code, is_sez }));
  }

  /** A saved rate, closed, as Find opens it. */
  function showRate(row: PartyRateRow, item: StudItem, words: string | null): void {
    itemNow.current = item;
    setShown(row);
    setFinding(false);
    setForm(foundRate(row, item));
    setItemText(productName(item));
    setPartyText(row.party.name);
    setSay(words);
  }

  function openRow(row: PartyRateRow): void {
    const item = listed;
    if (item) leaveTyped(() => showRate(row, item, null));
  }

  /** rate-form.ts's checks top to bottom, then Durga's question. */
  function askSave(): void {
    if (busy) return;
    const problem = rateProblem(form);
    if (problem) {
      setSay(problem.say);
      return focusBox(problem.box);
    }
    setQuestion({
      text: RATE_SAY.saveAsk,
      yes: () => {
        setQuestion(null);
        void save();
      },
    });
  }

  async function save(): Promise<void> {
    const item = form.item;
    if (!item) return;
    setBusy(true);
    const reply = await api<PartyRateRow>('/api/party-rates', 'POST', rateInput(form));
    setBusy(false);
    if (!reply.ok) {
      if (isDown(reply)) return setSay(RATE_SAY.needsInternet);
      const { box, say: words } = rateRefusal(reply);
      setSay(words);
      if (box) focusBox(box);
      return;
    }
    showRate(reply.data, item, RATE_SAY.saved);
    focus('[data-alt="n"]');
    void listRates(item, false);
  }

  function askDelete(): void {
    const row = shown;
    const item = listed ?? form.item;
    if (!row || !item) return;
    setQuestion({
      text: RATE_SAY.deleteAsk,
      yes: () => {
        setQuestion(null);
        void remove(row, item);
      },
    });
  }

  /** The edit log keeps the rate; the screen stays on the item, its rates read again. */
  async function remove(row: PartyRateRow, item: StudItem): Promise<void> {
    setBusy(true);
    const reply = await api<{ deleted: boolean }>(`/api/party-rates/${row.id}`, 'DELETE');
    setBusy(false);
    if (!reply.ok) return setSay(failed(reply));
    itemNow.current = item;
    setShown(null);
    setFinding(true);
    setForm({ ...blankRate(today), item });
    setPartyText('');
    setSay(RATE_SAY.deleted);
    await listRates(item, false);
    focusBox('item');
  }

  async function findRates(): Promise<void> {
    if (shown) return clear(true);
    if (form.item) return listRates(form.item, true);
    const text = itemText.trim().toUpperCase();
    if (!text) return leaveTyped(() => clear(true));
    setBusy(true);
    const options = await searchStuds(text);
    setBusy(false);
    const match = options.find(({ value }) => value.sku_code === text)
      ?? options.find(({ value }) => productCode(value.product_no) === text)
      ?? (options.length === 1 && !options[0]?.loose ? options[0] : null);
    if (!match) {
      setSay(RATE_SAY.wrongItem);
      return focusBox('item');
    }
    const item = match.value;
    if (finding) return pickItem(item);
    rememberFind('rate-items', productCode(item.product_no));
    // Review the list without changing any unsaved rate or party details.
    await listRates(item, true);
  }

  function press(button: EntryButton): void {
    if (button === 'exit') leaveTyped(() => router.push('/home'));
    else if (button === 'new') askNew();
    else if (button === 'find') void findRates();
    else if (button === 'save') askSave();
    else if (button === 'delete') askDelete();
    else if (button === 'cancel') leaveTyped(() => clear(false));
    else setSay(RATE_SAY.notAllowed);
  }

  /** Enter on Transport goes to Save, and Enter there presses it. */
  function onLastKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    focus('[data-alt="s"]');
  }

  const taxBox = (box: 'discount' | 'cgst' | 'sgst' | 'igst', label: string, figure: string | undefined) => (
    <>
      <label className="clabel" htmlFor={`r-${box}`}>{label}</label>
      <input
        id={`r-${box}`} className="cfield cnum" data-box={box} inputMode="decimal" autoComplete="off" maxLength={7} disabled={shut} value={form[box]}
        onChange={(event) => {
          const typed = event.target.value;
          setForm((old) => (box === 'discount' ? { ...old, discount: typed } : typeTax(old, box, typed)));
        }}
      />
      <span className="clabel">%</span>
      <output className="cfield cro" data-fig={box} aria-label={`${label.replace(' (%)', '')} amount`}>{figure ?? ''}</output>
    </>
  );

  return (
    <form
      ref={page} className="cinv crate" aria-label="Rate Master" noValidate onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === 'find') setSay(RATE_SAY.notAllowed);
        else askSave();
      }}
    >
      <div className="cinv-left">
        <div className="crate-top">
          <span className="clabel">Item Details</span>
          <output className="cfield cro crate-code" aria-label="Item Code">{form.item?.sku_code ?? ''}</output>
          <div className="min-w-0" data-place="item" onKeyDown={onItemKey} onBlur={onItemBlur}>
            <Typeahead
              key={finding ? 'find' : 'entry'} onEmptyFocus={finding ? recentItems : undefined}
              inputLabel="Item Description" placeholder="ID, code or name" text={itemText} picked={form.item !== null} search={searchStuds} autoFocus disabled={shown !== null}
              onText={typeItem} onPick={(option) => pickItem(option.value)}
              onEmptyEnter={() => {
                if (!finding) return false;
                setSay(RATE_SAY.checkItem);
                return true;
              }}
            />
          </div>
        </div>

        <section className="cbox chead" aria-label="Item Details">
          <span className="ccap">Item Details</span>
          <div className="crate-units">
            <label className="clabel" htmlFor="r-unit">Store Unit</label>
            <select id="r-unit" className="cfield" data-box="unit" disabled={shut} value={form.unit} onChange={(event) => patch({ unit: event.target.value === 'kg' ? 'kg' : 'pcs' })}>
              <option value="pcs">NOS</option>
              <option value="kg">KGS</option>
            </select>
            <label className="clabel" htmlFor="r-punit">Purchase Unit</label>
            <input
              id="r-punit" className="cfield uppercase" data-box="purchaseUnit" data-enter-skip autoComplete="off" maxLength={5} disabled={shut} value={form.purchaseUnit}
              onChange={(event) => patch({ purchaseUnit: event.target.value.toUpperCase() })}
            />
            <label className="clabel" htmlFor="r-factor">Conversion Factor</label>
            <input
              id="r-factor" className="cfield cnum" data-box="factor" data-enter-skip inputMode="decimal" autoComplete="off" maxLength={10} disabled={shut} value={form.factor}
              onChange={(event) => patch({ factor: event.target.value.trim() })}
            />
          </div>
        </section>

        <section className="cbox citems" aria-label="Rate Details">
          <span className="ccap">Rate Details</span>
          <div className="crate-rate">
            <span className="clabel">Party Code/Name</span>
            <output className="cfield cro crate-code" aria-label="Party Code">{form.party?.party_code ?? ''}</output>
            <div className="min-w-0" data-place="party">
              <Typeahead
                inputLabel="Party Name" placeholder="Code or name" text={partyText} picked={form.party !== null} search={searchParties} disabled={shut}
                onText={(text) => {
                  setPartyText(text);
                  if (form.party) patch({ party: null });
                }}
                onPick={(option) => pickParty(option.value)}
              />
            </div>
            <label className="clabel" htmlFor="r-rate">Rate / Unit</label>
            <input
              id="r-rate" className="cfield cnum" data-box="rate" inputMode="decimal" autoComplete="off" maxLength={14} disabled={shut} value={form.rate}
              onChange={(event) => patch({ rate: event.target.value.trim() })}
            />
            <div className="crate-line">
              <label className="clabel" htmlFor="r-date">Date of Rate</label>
              <input
                id="r-date" className="cfield crate-date" data-box="date" type="date" min="2000-01-01" max="2099-12-31" disabled={shut} value={form.date}
                onChange={(event) => patch({ date: event.target.value })}
              />
            </div>
          </div>
        </section>

        <section className="cbox creg" aria-label="Tax Details">
          <span className="ccap">Tax Details</span>
          <div className="crate-tax">
            <div className="crate-taxes">
              {taxBox('discount', 'Discount (%)', figures?.discount)}
              {taxBox('cgst', 'CGST (%)', figures?.cgst)}
              {taxBox('sgst', 'SGST (%)', figures?.sgst)}
              {taxBox('igst', 'IGST (%)', figures?.igst)}
            </div>
            <div className="crate-charges">
              <label className="clabel" htmlFor="r-packing">Packing Charges</label>
              <input
                id="r-packing" className="cfield cnum" data-box="packing" inputMode="decimal" autoComplete="off" maxLength={14} disabled={shut} value={form.packing}
                onChange={(event) => patch({ packing: event.target.value.trim() })}
              />
              <label className="clabel" htmlFor="r-transport">Transport Charges</label>
              <input
                id="r-transport" className="cfield cnum" data-box="transport" inputMode="decimal" autoComplete="off" maxLength={14} disabled={shut} value={form.transport}
                onChange={(event) => patch({ transport: event.target.value.trim() })} onKeyDown={onLastKey}
              />
              <span className="clabel">Rounded Off</span>
              <output className="cfield cro" data-fig="roundOff" aria-label="Rounded Off">{figures ? withSign(figures.roundOff) : ''}</output>
              <span className="clabel crate-net">Net Rate / Unit</span>
              <output className="cfield cro crate-netbox" data-fig="net" aria-label="Net Rate / Unit">{figures?.net ?? ''}</output>
            </div>
          </div>
        </section>

        <div className="cfoot">
          <span className="cdelhint crate-takes">{billTakes(form)}</span>
          {say ? <span role="status" className="csay">{say}</span> : null}
        </div>
      </div>

      <ButtonColumn mode={mode} onPress={press} busy={busy} skip={['n']} without={shut && !shown ? NO_RATE_SHOWN : ALL_THERE} hidden={HIDDEN} />
      <RateList item={listed} rows={rates} more={more} onMore={() => void moreRates()} picked={shown?.id ?? null} onPick={openRow} />
      <ConfirmDialog text={question?.text ?? null} onYes={() => question?.yes()} onNo={() => setQuestion(null)} />
    </form>
  );
}

/**
 * Durga's list under the Rate Master: the chosen item's rates for every party, by party code, a piece
 * before a kg, the newest date first; her 21 columns, scrolling sideways inside their frame. Double-click
 * or Enter opens one; the arrows go up and down the rates.
 */
function RateList({ item, rows, more, onMore, picked, onPick }: {
  item: StudItem | null;
  rows: readonly PartyRateRow[];
  more: boolean;
  onMore: () => void;
  picked: string | null;
  onPick: (row: PartyRateRow) => void;
}) {
  return (
    <section className="crate-list" aria-label="Rates of this item">
      <div className="crate-scroll">
        <table className="ctable">
          <thead><tr>{HEADS.map((head, i) => <th key={head} className={FIGURES.has(i) ? 'cnum' : undefined}>{head}</th>)}</tr></thead>
          <tbody>
            {item
              ? rows.map((row) => (
                  <tr
                    key={row.id} tabIndex={0} aria-selected={row.id === picked}
                    onDoubleClick={() => onPick(row)}
                    onKeyDown={(event) => {
                      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        onPick(row);
                      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        const next = event.key === 'ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
                        if (next instanceof HTMLElement) next.focus();
                      }
                    }}
                  >
                    {rateCells(row, item).map((cell, i) => <td key={HEADS[i]} className={FIGURES.has(i) ? 'cnum' : undefined}>{cell}</td>)}
                  </tr>
                ))
              : null}
          </tbody>
        </table>
        {more ? <button type="button" className="csmall cpm-more" onClick={onMore}>More rates</button> : null}
      </div>
    </section>
  );
}
