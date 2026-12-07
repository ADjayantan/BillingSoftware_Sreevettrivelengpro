import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Payment Pending (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function PaymentPendingPage() {
  return (
    <ReportView name="payment-pending">
      <PageHead title="Payment Pending" note="Payment Pending is on the PC, in the Classic look." />
    </ReportView>
  );
}
