/**
 * What an issued bill, its challan (job work) and a challan made before its bill (017) say on paper
 * (specs/print-templates.md). Formats issued figures, adds nothing to them. How it looks:
 * bill-sheets.ts. Pure.
 */
import { CHARGE_LINE } from './bill-draft';
import { sumKg, sumPaise, summarizeRates, type GstSplit } from './billing-math';
import { formatDate, formatPhone, isMobile, istDate, shortDate, stateLabel } from './india';
import { decimalToPaise, formatPaise, rupeesInWords, trimZeros } from './money';
import type { InvoiceDocument } from './schemas/invoices';
import type { ChallanFound } from './schemas/orders';
import type { CopyType } from './print-batch-form';

export interface LabelValue {
  label: string;
  value: string;
}

export interface PrintItem {
  code: string;
  /** Its GST %, on a bill of several rates. */
  codeNote: string;
  description: string;
  /** Small, under the description. */
  detail: string;
  /** Invoice: the rate, and per what. Challan: the pieces. */
  third: string;
  thirdNote: string;
  /** Invoice: the billed quantity, and the other measurement. Challan: the kilograms. */
  fourth: string;
  fourthNote: string;
  amount: string | null;
}

export interface PrintSum {
  label: string;
  rate: string;
  /** What the rate is on, when there is more than one. */
  base: string;
  /** Null: a row of the book that this bill leaves empty. */
  amount: string | null;
}

export interface PrintDocument {
  key: string;
  kind: 'invoice' | 'challan';
  title: string;
  subtitle: string;
  copyLabel: string;
  /** A word across the rows. */
  stamp: string;
  issuer: { name: string; tagline: string; addresses: string[]; contact: string[]; gstin: string };
  number: string;
  issueDate: string;
  refs: { label: string; value: string; date: string }[];
  to: { role: string; name: string; address: string; phone: string; gstin: string; state: string };
  notes: { label: string; value: string; strong?: true }[];
  /** `split`: the last column is money, rupees and paise apart. */
  heads: { code: string; third: string; fourth: string; amount: string; split: boolean };
  items: PrintItem[];
  sums: PrintSum[];
  rows: LabelValue[];
  facts: LabelValue[];
  total: { label: string; amount: string } | null;
  words: LabelValue | null;
  bank: LabelValue[];
  /** `own`: the company signs. */
  signatures: { organisation: string; role: string; hint: string; own: boolean }[];
}

export interface PrintOptions {
  documents: 'both' | 'invoice' | 'dc';
  copies: CopyType;
}

/** Lines composed from charges (bill-draft.ts): billed, but not goods that travel. */
export const CHARGE_LINES = new Set<string>(Object.values(CHARGE_LINE));

/** How goods went: the challan says it, and the DC Register. */
export const TRANSPORT_MODES = {
  own_vehicle: 'Own vehicle', transporter: 'Transporter', courier: 'Courier', customer_pickup: 'Self-collection', hand_delivery: 'Hand delivery',
} as const;
const STATUSES = { pending: 'Pending', packed: 'Packed', dispatched: 'Dispatched', delivered: 'Delivered' } as const;

const money = (decimal: string): string => formatPaise(decimalToPaise(decimal));
export const groupWhole = (n: number): string => formatPaise(n * 100).replace(/\.00$/, '');
const notZero = (decimal: string): boolean => /[1-9]/.test(decimal);
/** Billed kilograms to the last digit; a weight that only goes along with the pieces, in grams. */
export const kilograms = (item: InvoiceDocument['items'][number]): string =>
  item.total_weight_kg === null || !notZero(item.total_weight_kg) ? ''
  : trimZeros(item.billing_unit === 'kg' ? item.total_weight_kg : sumKg([item.total_weight_kg]));
export const oneLine = (text: string): string => text.split(/[\r\n]+/).map((part) => part.trim()).filter(Boolean).join(', ').replace(/,(\s*,)+/g, ',');
const inWords = (paise: number): string => rupeesInWords(paise).replace(/^Rupees /, '');

/** Rates keep their significant decimals, with at least two: '0.0425', '1.50'. */
function formatRate(decimal: string): string {
  const [whole = '0', decimals = ''] = decimal.split('.');
  return `${groupWhole(Number(whole))}.${decimals.replace(/0+$/, '').padEnd(2, '0')}`;
}

const halfRate = (rate: string): string => String(Number(rate) / 2);

/** The PC's own clock, as it stood: '2026-11-23T17:30:00' -> '23 Nov 2026, 5:30 PM'. */
function clockText(clock: string): string {
  const hour = Number(clock.slice(11, 13));
  return `${formatDate(clock)}, ${hour % 12 || 12}:${clock.slice(14, 16)} ${hour < 12 ? 'AM' : 'PM'}`;
}

function gst(part: { cgst: string; sgst: string; igst: string }): GstSplit {
  return { cgst_paise: decimalToPaise(part.cgst), sgst_paise: decimalToPaise(part.sgst), igst_paise: decimalToPaise(part.igst) };
}

export function buildDocuments(doc: InvoiceDocument, options: PrintOptions): PrintDocument[] {
  const out: PrintDocument[] = [];
  if (options.documents !== 'dc') {
    const labels = doc.invoice.bill_type === 'job_work'
      ? ['Original for Recipient', 'Duplicate for Supplier']
      : ['Original for Recipient', 'Duplicate for Transporter', 'Triplicate for Supplier'];
    const picked = options.copies === 'all' ? labels : [
      options.copies === 'duplicate' ? labels[1]! : options.copies === 'triplicate' ? 'Triplicate for Supplier'
      : options.copies === 'extra' ? 'Extra Copy' : labels[0]!,
    ];
    for (const label of picked) out.push(invoiceDocument(doc, label));
  }
  // Only a job-work bill that gives material back has a challan of its own: how the goods of any
  // other went is on the bill, and no paper (017, as in Durga).
  const { delivery } = doc;
  if (options.documents !== 'invoice' && delivery?.dc_no) {
    const challan = returnChallan(doc, { ...delivery, dc_no: delivery.dc_no });
    for (const label of challanCopies(options.copies)) out.push(challan(label));
  }
  return out;
}

/** A challan made on its own, before its bill (017). */
export function buildChallan(found: ChallanFound, copies: PrintOptions['copies']): PrintDocument[] {
  return challanCopies(copies).map(goodsChallan(found));
}

const challanCopies = (copies: PrintOptions['copies']): string[] => {
  const labels = ['Original for Consignee', 'Duplicate for Transporter', 'Triplicate for Consigner'];
  return copies === 'all' ? labels : [copies === 'extra' ? 'Extra Copy' : labels[copies === 'duplicate' ? 1 : copies === 'triplicate' ? 2 : 0]!];
};

type Delivery = ChallanFound['delivery'];
type Supplier = ChallanFound['supplier_snapshot'];

/** The head of the bill, as the company was when it was issued. */
function issuerOf(supplier: Supplier): PrintDocument['issuer'] {
  const { factory_address, office_phone, phone, email } = supplier;
  return {
    name: supplier.legal_name,
    tagline: supplier.tagline ?? '',
    addresses: factory_address ? [`Office : ${oneLine(supplier.address)}`, `Factory : ${oneLine(factory_address)}`] : [oneLine(supplier.address)],
    contact: [
      ...(office_phone ? [`Office : ${office_phone}`] : []),
      ...(phone ? [`${isMobile(phone) ? 'Mobile' : 'Phone'} : ${formatPhone(phone)}`] : []),
      ...(email ? [`E-mail : ${email}`] : []),
    ],
    gstin: supplier.gstin,
  };
}

/** The party DC of a job-work bill stands with the numbers when it is one, else in a note. */
function partyDcs(doc: InvoiceDocument): { refs: PrintDocument['refs']; notes: PrintDocument['notes'] } {
  const { returns } = doc;
  const [only] = returns;
  if (returns.length === 1 && only) return { refs: [{ label: 'Party DC', value: only.party_dc_no, date: shortDate(only.party_dc_date) }], notes: [] };
  if (returns.length === 0) return { refs: [], notes: [] };
  return { refs: [], notes: [{ label: 'Party DC', value: returns.map((lot) => `${lot.party_dc_no} dt ${shortDate(lot.party_dc_date)}`).join(', ') }] };
}

/** Always there, as in the book; empty when there is none. */
const orderRef = (doc: InvoiceDocument): PrintDocument['refs'][number] =>
  ({ label: 'P. O. No.', value: doc.invoice.po_no ?? '', date: doc.invoice.po_date === null ? '' : shortDate(doc.invoice.po_date) });

/** The challans a bill's goods went out on: its own, or those its lines came from. Several stand in a note, as party DCs do. */
function challansOf({ delivery, items }: InvoiceDocument): { ref: PrintDocument['refs'][number]; notes: PrintDocument['notes'] } {
  const named = delivery?.dc_no ? [delivery] : items;
  const all = [...new Map(named.flatMap(({ dc_no, dc_date }) => (dc_no ? [[dc_no, dc_date ? shortDate(dc_date) : '']] as const : [])))];
  const [first] = all;
  if (all.length < 2) return { ref: { label: 'DC No.', value: first?.[0] ?? '', date: first?.[1] ?? '' }, notes: [] };
  return { ref: { label: 'DC No.', value: 'As below', date: '' }, notes: [{ label: 'DC No.', value: all.map(([no, date]) => `${no} dt ${date}`).join(', ') }] };
}

/** How the goods of a bill go: what Durga's Transport box says, else the way they were sent. */
function dispatchFacts({ invoice, delivery }: InvoiceDocument): LabelValue[] {
  const driver = [delivery?.driver_name, delivery?.driver_phone && formatPhone(delivery.driver_phone)].filter(Boolean).join(' · ');
  const way = invoice.transport ?? (delivery && delivery.transport_mode !== 'own_vehicle' ? TRANSPORT_MODES[delivery.transport_mode] : null);
  const buyerPays = delivery?.freight_paid_by === 'buyer_to_pay' && notZero(delivery.freight_amount) && !delivery.dc_no;
  const said: [string, string | null | undefined][] = [
    ['Transport', way],
    ['Vehicle', delivery?.vehicle_no],
    ['Driver', driver],
    ['LR No', delivery?.lr_number],
    // On the challan, when there is one.
    ['Freight, payable by buyer', buyerPays ? `₹${money(delivery.freight_amount)}` : null],
    ['Prepared', invoice.prepared_time && clockText(invoice.prepared_time)],
    ['Dispatched', invoice.dispatched_time && clockText(invoice.dispatched_time)],
  ];
  return said.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function sumsOf(doc: InvoiceDocument): PrintSum[] {
  const { invoice, items } = doc;
  const interState = decimalToPaise(invoice.igst) > 0 || invoice.place_of_supply !== '33' || invoice.is_sez;
  const taxedDelivery = invoice.delivery_taxable ? decimalToPaise(invoice.delivery_charge) : 0;
  const { rates, taxable_paise } = summarizeRates(
    items.map((item) => ({
      tax_rate_percent: item.tax_rate_percent,
      line_total_paise: decimalToPaise(item.line_total) - decimalToPaise(item.discount_amount),
      ...gst({ cgst: item.cgst_amount, sgst: item.sgst_amount, igst: item.igst_amount }),
    })),
    { taxable_paise: sumPaise([decimalToPaise(invoice.packing_charge), taxedDelivery]), ...gst({ cgst: invoice.charges_cgst, sgst: invoice.charges_sgst, igst: invoice.charges_igst }) },
  );
  const plain = (label: string, amount: string | null): PrintSum => ({ label, rate: '', base: '', amount });

  const sums = [plain('SUB TOTAL', money(invoice.subtotal))];
  if (notZero(invoice.discount_amount)) sums.push({ ...plain('Discount', money(`-${invoice.discount_amount}`)), rate: `${trimZeros(invoice.discount_percent)}%` });
  if (notZero(invoice.packing_charge)) sums.push(plain('Packing', money(invoice.packing_charge)));
  if (taxedDelivery > 0) sums.push(plain('Delivery', formatPaise(taxedDelivery)));
  if (sums.length > 1) sums.push(plain('Taxable value', formatPaise(taxable_paise)));

  // A rate of 0% has no tax to show next to others; its lines say 0% themselves.
  const taxed = rates.length > 1 ? rates.filter((row) => notZero(row.tax_rate_percent)) : rates;
  const head = (label: string, rate: string, base: number, paise: number): PrintSum =>
    ({ label, rate: `${rate}%`, base: rates.length > 1 ? `on ${formatPaise(base)}` : '', amount: formatPaise(paise) });
  if (interState) {
    sums.push(plain('CGST', null), plain('SGST', null));
    for (const row of taxed) sums.push(head('IGST', row.tax_rate_percent, row.taxable_paise, row.igst_paise));
  } else {
    for (const row of taxed) {
      const half = halfRate(row.tax_rate_percent);
      sums.push(head('CGST', half, row.taxable_paise, row.cgst_paise), head('SGST', half, row.taxable_paise, row.sgst_paise));
    }
    sums.push(plain('IGST', null));
  }
  if (notZero(invoice.delivery_charge) && !invoice.delivery_taxable) sums.push(plain('Delivery, not taxed', money(invoice.delivery_charge)));
  sums.push(plain('R. Off', money(invoice.round_off)));
  return sums;
}

function invoiceDocument(doc: InvoiceDocument, copyLabel: string): PrintDocument {
  const { invoice, items, delivery } = doc;
  const { supplier_snapshot: supplier, customer_snapshot: buyer } = invoice;
  const jobWork = invoice.bill_type === 'job_work';
  const party = partyDcs(doc);
  const challans = challansOf(doc);

  const notes: PrintDocument['notes'] = [];
  if (invoice.cancelled_at) notes.push({ label: 'CANCELLED', value: `on ${formatDate(istDate(new Date(invoice.cancelled_at)))} · ${invoice.cancellation_reason ?? ''}`, strong: true });
  if (invoice.is_sez) {
    notes.push({
      label: '', strong: true,
      value: notZero(invoice.igst)
        ? 'Supply to SEZ unit / developer for authorised operations on payment of integrated tax'
        : 'Supply to SEZ unit / developer for authorised operations under Bond or Letter of Undertaking without payment of integrated tax',
    });
  }
  const deliverTo = delivery?.delivery_address ?? null;
  if (deliverTo && oneLine(deliverTo) !== oneLine(buyer.address ?? '')) notes.push({ label: 'Delivery at', value: oneLine(deliverTo) });
  notes.push(...challans.notes, ...party.notes);
  if (invoice.notes) notes.push({ label: 'Note', value: oneLine(invoice.notes) });

  const facts: LabelValue[] = [
    { label: 'Place of supply', value: stateLabel(invoice.place_of_supply) },
    { label: 'Reverse charge', value: 'No' },
    { label: 'Due date', value: formatDate(invoice.due_date) },
    ...dispatchFacts(doc),
  ];

  const services = items.filter((item) => item.hsn_sac.startsWith('99')).length;
  const severalRates = new Set(items.map((item) => Number(item.tax_rate_percent))).size > 1;
  const grandTotal = decimalToPaise(invoice.grand_total);

  return {
    key: `invoice-${copyLabel}`,
    kind: 'invoice',
    title: 'TAX INVOICE',
    subtitle: jobWork ? 'JOB WORK' : '',
    copyLabel,
    stamp: invoice.cancelled_at === null ? '' : 'CANCELLED',
    issuer: issuerOf(supplier),
    number: invoice.invoice_no,
    issueDate: formatDate(invoice.invoice_date),
    refs: [challans.ref, ...party.refs, orderRef(doc)],
    to: {
      role: 'To,', name: buyer.name, address: buyer.address ?? '', phone: buyer.phone ? formatPhone(buyer.phone) : '',
      gstin: buyer.gstin ?? 'Unregistered', state: stateLabel(buyer.state_code),
    },
    notes,
    heads: {
      code: services === 0 ? 'HSN CODE' : services === items.length ? 'SAC CODE' : 'HSN / SAC',
      third: 'RATE', fourth: 'QTY.', amount: 'AMOUNT', split: true,
    },
    items: items.map((item) => ({
      code: item.hsn_sac,
      codeNote: severalRates ? `${trimZeros(item.tax_rate_percent)}%` : '',
      description: item.description,
      detail: '',
      third: formatRate(item.unit_rate),
      thirdNote: item.billing_unit === 'pcs' ? '/pc' : '/kg',
      fourth: item.billing_unit === 'pcs' ? `${groupWhole(item.qty_pieces ?? 0)} PCS` : `${kilograms(item)} KGS`,
      fourthNote: item.billing_unit === 'pcs'
        ? (kilograms(item) && `${kilograms(item)} kg`)
        : item.qty_pieces ? `${groupWhole(item.qty_pieces)} pcs` : '',
      amount: money(item.line_total),
    })),
    sums: sumsOf(doc),
    rows: [],
    facts,
    total: { label: 'TOTAL AMOUNT', amount: formatPaise(grandTotal) },
    words: { label: 'Rupees', value: inWords(grandTotal) },
    bank: supplier.bank_account_no === null ? [] : [
      ...(supplier.bank_name ? [{ label: 'BANK NAME', value: supplier.bank_name }] : []),
      ...(supplier.bank_branch ? [{ label: 'BRANCH', value: supplier.bank_branch }] : []),
      { label: 'ACCOUNT No.', value: supplier.bank_account_no },
      ...(supplier.bank_ifsc ? [{ label: 'IFS CODE', value: supplier.bank_ifsc }] : []),
    ],
    signatures: [{ organisation: supplier.legal_name, role: 'Authorised Signatory', hint: '', own: true }],
  };
}

// ---- Challans ------------------------------------------------------------------
/** What is not the same on a job-work return and on goods that go before their bill. */
interface ChallanSays extends Pick<PrintDocument, 'subtitle' | 'refs' | 'items' | 'rows'> {
  /** Why the word CANCELLED stands across it; null when it does not. */
  cancelled: string | null;
  role: string;
  reason: string;
  placeOfSupply: string;
  /** Null: the goods' value is not known. */
  value: { title: string; inWords: string; paise: number } | null;
}

function challanDocument(delivery: Delivery, supplier: Supplier, buyer: ChallanFound['customer_snapshot'], says: ChallanSays, copyLabel: string): PrintDocument {
  const { value } = says;
  const when = delivery.dispatched_at ? formatDate(istDate(new Date(delivery.dispatched_at))) : null;
  const freight = delivery.freight_paid_by === 'buyer_to_pay' && notZero(delivery.freight_amount)
    ? [{ label: 'Payable directly by buyer · Freight', value: `₹${money(delivery.freight_amount)}` }]
    : [];
  return {
    key: `dc-${copyLabel}`,
    kind: 'challan',
    title: 'DELIVERY CHALLAN',
    subtitle: says.subtitle,
    copyLabel,
    stamp: says.cancelled === null ? '' : 'CANCELLED',
    issuer: issuerOf(supplier),
    number: delivery.dc_no,
    issueDate: formatDate(delivery.dc_date),
    refs: says.refs,
    to: {
      role: says.role, name: buyer.name, address: delivery.delivery_address ?? buyer.address ?? '',
      phone: buyer.phone ? formatPhone(buyer.phone) : '', gstin: buyer.gstin ?? 'Unregistered', state: stateLabel(buyer.state_code),
    },
    notes: says.cancelled === null ? [] : [{ label: 'CANCELLED', value: says.cancelled, strong: true }],
    heads: { code: 'HSN CODE', third: 'PIECES', fourth: 'NET KG', amount: value ? 'VALUE' : 'REMARKS', split: value !== null },
    items: says.items,
    sums: [],
    rows: [...says.rows, ...freight],
    facts: [
      { label: 'Reason', value: says.reason },
      ...(says.placeOfSupply !== '33' ? [{ label: 'Place of supply', value: stateLabel(says.placeOfSupply) }] : []),
      { label: 'Mode', value: TRANSPORT_MODES[delivery.transport_mode] },
      { label: 'Vehicle No', value: delivery.vehicle_no ?? '—' },
      { label: 'Driver', value: delivery.driver_name ?? '—' },
      { label: 'Driver Phone', value: delivery.driver_phone ? formatPhone(delivery.driver_phone) : '—' },
      { label: 'LR No', value: delivery.lr_number ?? (delivery.transport_mode === 'transporter' ? 'Pending' : 'N/A') },
      { label: 'Status', value: when ? `${STATUSES[delivery.status]} · ${when}` : STATUSES[delivery.status] },
    ],
    total: value && { label: value.title, amount: formatPaise(value.paise) },
    words: value && { label: value.inWords, value: inWords(value.paise) },
    bank: [],
    signatures: [
      { organisation: buyer.name, role: 'Received by', hint: 'Name · Signature · Date', own: false },
      { organisation: supplier.legal_name, role: 'Dispatched by', hint: '', own: true },
    ],
  };
}

/** A job-work bill's challan: the customer's own material going back. */
function returnChallan(doc: InvoiceDocument, delivery: Delivery): (copyLabel: string) => PrintDocument {
  const { invoice, returns } = doc;
  const valued = returns.every((lot) => lot.declared_value !== null);
  const [first] = returns;
  const only = returns.length === 1 ? first : undefined;
  const says: ChallanSays = {
    subtitle: 'JOB-WORK RETURN',
    cancelled: invoice.cancelled_at === null ? null : 'with the linked invoice',
    role: 'Principal / deliver to,',
    reason: 'Return after job work',
    placeOfSupply: invoice.place_of_supply,
    refs: [{ label: 'Invoice No.', value: invoice.invoice_no, date: shortDate(invoice.invoice_date) }, ...partyDcs(doc).refs, orderRef(doc)],
    items: returns.map((lot) => ({
      code: lot.goods_hsn, codeNote: '', description: `${lot.goods_description} · ${lot.material_grade}`,
      detail: [
        `Party DC ${lot.party_dc_no} dt ${shortDate(lot.party_dc_date)}`,
        ...(only ? [] : [`Inward ${lot.inward_weight_kg} kg`, `Scrap ${lot.scrap_weight_kg} kg`, `Balance ${lot.balance_after_kg} kg`]),
      ].join(' · '),
      third: lot.pieces ? `${groupWhole(lot.pieces)} PCS` : '', thirdNote: '',
      fourth: lot.returned_weight_kg, fourthNote: '',
      amount: valued ? money(lot.declared_value ?? '0') : null,
    })),
    rows: [
      ...(only ? [{ label: 'Inward kg', value: only.inward_weight_kg }] : []),
      { label: 'Returned kg, this DC', value: sumKg(returns.map((lot) => lot.returned_weight_kg)) },
      { label: 'Scrap / wastage kg', value: sumKg(returns.map((lot) => lot.scrap_weight_kg)) },
      ...(only ? [{ label: 'Balance held kg', value: only.balance_after_kg }] : []),
    ],
    value: valued
      ? { title: 'DECLARED GOODS VALUE', inWords: 'Declared goods value, Rupees', paise: sumPaise(returns.map((lot) => decimalToPaise(lot.declared_value ?? '0'))) }
      : null,
  };
  return (copyLabel) => challanDocument(delivery, invoice.supplier_snapshot, invoice.customer_snapshot, says, copyLabel);
}

/** Goods that go before their bill: what they are worth stands on the challan (GST Rule 55), their tax on the bill. */
function goodsChallan({ delivery, lines, customer_snapshot: buyer, supplier_snapshot: supplier, cancelled_at, cancellation_reason }: ChallanFound): (copyLabel: string) => PrintDocument {
  const pieces = lines.filter((line) => line.billing_unit === 'pcs').map((line) => Number(line.quantity));
  const weights = lines.filter((line) => line.billing_unit === 'kg').map((line) => line.quantity);
  const refs = [...new Map(lines.flatMap(({ ref_no, ref_date }) => (ref_no ? [[ref_no, ref_date ?? '']] as const : [])))];
  const dates = new Set(lines.map((line) => line.ref_date));
  const says: ChallanSays = {
    subtitle: 'SALE DISPATCH',
    cancelled: cancelled_at === null ? null : `on ${formatDate(istDate(new Date(cancelled_at)))} · ${cancellation_reason ?? ''}`,
    role: 'Deliver to,',
    reason: 'Sale',
    placeOfSupply: buyer.state_code,
    refs: [{ label: 'P. O. No.', value: refs.map(([no]) => no).join(', '), date: refs.length === 1 && dates.size === 1 ? shortDate(refs[0]?.[1] ?? '') : '' }],
    items: lines.map((line) => ({
      code: line.hsn_sac, codeNote: '', description: line.description, detail: '',
      third: line.billing_unit === 'pcs' ? `${groupWhole(Number(line.quantity))} PCS` : '', thirdNote: '',
      fourth: line.billing_unit === 'kg' ? line.quantity : '', fourthNote: '',
      amount: money(line.line_total),
    })),
    rows: [
      ...(pieces.length > 0 ? [{ label: 'Total pieces', value: groupWhole(pieces.reduce((all, count) => all + count, 0)) }] : []),
      ...(weights.length > 0 ? [{ label: 'Total kg', value: trimZeros(sumKg(weights)) }] : []),
    ],
    value: { title: 'VALUE OF GOODS', inWords: 'Value of goods, Rupees', paise: sumPaise(lines.map((line) => decimalToPaise(line.line_total))) },
  };
  return (copyLabel) => challanDocument(delivery, supplier, buyer, says, copyLabel);
}
