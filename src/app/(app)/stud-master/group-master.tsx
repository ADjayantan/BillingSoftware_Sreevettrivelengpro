'use client';

import { useEffect, useRef } from 'react';
import { Directory } from '@/components/classic/directory';
import { blankGroup, categoryName, GROUP_CATEGORIES, GROUP_SAY, groupBody, groupFromRow, groupProblem, isBlankGroup, unchangedGroup, type GroupForm } from '@/lib/group-form';
import type { ItemGroup } from '@/lib/schemas/masters';

export const groupColumns = ['Code', 'Group Name', 'Product Category', 'HSN / SAC', 'Size (mm)', 'Rate'];
export const groupCells = (row: ItemGroup) => [row.group_code, row.group_name, categoryName(row.product_code), row.hsn_sac ?? '', row.size_length ?? '', row.rate ?? ''];

export function GroupMaster({ initial, exit, onChange }: {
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
    <dialog className="cdialog master-popup" ref={dialog} aria-label="Group Master"
      onCancel={(e) => { e.preventDefault(); dialog.current?.querySelector<HTMLButtonElement>('[data-alt="x"]')?.click(); }}>
      <Directory<ItemGroup, GroupForm> title="Group Master" path="/api/item-groups" blank={blankGroup} empty={isBlankGroup} from={groupFromRow}
        same={unchangedGroup} problem={groupProblem} body={groupBody} words={{ ...GROUP_SAY, added: GROUP_SAY.saved }}
        match={(row, query) => row.group_code === query.trim().toUpperCase()}
        initial={initial} columns={groupColumns} cells={groupCells} exit={exit} onChange={onChange}
        fields={(form, change, locked) => <>
          {([['code', 'Group Code', 5], ['name', 'Group Name', 40], ['hsn', 'HSN / SAC', 8], ['size', 'Size (mm)', 8], ['rate', 'Rate', 14]] as const).map(([box, label, limit]) =>
            <div key={box} className="contents">
              <label className="clabel" htmlFor={'group-' + box}>{label}</label>
              <input id={'group-' + box} className="cfield uppercase" data-box={box} disabled={locked} autoFocus={box === 'code'}
                maxLength={limit} value={form[box]} onChange={(e) => change({ [box]: e.target.value })} />
            </div>)}
          <label className="clabel" htmlFor="category">Product Code</label>
          <select id="category" className="cfield" data-box="productCode" data-last disabled={locked} value={form.productCode} onChange={(e) => change({ productCode: e.target.value })}>
            {GROUP_CATEGORIES.map((label, index) => <option key={label} value={index}>{index} · {label}</option>)}
          </select>
        </>} />
    </dialog>
  );
}
