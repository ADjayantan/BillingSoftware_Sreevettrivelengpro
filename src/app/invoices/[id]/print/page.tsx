import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { Sheets } from '@/components/sheets';
import { billSheets } from '@/lib/bill-sheets';
import { getCompany } from '@/lib/data';
import { istDate } from '@/lib/india';
import { invoiceMessages, loadChallan, loadInvoice } from '@/lib/load-invoice';
import { buildChallan, buildDocuments, type PrintDocument } from '@/lib/print-documents';
import { ApiError } from '@/lib/api/http';
import { batchFormPath, COPY_TYPES } from '@/lib/print-batch-form';
import { printBatch } from '@/lib/print-batch';
import { SAMPLE_INVOICE_ID, sampleBill } from '@/lib/sample-bill';
import { createClient } from '@/lib/supabase/server';
import { PrintButton } from './print-button';
import './print.css';

const printQuery = z.object({
  paper: z.enum(['a4', 'a5']).catch('a4'),
  docs: z.enum(['both', 'invoice', 'dc']).catch('both'),
  copies: z.enum(COPY_TYPES).catch('original'),
  batchTo: z.uuid().optional(),
  auto: z.literal('1').optional().catch(undefined),
  /** The id is a challan's, made before its bill (017): here, because the PC app prints pages of this address only. */
  challan: z.literal('1').optional().catch(undefined),
});

/** Exactly one page rule per print job, matching data-paper. The drawing has its own margins. */
const PAGE_RULE = {
  a4: '@page { size: A4 portrait; margin: 0; }',
  a5: '@page { size: A5 portrait; margin: 0; }',
} as const;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Browsers name the saved PDF after the page title. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const parsed = printQuery.safeParse(await searchParams);
  if (!parsed.success) return { title: 'Print' };
  const { id } = await params;
  if (id === SAMPLE_INVOICE_ID) return { title: 'Sample Tax Invoice' };
  const { challan, batchTo } = parsed.data;
  if (batchTo) return { title: challan ? 'Delivery Challans' : 'Sales Invoices' };
  return { title: challan ? (await loadChallan(params)).delivery.dc_no : (await loadInvoice(params)).invoice.invoice_no };
}

export default async function PrintPage({ params, searchParams }: Props) {
  const parsed = printQuery.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const { id } = await params;
  const asked = parsed.data;
  const { paper, copies } = asked;
  const address = (change: Partial<Record<'paper' | 'docs' | 'copies', string>>): string => {
    const query = new URLSearchParams(Object.entries({ ...asked, ...change }).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    query.delete('auto'); // choosing a paper or copy never starts a second print by itself
    return `?${query}`;
  };
  const pdfHref = `/api/invoices/${encodeURIComponent(id)}/pdf${address({})}`;
  const choice = (change: Parameters<typeof address>[0], label: string, on: boolean) => (
    <Link key={label} prefetch={false} aria-current={on ? 'true' : undefined} className={`btn ${on ? 'btn-primary' : ''}`} href={address(change)}>{label}</Link>
  );
  const page = (back: ReactNode, documents: PrintDocument[], which: ReactNode, send: ReactNode) => (
    <>
      <style>{PAGE_RULE[paper]}</style>
      <nav aria-label="Print options" className="screen-only flex flex-wrap items-center gap-2 p-3">
        {back}
        {choice({ paper: 'a4' }, 'A4', paper === 'a4')}
        {choice({ paper: 'a5' }, 'A5', paper === 'a5')}
        {which}
        {choice({ copies: copies === 'all' ? 'original' : 'all' }, 'All copies', copies === 'all')}
        <PrintButton auto={Boolean((asked.batchTo || id === SAMPLE_INVOICE_ID) && asked.auto)} />
        <a className="btn" href={`${pdfHref}&inline=1`} target="_blank" rel="noopener noreferrer">Open PDF</a>
        <a className="btn" href={pdfHref} download>Save PDF</a>
        {send}
      </nav>
      <main className="preview"><Sheets sheets={billSheets(documents)} paper={paper} /></main>
    </>
  );

  if (id === SAMPLE_INVOICE_ID && !asked.batchTo && !asked.challan) {
    const company = await getCompany(await createClient());
    if (!company) redirect('/company');
    return page(<Link className="btn" href="/company">← Company</Link>, sampleBill(company, istDate(new Date()), copies), null, null);
  }

  if (asked.batchTo) {
    const kind = asked.challan ? 'challan' : 'invoice';
    const back = <Link className="btn" href={kind === 'challan' ? '/dc-print' : '/invoice-print'}>← {kind === 'challan' ? 'DC Print' : 'Invoice Print'}</Link>;
    const batch = await printBatch(await createClient(), kind, (await params).id, asked.batchTo, copies).catch((error: unknown) => {
      if (!(error instanceof ApiError) || error.code !== 'INVALID') throw error;
      return error.message;
    });
    if (typeof batch === 'string') return <main className="p-4">{back}<p role="alert" className="mt-4">{batch}</p></main>;
    const returnTo = batchFormPath(kind, { from: (await params).id, to: asked.batchTo, type: batch.entries[0]?.type ?? 'supply', paper, copies });
    return page(<Link className="btn" href={returnTo}>← {kind === 'challan' ? 'DC Print' : 'Invoice Print'}</Link>, batch.documents, <span>{batch.entries.length} {kind === 'challan' ? 'challans' : 'bills'} · {batch.entries[0]?.number} to {batch.entries.at(-1)?.number}</span>, null);
  }

  if (asked.challan) {
    const found = await loadChallan(params);
    // A job-work bill's own challan is drawn from its bill.
    if (found.bill) redirect(`/invoices/${found.bill.id}/print?${new URLSearchParams({ paper, docs: 'dc', copies }).toString()}`);
    return page(<Link className="btn" href="/dispatch">← Delivery Challan</Link>, buildChallan(found, copies), null, null);
  }
  const doc = await loadInvoice(params);
  // Only a job-work bill that gives material back has a challan to print with it.
  const docs = doc.delivery?.dc_no ? asked.docs : 'invoice';
  return page(
    <Link className="btn" href={`/invoices/${doc.invoice.id}`}>← Bill</Link>,
    buildDocuments(doc, { documents: docs, copies }),
    doc.delivery?.dc_no && [
      choice({ docs: 'both' }, 'Invoice + DC', docs === 'both'),
      choice({ docs: 'invoice' }, 'Invoice', docs === 'invoice'),
      choice({ docs: 'dc' }, 'DC', docs === 'dc'),
    ],
    invoiceMessages(doc).map((draft) => <a key={draft.label} className="btn" href={draft.href} target="_blank" rel="noopener noreferrer">{draft.label}</a>),
  );
}
