/**
 * Durga's report screens (specs/durga-report-plan.md): their names, titles, boxes and sentences, in
 * Durga's words with the spelling corrected. PURCHASE awaits its own records.
 * Pure: the screen and the server read it alike.
 */

export const REPORT_NAMES = [
  'sales-register', 'sales-report', 'payment-register', 'payment-pending', 'payment-invoice', 'dc-register', 'party-master', 'item-master', 'pin-code',
  'sales-invoice-pending', 'order-register', 'order-pending',
] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

/** Durga's drop-downs: the numbers of the year, or every party or product in one order. */
export const LIST_NAMES = ['bills', 'challans', 'receipts', 'parties-code', 'parties-name', 'items-code', 'items-name', 'orders', 'order-modes', 'locations', 'pincode', 'post_office', 'taluk', 'district'] as const;
export type ListName = (typeof LIST_NAMES)[number];

/** One entry of a drop-down: a bill (its number and date), a party or a product (code and name). */
export interface Choice {
  id: string;
  code: string;
  name: string;
}

export interface ReportFor {
  /** Durga's words in the Report For box; the route takes them as they are. */
  label: string;
  /** What From and To take: two dates, two entries of a list, or nothing (every one, in order). */
  details: 'date' | 'list' | 'none';
  list?: ListName;
}

export interface ReportScreen {
  /** Its name in StudFlow: the note elsewhere, the PDF's file name. */
  name: string;
  /** Printed at the head of every page. */
  title: string;
  /** The title on Durga's screen, where it has one. */
  heading: string | null;
  /** Durga's lavender band, or its plain grey window (the master reports). */
  look: 'band' | 'plain';
  /** "From Details" and "To Details", or "From" and "To". */
  labels: 'details' | 'short';
  /** Dark red labels, or black ones. */
  ink: 'maroon' | 'black';
  /** Durga's coloured buttons, or plain grey ones. */
  buttons: 'colour' | 'plain';
  /** The boxes: Report For with From and To; Payment Pending's; Payment Register Invoice Wise's. */
  kind: 'range' | 'pending' | 'invoice';
  reportFor: readonly ReportFor[];
  pdf: boolean;
  exit: boolean;
}

const date = (label: string): ReportFor => ({ label, details: 'date' });
const list = (label: string, of: ListName): ReportFor => ({ label, details: 'list', list: of });
const every = (label: string): ReportFor => ({ label, details: 'none' });
const parties = [list('PARTY CODE', 'parties-code'), list('PARTY NAME', 'parties-name')];
const orders = [list('ORDER NO', 'orders'), date('ORDER DATE'), ...parties];
const band = { look: 'band', labels: 'details', ink: 'maroon', buttons: 'colour', kind: 'range', pdf: false, exit: false } as const;

export const REPORTS: Readonly<Record<ReportName, ReportScreen>> = {
  'sales-register': {
    ...band, name: 'Sales Register', title: 'SALES REGISTER REPORT (BILL STATEMENT)', heading: 'SALES REGISTER REPORT (BILL STATEMENT)',
    reportFor: [list('INVOICE NO', 'bills'), date('INVOICE DATE'), ...parties],
  },
  'sales-report': {
    ...band, name: 'Sales Report', title: 'SALES REPORT', heading: 'SALES REPORT',
    reportFor: [list('INV NO', 'bills'), date('INV DATE'), list('ITEM CODE', 'items-code'), list('ITEM DESCRIPTION', 'items-name'), ...parties],
  },
  'payment-register': {
    ...band, name: 'Payment Register', title: 'PAYMENT REGISTER', heading: null, labels: 'short', exit: true,
    reportFor: [list('PAYMENT NO', 'receipts'), date('PAYMENT DATE'), ...parties, date('SALES'), date('LABOUR'), date('ADVANCE'), date('PAY REF')],
  },
  'payment-pending': {
    ...band, name: 'Payment Pending', title: 'PAYMENT PENDING REPORT', heading: null, labels: 'short', kind: 'pending', reportFor: [], pdf: true, exit: true,
  },
  'payment-invoice': {
    ...band, name: 'Payment Register, Invoice Wise', title: 'PAYMENT REGISTER INVOICE WISE REPORT', heading: 'PAYMENT REGISTER INVOICE WISE REPORT',
    labels: 'short', kind: 'invoice', reportFor: [], exit: true,
  },
  'dc-register': {
    ...band, name: 'DC Register', title: 'DC REGISTER REPORT', heading: 'DC REGISTER REPORT',
    reportFor: [list('DC NO', 'challans'), date('DC DATE'), ...parties, list('ORDER MODE', 'order-modes')],
  },
  'sales-invoice-pending': {
    ...band, name: 'Sales Invoice Pending', title: 'SALES INVOICE PENDING (DC) REPORT', heading: 'SALES INVOICE PENDING (DC) REPORT',
    reportFor: [date('DC DATE')],
  },
  'order-register': {
    ...band, name: 'Order Register', title: 'CUSTOMER ORDER REGISTER', heading: 'CUSTOMER ORDER REGISTER', reportFor: orders,
  },
  'order-pending': {
    ...band, name: 'Order Pending', title: 'CUSTOMER ORDER PENDING REPORT', heading: 'CUSTOMER ORDER PENDING REPORT', reportFor: orders,
  },
  'party-master': {
    ...band, name: 'Party Master Report', title: 'PARTY MASTER REPORT', heading: 'PARTY MASTER REPORT', look: 'plain', ink: 'black', buttons: 'plain',
    reportFor: [list('PARTY CODE', 'parties-code'), list('DESCRIPTION', 'parties-name'), every('MOBILE NO'), every('GST NO')],
  },
  'item-master': {
    ...band, name: 'Item Master Report', title: 'ITEM MASTER REPORT', heading: null, look: 'plain', labels: 'short', ink: 'black',
    reportFor: [list('ITEM CODE', 'items-code'), list('DESCRIPTION', 'items-name'), list('LOCATION', 'locations')],
  },
  'pin-code': {
    ...band, name: 'Pin Code Report', title: 'PIN CODE REPORT', heading: 'PIN CODE REPORT', look: 'plain', labels: 'short', ink: 'black', pdf: true, exit: true,
    reportFor: [list('PIN CODE', 'pincode'), list('POST OFFICE', 'post_office'), list('TALUK', 'taluk'), list('DISTRICT', 'district')],
  },
};

/** Durga's Mode and Report For of the money reports: SALES bills or LABOUR (job work) bills. */
export const BILL_KINDS = [['SALES', 'sales'], ['LABOUR', 'labour']] as const;
/** Payment Register Invoice Wise's Selection Mode. */
export const SELECTIONS = [['ALL', 'all'], ['SELECTION', 'selection']] as const;

export const REPORT_SAY = {
  details: 'Enter From or To Details',
  order: 'From Details is after To Details',
  party: 'Enter Party Name',
  parties: 'Select Parties',
  none: 'No Records Found',
  /** StudFlow's own: more than a report holds (MOST_ROWS, reports.ts). */
  many: 'Too many entries for one report: choose a shorter From and To',
  /** StudFlow's own, as the other Classic screens': the cloud did not answer. */
  needsInternet: 'Reports need the internet',
} as const;
