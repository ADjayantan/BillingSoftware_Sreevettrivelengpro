'use client';

import { lazy, useState } from 'react';
import type { ItemGroup } from '@/lib/schemas/masters';
import { useRouter } from 'next/navigation';
import { LoadScreen } from '@/components/load-screen';

const ClassicItem = lazy(() => import('../stud-master/classic-item'));
const GroupMaster = lazy(() => import('../stud-master/group-master').then((m) => ({ default: m.GroupMaster })));

export function GroupMasterView() {
  const router = useRouter();
  const [selected, setSelected] = useState<ItemGroup>();
  const [inside, setInside] = useState(false);
  return (
    <LoadScreen>
      {inside && selected ? (
        <ClassicItem group={selected} back={() => setInside(false)} />
      ) : (
        <GroupMaster initial={selected} exit={() => router.push('/home')} onChange={() => undefined}
          savedAction={{ label: 'View / Add Items', run: (group) => { setSelected(group); setInside(true); } }} />
      )}
    </LoadScreen>
  );
}
