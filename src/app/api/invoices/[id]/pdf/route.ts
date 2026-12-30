import { z } from 'zod';
import { ApiError, query, route } from '@/lib/api/http';
import { billSheets } from '@/lib/bill-sheets';
import { getChallan, getCompany, getInvoice } from '@/lib/data';
import { istDate } from '@/lib/india';
import { COPY_TYPES } from '@/lib/print-batch-form';
import { printBatch } from '@/lib/print-batch';
import { buildChallan, buildDocuments, type PrintDocument } from '@/lib/print-documents';
import { SAMPLE_INVOICE_ID, sampleBill } from '@/lib/sample-bill';
import { id as idSchema } from '@/lib/schemas/common';
import { sheetsToPdf } from '@/lib/sheet-pdf';

const pdfQuery = z.object({
  paper: z.enum(['a4', 'a5']).catch('a4'),
  docs: z.enum(['both', 'invoice', 'dc']).catch('both'),
  copies: z.enum(COPY_TYPES).catch('original'),
  batchTo: z.uuid().optional(),
  challan: z.literal('1').optional().catch(undefined),
  inline: z.literal('1').optional().catch(undefined),
});

const safeFile = (title: string): string => `${title.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'Invoice'}.pdf`;

/**
 * Pure vector PostScript Type-1 PDF (A4 or A5) of any bill, challan, batch range, or the Company
 * page's sample bill — prints razor-sharp at native 600/1200 DPI on every laser and inkjet printer.
 */
export const GET = route<{ id: string }>(async ({ request, supabase, params }) => {
  const parsedId = idSchema.safeParse(params.id);
  if (!parsedId.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const id = parsedId.data;
  const asked = query(request, pdfQuery);
  const { paper, copies } = asked;

  let title = 'Invoice';
  let documents: PrintDocument[];

  if (id === SAMPLE_INVOICE_ID && !asked.batchTo && !asked.challan) {
    const company = await getCompany(supabase);
    if (!company) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    title = `Sample_${paper.toUpperCase()}`;
    documents = sampleBill(company, istDate(new Date()), copies);
  } else if (asked.batchTo) {
    const kind = asked.challan ? 'challan' : 'invoice';
    const batch = await printBatch(supabase, kind, id, asked.batchTo, copies);
    title = `${kind === 'challan' ? 'Challans' : 'Invoices'}_${batch.entries[0]?.number ?? ''}_to_${batch.entries.at(-1)?.number ?? ''}`;
    documents = batch.documents;
  } else if (asked.challan) {
    const found = await getChallan(supabase, id);
    if (found.bill) {
      const doc = await getInvoice(supabase, found.bill.id);
      title = found.delivery.dc_no;
      documents = buildDocuments(doc, { documents: 'dc', copies });
    } else {
      title = found.delivery.dc_no;
      documents = buildChallan(found, copies);
    }
  } else {
    const doc = await getInvoice(supabase, id);
    const docs = doc.delivery?.dc_no ? asked.docs : 'invoice';
    title = `${doc.invoice.invoice_no}_${paper.toUpperCase()}`;
    documents = buildDocuments(doc, { documents: docs, copies });
  }

  const pdfBytes = sheetsToPdf(billSheets(documents), title, paper);
  const disposition = asked.inline ? 'inline' : 'attachment';
  return new Response(new Uint8Array(pdfBytes), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `${disposition}; filename="${safeFile(title)}"`,
      'cache-control': 'no-store',
    },
  });
});
