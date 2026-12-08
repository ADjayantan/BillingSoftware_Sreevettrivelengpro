/**
 * A bill already issued, opened again in the boxes of the billing screen. Pure. Apart from bill-form.ts
 * because the build brings a module whole into a page, with every export used anywhere on it: on
 * /billing this file is reached only through found-bill-work.ts, loaded when Find or Edit is first used,
 * so the first load stays within 170 KB (specs/durga-everywhere-plan.md, Task 5).
 */
import { CHARGE_LINE } from './bill-draft';
import { blankLine, newBill, withTrailingBlank, type BillForm, type FormLine } from './bill-form';
import { trimZeros } from './money';
import { NO_PARTY_DETAILS } from './party-details';
import type { InvoiceDocument } from './schemas/invoices';
import type { Customer } from './schemas/masters';

/** Reconstructs an editable BillForm from an issued InvoiceDocument without duplicating charge lines. */
export function formFromInvoice(doc: InvoiceDocument, today = doc.invoice.invoice_date): BillForm {
  const { invoice, items, delivery } = doc;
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
    text: item.description,
    hsn: item.hsn_sac,
    gst: trimZeros(item.tax_rate_percent),
    gstFrom: 'hand',
    unit: item.billing_unit,
    quantity: item.billing_unit === 'pcs' ? String(item.qty_pieces ?? 1) : trimZeros(item.total_weight_kg ?? '1'),
    rate: trimZeros(item.unit_rate),
    savedStudId: item.stud_item_id ?? null,
    savedPieces: item.qty_pieces,
    savedWeightKg: item.total_weight_kg,
  }));

  return {
    ...newBill(invoice.client_temp_id, today, invoice.bill_type),
    customer,
    customerText: customer.name,
    invoiceDate: invoice.invoice_date,
    dueDate: invoice.due_date,
    poNo: invoice.po_no ?? '',
    poDate: invoice.po_date ?? '',
    notes: invoice.notes ?? '',
    lines: withTrailingBlank(lines.length > 0 ? lines : [blankLine(1, invoice.bill_type)], invoice.bill_type),
    packing: packingAmt,
    freight: freightAmt,
    freightPaidBy: delivery?.freight_paid_by ?? 'seller',
    deliveryTaxable,
    chargesRate: chargesGstRate,
  };
}
