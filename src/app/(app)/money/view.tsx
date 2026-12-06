'use client';

import { lazy, Suspense, useSyncExternalStore, type ReactNode } from 'react';
import { LoadOrElse } from '@/components/load-or-else';
import { classicNow, onLookChange } from '@/lib/device-look';

const ClassicPayment = lazy(() => import('./classic-payment'));

/**
 * Durga's Payment Entry where Classic shows (specs/durga-payment-plan.md), else "Money received". The
 * server draws "Money received"; on a Classic PC `look-new-only` keeps it hidden from the first paint.
 * If the Classic screen cannot load, "Money received" opens. The Classic screen reads its own list of
 * payments (GET /api/receipts), as the challan screen does, so its Find and its list search alike.
 */
export function MoneyView({ children }: { children: ReactNode }) {
  const classic = useSyncExternalStore(onLookChange, classicNow, () => false);
  if (!classic) return <div className="look-new-only">{children}</div>;
  return (
    <LoadOrElse fallback={children}>
      <Suspense fallback={<p className="text-muted" role="status">Opening…</p>}>
        <ClassicPayment />
      </Suspense>
    </LoadOrElse>
  );
}
