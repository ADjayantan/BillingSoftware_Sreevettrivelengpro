import { useEffect, useState } from 'react';
import { api, isDown } from '@/lib/api-client';
import type { PendingRow } from '@/lib/schemas/orders';

interface Pending {
  /** What the party's orders or challans have left; null while that is not here. */
  rows: PendingRow[] | null;
  /** Why it is not. */
  said: string | null;
}
const NOT_HERE: Pending = { rows: null, said: null };

/** Durga's Pending Details, read fresh from the cloud whenever they are asked for (a party, in this mode). */
export function usePending(party: string | null, mode: 'DC' | 'ORDER', except: string | null, needsInternet: string): Pending {
  const [pending, setPending] = useState(NOT_HERE);
  useEffect(() => {
    if (party === null) return;
    let left = false;
    void api<{ rows: PendingRow[] }>(`/api/pending?${new URLSearchParams({ party, mode, ...(except === null ? {} : { except }) }).toString()}`).then((reply) => {
      if (left) return;
      setPending(reply.ok ? { rows: reply.data.rows, said: null } : { rows: null, said: isDown(reply) ? needsInternet : reply.message });
    });
    return () => {
      left = true;
      setPending(NOT_HERE);
    };
  }, [party, mode, except, needsInternet]);
  return party === null ? NOT_HERE : pending;
}
