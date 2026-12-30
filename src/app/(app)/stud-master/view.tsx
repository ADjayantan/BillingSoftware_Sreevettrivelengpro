'use client';

import { lazy, useState } from 'react';
import type { ItemGroup } from '@/lib/schemas/masters';
import { LoadScreen } from '@/components/load-screen';

const ClassicItem = lazy(() => import('./classic-item'));

/**
 * Durga's Item Master (specs/durga-item-plan.md), the page's only screen, drawn in the browser. It reads
 * its own list of items (GET /api/stud-items), so its Find and its list search alike.
 */
export function StudMasterView() {
  const [active, setActive] = useState<ItemGroup>();
  const [returnTo, setReturnTo] = useState<ItemGroup>();
  return (
    <LoadScreen>
      {active ? (
        <ClassicItem key={active.id} group={active} back={() => { setReturnTo(active); setActive(undefined); }} />
      ) : (
        <ClassicItem key="all" initialDialog={returnTo} openGroup={setActive} />
      )}
    </LoadScreen>
  );
}
