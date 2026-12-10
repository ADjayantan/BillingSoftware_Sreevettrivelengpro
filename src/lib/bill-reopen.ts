/**
 * A bill already issued, opened again in the boxes of the billing screen. Pure. Apart from bill-form.ts
 * because the build brings a module whole into a page, with every export used anywhere on it: on
 * /billing this file is reached only through found-bill-work.ts, loaded when Find or Edit is first used,
 * so the first load stays within 170 KB (specs/durga-everywhere-plan.md, Task 5).
 */
import { CHARGE_LINE } from './bill-draft';
import { blankLine, isBlank, newBill, withTrailingBlank, type BillForm, type FormLine, type LineSource } from './bill-form';
import { trimZeros } from './money';
import { NO_PARTY_DETAILS } from './party-details';
import type { FoundBill, InvoiceDocument } from './schemas/invoices';
import type { Customer } from './schemas/masters';

/** The pending line of a challan or an order that a line of the bill came from. */
function sourceOf(item: InvoiceDocument['items'][number], party: string): LineSource | null {
  const order = { orderNo: item.order_no, orderDate: item.order_date };
  const quantity = trimZeros(item.source_qty ?? '');
  if (item.delivery_item_id) return { id: item.delivery_item_id, party, no: item.dc_no ?? '', date: item.dc_date ?? '', quantity, ...order };
  if (item.order_item_id) return { id: item.order_item_id, party, no: item.order_no ?? '', date: item.order_date ?? '', quantity, ...order };
  return null;
}

/** '2026-12-10T10:30:00' as the books give it -> '2026-12-10T10:30', as a box has it. */
const clockOf = (time: string | null): string => (time ?? '').slice(0, 16);

/** Reconstructs an editable BillForm from an issued bill without duplicating charge lines. */
export function formFromInvoice(doc: InvoiceDocument & Partial<Pick<FoundBill, 'party_code' | 'item_codes'>>, today = doc.invoice.invoice_date): BillForm {
  const { invoice, items, delivery, item_codes = {} } = doc;
  const snap = invoice.customer_snapshot;
  const customer: Customer = {
    id: invoice.customer_id,
    name: snap.name,
    gstin: snap.gstin,
    phone: snap.phone,
    state_code: snap.state_code,
    is_sez: snap.is_sez,
    credit_days: 0,
    address: snap.address,
    opening_balance: '0.00',
    is_active: true,
    ...NO_PARTY_DETAILS,
    party_code: doc.party_code ?? null,
  };

  let packingAmt = Number(invoice.packing_charge) > 0 ? trimZeros(invoice.packing_charge) : '';
  let freightAmt = delivery && Number(delivery.freight_amount) > 0 ? trimZeros(delivery.freight_amount) : Number(invoice.delivery_charge) > 0 ? trimZeros(invoice.delivery_charge) : '';
  let deliveryTaxable = invoice.delivery_taxable;
  let chargesGstRate = '';

  const goodsItems = items.filter((item) => {
    if (item.description === CHARGE_LINE.packing) {
      if (!packingAmt && Number(item.unit_rate) > 0) packingAmt = trimZeros(item.unit_rate);
      chargesGstRate = trimZeros(item.tax_rate_percent);
      return false;
    }
    if (item.description === CHARGE_LINE.delivery) {
      if (!freightAmt && Number(item.unit_rate) > 0) freightAmt = trimZeros(item.unit_rate);
      chargesGstRate = chargesGstRate || trimZeros(item.tax_rate_percent);
      return false;
    }
    if (item.description === CHARGE_LINE.recovered) {
      if (!freightAmt && Number(item.unit_rate) > 0) freightAmt = trimZeros(item.unit_rate);
      deliveryTaxable = false;
      return false;
    }
    return true;
  });

  const lines: FormLine[] = goodsItems.map((item, idx) => ({
    key: idx + 1,
    stud: null,
    code: (item.stud_item_id && item_codes[item.stud_item_id]) || '',
    text: item.description,
    hsn: item.hsn_sac,
    gst: trimZeros(item.tax_rate_percent),
    gstFrom: 'hand',
    unit: item.billing_unit,
    quantity: item.billing_unit === 'pcs' ? String(item.qty_pieces ?? 1) : trimZeros(item.total_weight_kg ?? '1'),
    rate: trimZeros(item.unit_rate),
    mode: item.order_mode,
    source: sourceOf(item, invoice.customer_id),
    refNo: item.ref_no ?? '',
    refDate: item.ref_date ?? '',
    refFrom: item.ref_no ? 'hand' : '',
    savedStudId: item.stud_item_id ?? null,
    savedPieces: item.qty_pieces,
    savedWeightKg: item.total_weight_kg,
  }));

  // The bill's P.O. number is its lines' Ref Nos, joined; one from before 017 has it only for the whole.
  const ownPo = lines.every((line) => line.refNo === '');
  return {
    ...newBill(invoice.client_temp_id, today, invoice.bill_type),
    customer,
    customerText: customer.name,
    invoiceDate: invoice.invoice_date,
    dueDate: invoice.due_date,
    poNo: (ownPo && invoice.po_no) || '',
    poDate: (ownPo && invoice.po_date) || '',
    notes: invoice.notes ?? '',
    lines: withTrailingBlank(lines.length > 0 ? lines : [blankLine(1, invoice.bill_type)], invoice.bill_type),
    packing: packingAmt,
    freight: freightAmt,
    freightPaidBy: delivery?.freight_paid_by ?? 'seller',
    deliveryTaxable,
    chargesRate: chargesGstRate,
    discount: Number(invoice.discount_percent) > 0 ? trimZeros(invoice.discount_percent) : '',
    carrier: invoice.transport ?? '',
    preparedAt: clockOf(invoice.prepared_time),
    dispatchedAt: clockOf(invoice.dispatched_time),
  };
}

/** On Durga's Sales Invoice the one P.O. number of a bill from before 017 is the Ref No of its lines. */
export function refsOnLines(form: BillForm): BillForm {
  if (form.poNo === '') return form;
  const lines = form.lines.map((line): FormLine => (isBlank(line) ? line : { ...line, refNo: form.poNo, refDate: form.poDate || form.invoiceDate, refFrom: 'hand' }));
  return { ...form, poNo: '', poDate: '', lines: withTrailingBlank(lines, form.type) };
}

/** The bill's own page has no Order Mode: a line there that is not of a challan or an order is sold as it stands. */
export const direct = (form: BillForm): BillForm =>
  ({ ...form, lines: form.lines.map((line) => (line.source || line.mode === 'DIRECT' ? line : { ...line, mode: 'DIRECT' })) });
