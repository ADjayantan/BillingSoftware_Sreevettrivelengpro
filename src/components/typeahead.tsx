'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Option, OptionPage } from '@/lib/master-search';
import { arrivingByTab } from './frame/tab-lists';
import { focusNext } from './enter-advance';
import { useConnection } from './use-connection';

/** Type, arrow, Enter. Asks the server as you type, so no master list sits in memory. */
export function Typeahead<T>({ text, onText, search, onPick, placeholder, autoFocus = false, inputLabel, onEmptyEnter, add, picked, free = false, disabled = false, onEmptyFocus }: {
  text: string;
  onText: (text: string) => void;
  search: (query: string) => Promise<Option<T>[] | OptionPage<T>>;
  onPick: (option: Option<T>) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputLabel: string;
  /** Only a dedicated Find mode can offer previous picks on an empty box. */
  onEmptyFocus?: (() => Promise<Option<T>[]>) | undefined;
  /** Enter on an empty box, e.g. "no more lines": return true when handled. */
  onEmptyEnter?: () => boolean;
  /** The last entry of the list: what was typed is not in it. Enter takes it when nothing was found. */
  add?: { label: (text: string) => string; onAdd: (text: string) => void } | undefined;
  /** True when an entry is already chosen; false when one must be chosen from the list. */
  picked?: boolean | undefined;
  /** Words that are not in the list will do as well: Enter goes on with them (an item that is not a product). */
  free?: boolean;
  /** Shown, not typed in: a bill already made, until Edit (the Classic invoice). */
  disabled?: boolean;
}) {
  const listId = useId();
  const offline = useConnection() === 'offline';
  const [options, setOptions] = useState<Option<T>[]>([]);
  const [nextPage, setNextPage] = useState<OptionPage<T>['more']>();
  const [paged, setPaged] = useState(false);
  const loadingMore = useRef(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);
  useEffect(() => () => { clearTimeout(timer.current); latest.current += 1; }, []);
  useEffect(() => {
    if (open && paged && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId, open, paged]);
  // A party's code typed exactly: that party is meant, not a new one named like a code.
  const adding = add && text.trim() !== '' && !options.some((option) => option.exact) ? add : undefined;
  const count = options.length + (adding ? 1 : 0);

  function lookUp(query: string, preview = false): void {
    clearTimeout(timer.current);
    const ticket = ++latest.current;
    pending.current = true;
    setNextPage(undefined);
    if (paged) setOpen(false);
    timer.current = setTimeout(() => {
      void search(query).then((found) => {
        if (ticket !== latest.current) return; // a newer keystroke already asked
        pending.current = false;
        show(found, preview);
      });
    }, 75);
  }

  /** A loose option is a guess: it is there to choose, but Enter alone does not take it. */
  function show(result: Option<T>[] | OptionPage<T>, preview = false): void {
    const found = Array.isArray(result) ? result : result.options;
    setPaged(!Array.isArray(result));
    setNextPage(() => Array.isArray(result) ? undefined : result.more);
    loadingMore.current = false;
    setOptions(found);
    // Empty suggestions must wait for an explicit pick. Enter on a blank Item Code finishes the bill.
    setActive(preview || found[0]?.loose ? -1 : 0);
    setOpen(true);
  }

  async function more(advance = false): Promise<void> {
    if (!nextPage || loadingMore.current || pending.current) return;
    loadingMore.current = true;
    const ticket = latest.current;
    const page = await nextPage();
    if (ticket !== latest.current) return;
    loadingMore.current = false;
    const seen = new Set(options.map((option) => option.key));
    const added = page.options.filter((option) => !seen.has(option.key));
    setOptions([...options, ...added]);
    setNextPage(() => page.more);
    if (advance && added.length) setActive(options.length);
  }

  function pick(option: Option<T>): void {
    latest.current += 1;
    pending.current = false;
    setOpen(false);
    onPick(option);
  }

  function addTyped(typed: string): void {
    latest.current += 1;
    pending.current = false;
    setOpen(false);
    add?.onAdd(typed);
  }

  /** Enter straight after typing must not skip the suggestion that is still loading. */
  async function settle(input: HTMLInputElement): Promise<void> {
    clearTimeout(timer.current);
    const ticket = ++latest.current;
    const found = await search(input.value);
    if (ticket !== latest.current) return;
    pending.current = false;
    const [best] = Array.isArray(found) ? found : found.options;
    if (best?.loose) return show(found);
    if (!best && adding) return addTyped(input.value);
    setOpen(false);
    if (best) pick(best);
    if (document.activeElement === input) focusNext(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    const input = event.currentTarget;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return lookUp(picked ? '' : text);
      const next = event.key === 'ArrowDown' ? active + 1 : Math.max(active, 0) - 1;
      if (next === count && nextPage) return void more(true);
      setActive((next + count) % Math.max(1, count));
    } else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      if (open && (paged || !text.trim()) && options[active] && !pending.current) {
        event.preventDefault();
        pick(options[active]);
        return;
      }
      if (text.trim() === '') {
        setOpen(false);
        if (onEmptyEnter?.()) event.preventDefault();
        return;
      }
      if (pending.current) {
        event.preventDefault();
        void settle(input);
        return;
      }
      const option = open ? options[active] : undefined;
      if (option) {
        event.preventDefault();
        pick(option);
        focusNext(input);
      } else if (adding && open && active === options.length) {
        event.preventDefault();
        addTyped(text);
      } else if ((adding || (picked === false && !free)) && !open) {
        event.preventDefault(); // nothing was chosen yet: not a reason to move on
        lookUp(text);
      } else {
        setOpen(false);
      }
    } else if (event.key === 'Escape') {
      latest.current += 1;
      pending.current = false;
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input
        className="field"
        role="combobox"
        aria-label={inputLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 && active < count ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        onChange={(event) => {
          onText(event.target.value);
          lookUp(event.target.value, !event.target.value.trim());
        }}
        onClick={() => {
          if (!open && picked !== undefined) lookUp(picked ? '' : text, picked || !text.trim());
        }}
        onFocus={(event) => {
          const input = event.currentTarget;
          input.select();
          if (arrivingByTab() && (!onEmptyFocus || input.value)) {
            // A preview alone must never select an item or replace the current one.
            const ticket = ++latest.current;
            void search(picked ? '' : input.value).then((result) => {
              if (ticket !== latest.current || document.activeElement !== input) return;
              if ((Array.isArray(result) ? result : result.options).length) {
                show(result, true);
              }
            });
            return;
          }
          if (input.value || !onEmptyFocus) return;
          const ticket = ++latest.current;
          void onEmptyFocus().then((recent) => {
            if (recent.length && ticket === latest.current && document.activeElement === input && !input.value) {
              show({ options: recent }, true);
            }
          });
        }}
        onBlur={(event) => {
          const input = event.currentTarget;
          latest.current += 1;
          pending.current = false;
          setTimeout(() => { if (document.activeElement !== input) setOpen(false); }, 120);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <ul id={listId} tabIndex={-1} onScroll={(event) => {
          const box = event.currentTarget;
          if (box.scrollTop + box.clientHeight >= box.scrollHeight - 60) void more();
        }} role="listbox" aria-label={inputLabel} className="absolute z-20 mt-1 max-h-80 w-full min-w-72 overflow-auto rounded-[3px] border border-line-2 bg-card shadow-[0_14px_30px_-12px_rgb(39_51_63/0.35)]">
          {options.length === 0 ? <li role="presentation" className="px-3 py-2 text-muted">No match</li> : null}
          {options.map((option, i) => (
            <li
              key={option.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3.5 py-2 ${i === active ? 'bg-soft shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-sunken'}`}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(option);
              }}
            >
              <span className="block font-semibold">{option.label}</span>
              {option.detail ? <span className="block text-sm text-muted">{option.detail}</span> : null}
            </li>
          ))}
          {nextPage ? <li role="presentation" className="cursor-pointer px-3 py-2 font-semibold text-accent"
            onMouseDown={(event) => { event.preventDefault(); void more(); }}>More items</li> : null}
          {adding ? (
            <li
              id={`${listId}-${options.length}`}
              role="option"
              aria-selected={active === options.length}
              className={`cursor-pointer border-t border-line px-3.5 py-2 font-semibold text-accent ${active === options.length ? 'bg-soft shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-sunken'}`}
              onMouseDown={(event) => {
                event.preventDefault();
                addTyped(text);
              }}
            >
              {adding.label(text.trim())}
            </li>
          ) : null}
          {offline ? <li role="presentation" className="border-t border-line px-3 py-1 text-sm text-muted">No internet · from this device</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
