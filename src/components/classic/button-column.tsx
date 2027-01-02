'use client';

import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { altLetter } from '@/lib/classic-keys';
import { BUTTONS, openButtons, type EntryButton, type EntryMode } from '@/lib/entry-mode';

/** The column's button that keeps what was typed: Save on a new paper, Update on one being changed. */
export const SAVE_BUTTON = '.cbtn[data-alt="s"], .cbtn[data-alt="u"]';

const SAVE_FIRST = [...BUTTONS].sort((a, b) => Number(b.id === 'save') - Number(a.id === 'save'));

/**
 * Durga's button column (specs/durga-invoice-plan.md, task 4): nine buttons in Durga's order;
 * only those the mode opens work. Alt + the underlined letter presses an open one; its data-alt
 * makes the menu bar leave that letter alone, as Durga's buttons win over its menus. `skip`
 * lists letters the screen keeps itself (Alt+N: a new bill), so nothing happens twice.
 */
export function ButtonColumn({ mode, onPress, busy = false, skip = [], cancelled = false, without, also = [], over = [], hidden = [], afterNew }: {
  afterNew?: ReactNode;
  mode: EntryMode;
  onPress: (button: EntryButton) => void;
  busy?: boolean;
  skip?: readonly string[];
  /** A found bill already cancelled: it can be printed, not edited or cancelled again. */
  cancelled?: boolean;
  /** Buttons this screen does not have yet: shown, always grey. */
  without?: readonly EntryButton[];
  /** Extra actions available on this screen, such as printing a directory. */
  also?: readonly EntryButton[];
  /** Durga's item Update and Delete, aqua, which lie over the column's own while a line of the grid is being changed. */
  over?: readonly EntryButton[];
  /**
   * Buttons Durga's screen does not have (the Rate Master: Edit, Update, Print): not drawn. Their Alt
   * letter still comes to onPress, which says why not, and keeps the menu bar's menu of that letter shut.
   */
  hidden?: readonly EntryButton[];
}) {
  const open = openButtons(mode, { cancelled, without, also: [...also, ...over] });
  // Save leads the keyboard sequence on a new entry. CSS keeps the familiar visual column.
  const buttons = mode === 'new' ? SAVE_FIRST : BUTTONS;
  const latest = useRef({ open, onPress, busy, skip, hidden });
  useEffect(() => {
    latest.current = { open, onPress, busy, skip, hidden };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const letter = altLetter(event);
      if (letter === null) return;
      const now = latest.current;
      if (now.busy || now.skip.includes(letter)) return;
      const button = BUTTONS.find(({ key }) => key.toLowerCase() === letter);
      if (!button || !(now.open.has(button.id) || now.hidden.includes(button.id))) return;
      event.preventDefault();
      now.onPress(button.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="cbtns" role="group" aria-label="Buttons">
      {buttons.map(({ id, label, key }) => {
        if (hidden.includes(id)) return <span key={id} hidden data-alt={key.toLowerCase()} />;
        const on = open.has(id) && !busy;
        const at = label.toLowerCase().indexOf(key.toLowerCase());
        return (
          <Fragment key={id}>
            <button type="button" className={over.includes(id) ? 'cbtn cbtn-item' : 'cbtn'} disabled={!on}
              style={mode === 'new' ? { order: BUTTONS.findIndex((button) => button.id === id) } : undefined}
              data-alt={on ? key.toLowerCase() : undefined} onClick={() => onPress(id)}>
              <span>{label.slice(0, at)}<u>{label.charAt(at)}</u>{label.slice(at + 1)}</span>
            </button>
            {id === 'new' && afterNew}
          </Fragment>
        );
      })}
    </div>
  );
}
