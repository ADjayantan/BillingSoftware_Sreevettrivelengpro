'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';

const ClassicItem = lazy(() => import('./classic-item'));

/**
 * Durga's Item Master (specs/durga-item-plan.md), the page's only screen, drawn in the browser. It reads
 * its own list of items (GET /api/stud-items), so its Find and its list search alike.
 */
export function StudMasterView() {
  return (
    <LoadScreen>
      <ClassicItem />
    </LoadScreen>
  );
}
