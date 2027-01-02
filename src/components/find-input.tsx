'use client';

import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { createPortal } from 'react-dom';
import { findSuggestions, rememberFind } from '@/lib/find-history';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'onChange'> & {
  scope: string;
  onText?: (value: string) => void;
  /** These lists filter as the user types, even without Enter. */
  live?: boolean;
};

/** A suggestion only fills the search. Existing Enter handlers still resolve the current record. */
export function FindInput({ scope, live, onText, onKeyDown, ...props }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);
  const id = useId();
  const [options, setOptions] = useState<ReturnType<typeof findSuggestions>>([]);
  const [active, setActive] = useState(-1);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const open = options.length > 0 && anchor !== null && host !== null;

  // Plain GET forms can also be submitted by clicking the button.
  useEffect(() => {
    const box = input.current;
    const form = box?.form;
    if (!box || !form || props.name !== 'q') return;
    const store = () => rememberFind(scope, box.value);
    form.addEventListener('submit', store);
    return () => form.removeEventListener('submit', store);
  }, [scope, props.name]);

  useEffect(() => {
    if (!open) return;
    const move = () => setAnchor(input.current?.getBoundingClientRect() ?? null);
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    return () => {
      window.removeEventListener('scroll', move, true);
      window.removeEventListener('resize', move);
    };
  }, [open]);

  function suggest(box: HTMLInputElement) {
    setHost(box.closest('dialog') ?? document.body);
    setAnchor(box.getBoundingClientRect());
    setActive(-1);
    setOptions(findSuggestions(scope, box.value).filter((item) => box.maxLength < 0 || item.text.length <= box.maxLength));
  }

  function choose(text: string) {
    const box = input.current;
    if (!box) return;
    if (onText) onText(text);
    else box.value = text;
    dirty.current = true;
    setOptions([]);
  }

  // A dialog lives above the page. Keep its popup there too, outside any scrolling list.
  const width = open ? Math.min(Math.max(248, anchor.width), window.innerWidth - 16) : 0;
  const above = open && window.innerHeight - anchor.bottom < 200 && anchor.top > window.innerHeight - anchor.bottom;
  return (
    <>
      <input {...props} ref={input} autoComplete="off" role="combobox" aria-autocomplete="list"
        aria-expanded={open} aria-controls={open ? id : undefined}
        aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
        onFocus={(e) => suggest(e.currentTarget)}
        onClick={(e) => { if (!open) suggest(e.currentTarget); }}
        onChange={(e) => { dirty.current = true; onText?.(e.target.value); suggest(e.currentTarget); }}
        onBlur={(e) => {
          const findButton = e.relatedTarget instanceof HTMLElement && e.relatedTarget.matches('.cbtn[data-alt="f"]');
          if (dirty.current && (live || findButton)) rememberFind(scope, e.currentTarget.value);
          dirty.current = false;
          setOptions([]);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (dirty.current && e.altKey && e.key.toLowerCase() === 'f' && e.currentTarget.form?.querySelector('.cbtn[data-alt="f"]')) {
            rememberFind(scope, e.currentTarget.value);
            dirty.current = false;
          }
          if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
            if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              const next = e.key === 'ArrowDown' ? active + 1 : active < 0 ? options.length - 1 : active - 1;
              setActive((next + options.length) % options.length);
              return;
            }
            const selected = options[active];
            if (open && selected && (e.key === 'Enter' || e.key === 'Tab')) {
              e.preventDefault();
              choose(selected.text);
              return;
            }
            if (e.key === 'Enter') {
              if (props.name !== 'q') rememberFind(scope, e.currentTarget.value);
              dirty.current = false;
              setOptions([]);
            }
            if (e.key === 'Escape') {
              dirty.current = false;
              setOptions([]);
            }
          }
          onKeyDown?.(e);
        }} />
      {open && createPortal(
        <ul id={id} tabIndex={-1} role="listbox" aria-label="Recent and frequent searches"
          className="fixed z-[100] max-h-48 overflow-auto border border-[#3978ae] bg-white text-[14px] text-[#133451] shadow-md print:hidden"
          style={{ width, left: Math.max(8, Math.min(anchor.left, innerWidth - width - 8)),
            ...(above ? { bottom: innerHeight - anchor.top } : { top: anchor.bottom }) }}>
          {options.map(({ text, count }, index) => (
            <li key={text} id={id + '-' + index} role="option" aria-selected={index === active}
              className="flex cursor-pointer items-center justify-between gap-3 px-2 py-1.5 hover:bg-[#e7f3ff] aria-selected:bg-[#d4eaff]"
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(text)}>
              <span className="truncate" title={text}>{text}</span>
              <span className="shrink-0 text-xs text-[#456381]">{count > 1 ? 'Frequent' : 'Recent'}</span>
            </li>
          ))}
        </ul>, host)}
    </>
  );
}
