import type { IconName } from '../icon';

export interface MenuEntry {
  href: string;
  label: string;
  icon: IconName;
}
export interface MenuGroup {
  head: string | null;
  entries: readonly MenuEntry[];
}

/** Only what exists: a part that is not built yet is not in the menu. */
export const MENU: readonly MenuGroup[] = [
  { head: null, entries: [{ href: '/home', label: 'Home', icon: 'home' }] },
  {
    head: 'Sales',
    entries: [
      { href: '/invoices', label: 'Bills', icon: 'bill' },
      { href: '/invoice-print', label: 'Invoice Print', icon: 'print' },
      { href: '/quotes', label: 'Quotes', icon: 'edit' },
      { href: '/customers', label: 'Customers', icon: 'users' },
      { href: '/money', label: 'Money received', icon: 'wallet' },
    ],
  },
  {
    head: 'Goods',
    entries: [
      { href: '/stud-master', label: 'Products', icon: 'box' },
      { href: '/item-groups', label: 'Groups', icon: 'box' },
      { href: '/dispatch', label: 'Send goods', icon: 'truck' },
      { href: '/dc-print', label: 'DC Print', icon: 'print' },
      { href: '/orders', label: 'Purchase Order', icon: 'edit' },
      { href: '/rates', label: 'Metal rates', icon: 'trend' },
    ],
  },
  {
    head: 'Office',
    entries: [
      { href: '/expenses', label: 'Expenses', icon: 'coin' },
      { href: '/gstr1', label: 'GSTR-1', icon: 'sheet' },
      { href: '/books', label: 'Excel books', icon: 'drive' },
      { href: '/company', label: 'Company', icon: 'building' },
      { href: '/password', label: 'Change password', icon: 'lock' },
    ],
  },
];
