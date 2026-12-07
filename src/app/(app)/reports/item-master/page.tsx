import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Item Master Report (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function ItemMasterReportPage() {
  return (
    <ReportView name="item-master">
      <PageHead title="Item Master Report" note="The Item Master report is on the PC, in the Classic look." />
    </ReportView>
  );
}
