/**
 * The look of this device: Durga's, on every device (specs/durga-everywhere-plan.md, the owner on
 * 8 Dec 2026: "remove the new look"). Nothing is chosen and nothing is kept on the device.
 */

/** Where a device kept its choice of look before 8 Dec 2026; LOOK_SCRIPT takes it away. */
export const LOOK_KEY = 'studflow-look';

/** For <head>. Blocked storage (a private window) has no old choice to take away. */
export const LOOK_SCRIPT = `try{localStorage.removeItem(${JSON.stringify(LOOK_KEY)})}catch(e){}`;
