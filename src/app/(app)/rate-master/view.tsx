'use client';

import { lazy, Suspense, useSyncExternalStore, type ReactNode } from 'react';
import { LoadOrElse } from '@/components/load-or-else';
import { classicNow, onLookChange } from '@/lib/device-look';

const ClassicRate = lazy(() => import('./classic-rate'));

/**
 * Durga's Rate Master where Classic shows, else the note the server drew. On a Classic PC
 * `look-new-only` keeps the note hidden from the first paint; if the Classic screen cannot load, the
 * note shows instead.
 */
export function RateMasterView({ children }: { children: ReactNode }) {
  const classic = useSyncExternalStore(onLookChange, classicNow, () => false);
  if (!classic) return <div className="look-new-only">{children}</div>;
  return (
    <LoadOrElse fallback={children}>
      <Suspense fallback={<p className="text-muted" role="status">Opening…</p>}>
        <ClassicRate />
      </Suspense>
    </LoadOrElse>
  );
}
