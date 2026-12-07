import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's DC Register (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function DcRegisterPage() {
  return (
    <ReportView name="dc-register">
      <PageHead title="DC Register" note="The DC Register is on the PC, in the Classic look." />
    </ReportView>
  );
}
