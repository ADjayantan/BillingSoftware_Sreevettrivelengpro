import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Payment Register (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function PaymentRegisterPage() {
  return (
    <ReportView name="payment-register">
      <PageHead title="Payment Register" note="The Payment Register is on the PC, in the Classic look." />
    </ReportView>
  );
}
