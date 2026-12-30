/**
 * Durga's Group Master (specs/durga-masters-plan.md, DURGA.md 7.5): pure state, category names,
 * checks and Durga's words. Opens from Item Master via Group (Alt+G). Imports types only.
 */
import { trimZeros } from './money';
import type { ItemGroup } from './schemas/masters';

export const GROUP_CATEGORIES = [
  'RAW MATERIAL',
  'SEMI FINISHED ITEMS',
  'FINISHED ITEMS',
  'BOUGHTOUT ITEMS',
  'CONSUMABLES',
  'SCRAP ITEMS',
  'FURNITURES',
  'TOOLS',
  'JIGS & TIES',
  'CAPITAL GOODS',
] as const;

export const categoryName = (code: string | number): string =>
  /^[0-9]$/.test(String(code)) ? GROUP_CATEGORIES[Number(code)] ?? String(code) : String(code);

export const productCodePattern = /^[A-Z0-9][A-Z0-9._/| -]{0,39}$/;

export const GROUP_SAY = {
  checkCode: 'Check Group Code',
  enterName: 'Enter Group Name',
  codeTaken: 'This Group code already Exists',
  saved: 'Group Created Successfully',
  modified: 'Group Modified Successfully',
  notModified: 'Group Not Modified',
  deleted: 'Group Data deleted Successfully',
  notFound: 'This Group code Not Found',
  deleteAsk: 'Are you Sure Delete This Entry',
  saveAsk: 'Are you Sure To Save this Entry',
  inUse: 'Items in the Item Master use this group, so it stays',
  needsInternet: 'The Group Master needs the internet',
  clearAsk: 'Clear this group? It has not been saved.',
} as const;

export interface GroupForm {
  code: string;
  name: string;
  productCode: string;
  hsn: string;
  size: string;
  rate: string;
}

export type GroupBox = keyof GroupForm;

export const blankGroup = (): GroupForm => ({
  code: '',
  name: '',
  productCode: '2',
  hsn: '',
  size: '',
  rate: '',
});

export const groupFromRow = (row: ItemGroup): GroupForm => ({
  code: row.group_code,
  name: row.group_name,
  productCode: String(row.product_code),
  hsn: row.hsn_sac ?? '',
  size: row.size_length === null ? '' : trimZeros(row.size_length),
  rate: row.rate === null ? '' : trimZeros(row.rate),
});

export const isBlankGroup = (form: GroupForm): boolean =>
  form.code === '' && form.name === '' && form.productCode === '2' && form.hsn === '' && form.size === '' && form.rate === '';

const cleanName = (text: string): string => text.trim().toUpperCase().replace(/\s+/g, ' ');
const decimal = (text: string, scale: number, whole: number): boolean => new RegExp(`^\\d{1,${whole}}(\\.\\d{1,${scale}})?$`).test(text);
const positive = (text: string, scale: number, whole: number): boolean => decimal(text, scale, whole) && /[1-9]/.test(text);

export const unchangedGroup = (form: GroupForm, saved: ItemGroup): boolean =>
  JSON.stringify(groupBody(form)) === JSON.stringify(groupBody(groupFromRow(saved)));

export function groupLookup(typed: string, found: readonly ItemGroup[]): { open: ItemGroup } | { say: string } {
  const code = typed.trim().toUpperCase();
  const exact = found.find((g) => g.group_code === code);
  if (exact) return { open: exact };
  if (found.length === 1 && found[0]) return { open: found[0] };
  return { say: GROUP_SAY.notFound };
}

export function groupProblem(form: GroupForm): { box: GroupBox; say: string } | null {
  const code = form.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,5}$/.test(code)) return { box: 'code', say: GROUP_SAY.checkCode };
  const name = cleanName(form.name);
  if (name === '' || name.length > 40) return { box: 'name', say: GROUP_SAY.enterName };
  if (!productCodePattern.test(form.productCode.trim().toUpperCase())) return { box: 'productCode', say: 'Enter a Product Code of up to 40 characters, like SS-01' };
  const hsn = form.hsn.trim();
  if (hsn !== '' && !/^(\d{4}|\d{6}|\d{8})$/.test(hsn)) return { box: 'hsn', say: 'HSN/SAC has 4, 6 or 8 digits' };
  const size = form.size.trim();
  if (size !== '' && (!positive(size, 2, 5) || Number(size) > 10_000)) return { box: 'size', say: 'Type the size in mm, up to 10,000' };
  const rate = form.rate.trim();
  if (rate !== '' && (!decimal(rate, 4, 9) || Number(rate) > 100_000_000)) return { box: 'rate', say: 'Type a valid rate' };
  return null;
}

export const groupBody = (form: GroupForm) => ({
  group_code: form.code.trim().toUpperCase(),
  group_name: cleanName(form.name),
  product_code: form.productCode.trim().toUpperCase(),
  hsn_sac: form.hsn.trim() || null,
  size_length: form.size.trim() || null,
  rate: form.rate.trim() || null,
});
