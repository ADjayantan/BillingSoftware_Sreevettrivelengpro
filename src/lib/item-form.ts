/**
 * Durga's Item Master (specs/durga-item-plan.md, task 1): Durga's words, spelling corrected, the
 * checks before Save and what Find opens. The screen holds the Products page's ProductForm. The
 * checks are written out here, as client screens import only the types of the Zod schemas; the
 * route's studItemInput stays the last word. Pure.
 */
import { gstOfHalf, splitGst, weightForPieces } from './billing-math';
import { ITEM_CODE_HINT, validItemCode } from './stud-code';
import { SAY } from './entry-mode';
import { rateText, trimZeros } from './money';
import { attempt, blankProduct, editProduct, productInput, weightSpec, type ProductForm } from './product-form';
import { findRank, plainPercent, productCode, productName, studDescription } from './products';
import type { StudItem } from './schemas/masters';

export const ITEM_SAY = {
  saveAsk: 'Are you Sure To Save this Entry',
  saved: 'Item Master Entry Saved',
  notModified: 'Item Master Entry Not Modified',
  deleteAsk: 'Are you Sure To Delete this Entry',
  deleted: 'Item Code Deleted Successfully',
  codeTaken: 'Item Code Already Found',
  notFound: 'Item Code Not Found',
  sameName: 'This Item Description is already Found',
  enterName: 'Empty Item Description not Accepted',
  // StudFlow's own: only bill lines point at a product (001), and GST keeps every bill.
  inUse: 'This item is on bills or in the Rate Master, so it stays. Choose Status DE-ACTIVE to stop using it',
  findWhat: 'Type a Product ID, item code or name',
  noItems: 'No item found',
  needsInternet: 'The Item Master needs the internet',
  saveAnyway: 'Save it anyway?',
  clearAsk: 'Clear this item? It has not been saved.',
} as const;

/** The boxes a check or a refusal can send the cursor back to. */
export type ItemBox = 'conversion' | 'stockDate' | 'openingStock' | 'minStock' | 'maxStock' | 'reorderLevel' | 'reorderQty' | 'code' | 'hsn' | 'gst' | 'name' | 'diameter' | 'length' | 'thread' | 'grade' | 'kg' | 'ratePiece' | 'rateKg';

const named = (item: StudItem): string => `${productCode(item.product_no)} ${productName(item)}`;

export const itemSaved = (item: StudItem): string => `${ITEM_SAY.saved}. And the Product ID is : ${productCode(item.product_no)}`;
export const itemFound = (item: StudItem): string => `Found ${named(item)}. Press Edit to change it`;
export const sameNameAsk = (item: StudItem): string => `${ITEM_SAY.sameName}: ${named(item)}. ${ITEM_SAY.saveAnyway}`;

/** An item as Durga shows it: its rates with two decimals (4.50, 68.00), the rest as the Products page shows it. */
export const itemForm = (item: StudItem): ProductForm => ({
  ...editProduct(item),
  ratePiece: item.default_rate_per_piece === null ? '' : rateText(item.default_rate_per_piece),
  rateKg: item.default_rate_per_kg === null ? '' : rateText(item.default_rate_per_kg),
});

/** Durga's Start: nothing typed or ticked yet, so New and Find work. */
export const isBlankItem = (form: ProductForm, initial: ProductForm = blankProduct): boolean =>
  (Object.keys(initial) as (keyof ProductForm)[]).every((box) => form[box] === initial[box]);

/**
 * What Find does with what was typed and the items the cloud found for it, in the bill's order
 * (findRank): the Product ID typed, else that own code, else the only item found. Several fill the
 * list with what was looked for.
 */
export function itemLookup(typed: string, found: readonly StudItem[]): { open: StudItem } | { list: string; say: string | null } {
  const text = typed.trim();
  const ranked = (rank: 0 | 1): StudItem | undefined => found.find((item) => findRank(item, text) === rank);
  const open = ranked(0) ?? ranked(1) ?? (found.length === 1 ? found[0] : undefined);
  if (open) return { open };
  if (found.length > 0) return { list: text, say: null };
  return { list: text, say: !/\s/.test(text) && /\d/.test(text) ? ITEM_SAY.notFound : ITEM_SAY.noItems };
}

/** A decimal as the routes take it (common.ts's `decimal`): no sign, exponent or bare point. */
const decimal = (text: string, scale: number, whole: number): boolean => new RegExp(`^\\d{1,${whole}}(\\.\\d{1,${scale}})?$`).test(text);
const positive = (text: string, scale: number, whole: number): boolean => decimal(text, scale, whole) && /[1-9]/.test(text);

export function billPreview(form: ProductForm): string {
  if (!form.isStud || !positive(form.length, 2, 5) || !positive(form.diameter, 3, 3)) return form.name.trim();
  const title = form.name.trim() || ['Stud', form.code].filter(Boolean).join(' ');
  return studDescription(title, form.diameter, form.length, form.grade.toUpperCase(), form.thread);
}

/** Item Master shows both alternatives for the same GST rate, before any party is chosen. */
export function itemGstRates(typed: string) {
  const igst = plainPercent(typed);
  if (!decimal(igst, 2, 3) || Number(igst) > 100) return { cgst: '', sgst: '', igst: typed };
  const { cgst, sgst } = splitGst(igst, '33');
  return { cgst, sgst, igst: typed };
}

export function itemGstFromHalf(typed: string): string {
  const half = plainPercent(typed);
  return gstOfHalf(half) ?? '';
}

/** The first box, top to bottom, that the route would refuse, with what to say; null when Save may go. */
export function itemProblem(form: ProductForm): { box: ItemBox; say: string } | null {
  const code = form.code.trim().toUpperCase();
  if (code !== '' && !validItemCode(code)) return { box: 'code', say: ITEM_CODE_HINT };
  if (/^P\d+$/.test(code)) return { box: 'code', say: 'Codes like P0007 are product IDs, given automatically: use another code' };
  if (!/^(\d{4}|\d{6}|\d{8})$/.test(form.hsn.trim())) return { box: 'hsn', say: 'HSN/SAC has 4, 6 or 8 digits' };
  const gst = plainPercent(form.gst);
  if (gst === '') return { box: 'gst', say: SAY.enterGst };
  if (!decimal(gst, 2, 3) || Number(gst) > 100) return { box: 'gst', say: 'Type the GST % as a number up to 100, like 18' };
  const details = itemDetailsProblem(form);
  if (details) return details;
  const kg = weightSpec(form).manual_unit_weight_kg;
  if (kg !== null && kg !== undefined && !positive(kg, 6, 6)) return { box: 'kg', say: 'Type the weight of one piece in kg, like 0.0666' };
  for (const box of ['ratePiece', 'rateKg'] as const) {
    const rate = form[box].trim();
    if (rate !== '' && !decimal(rate, 2, 11)) return { box, say: 'Type the rate in rupees, like 4.50' };
  }
  const factor = form.conversion.trim();
  if (factor && (!positive(factor, 4, 7) || Number(factor) > 1_000_000)) return { box: 'conversion', say: 'Enter a positive conversion up to 1,000,000 with up to 4 decimals' };
  for (const box of ['openingStock', 'minStock', 'maxStock', 'reorderLevel', 'reorderQty'] as const) {
    const value = form[box].trim();
    if (value && (!decimal(value, 3, 9) || Number(value) > 100_000_000)) return { box, say: 'Enter stock from 0 to 100,000,000 with up to 3 decimals' };
  }
  if (form.minStock.trim() && form.maxStock.trim() && Number(form.minStock) > Number(form.maxStock)) return { box: 'maxStock', say: 'Max Stock must be at least Min Stock' };
  return null;
}

export function itemDetailsProblem(form: ProductForm): { box: ItemBox; say: string } | null {
  const name = form.name.trim();
  // A stud without a description is billed by its size (productName).
  if (name === '' && !form.isStud) return { box: 'name', say: ITEM_SAY.enterName };
  if (name.length > 120) return { box: 'name', say: 'A description of at most 120 letters' };
  if (form.isStud) {
    const diameter = form.diameter.trim();
    if (!positive(diameter, 3, 3)) return { box: 'diameter', say: 'Type the diameter in mm, like 12' };
    if (Number(diameter) > 200) return { box: 'diameter', say: 'At most 200 mm' };
    const length = form.length.trim();
    if (!positive(length, 2, 5)) return { box: 'length', say: 'Type the length in mm, like 75' };
    if (Number(length) > 10_000) return { box: 'length', say: 'At most 10,000 mm' };
    const thread = form.thread.trim();
    if (thread === '') return { box: 'thread', say: 'Type the thread, like ISO metric RH' };
    if (thread.length > 80) return { box: 'thread', say: 'A thread of at most 80 letters' };
    if (!/^[A-Z0-9][A-Z0-9 ./-]{0,29}$/.test(form.grade.trim().toUpperCase())) return { box: 'grade', say: 'Type the grade, like MS, EN8 or SS 304' };
  }
  return null;
}

/** The box of each field the route names first in its refusal ("hsn_sac: …"). */
const FIELD_BOX: Partial<Record<string, ItemBox>> = {
  conversion_factor: 'conversion', opening_stock: 'openingStock', stock_date: 'stockDate', min_stock: 'minStock', max_stock: 'maxStock',
  reorder_level: 'reorderLevel', reorder_qty: 'reorderQty',
  sku_code: 'code', hsn_sac: 'hsn', gst_rate_percent: 'gst', name: 'name', diameter_mm: 'diameter', length_mm: 'length', thread_type: 'thread',
  material_grade: 'grade', manual_unit_weight_kg: 'kg', default_rate_per_piece: 'ratePiece', default_rate_per_kg: 'rateKg',
};

/** The database's own sentences (api/http.ts's CONSTRAINT_MESSAGES), and Durga's words for them where she has some. */
const REFUSED: readonly [RegExp, ItemBox, string | null][] = [
  [/^Another product already has this code/, 'code', ITEM_SAY.codeTaken],
  [/^Codes like P0007/, 'code', null],
  [/^The weight does not match/, 'kg', null],
  [/^A stud needs/, 'diameter', null],
  [/^Give the product a name/, 'name', ITEM_SAY.enterName],
  [/^Max Stock must/, 'maxStock', null],
];

/** What a refused Save or Update says, and the box it is about; anything else keeps its words. */
export function itemRefusal(reply: { code: string; message: string }): { box: ItemBox | null; say: string } {
  const field = /^(\w+): (.+)$/.exec(reply.message);
  const box = FIELD_BOX[field?.[1] ?? ''];
  if (box && field?.[2]) return { box, say: field[2] };
  const known = REFUSED.find(([words]) => words.test(reply.message));
  return known ? { box: known[1], say: known[2] ?? reply.message } : { box: null, say: reply.message };
}

/** The boxes that hold figures: compared as numbers, so 4.50, 4.5 and 4.500000 are one rate. */
const FIGURES: ReadonlySet<string> = new Set(['conversion_factor', 'opening_stock', 'min_stock', 'max_stock', 'reorder_level', 'reorder_qty', 'gst_rate_percent', 'diameter_mm', 'length_mm', 'manual_unit_weight_kg', 'default_rate_per_piece', 'default_rate_per_kg']);
const figure = (text: string): string => trimZeros(text).replace(/^0+(?=\d)/, '');

/** What the route keeps of a form: trimmed, codes and grades in capitals, figures as numbers, an empty box as none. */
function kept(form: ProductForm): string {
  return JSON.stringify(
    Object.entries(productInput(form)).map(([key, value]) => {
      if (typeof value !== 'string') return [key, value ?? null];
      const text = key === 'sku_code' || key === 'material_grade' ? value.trim().toUpperCase() : value.trim();
      return [key, text === '' ? null : FIGURES.has(key) ? figure(text) : text];
    }),
  );
}

/** Update with nothing to send: Durga's "Not Modified", and no empty change in the edit log. */
export const unchanged = (form: ProductForm, saved: StudItem): boolean => kept(form) === kept(editProduct(saved));

const sameText = (text: string): string => text.trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * The description to look for before Save: one that is new, or changed since the item was opened
 * (one agreed to before is not asked about again). The cloud's search takes at most 60 letters, so
 * it gets the first 60; `sameNameItem` compares the whole description.
 */
export function nameToCheck(form: ProductForm, saved: StudItem | null): string | null {
  const name = form.name.trim().replace(/\s+/g, ' ');
  if (name === '' || (saved?.name != null && sameText(saved.name) === sameText(name))) return null;
  return name.slice(0, 60).trim();
}

/** Another item with this description, case and spaces ignored: Durga asks before saving. */
export function sameNameItem(form: ProductForm, others: readonly StudItem[], saved: StudItem | null): StudItem | null {
  const name = sameText(form.name);
  if (name === '') return null;
  return others.find((item) => item.id !== saved?.id && item.name !== null && sameText(item.name) === name) ?? null;
}

/** The weight of 1000 pieces, while one piece's weight is known: billing-math's figure, trailing zeros off. */
export function thousandLine(form: ProductForm): string | null {
  const kg = attempt(() => weightForPieces(weightSpec(form), 1000));
  return kg === null ? null : `1000 NOS = ${trimZeros(kg)} KGS`;
}
