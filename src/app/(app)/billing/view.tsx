'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';
import { loadInvoice } from '@/lib/invoice-door';

const Billing = lazy(() => loadInvoice().then(({ BillingScreen }) => ({ default: BillingScreen })));

/** Durga's Sales Invoice, the page's only screen, drawn in the browser. */
export function BillingView() {
  return (
    <LoadScreen>
      <Billing />
    </LoadScreen>
  );
}
