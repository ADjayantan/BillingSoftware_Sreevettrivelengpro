'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicChallan = lazy(() => import('./classic-challan'));

/** Durga's Delivery Challan (specs/durga-dc-plan.md), the page's only screen, drawn in the browser. */
export function DispatchView() {
  return (
    <LoadScreen>
      <ClassicChallan />
    </LoadScreen>
  );
}
