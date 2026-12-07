'use client';

import { lazy, Suspense, useSyncExternalStore, type ReactNode } from 'react';
import { LoadOrElse } from '@/components/load-or-else';
import { classicNow, onLookChange } from '@/lib/device-look';
import type { ReportName } from '@/lib/report-words';

const ClassicReport = lazy(() => import('./classic-report'));

/**
 * Durga's reports (specs/durga-report-plan.md) are screens of the Classic look on a PC: there her report
 * screen opens, loaded only where it shows; in the new look and on a phone the page's note stays.
 */
export function ReportView({ name, children }: { name: ReportName; children: ReactNode }) {
  const classic = useSyncExternalStore(onLookChange, classicNow, () => false);
  if (!classic) return <div className="look-new-only">{children}</div>;
  return (
    <LoadOrElse fallback={children}>
      <Suspense fallback={<p className="text-muted" role="status">Opening…</p>}>
        <ClassicReport name={name} />
      </Suspense>
    </LoadOrElse>
  );
}
