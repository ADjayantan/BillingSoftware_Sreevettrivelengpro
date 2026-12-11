import { PrintRangeView } from '@/components/classic/print-range-view';
import { istDate } from '@/lib/india';
import { printChoices, readPrintForm } from '@/lib/print-batch';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Invoice Print' };
export default async function InvoicePrint({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <PrintRangeView kind="invoice" initial={readPrintForm(await searchParams)} choices={await printChoices(await createClient(), 'invoice', istDate(new Date()))} />;
}
