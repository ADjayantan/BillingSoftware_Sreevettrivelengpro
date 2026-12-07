import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Sales Register (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function SalesRegisterPage() {
  return (
    <ReportView name="sales-register">
      <PageHead title="Sales Register" note="The Sales Register is on the PC, in the Classic look." />
    </ReportView>
  );
}
