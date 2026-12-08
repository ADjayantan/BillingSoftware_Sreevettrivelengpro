'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicParty = lazy(() => import('./classic-party'));

/** Durga's Party Master (specs/durga-party-plan.md), the page's only screen, drawn in the browser. */
export function CustomersView() {
  return (
    <LoadScreen>
      <ClassicParty />
    </LoadScreen>
  );
}
