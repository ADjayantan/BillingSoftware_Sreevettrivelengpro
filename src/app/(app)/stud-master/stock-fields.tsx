'use client';

import type { KeyboardEvent } from 'react';
import { DURGA_UNITS } from '@/lib/master-options';
import type { ProductForm } from '@/lib/product-form';
import type { ItemGroup } from '@/lib/schemas/masters';

export function StockFields({ form, patch, locked, groups, open, onLastKey }: {
  form: ProductForm;
  patch: (change: Partial<ProductForm>) => void;
  locked: boolean;
  groups: readonly ItemGroup[];
  open: () => void;
  onLastKey: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <section className="cbox citems" aria-label="Group and Stock">
      <span className="ccap">Group and Stock</span>
      <div className="stock-grid">
        <label className="clabel" htmlFor="short">Short Desc.</label>
        <input className="cfield col-span-3" id="short" data-box="shortDescription" disabled={locked} maxLength={40} value={form.shortDescription}
          onChange={(e) => patch({ shortDescription: e.target.value })} />
        <label className="clabel" htmlFor="item-group">Item Group</label>
        <div className="col-span-3 flex min-w-0 gap-2">
          <select id="item-group" data-box="groupId" className="cfield min-w-0 flex-1" disabled={locked} value={form.groupId} onChange={(e) => patch({ groupId: e.target.value })}>
            <option value="">None</option>
            {form.groupId && !groups.some((group) => group.id === form.groupId) && <option value={form.groupId}>Group unavailable</option>}
            {groups.map((group) => <option key={group.id} value={group.id}>{group.group_code} · {group.group_name}</option>)}
          </select>
          <button type="button" className="cdialog-btn" data-alt="g" onClick={open}><u>G</u>roup</button>
        </div>
        {([['purchaseUnit', 'Purchase Unit'], ['stockUnit', 'Stk Unit']] as const).map(([box, label]) =>
          <div key={box} className="contents">
            <label className="clabel" htmlFor={box}>{label}</label>
            <select id={box} className="cfield" data-box={box} disabled={locked} value={form[box]}
              onChange={(e) => patch({ [box]: DURGA_UNITS[e.target.selectedIndex] ?? 'NOS' })}>
              {DURGA_UNITS.map((unit) => <option key={unit}>{unit}</option>)}
            </select>
          </div>)}
        {([['conversion', 'Convt'], ['location', 'Location'], ['openingStock', 'Open Stock'], ['stockDate', 'Stock Date'],
          ['minStock', 'Min Stock'], ['maxStock', 'Max Stock'], ['reorderLevel', 'Re-Order Level'], ['reorderQty', 'Re-Order Qty']] as const).map(([box, label]) =>
          <div key={box} className="contents">
            <label className="clabel" htmlFor={box}>{label}</label>
            <input id={box} data-box={box} className={'cfield ' + (box === 'location' ? 'uppercase' : 'cnum')} disabled={locked} autoComplete="off"
              type={box === 'stockDate' ? 'date' : 'text'} inputMode={box === 'location' || box === 'stockDate' ? 'text' : 'decimal'}
              maxLength={box === 'location' ? 20 : 13} value={form[box]} onChange={(e) => patch({ [box]: e.target.value })}
              onKeyDown={box === 'reorderQty' ? onLastKey : undefined} />
          </div>)}
      </div>
    </section>
  );
}
