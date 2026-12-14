import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ApiError, must, parse, parseRow, route } from '@/lib/api/http';
import { buildSyncPayload, composeBill, type SendableDraft } from '@/lib/bill-draft';
import { CUSTOMER_COLUMNS, getQuote } from '@/lib/data';
import { triggerInvoiceArchiveAsync } from '@/lib/drive-backup';
import { SAY } from '@/lib/entry-mode';
import { addDays, financialYear, istDate } from '@/lib/india';
import { decimalToPaise } from '@/lib/money';
import { booksLater } from '@/lib/month-books';
import { id, isoDate } from '@/lib/schemas/common';
import { syncResult } from '@/lib/schemas/invoices';
import { customerRow } from '@/lib/schemas/masters';
import { quoteCode } from '@/lib/quote-code';

const ARCHIVE_MS = 30_000;

function filesLater(supabase: SupabaseClient, invoiceId: string): void {
  booksLater({
    first: () =>
      Promise.race([
        triggerInvoiceArchiveAsync(supabase, invoiceId),
        new Promise((resolve) => setTimeout(resolve, ARCHIVE_MS).unref()),
      ]),
  });
}

const convertAsk = z.object({ invoice_date: isoDate.optional() });

/**
 * 1-Click Quotation -> Tax Invoice & Delivery Challan conversion.
 * Idempotent on `client_temp_id = 'OFFLINE-' + quote.id`: clicking twice never issues a duplicate bill.
 */
export const POST = route<{ id: string }>(async ({ request, supabase, params }) => {
  const quoteId = parse(id, params.id);
  const rawAsk: unknown = await request.json().catch(() => ({}));
  const ask = parse(convertAsk, rawAsk && typeof rawAsk === 'object' ? rawAsk : {});
  const quote = await getQuote(supabase, quoteId);

  if (quote.status === 'cancelled') {
    throw new ApiError(422, 'INVALID', `Quotation ${quoteCode(quote.quote_no)} is cancelled and cannot be converted`);
  }
  if (quote.status === 'converted' && quote.converted_invoice_id && quote.converted_invoice_no) {
    return {
      invoice_id: quote.converted_invoice_id,
      invoice_no: quote.converted_invoice_no,
      dc_no: null,
      replayed: true,
    };
  }

  const custRows = must(await supabase.from('customers').select(CUSTOMER_COLUMNS).eq('id', quote.customer_id).limit(1));
  const [customer] = parseRow(z.array(customerRow), custRows);
  if (!customer) throw new ApiError(404, 'NOT_FOUND', 'Customer not found');
  if (!customer.is_active) throw new ApiError(422, 'INVALID', `${customer.name} is marked DE-ACTIVE in Party Master`);

  const invoiceDate = ask.invoice_date ?? istDate(new Date());
  const latestRows = must(
    await supabase
      .from('invoices')
      .select('invoice_date')
      .eq('fiscal_year', financialYear(invoiceDate).slice(2))
      .order('invoice_seq', { ascending: false })
      .limit(1),
  );
  const lastIssued = (latestRows[0] as { invoice_date?: string } | undefined)?.invoice_date ?? null;
  if (lastIssued && invoiceDate < lastIssued) {
    throw new ApiError(422, 'BILL_INVALID', SAY.lastDate);
  }
  const dueDate = addDays(invoiceDate, customer.credit_days);
  const code = quoteCode(quote.quote_no);
  const withSource = quote.notes ? `${quote.notes} (From ${code})` : `From quotation ${code}`;

  const draft: SendableDraft = {
    client_temp_id: `OFFLINE-${quote.id}`,
    bill_type: quote.bill_type,
    customer_id: quote.customer_id,
    invoice_date: invoiceDate,
    due_date: dueDate,
    po_no: null,
    po_date: null,
    notes: withSource.length <= 1000 ? withSource : quote.notes,
    lines: quote.lines,
    packing: quote.packing_charge,
    freight: quote.delivery_charge,
    freight_paid_by: quote.freight_paid_by,
    delivery_taxable: quote.delivery_taxable,
    charges_gst_rate: quote.charges_gst_rate,
    delivery: {
      transport_mode: quote.freight_paid_by === 'buyer_to_pay' ? 'transporter' : 'own_vehicle',
      vehicle_no: null,
      driver_name: null,
      driver_phone: null,
      lr_number: null,
      delivery_address: customer.address,
      status: 'pending',
    },
    returns: [],
    paid_now: null,
    expected_total_paise: decimalToPaise(quote.grand_total),
  };

  const bill = composeBill(draft, { state_code: customer.state_code, is_sez: customer.is_sez });
  // Older quotes may have lost a separately listed charge. Check even a change
  // hidden by whole-rupee rounding before sync_invoice can issue a number.
  const amounts = bill.detail.amounts;
  if (amounts.grand_total_paise !== draft.expected_total_paise ||
      amounts.round_off_paise !== decimalToPaise(quote.round_off) ||
      amounts.cgst_paise !== decimalToPaise(quote.cgst) ||
      amounts.sgst_paise !== decimalToPaise(quote.sgst) ||
      amounts.igst_paise !== decimalToPaise(quote.igst)) {
    throw new ApiError(409, 'TOTAL_CHANGED', `The charges or tax on ${code} have changed. Check the quote and make a new one.`);
  }
  const payload = buildSyncPayload(draft, bill);
  const rows = must(await supabase.rpc('sync_invoice', { p_payload: payload }));
  const issued = parseRow(z.array(syncResult).length(1), rows)[0]!;

  must(
    await supabase
      .from('quotes')
      .update({
        status: 'converted',
        converted_invoice_id: issued.invoice_id,
        converted_invoice_no: issued.invoice_no,
      })
      .eq('id', quoteId),
  );

  filesLater(supabase, issued.invoice_id);
  return issued;
});
