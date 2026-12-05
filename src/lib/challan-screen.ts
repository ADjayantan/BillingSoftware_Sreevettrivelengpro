/**
 * Durga's Delivery Challan on the Classic look (specs/durga-dc-plan.md): what the screen finds, shows
 * and sends. A challan comes with its bill, so its goods are the bill's, as the paper challan lists
 * them (print-documents.ts); only how they go and where they are change here. Pure.
 */
import { sumKg, sumPaise } from './billing-math';
import { foundWords } from './entry-mode';
import { financialYear, formatPhone } from './india';
import { decimalToPaise, formatPaise, rateText, trimZeros } from './money';
import { CHARGE_LINES, groupWhole, kilograms, oneLine } from './print-documents';
import { productCode } from './products';
import type { ChallanDocument, ChallanRow } from './schemas/invoices';

type Delivery = ChallanDocument['delivery'];

export const DC_SAY = {
  enterNumber: 'Enter DC No',
  // Durga says "& Stock": StudFlow keeps no stock on a challan.
  modified: 'Delivery Challan Modified successfully',
  notModified: 'Delivery Challan Not Modified',
  notDeleted: 'Delivery Challan Not Deleted',
  // StudFlow's own: challans are kept in the cloud, not on this PC.
  notFound: 'No challan has this number',
  noChallans: 'No challan found',
  needsInternet: 'The Delivery Challan needs the internet',
  nothingChanged: 'Nothing was changed',
  // The server's own rules (schemas/invoices.ts, schemas/common.ts), said before it is asked.
  badVehicle: 'Vehicle number looks like TN38AB1234',
  badPhone: 'Driver phone: use 10 to 15 digits',
} as const;

export const challanFound = (doc: ChallanDocument): string =>
  doc.invoice.cancelled_at === null
    ? foundWords(doc.delivery.dc_no)
    : `Found ${doc.delivery.dc_no}. Its bill ${doc.invoice.invoice_no} is cancelled, so the challan stays as it is`;
export const challanEditing = (dcNo: string): string => `Editing ${dcNo}: change the Dispatch Details or Where it is, then Update`;
export const deleteWithBill = (invoiceNo: string): string => `A challan is cancelled with its bill. Open bill ${invoiceNo} to cancel it?`;

/**
 * A DC number as the database writes it: 'DC/', the year, the count in at least 4 digits, 16 letters
 * in all. A bare number is in this financial year's series. Null for anything else.
 */
export function dcNumberOf(text: string, today: string): string | null {
  const typed = text.trim();
  const full = /^DC\/(\d{2}-\d{2})\/(\d{1,9})$/i.exec(typed);
  if (!full && !/^\d{1,9}$/.test(typed)) return null;
  const count = Number(full?.[2] ?? typed);
  if (count < 1) return null;
  const number = `DC/${full?.[1] ?? financialYear(today).slice(2)}/${String(count).padStart(4, '0')}`;
  return number.length <= 16 ? number : null;
}

/** Find: a number opens exactly that challan (the search matches part of one); else the only one found; else the list. */
export function challanLookup(typed: string, rows: readonly ChallanRow[], today: string): { open: ChallanRow } | { list: string; say: string | null } {
  const text = typed.trim();
  const number = dcNumberOf(text, today);
  if (number !== null) {
    const exact = rows.find((row) => row.dc_no === number);
    return exact ? { open: exact } : { list: text, say: DC_SAY.notFound };
  }
  const [only] = rows;
  if (only && rows.length === 1) return { open: only };
  return { list: text, say: rows.length === 0 ? DC_SAY.noChallans : null };
}

export interface ChallanLine {
  /** The product ID (P0012); empty for a line typed by hand. */
  code: string;
  description: string;
  qty: string;
  unit: 'PCS' | 'KG';
  kg: string;
  rate: string;
  value: string;
  hsn: string;
}

const money = (decimal: string): string => formatPaise(decimalToPaise(decimal));
const notZero = (decimal: string): boolean => /[1-9]/.test(decimal);
/** At least to the gram, so the column lines up; never fewer digits than were billed. */
function kgText(kg: string): string {
  if (kg === '') return '';
  const [whole = '0', part = ''] = kg.split('.');
  return `${whole}.${part.padEnd(3, '0')}`;
}

/** A job-work bill's challan carries the material going back; any other, the bill's goods. As on paper. */
const carriesLots = (doc: ChallanDocument): boolean => doc.invoice.bill_type === 'job_work' && doc.returns.length > 0;
const goodsOf = (doc: ChallanDocument): ChallanDocument['items'] => doc.items.filter((item) => !CHARGE_LINES.has(item.description));

export function challanLines(doc: ChallanDocument): ChallanLine[] {
  if (carriesLots(doc)) {
    return doc.returns.map((lot) => ({
      code: '',
      description: `${lot.goods_description} · ${lot.material_grade}`,
      qty: lot.pieces ? groupWhole(lot.pieces) : lot.returned_weight_kg,
      unit: lot.pieces ? 'PCS' : 'KG',
      kg: kgText(lot.returned_weight_kg),
      rate: '',
      value: lot.declared_value === null ? '' : money(lot.declared_value),
      hsn: lot.goods_hsn,
    }));
  }
  return goodsOf(doc).map((item) => {
    const no = item.stud_item_id ? doc.product_nos[item.stud_item_id] : undefined;
    const byWeight = item.billing_unit === 'kg';
    return {
      code: no ? productCode(no) : '',
      description: item.description,
      qty: byWeight ? trimZeros(item.total_weight_kg ?? '') : item.qty_pieces === null ? '' : groupWhole(item.qty_pieces),
      unit: byWeight ? 'KG' : 'PCS',
      kg: kgText(kilograms(item)),
      rate: rateText(item.unit_rate),
      value: money(item.line_total),
      hsn: item.hsn_sac,
    };
  });
}

/**
 * "2 items · 91.738 kg · Value 17,650.00 · From bill INV/26-27/0014". Lots are valued only when every
 * one is. A line with no weight (a bush has no size) is said, so the kilograms are not taken for the whole.
 */
export function challanFoot(doc: ChallanDocument): string {
  const count = challanLines(doc).length;
  let weights: string[];
  let value: number | null;
  if (carriesLots(doc)) {
    weights = doc.returns.map((lot) => lot.returned_weight_kg);
    const declared = doc.returns.flatMap((lot) => (lot.declared_value === null ? [] : [decimalToPaise(lot.declared_value)]));
    value = declared.length === doc.returns.length ? sumPaise(declared) : null;
  } else {
    const goods = goodsOf(doc);
    // As kilograms() on paper: none, or nought, is no weight.
    weights = goods.flatMap((item) => (item.total_weight_kg !== null && notZero(item.total_weight_kg) ? [item.total_weight_kg] : []));
    value = sumPaise(goods.map((item) => decimalToPaise(item.line_total)));
  }
  const kg = weights.length > 0 ? sumKg(weights) : '0';
  const unweighed = count - weights.length;
  return [
    `${count} item${count === 1 ? '' : 's'}`,
    notZero(kg) ? `${kg} kg${unweighed > 0 ? ` (${unweighed} ${unweighed === 1 ? 'has' : 'have'} no weight)` : ''}` : null,
    value === null ? null : `Value ${formatPaise(value)}`,
    `From bill ${doc.invoice.invoice_no}`,
  ].filter(Boolean).join(' · ');
}

/** The challan's own place, else the party's address, on one line with the party's phone. */
export function deliverTo(doc: ChallanDocument): string {
  const buyer = doc.invoice.customer_snapshot;
  const place = oneLine(doc.delivery.delivery_address ?? buyer.address ?? '');
  return [place, buyer.phone ? `Phone ${formatPhone(buyer.phone)}` : ''].filter(Boolean).join(' · ');
}

/** Freight as the bill has it (the Classic bill's words): it changes only with the bill. */
export const freightWords = (delivery: Delivery): string =>
  delivery.freight_paid_by === 'seller' ? 'We pay, on bill'
  : notZero(delivery.freight_amount) ? `Customer pays ₹${money(delivery.freight_amount)}`
  : 'Customer pays';

/** The Dispatch Details and Where it is, as typed: all Edit may change. */
export interface DispatchForm {
  mode: Delivery['transport_mode'];
  vehicle: string;
  driver: string;
  phone: string;
  lr: string;
  status: Delivery['status'];
}
export type DispatchBox = keyof DispatchForm;
export type DispatchPatch = Partial<Pick<Delivery, 'transport_mode' | 'vehicle_no' | 'driver_name' | 'driver_phone' | 'lr_number' | 'status'>>;

export const dispatchFromDelivery = (delivery: Delivery): DispatchForm => ({
  mode: delivery.transport_mode,
  vehicle: delivery.vehicle_no ?? '',
  driver: delivery.driver_name ?? '',
  phone: delivery.driver_phone ?? '',
  lr: delivery.lr_number ?? '',
  status: delivery.status,
});

/** As the server keeps them (schemas/invoices.ts): a vehicle in capitals without spaces or dashes, a phone in digits; empty is none. */
const vehicleOf = (typed: string): string | null => typed.trim().toUpperCase().replace(/[\s-]/g, '') || null;
const phoneOf = (typed: string): string | null => typed.trim().replace(/[\s-]/g, '') || null;
const textOf = (typed: string): string | null => typed.trim() || null;

/**
 * Only what this screen changed: another PC may have changed the rest since it was opened, and
 * PATCH /api/deliveries writes only the keys it is sent.
 */
export function dispatchChanges(delivery: Delivery, form: DispatchForm): DispatchPatch {
  const typed: Required<DispatchPatch> = {
    transport_mode: form.mode,
    vehicle_no: vehicleOf(form.vehicle),
    driver_name: textOf(form.driver),
    driver_phone: phoneOf(form.phone),
    lr_number: textOf(form.lr),
    status: form.status,
  };
  return Object.fromEntries(Object.entries(typed).filter(([key, value]) => delivery[key as keyof DispatchPatch] !== value)) as DispatchPatch;
}

/** What the server would refuse, in its words, and the box to fix; null when Update may go. */
export function dispatchProblem(form: DispatchForm): { box: DispatchBox; say: string } | null {
  const vehicle = vehicleOf(form.vehicle);
  if (vehicle !== null && !/^[A-Z0-9]{4,15}$/.test(vehicle)) return { box: 'vehicle', say: DC_SAY.badVehicle };
  const phone = phoneOf(form.phone);
  if (phone !== null && !/^\+?\d{10,15}$/.test(phone)) return { box: 'phone', say: DC_SAY.badPhone };
  return null;
}
