'use client';

import { lazy, Suspense, useSyncExternalStore, type ReactNode } from 'react';
import { LoadOrElse } from '@/components/load-or-else';
import { classicNow, onLookChange } from '@/lib/device-look';
import type { GoodsRow } from '@/lib/schemas/home';
import { GoodsList } from './goods-list';

const ClassicChallan = lazy(() => import('./classic-challan'));

/**
 * Durga's Delivery Challan where Classic shows (specs/durga-dc-plan.md), else "Send goods". The
 * server draws "Send goods"; on a Classic PC `look-new-only` keeps it hidden from the first paint.
 * If the Classic screen cannot load, "Send goods" opens.
 */
export function DispatchView({ head, rows }: { head: ReactNode; rows: readonly GoodsRow[] }) {
  const classic = useSyncExternalStore(onLookChange, classicNow, () => false);
  const newLook = (
    <>
      {head}
      <GoodsList rows={rows} />
    </>
  );
  if (!classic) return <div className="look-new-only">{newLook}</div>;
  return (
    <LoadOrElse fallback={newLook}>
      <Suspense fallback={<p className="text-muted" role="status">Opening…</p>}>
        <ClassicChallan />
      </Suspense>
    </LoadOrElse>
  );
}
