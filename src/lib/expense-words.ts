/** Shared with the form without pulling validation code into the browser. */
export const SUPPLIER_CATEGORIES = ['raw_material', 'tools', 'transport', 'power', 'other'] as const;
export type SupplierCategory = (typeof SUPPLIER_CATEGORIES)[number];

export const SUPPLIER_CATEGORY_LABELS: Record<SupplierCategory, string> = {
  raw_material: 'Raw material (Steel rods)',
  tools: 'Tools & dies',
  transport: 'Transport',
  power: 'Power & fuel',
  other: 'Other supplier',
};

export const EXPENSE_CATEGORIES = [
  'raw_material',
  'tools',
  'electricity',
  'transport',
  'wages',
  'maintenance',
  'office',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  raw_material: 'Raw material purchase',
  tools: 'Tools, dies & oil',
  electricity: 'Electricity & power',
  transport: 'Transport & freight',
  wages: 'Shop wages & labour',
  maintenance: 'Machine repair',
  office: 'Office & stationery',
  other: 'Other expense',
};

export const EXPENSE_PAYMENT_MODES = ['cash', 'upi', 'bank_transfer', 'cheque', 'credit'] as const;
export type ExpensePaymentMode = (typeof EXPENSE_PAYMENT_MODES)[number];
