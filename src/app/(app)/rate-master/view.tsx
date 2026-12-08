'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicRate = lazy(() => import('./classic-rate'));

/**
 * Durga's Rate Master (specs/durga-rate-plan.md), the page's only screen, drawn in the browser. It reads
 * an item's rates itself (GET /api/party-rates).
 */
export function RateMasterView() {
  return (
    <LoadScreen>
      <ClassicRate />
    </LoadScreen>
  );
}
