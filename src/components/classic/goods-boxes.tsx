'use client';

import { FindInput } from '@/components/find-input';
import type { ReactNode } from 'react';
import { enterAdvances } from '@/components/enter-advance';
import { Typeahead } from '@/components/typeahead';
import { SAY, shortBillNo } from '@/lib/entry-mode';
import { typeCode, typeDescription, typeRefNo, type GoodsEntry } from '@/lib/goods-entry';
import { searchCustomers, type Option } from '@/lib/master-search';
import type { Customer } from '@/lib/schemas/masters';
import { ConfirmDialog } from './confirm-dialog';
import { PartyList } from './party-list';
import { RowTable, type RowColumn } from './row-table';
import type { GoodsForm, GoodsKeys, GoodsState } from './use-goods-screen';

/** What Durga's Customer Order and Delivery Challan draw alike; use-goods-screen.ts is how they work. */
interface Parts<F extends GoodsForm, D> {
  s: GoodsState<F, D>;
  on: GoodsKeys<F, D>;
}

/** The screen around the boxes: Enter from box to box, Ctrl+Enter saves, the party list, Durga's question. */
export function GoodsScreen<F extends GoodsForm, D>({ s, on, name, className = '', children, reason }: Parts<F, D> & {
  name: string;
  className?: string;
  children: ReactNode;
  /** A question of the screen's own that asks why. */
  reason?: { label: string; value: string; onChange: (value: string) => void } | undefined;
}) {
  return (
    <form
      className={`cinv cord ${className}`} aria-label={name} noValidate onKeyDown={enterAdvances}
      onSubmit={(event) => {
        event.preventDefault();
        on.askSave();
      }}
    >
      {children}
      <PartyList picked={s.form.party?.id ?? null} onPick={on.pickFromList} />
      <ConfirmDialog text={s.question?.text ?? null} onYes={() => s.question?.yes()} onNo={() => s.question?.no()} field={reason} />
    </form>
  );
}

/** Only a party the cloud has: one saved on this PC alone has no code yet, and no order or challan can name it. */
const searchParties = async (q: string): Promise<Option<Customer>[]> => (await searchCustomers(q)).filter(({ value }) => value.party_code !== null);

/** The head: the number (in Find, the box that looks for one), the date, and Party Code and Party Name, two drop-downs of one party. */
export function GoodsHead<F extends GoodsForm, D>({ s, on, name, no, labels, oldest }: Parts<F, D> & {
  name: string;
  /** The saved paper's number. */
  no: string | null;
  labels: { no: string; find: string; date: string };
  /** The earliest date of a new one. */
  oldest: string;
}) {
  const fixed = s.shut || s.mode === 'edit';
  const party = { picked: s.form.party !== null, disabled: fixed, search: searchParties, onPick: (option: Option<Customer>) => on.pickParty(option.value) };
  return (
    <section className="cbox chead" aria-label={name}>
      <div className="crow">
        <label className="clabel cord-lab" htmlFor="g-no">{labels.no}</label>
        {s.finding ? (
          <FindInput scope={labels.find}
            id="g-no" className="cinvno-in" aria-label={labels.find} placeholder="Number or party" data-enter-skip autoComplete="off" maxLength={60} value={s.findText} readOnly={s.busy}
            onText={s.setFindText}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void on.find();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                on.clear();
              }
            }}
          />
        ) : (
          <output id="g-no" className="cinvno" title={no ?? undefined}>{no === null ? 'On Save' : shortBillNo(no, s.today)}</output>
        )}
        <span className="cord-date">
          <label className="clabel" htmlFor="g-date">{labels.date}</label>
          <input
            id="g-date" className="cfield" data-box="date" type="date" min={oldest} max={s.today} disabled={fixed} value={s.form.date}
            onChange={(event) => s.setForm((old) => ({ ...old, date: event.target.value }))}
          />
        </span>
      </div>
      <div className="crow cord-party">
        <span className="clabel cord-lab">Party Code / Name</span>
        <div className="cdrop cdrop-code" data-place="party"><Typeahead inputLabel="Party Code" text={s.partyText.code} onText={(text) => on.typeParty('code', text)} {...party} /></div>
        <div className="cdrop cdrop-name"><Typeahead inputLabel="Party Name" text={s.partyText.name} onText={(text) => on.typeParty('name', text)} {...party} /></div>
      </div>
    </section>
  );
}

/** The entry row's boxes in Durga's order: Ref No, Ref Date, Item Code and Description (one item), quantity, rate. */
export function EntryBoxes<F extends GoodsForm, D, T>({ s, on, headings, refs, search, onPick, onNoMore }: Parts<F, D> & {
  headings: { ref: string; item: string; quantity: string; rate: string };
  /** The Ref Nos to choose from. */
  refs?: readonly string[] | undefined;
  search: (q: string) => Promise<Option<T>[]>;
  onPick: (item: T) => void;
  /** Enter on an empty Item Code, with the items in the grid. */
  onNoMore: () => void;
}) {
  const { entry, setEntry, shut } = s;
  const type = (change: Partial<GoodsEntry>): void => setEntry((old) => ({ ...old, ...change }));
  const item = {
    picked: entry.item !== null, disabled: shut, search,
    onPick: (option: Option<T>): void => {
      onPick(option.value);
      s.setSay(null);
      on.focusBox('quantity');
    },
  };
  return (
    <>
      <label className="cge-ref">
        <span className="chead-cap">{headings.ref}</span>
        <input
          className="cfield uppercase" aria-label="Ref No" data-box="refNo" list={refs ? 'g-refs' : undefined} autoComplete="off" maxLength={40} disabled={shut} value={entry.refNo}
          onChange={(event) => setEntry((old) => typeRefNo(old, event.target.value))}
        />
      </label>
      {refs ? <datalist id="g-refs">{refs.map((ref) => <option key={ref} value={ref} />)}</datalist> : null}
      <input className={`cfield cge-refdate ${entry.refDate === '' ? 'cnodate' : ''}`} aria-label="Ref Date" data-box="refDate" type="date" min="2000-01-01" max="2099-12-31" disabled={shut} value={entry.refDate} onChange={(event) => type({ refDate: event.target.value })} />
      <div className="cge-code" data-place="item">
        <span className="chead-cap">{headings.item}</span>
        <div className="cdrop">
          <Typeahead
            inputLabel="Item Code" text={entry.code} onText={(text) => setEntry((old) => typeCode(old, text))} {...item}
            onEmptyEnter={() => {
              if (s.form.lines.length === 0 || entry.item !== null || entry.key !== null) return false;
              onNoMore();
              return true;
            }}
          />
        </div>
      </div>
      <div className="cdrop cge-desc"><Typeahead inputLabel="Item Description" text={entry.description} onText={(text) => setEntry((old) => typeDescription(old, text))} {...item} /></div>
      <label className="cge-qty">
        <span className="chead-cap">{headings.quantity}</span>
        <input className="cfield cnum" aria-label="Quantity" data-box="quantity" inputMode="decimal" autoComplete="off" maxLength={15} disabled={shut} value={entry.quantity} onChange={(event) => type({ quantity: event.target.value.trim() })} />
      </label>
      <label className="cge-rate">
        <span className="chead-cap">{headings.rate}</span>
        <input className="cfield cnum" aria-label="Rate" data-box="rate" inputMode="decimal" autoComplete="off" maxLength={14} disabled={shut} value={entry.rate} onChange={(event) => type({ rate: event.target.value.trim() })} onKeyDown={on.onRateKey} />
      </label>
    </>
  );
}

/** The grid, what may lie over it, and the line under it with what the screen says. */
export function GoodsGrid<F extends GoodsForm, D>({ s, on, columns, cells, over, children }: Parts<F, D> & {
  columns: readonly RowColumn[];
  cells: (line: GoodsForm['lines'][number]) => string[];
  over?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="cord-grid">
        <div className="cord-scroll">
          <RowTable
            columns={columns} rows={s.form.lines.map((line) => ({ key: String(line.key), cells: cells(line) }))} picked={s.entry.key === null ? null : String(s.entry.key)}
            onOpen={(key) => on.openLine(Number(key))} onRemove={s.shut ? undefined : (key) => on.removeLine(Number(key))}
          />
        </div>
        {over}
      </div>
      <div className="cfoot">
        <span className="cdelhint">{SAY.deleteKey}</span>
        <span role="status" className="csay">{s.say ?? ''}</span>
        {children}
      </div>
    </>
  );
}
