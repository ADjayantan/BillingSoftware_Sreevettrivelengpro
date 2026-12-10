/** How Durga's lists write a unit, a date and a round-off. Pure. */

export const unitWord = (unit: 'pcs' | 'kg'): 'NOS' | 'KGS' => (unit === 'kg' ? 'KGS' : 'NOS');

/** '2026-12-06' -> '06-12-2026' */
export const dmy = (isoDate: string): string => `${isoDate.slice(8, 10)}-${isoDate.slice(5, 7)}-${isoDate.slice(0, 4)}`;

/** A sign before what is added, as her Rounded Off shows it. */
export const withSign = (decimal: string): string => (decimal.startsWith('-') || decimal === '0.00' ? decimal : `+${decimal}`);
