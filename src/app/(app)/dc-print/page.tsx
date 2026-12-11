import { PrintRangeView } from '@/components/classic/print-range-view';
import { istDate } from '@/lib/india';
import { printChoices, readPrintForm } from '@/lib/print-batch';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'DC Print' };
export default async function DcPrint({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <PrintRangeView kind="challan" initial={readPrintForm(await searchParams)} choices={await printChoices(await createClient(), 'challan', istDate(new Date()))} />;
}
