'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicPayment = lazy(() => import('./classic-payment'));

/**
 * Durga's Payment Entry (specs/durga-payment-plan.md), the page's only screen, drawn in the browser. It
 * reads its own list of payments (GET /api/receipts), so its Find and its list search alike.
 */
export function MoneyView() {
  return (
    <LoadScreen>
      <ClassicPayment />
    </LoadScreen>
  );
}
