'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicOrder = lazy(() => import('./classic-order'));

/** Durga's Customer Order, the page's only screen, drawn in the browser. */
export function OrdersView() {
  return (
    <LoadScreen>
      <ClassicOrder />
    </LoadScreen>
  );
}
