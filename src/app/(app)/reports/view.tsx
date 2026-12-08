'use client';

import { lazy } from 'react';
import { LoadScreen } from '@/components/load-screen';
import type { ReportName } from '@/lib/report-words';

const ClassicReport = lazy(() => import('./classic-report'));

/** Durga's report screens (specs/durga-report-plan.md), each its page's only screen, drawn in the browser. */
export function ReportView({ name }: { name: ReportName }) {
  return (
    <LoadScreen>
      <ClassicReport name={name} />
    </LoadScreen>
  );
}
