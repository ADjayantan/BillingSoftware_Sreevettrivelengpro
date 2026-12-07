import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Sales Report (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function SalesReportPage() {
  return (
    <ReportView name="sales-report">
      <PageHead title="Sales Report" note="The Sales Report is on the PC, in the Classic look." />
    </ReportView>
  );
}
