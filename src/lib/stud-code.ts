/** Both existing formats are typed by hand, with the same limit as the database. */
export const ITEM_CODE_HINT = 'Start with a letter or digit. Use letters, digits, . _ / - or a code like A|150X12|001 (max 40)';
export function validItemCode(code: string): boolean {
  return /^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(code) ||
    (code.length <= 40 && /^[A-Z]+\|\d+(?:\.\d+)?X\d+(?:\.\d+)?\|\d{3,}$/.test(code));
}
