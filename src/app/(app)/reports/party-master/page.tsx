import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Party Master Report (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function PartyMasterReportPage() {
  return (
    <ReportView name="party-master">
      <PageHead title="Party Master Report" note="The Party Master report is on the PC, in the Classic look." />
    </ReportView>
  );
}
