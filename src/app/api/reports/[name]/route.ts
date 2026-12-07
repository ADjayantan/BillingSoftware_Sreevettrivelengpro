import { ApiError, query, route } from '@/lib/api/http';
import { istDate } from '@/lib/india';
import { durgaDate } from '@/lib/report-doc';
import { reportSheets } from '@/lib/report-sheets';
import { REPORTS } from '@/lib/report-words';
import { buildReport } from '@/lib/reports';
import { reportName, reportQuery } from '@/lib/schemas/reports';
import { sheetsToPdf } from '@/lib/sheet-pdf';

/**
 * One of Durga's reports (specs/durga-report-plan.md): the words and figures of its pages
 * (`{ doc }`, drawn by the screen), or with `as=pdf` the same pages as a file to save.
 */
export const GET = route<{ name: string }>(async ({ request, supabase, params }) => {
  const found = reportName.safeParse(params.name);
  if (!found.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const name = found.data;
  const { form, as } = query(request, reportQuery(name));
  const today = istDate(new Date());
  const doc = await buildReport(supabase, name, form, today);
  if (as !== 'pdf') return { doc };
  const file = `${REPORTS[name].name} ${durgaDate(today).replaceAll('/', '-')}.pdf`;
  return new Response(new Uint8Array(sheetsToPdf(reportSheets(doc), doc.title)), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'no-store' },
  });
});
