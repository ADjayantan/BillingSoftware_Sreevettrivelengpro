/**
 * Durga's menu bar for the Classic look (specs/durga-look.md): Durga's names and Alt letters,
 * leading only to pages that exist. A Durga screen StudFlow has not built yet is not here, so
 * "Master - Report" and the report screens wait, and "Company Change" is left out (one company).
 */
export interface ClassicItem {
  label: string;
  /** The underlined letter: Alt + it opens a menu, it alone picks an item in an open menu. */
  key: string;
  href: string;
}

export interface ClassicMenu {
  label: string;
  key: string;
  /** A menu has items; Exit and Backup lead somewhere at once. */
  items?: readonly ClassicItem[];
  href?: string;
}

export const CLASSIC_MENU: readonly ClassicMenu[] = [
  {
    label: 'Master',
    key: 'M',
    items: [
      { label: 'Item Master', key: 'I', href: '/stud-master' },
      { label: 'Party Master', key: 'P', href: '/customers' },
      { label: 'Rate Master', key: 'R', href: '/rate-master' },
      { label: 'Metal Rates', key: 'T', href: '/rates' },
      { label: 'Company', key: 'O', href: '/company' },
    ],
  },
  {
    label: 'Transaction',
    key: 'T',
    items: [
      { label: 'Invoice', key: 'I', href: '/billing' },
      // The owner, 1 Dec 2026: purchases stay in Expenses & Suppliers.
      { label: 'Purchase Entry', key: 'R', href: '/expenses' },
      { label: 'Payment Entry', key: 'P', href: '/money' },
      { label: 'Customer Order', key: 'O', href: '/quotes' },
      { label: 'Delivery Challan', key: 'D', href: '/dispatch' },
      { label: 'Job Work', key: 'J', href: '/job-work' },
    ],
  },
  {
    label: 'Transaction - Reports',
    key: 'R',
    items: [
      { label: 'Sales Register', key: 'S', href: '/invoices' },
      { label: 'GSTR-1', key: 'G', href: '/gstr1' },
      { label: 'Excel Books', key: 'E', href: '/books' },
    ],
  },
  {
    // Durga spells it "Utilites"; the owner chose Durga's words with the spelling corrected.
    label: 'Utilities',
    key: 'U',
    items: [
      { label: 'Find', key: 'F', href: '/find' },
      { label: 'More', key: 'M', href: '/more' },
    ],
  },
  { label: 'Exit', key: 'X', href: '/home' },
  { label: 'Backup', key: 'B', href: '/company#drive' },
];

/**
 * The label around its Alt letter, for underlining. The capital wins ("Transaction - Reports":
 * the R of Reports, as in Durga), then the first letter of any case ("Purchase Entry": the r).
 */
export function mnemonic(label: string, key: string): [before: string, letter: string, after: string] {
  let at = label.indexOf(key.toUpperCase());
  if (at < 0) at = label.toLowerCase().indexOf(key.toLowerCase());
  if (at < 0) return [label, '', ''];
  return [label.slice(0, at), label.charAt(at), label.slice(at + 1)];
}
