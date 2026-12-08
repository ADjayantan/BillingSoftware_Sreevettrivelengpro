/** Durga's keys on the Classic menu bar (specs/durga-look.md). Pure. */

export interface KeyLike {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * 'm' for Alt+M, null for anything else. By the key's place, so a Tamil keyboard layout still
 * opens the menu; AltGr is Ctrl+Alt and types letters on some keyboards, so it opens nothing.
 */
export function altLetter(event: KeyLike): string | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  return /^Key([A-Z])$/.exec(event.code)?.[1]?.toLowerCase() ?? null;
}

/**
 * The two keys of the whole app (specs/durga-everywhere-plan.md): Alt+N a new bill, Ctrl+K (⌘+K on a
 * Mac) the Find page; null for anything else. By the key's place, as `altLetter`.
 */
export function appKey(event: KeyLike): '/billing' | '/find' | null {
  if (altLetter(event) === 'n') return '/billing';
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === 'KeyK') return '/find';
  return null;
}

/** The next place in a list of `length`, round at the ends; -1 (nothing chosen) starts at an end. */
export function stepIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (((current + delta) % length) + length) % length;
}
