import { PageHead } from '@/components/page-head';
import { ReportView } from '../view';

/** Durga's Payment Register, Invoice Wise (specs/durga-report-plan.md): a screen of the Classic look on a PC; anywhere else this note. */
export default function PaymentInvoicePage() {
  return (
    <ReportView name="payment-invoice">
      <PageHead title="Payment Register, Invoice Wise" note="The Payment Register, Invoice Wise, is on the PC, in the Classic look." />
    </ReportView>
  );
}
