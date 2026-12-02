/**
 * The look of this device (specs/durga-look.md): Classic, Durga's look, or the new look. Kept on
 * the device like the company name, and set on <html> before the first paint, so a page never
 * flashes the other look. Classic shows only on a wide screen: phones keep the new look.
 */
export type Look = 'classic' | 'new';

export const LOOK_KEY = 'studflow-look';

/** The width (px) from which Classic shows; the CSS says the same as 64rem. */
export const CLASSIC_FROM_PX = 1024;

/** Classic unless this device chose the new look. */
export const lookFrom = (stored: string | null): Look => (stored === 'new' ? 'new' : 'classic');

export const classicShowing = (look: Look, width: number): boolean => look === 'classic' && width >= CLASSIC_FROM_PX;

/** For <head>. Blocked storage (a private window) still gets Classic. */
export const LOOK_SCRIPT =
  `try{document.documentElement.dataset.look=localStorage.getItem(${JSON.stringify(LOOK_KEY)})==='new'?'new':'classic'}` +
  `catch(e){document.documentElement.dataset.look='classic'}`;

/** Said on window when this device changes its look, for screens that draw differently in each. */
export const LOOK_EVENT = 'studflow-look';

export function keepLook(look: Look): void {
  try {
    window.localStorage.setItem(LOOK_KEY, look);
  } catch {
    // blocked: the look holds for this visit only
  }
  document.documentElement.dataset.look = look;
  window.dispatchEvent(new Event(LOOK_EVENT));
}

/** Whether Classic shows on this screen now: the look on <html> and the width. */
export const classicNow = (): boolean => classicShowing(lookFrom(document.documentElement.dataset.look ?? null), window.innerWidth);

/** Calls back when the look or the width may have changed which look shows. */
export function onLookChange(change: () => void): () => void {
  const wide = window.matchMedia(`(min-width: ${CLASSIC_FROM_PX}px)`);
  wide.addEventListener('change', change);
  window.addEventListener(LOOK_EVENT, change);
  return () => {
    wide.removeEventListener('change', change);
    window.removeEventListener(LOOK_EVENT, change);
  };
}
