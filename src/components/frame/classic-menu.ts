/**
 * Durga's menu bar for the Classic look (specs/durga-look.md): Durga's names and Alt letters,
 * leading only to pages that exist. A Durga screen StudFlow has not built yet is not here
 * (specs/durga-report-plan.md lists the reports that wait), and "Company Change" is left out
 * (one company).
 */
export interface ClassicItem {
  label: string;
  /** The underlined letter: Alt + it opens a menu, it alone picks an item in an open menu. */
  key: string;
  href: string;
}

/** A list inside a menu's list, opening to its right: Durga's Sales, Payment and Delivery Challan. */
export interface ClassicSub {
  label: string;
  key: string;
  items: readonly ClassicItem[];
}

export interface ClassicMenu {
  label: string;
  key: string;
  /** A menu has items; Exit and Backup lead somewhere at once. */
  items?: readonly (ClassicItem | ClassicSub)[];
  href?: string;
}

export const CLASSIC_MENU: readonly ClassicMenu[] = [
  {
    label: 'Master',
    key: 'M',
    items: [
      { label: 'Item Master', key: 'I', href: '/stud-master' },
      { label: 'Party Master', key: 'P', href: '/customers' },
      { label: 'Pin Code Master', key: 'C', href: '/pin-codes' },
      { label: 'Rate Master', key: 'R', href: '/rate-master' },
      { label: 'Metal Rates', key: 'T', href: '/rates' },
      { label: 'Company', key: 'O', href: '/company' },
    ],
  },
  {
    label: 'Master - Report',
    key: 'R',
    items: [
      { label: 'Item Master', key: 'I', href: '/reports/item-master' },
      { label: 'Party Master', key: 'P', href: '/reports/party-master' },
      { label: 'Pin Code Master', key: 'C', href: '/reports/pin-code' },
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
      { label: 'Customer Order', key: 'O', href: '/orders' },
      { label: 'Delivery Challan', key: 'D', href: '/dispatch' },
      { label: 'Job Work', key: 'J', href: '/job-work' },
    ],
  },
  {
    label: 'Transaction - Reports',
    key: 'R',
    items: [
      {
        label: 'Sales',
        key: 'S',
        items: [
          { label: 'Invoice Print', key: 'P', href: '/invoice-print' },
          { label: 'Sales Register', key: 'R', href: '/reports/sales-register' },
          { label: 'Sales Report', key: 'S', href: '/reports/sales-report' },
          { label: 'Sales Invoice Pending', key: 'D', href: '/reports/sales-invoice-pending' },
        ],
      },
      {
        label: 'Payment',
        key: 'P',
        items: [
          { label: 'Payment Register', key: 'R', href: '/reports/payment-register' },
          { label: 'Payment Pending', key: 'P', href: '/reports/payment-pending' },
          // Durga gives these two no letter.
          { label: 'Payment Reg - Invoice', key: 'I', href: '/reports/payment-invoice' },
        ],
      },
      {
        label: 'Customer Order',
        key: 'O',
        items: [
          { label: 'Order Register', key: 'R', href: '/reports/order-register' },
          { label: 'Order Pending', key: 'P', href: '/reports/order-pending' },
        ],
      },
      { label: 'Delivery Challan', key: 'D', items: [{ label: 'DC Print', key: 'D', href: '/dc-print' }, { label: 'DC Register', key: 'R', href: '/reports/dc-register' }] },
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
      // Durga's "User Password Change" (specs/durga-password-plan.md); her User Entry waits.
      { label: 'Password Change', key: 'P', href: '/password' },
    ],
  },
  { label: 'Exit', key: 'X', href: '/home' },
  { label: 'Backup', key: 'B', href: '/company#drive' },
];

/** Every link of a menu, its submenus' too. */
export const menuLinks = (menu: Pick<ClassicMenu, 'items'>): ClassicItem[] =>
  (menu.items ?? []).flatMap((entry) => ('items' in entry ? entry.items : [entry]));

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
