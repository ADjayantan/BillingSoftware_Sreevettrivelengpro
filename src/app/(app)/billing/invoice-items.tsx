'use client';

import { useEffect, useRef, useState } from 'react';
import { RowTable, type RowColumn } from '@/components/classic/row-table';
import { isEnter } from '@/components/enter-advance';
import { Typeahead } from '@/components/typeahead';
import { api } from '@/lib/api-client';
import * as f from '@/lib/bill-form';
import * as e from '@/lib/classic-entry';
import { SAY } from '@/lib/entry-mode';
import type { Option } from '@/lib/master-search';
import { formatPaise } from '@/lib/money';
import { pendingCells, pendingRefs } from '@/lib/pending';
import type { ItemGroup, StudItem } from '@/lib/schemas/masters';
import type { PendingRow } from '@/lib/schemas/orders';
import { RateGeneration } from './rate-generation';
import type { BillEditorState } from './use-bill-editor';
import type { InvoiceState } from './use-invoice';

/** Durga's grid, and her Pending Details (gridCells and pendingCells fill them). */
const ITEMS: readonly RowColumn[] = [
  { head: 'Item Code' }, { head: 'Description' }, { head: 'Qty', num: true }, { head: 'Rate', num: true }, { head: 'Value', num: true }, { head: 'Unit' }, { head: 'Ref No' }, { head: 'Ref Date' }, { head: 'Or Mode' },
  { head: 'HSN No' }, { head: 'DC No' }, { head: 'DC Date' }, { head: 'DC Qty', num: true }, { head: 'Order No' }, { head: 'Order Date' },
];
const PENDING = (doc: string): readonly RowColumn[] => [
  { head: 'No' }, { head: 'Date' }, { head: 'Item Code' }, { head: 'Description' }, { head: 'Qty', num: true }, { head: 'Pending', num: true }, { head: 'Rate', num: true }, { head: 'Unit' }, { head: doc }, { head: 'Mode' },
];

const MODES: readonly f.OrderMode[] = ['DIRECT', 'DC', 'ORDER'];
/** Durga's own two Ref Nos, for an order that came without a number. */
const REFS = ['BY PHONE', 'DIRECT'];

const valueOf = (line: f.FormLine): string => {
  const value = e.lineValue(line);
  return value === null ? '' : formatPaise(value);
};

/** The items of Durga's Sales Invoice: the entry row, the grid, and what lies over it (Pending Details, Rate Generation). */
export function InvoiceItems({ s, i }: { s: BillEditorState; i: InvoiceState }) {
  const { form, line, rows, shut, typeEntry } = i;
  const { type } = form;

  // The grid keeps its size, as Durga's does: a line put in it scrolls the grid, not the page.
  const grid = useRef<HTMLDivElement>(null);
  const shown = useRef(rows.length);
  useEffect(() => {
    if (rows.length > shown.current) grid.current?.scrollTo({ top: grid.current.scrollHeight });
    shown.current = rows.length;
  }, [rows.length]);

  // A group narrows the picker only. Already entered lines keep their own products.
  const [groups, setGroups] = useState<ItemGroup[]>([]);
  const [selected, setSelected] = useState('');
  const group = line.mode === 'DIRECT' ? selected : '';
  useEffect(() => {
    if (s.isOffline) return;
    let closed = false;
    const load = async () => {
      const response = await api<{ rows: ItemGroup[] }>('/api/item-groups', 'GET', undefined, 4000);
      if (closed || !response.ok) return;
      setGroups(response.data.rows);
      setSelected((old) => response.data.rows.some((g) => g.id === old) ? old : '');
    };
    void load();
    window.addEventListener('focus', load);
    return () => { closed = true; window.removeEventListener('focus', load); };
  }, [s.isOffline]);
  const chosen = groups.find((g) => g.id === group);
  const item = {
    picked: line.source !== null || line.stud !== null || Boolean(line.savedStudId), disabled: shut, search: (q: string) => i.searchItems(q, group),
    onPick: (option: Option<StudItem | PendingRow>) => i.pickItem(option.value),
  };
  const alt = (letter: string): string | undefined => (shut ? undefined : letter);
  const noneLeft = i.pending.rows?.length === 0 ? (line.mode === 'DC' ? e.BILL_SAY.noPending : e.BILL_SAY.noOrder) : null;
  const pendingNote = i.pending.said ?? noneLeft;
  const low = i.isFound ? undefined : form.lines.find(({ key }) => s.marginAlerts[key]);
  return (
    <section
      className="cbox citems cord-items" aria-label="Items"
      onKeyDown={(event) => {
        // Escape in an open list closes that list only.
        if (event.key !== 'Escape' || (event.target instanceof Element && event.target.getAttribute('aria-expanded') === 'true')) return;
        i.closeBoxes();
      }}
    >
      <div className="cord-entry">
        <label className="cde-mode">
          <span className="chead-cap">Order Mode</span>
          <select
            className="cfield" aria-label="Order Mode" data-box="mode" disabled={shut} value={line.mode} onFocus={i.showPending}
            onChange={(event) => { setSelected(''); i.chooseMode(MODES.find((mode) => mode === event.target.value) ?? 'DIRECT'); }}
          >
            {MODES.map((mode) => <option key={mode}>{mode}</option>)}
          </select>
        </label>
        {line.mode === 'DIRECT' && groups.length > 0 && (
          <select aria-label="Item Group" title={chosen ? chosen.group_name : 'All groups'} className="cfield csi-group" data-enter-skip
            value={group} disabled={shut} onChange={(event) => setSelected(event.target.value)}>
            <option value="">Group</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.id === group ? g.group_code : g.group_code + ' · ' + g.group_name}</option>)}
          </select>
        )}
        <label className="cge-ref">
          <span className="chead-cap">Ref. No / Date</span>
          <input
            className="cfield uppercase" aria-label="Ref No" data-box="refNo" list="g-refs" autoComplete="off" maxLength={40} disabled={shut} value={line.refNo}
            onChange={(event) => typeEntry((old) => e.typeRefNo(old, event.target.value, form))}
          />
        </label>
        <datalist id="g-refs">{(line.mode === 'DIRECT' ? REFS : pendingRefs(i.pendingRows)).map((ref) => <option key={ref} value={ref} />)}</datalist>
        <input
          className={`cfield cge-refdate ${line.refDate === '' ? 'cnodate' : ''}`} aria-label="Ref Date" data-box="refDate" type="date" min="2000-01-01" max="2099-12-31" disabled={shut} value={line.refDate}
          onChange={(event) => typeEntry((old) => e.typeRefDate(old, event.target.value))}
        />
        <div className="cge-code" data-place="item">
          <span className="chead-cap">Item Code / Description</span>
          <div className="cdrop"><Typeahead key={line.mode + group} inputLabel="Item Code" text={line.code} onText={(text) => typeEntry((old) => e.typeCode(old, text, type))} onEmptyEnter={i.noMoreItems} {...item} /></div>
        </div>
        <div className="cdrop cge-desc" title={line.text}>
          <Typeahead key={line.mode + group} inputLabel="Item Description" text={line.text} free={line.mode === 'DIRECT'} onText={(text) => typeEntry((old) => f.typeText(old, text, type))} {...item} />
        </div>
        <label className="cge-qty">
          <span className="chead-cap">Quantity</span>
          <input
            className="cfield cnum" aria-label="Quantity" data-box="quantity" inputMode="decimal" autoComplete="off" maxLength={15} disabled={shut} value={line.quantity}
            onChange={(event) => typeEntry((old) => ({ ...old, quantity: event.target.value.trim() }))}
          />
        </label>
        <label className="cge-rate">
          <span className="chead-cap">Rate</span>
          <input
            className="cfield cnum" aria-label="Rate" data-box="rate" inputMode="decimal" autoComplete="off" maxLength={14} disabled={shut} value={line.rate}
            onChange={(event) => typeEntry((old) => ({ ...old, rate: event.target.value.trim() }))}
            onKeyDown={(event) => {
              if (!isEnter(event)) return;
              event.preventDefault();
              i.putLine();
            }}
          />
        </label>
        <div className="csi-unit">
          <span className="chead-cap">Item Unit</span>
          <label className="cde-fact">
            Unit
            <select
              className="cfield" data-enter-skip disabled={shut || line.source !== null} value={line.unit}
              onChange={(event) => typeEntry((old) => f.changeUnit(old, event.target.value === 'kg' ? 'kg' : 'pcs', type))}
            >
              <option value="pcs">NOS</option>
              <option value="kg">KGS</option>
            </select>
          </label>
        </div>
        <label className="csi-hsn cde-fact">
          HSN No.
          <input className="cfield" data-enter-skip inputMode="numeric" autoComplete="off" maxLength={8} disabled={shut} value={line.hsn} onChange={(event) => typeEntry((old) => ({ ...old, hsn: event.target.value.trim() }))} />
        </label>
        {/* In Edit, Alt+U is the column's Update until something is typed here. */}
        <button type="button" className="cupdate csi-put" data-alt={i.mode === 'edit' && !i.lineTyped ? undefined : alt('u')} disabled={shut} onClick={i.putLine}><span><u>U</u>pdate</span></button>
        <button type="button" className="cupdate csi-drop" data-alt={alt('d')} disabled={shut} onClick={() => i.removeLine(i.entry)}><span><u>D</u>elete</span></button>
        <button type="button" className="csi-rate" data-alt={alt('r')} disabled={shut} onClick={() => void i.openRate()}><span><u>R</u>ate</span></button>
        <button type="button" className="caqua csi-totax" data-alt={alt('t')} disabled={shut} onClick={i.openTax}><span><u>T</u>ax</span></button>
      </div>
      <div className="cord-grid">
        <div className="cord-scroll" ref={grid}>
          <RowTable
            columns={ITEMS} rows={rows.map((row) => ({ key: String(row.key), cells: e.gridCells(row, valueOf(row), i.today) }))}
            onOpen={(key) => i.openLine(Number(key))} onRemove={(key) => i.removeLine(Number(key))}
          />
        </div>
        {i.showsPending ? (
          <section className="cpend" aria-label="Pending Details">
            <span className="ccap">Pending Details</span>
            <div className="cpend-scroll">
              <RowTable
                columns={PENDING(line.mode === 'DC' ? 'DC No' : 'Order No')} rows={i.pendingRows.map((row) => ({ key: row.source_id, cells: [...pendingCells(row, i.today), line.mode] }))}
                picked={line.source?.id ?? null} onOpen={i.openPending}
              />
              {pendingNote ? <p className="cnote px-2" role="status">{pendingNote}</p> : null}
            </div>
          </section>
        ) : null}
        {i.rateBox ? <RateGeneration stud={i.rateBox} oldRate={line.rate} onModify={i.takeRate} onClose={i.closeRate} /> : null}
      </div>
      <div className="cfoot">
        {item.picked && line.text && !i.message && !low
          ? <span className="cdelhint csi-preview" title={line.text}>{line.text}</span>
          : <span className="cdelhint">{SAY.deleteKey}</span>}
        <span role="status" className="csay">{i.message ?? ''}</span>
        {low ? <span className="ctinywarn" title={s.marginAlerts[low.key]}>⚠ Low rate: {low.text}</span> : null}
      </div>
    </section>
  );
}
