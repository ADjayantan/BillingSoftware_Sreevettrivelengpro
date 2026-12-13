import { trimZeros } from './money';

export interface MetalOption {
  grade: string;
  letter: string;
  serial: number;
}

export interface MetalOptions {
  metals: MetalOption[];
  next: string;
  sizes: [string, string][];
  names: string[];
  threads: string[];
  hsn: string[];
  gst: string[];
  piece: string[];
  kg: string[];
}

export function validItemCode(code: string): boolean {
  return /^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(code) ||
    (code.length <= 40 && /^[A-Z]+\|\d+(?:\.\d+)?X\d+(?:\.\d+)?\|\d{3,}$/.test(code));
}

export const normalGrade = (grade: string) => grade.trim().toUpperCase().replace(/ +/g, ' ');
export const dimension = (n: string) => trimZeros(n.replace(/^0+(?=\d)/, ''));

/** A preview only. The database assigns the code as the item is saved. */
export function makeStudCode(options: Pick<MetalOptions, 'next' | 'metals'>, grade: string, length: string, diameter: string): string | null {
  const metal = normalGrade(grade);
  if (!/^[A-Z0-9][A-Z0-9 ./-]{0,29}$/.test(metal)) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(length) || Number(length) <= 0 || Number(length) > 10000) return null;
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(diameter) || Number(diameter) <= 0 || Number(diameter) > 200) return null;
  const found = options.metals.find((row) => row.grade === metal);
  return [found?.letter || options.next, dimension(length) + 'X' + dimension(diameter), String(found?.serial ?? 1).padStart(3, '0')].join('|');
}
