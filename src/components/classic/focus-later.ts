/**
 * Where a Classic screen puts the cursor after a step. A screen asks in the same step as the state that
 * draws the target, often after a reply from the cloud, and React may draw it after the next frame: one
 * frame was not always enough (6 Dec 2026: after Find, the cursor was left on nothing 4 times in 30, and
 * the next key went nowhere). So it tries again each frame until the target can take the cursor, for at
 * most a second. The newest request wins, and once the person presses a key or the mouse the cursor is
 * theirs. A box that took the cursor by itself (autoFocus) does not stop it, as before.
 */

/** The page as focusWith sees it: in the browser the real one, in the tests a pretend page. */
export interface Cursor<T> {
  /** What has the cursor now; null when nothing has. */
  at(): T | null;
  /** On the page, shown and not disabled. */
  canTake(target: T): boolean;
  put(target: T): void;
  nextFrame(run: () => void): void;
  now(): number;
  /** Whether the person pressed a key or the mouse after this moment. */
  pressedSince(moment: number): boolean;
}

const PATIENCE_MS = 1000;
let newest = 0;

export function focusWith<T>(cursor: Cursor<T>, find: () => T | null | undefined, then: (target: T) => void): void {
  const turn = ++newest;
  const asked = cursor.now();
  const attempt = (): void => {
    if (turn !== newest || cursor.pressedSince(asked)) return;
    const target = find();
    if (target && cursor.canTake(target)) {
      if (cursor.at() !== target) cursor.put(target);
      if (cursor.at() === target) {
        then(target);
        return;
      }
    }
    if (cursor.now() - asked < PATIENCE_MS) cursor.nextFrame(attempt);
  };
  cursor.nextFrame(attempt);
}

// The person's last key or mouse press. Listened for as soon as a Classic screen's code is loaded, so it
// is known before any request; never on the server.
let lastPress = -1;
if (typeof document !== 'undefined') {
  const pressed = (): void => {
    lastPress = performance.now();
  };
  document.addEventListener('keydown', pressed, true);
  document.addEventListener('pointerdown', pressed, true);
}

const page: Cursor<HTMLElement> = {
  at: () => {
    const active = document.activeElement;
    return active instanceof HTMLElement && active !== document.body ? active : null;
  },
  canTake: (target) => target.isConnected && !target.matches(':disabled') && target.getClientRects().length > 0,
  put: (target) => target.focus(),
  nextFrame: (run) => {
    requestAnimationFrame(run);
  },
  now: () => performance.now(),
  pressedSince: (moment) => lastPress > moment,
};

/** The cursor to what `find` gives once it is drawn and can take it; `then` runs once it is there. */
export function focusLater(find: () => HTMLElement | null | undefined, then: (target: HTMLElement) => void = () => undefined): void {
  focusWith(page, find, then);
}

/** The cursor to the first of these on the page; what a box holds is chosen, so typing goes over it. */
export const cursorTo = (selector: string): void =>
  focusLater(() => document.querySelector<HTMLElement>(selector), (target) => {
    if (target instanceof HTMLInputElement && target.type !== 'date') target.select();
  });
