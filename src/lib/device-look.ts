/**
 * The look of this device (specs/durga-look.md): the width alone decides (specs/sign-out-plan.md,
 * the owner on 8 Dec 2026: "Durga only on PC"). From 1024 px a PC shows Durga's look; a narrower
 * screen, a phone, keeps the new look. The server draws both and CSS shows one, so there is
 * nothing to choose and nothing kept on the device.
 */

/** Where a device kept its choice of look before 8 Dec 2026; LOOK_SCRIPT takes it away. */
export const LOOK_KEY = 'studflow-look';

/** The width (px) from which Durga's look shows; the CSS says the same as 64rem. */
export const CLASSIC_FROM_PX = 1024;

export const classicShowing = (width: number): boolean => width >= CLASSIC_FROM_PX;

/** For <head>. Blocked storage (a private window) has no old choice to take away. */
export const LOOK_SCRIPT = `try{localStorage.removeItem(${JSON.stringify(LOOK_KEY)})}catch(e){}`;

/** Whether Durga's look shows on this screen now. */
export const classicNow = (): boolean => classicShowing(window.innerWidth);

/** Calls back when the width may have changed which look shows. */
export function onLookChange(change: () => void): () => void {
  const wide = window.matchMedia(`(min-width: ${CLASSIC_FROM_PX}px)`);
  wide.addEventListener('change', change);
  return () => wide.removeEventListener('change', change);
}
