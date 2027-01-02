'use client';

import { useEffect, useRef } from 'react';
import { Directory } from '@/components/classic/directory';
import { blankGroup, categoryName, GROUP_CATEGORIES, GROUP_SAY, groupBody, groupFromRow, groupProblem, isBlankGroup, unchangedGroup, type GroupForm } from '@/lib/group-form';
import type { ItemGroup } from '@/lib/schemas/masters';

export const groupColumns = ['Code', 'Group Name', 'Product Code', 'HSN No', 'Size', 'Rate'];
export const groupCells = (row: ItemGroup) => [row.group_code, row.group_name, categoryName(row.product_code), row.hsn_sac ?? '', row.size_length ?? '', row.rate ?? ''];

export function GroupMaster({ initial, exit, onChange, savedAction }: {
  savedAction?: { label: string; run: (group: ItemGroup) => void } | undefined;
  initial: ItemGroup | undefined;
  exit: () => void;
  onChange: (row: ItemGroup | null, id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const box = dialog.current;
    box?.showModal();
    return () => box?.close();
  }, []);
  return (
    <dialog className="cdialog master-popup group-popup" ref={dialog} aria-label="Group Master"
      onCancel={(e) => { e.preventDefault(); dialog.current?.querySelector<HTMLButtonElement>('[data-alt="x"]')?.click(); }}>
      <Directory<ItemGroup, GroupForm> title="Group Master" path="/api/item-groups" blank={blankGroup} empty={isBlankGroup} from={groupFromRow}
        newEntry={{ title: 'New Group', hint: 'Enter Group Code' }}
        same={unchangedGroup} problem={groupProblem} body={groupBody} words={{ ...GROUP_SAY, added: GROUP_SAY.saved }}
        lookup={(form) => ({ code: form.code, onlyCode: isBlankGroup({ ...form, code: '' }) })}
        match={(row, query) => row.group_code === query.trim().toUpperCase()}
        initial={initial} savedAction={savedAction} columns={groupColumns} cells={groupCells} exit={exit} onChange={onChange}
        fields={(form, change, locked, rows) => {
          const field = (box: 'code' | 'name' | 'hsn' | 'size' | 'rate', label: string, limit: number) => (
            <label className="group-field">
              <span className="clabel">
                {label}
                {(box === 'size' || box === 'rate') && <small className="block text-xs font-normal text-[#37543c]">Optional</small>}
              </span>
              <input id={'group-' + box} className="cfield uppercase" data-box={box} disabled={locked} autoFocus={box === 'code'}
                data-last={box === 'rate' || undefined} maxLength={limit} value={form[box]} onChange={(e) => change({ [box]: e.target.value })} />
            </label>
          );
          return <>
            <div className="group-head">
              {field('code', 'Group Code', 5)}
              {field('name', 'Group Name', 40)}
            </div>
            <section className="cbox group-details">
              <h3 className="ccap">Details of Group</h3>
              <div className="group-details-grid">
                <label className="group-field">
                  <span className="clabel">Product Code</span>
                  <input id="category" className="cfield uppercase" data-box="productCode" disabled={locked} maxLength={40}
                    list="group-product-codes" autoComplete="off" placeholder="Type or choose" value={form.productCode}
                    onFocus={(e) => e.target.select()} onChange={(e) => change({ productCode: e.target.value })} />
                  <datalist id="group-product-codes">
                    {GROUP_CATEGORIES.map((label, index) => <option key={label} value={index}>{label}</option>)}
                    {[...new Set(rows.map((row) => row.product_code))].filter((code) => !/^\d$/.test(code))
                      .map((code) => <option key={code} value={code} />)}
                  </datalist>
                </label>
                {field('hsn', 'HSN Code', 8)}
                {field('size', 'Size (Length)', 8)}
                {field('rate', 'Rate', 14)}
              </div>
            </section>
          </>;
        }} />
    </dialog>
  );
}
