'use client';

import { useState, type KeyboardEvent, type RefObject } from 'react';
import type { ItemGroup } from '@/lib/schemas/masters';

/** Only a successful previous entry can offer a description. Tab accepts it in place for editing. */
export function ItemDescription({ value, previous, disabled, change }: {
  value: string;
  previous: string;
  disabled: boolean;
  change: (value: string) => void;
}) {
  const [offered, offer] = useState(false);
  const visible = offered && previous !== '' && !value && !disabled;
  function accept() {
    offer(false);
    change(previous);
  }
  return (
    <div className="citem-wide relative min-w-0">
      <input id="i-name" className="cfield" data-box="name" autoComplete="off" maxLength={120}
        disabled={disabled} value={value} aria-describedby={visible ? 'last-description' : undefined}
        onFocus={() => offer(true)} onBlur={() => offer(false)}
        onChange={(e) => { offer(false); change(e.target.value); }}
        onKeyDown={(e) => {
          if (!visible) return;
          if (e.key === 'Escape') offer(false);
          if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            accept();
          }
        }} />
      {visible && (
        <button id="last-description" type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={accept}
          className="absolute top-full left-0 z-20 flex w-full cursor-pointer items-center gap-2 border border-[#3978ae] bg-white px-2 py-1.5 text-left text-[14px] text-[#143952] shadow-md hover:bg-[#e7f3ff]">
          <span className="shrink-0 text-[13px]">Last description</span>
          <strong className="min-w-0 flex-1 wrap-anywhere">{previous}</strong>
          <kbd className="rounded border border-[#9aafc3] bg-[#eff6fc] px-1.5 text-xs">Tab</kbd>
        </button>
      )}
    </div>
  );
}

/** A native drop-down consumes the next Tab just to close. Expand the same select as a list
 * below the current choice on keyboard entry, so Tab can advance and Shift+Tab can go back. */
export function ItemGroupField({ groups, value, disabled, tabbing, change }: {
  groups: ItemGroup[];
  value: string;
  disabled: boolean;
  tabbing: RefObject<boolean>;
  change: (value: string) => void;
}) {
  const [original, setOriginal] = useState<string | null>(null);
  const expanded = original !== null && !disabled;
  const selected = groups.find((row) => row.id === value);
  const label = (row: ItemGroup) => row.group_code + ' · ' + row.group_name;
  return (
    <div className="relative min-w-0">
      {expanded && <span aria-hidden="true" className="cfield flex items-center justify-between gap-1">
        <span className="truncate">{selected ? label(selected) : value ? 'Group unavailable' : 'None'}</span>▾
      </span>}
      <select data-tab-list id="item-group" data-box="groupId" value={value} disabled={disabled}
        className={expanded ? 'absolute top-full left-0 z-20 w-full border border-[#3978ae] bg-white text-[15.5px] text-black shadow-md outline-[#0078d7] [&>option]:px-2 [&>option]:py-1' : 'cfield min-w-0'}
        size={expanded ? Math.min(7, Math.max(2, groups.length + 1)) : 1}
        onFocus={() => { if (tabbing.current) setOriginal(value); }}
        onBlur={() => setOriginal(null)}
        onClick={() => setOriginal(null)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && original !== null) {
            e.preventDefault();
            change(original);
            setOriginal(null);
          }
        }}
        onChange={(e) => change(e.target.value)}>
        <option value="">None</option>
        {value && !selected && <option value={value}>Group unavailable</option>}
        {groups.map((row) => <option key={row.id} value={row.id}>{label(row)}</option>)}
      </select>
    </div>
  );
}

/** Keep the visual button column in place. Keyboard order starts with Save (Update during edits),
 * then follows the other enabled buttons exactly once, in either direction. */
export function tabItemActions(event: KeyboardEvent<HTMLFormElement>): void {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !(target.id === 'openingStock' || target.closest('.cbtns'))) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.cbtns button:enabled')];
  const primary = buttons.find((button) => button.dataset.alt === 's' || button.dataset.alt === 'u');
  const stock = event.currentTarget.querySelector<HTMLInputElement>('#openingStock:enabled');
  if (!stock || !primary) return;
  const order: HTMLElement[] = [stock, primary, ...buttons.filter((button) => button !== primary)];
  const index = order.indexOf(target);
  const next = order[index + (event.shiftKey ? -1 : 1)];
  if (index < 0 || !next) return;
  event.preventDefault();
  next.focus();
}
