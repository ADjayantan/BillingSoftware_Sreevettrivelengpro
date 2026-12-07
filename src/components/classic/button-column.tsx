'use client';

import { useEffect, useRef } from 'react';
import { altLetter } from '@/lib/classic-keys';
import { BUTTONS, openButtons, type EntryButton, type EntryMode } from '@/lib/entry-mode';

/**
 * Durga's button column (specs/durga-invoice-plan.md, task 4): nine buttons in Durga's order;
 * only those the mode opens work. Alt + the underlined letter presses an open one; its data-alt
 * makes the menu bar leave that letter alone, as Durga's buttons win over its menus. `skip`
 * lists letters the screen keeps itself (Alt+N: a new bill), so nothing happens twice.
 */
export function ButtonColumn({ mode, onPress, busy = false, skip = [], cancelled = false, without, also, hidden = [] }: {
  mode: EntryMode;
  onPress: (button: EntryButton) => void;
  busy?: boolean;
  skip?: readonly string[];
  /** A found bill already cancelled: it can be printed, not edited or cancelled again. */
  cancelled?: boolean;
  /** Buttons this screen does not have yet: shown, always grey. */
  without?: readonly EntryButton[];
  /** Buttons this screen opens beyond Durga's mode (Payment Entry: New beside a payment shown). */
  also?: readonly EntryButton[];
  /**
   * Buttons Durga's screen does not have (the Rate Master: Edit, Update, Print): not drawn. Their Alt
   * letter still comes to onPress, which says why not, and keeps the menu bar's menu of that letter shut.
   */
  hidden?: readonly EntryButton[];
}) {
  const open = openButtons(mode, { cancelled, without, also });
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
      {BUTTONS.map(({ id, label, key }) => {
        if (hidden.includes(id)) return <span key={id} hidden data-alt={key.toLowerCase()} />;
        const on = open.has(id) && !busy;
        const at = label.toLowerCase().indexOf(key.toLowerCase());
        return (
          <button key={id} type="button" className="cbtn" disabled={!on} data-alt={on ? key.toLowerCase() : undefined} onClick={() => onPress(id)}>
            <span>{label.slice(0, at)}<u>{label.charAt(at)}</u>{label.slice(at + 1)}</span>
          </button>
        );
      })}
    </div>
  );
}
