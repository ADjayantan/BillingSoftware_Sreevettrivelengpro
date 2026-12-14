'use client';

import { useEffect, useState } from 'react';
import { DirectoryGrid, type PageRows } from '@/components/classic/directory';
import { api } from '@/lib/api-client';
import { GST_STATES } from '@/lib/india';
import type { PinCode } from '@/lib/schemas/masters';

export interface OfficeQuery { field: 'pincode' | 'postOffice' | 'taluk' | 'district'; value: string }

export function OfficeLookup({ query, onChoose, onAutoChoose }: {
  query: OfficeQuery;
  onChoose: (row: PinCode) => void;
  /** Single exact PIN match: return true when applied and closed, false to keep the list open. */
  onAutoChoose?: ((row: PinCode) => boolean) | undefined;
}) {
  const [result, setResult] = useState<{ query: OfficeQuery; rows: PinCode[]; note: string } | null>(null);
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const value = query.value.trim();
      const exact = query.field === 'pincode' && /^[1-9]\d{5}$/.test(value);
      const reply = await api<PageRows<PinCode>>('/api/pin-codes?' + new URLSearchParams(exact ? { pin: value } : { q: value }));
      if (stale) return;
      if (!reply.ok) { setResult({ query, rows: [], note: reply.message }); return; }
      const { rows, hasMore } = reply.data;
      if (exact && !hasMore && rows.length === 1 && rows[0]) {
        if (onAutoChoose) {
          if (onAutoChoose(rows[0])) return;
        } else {
          onChoose(rows[0]);
          return;
        }
      }
      const note = !rows.length ? 'No match. Type the office details to add it when saving.' :
        hasMore ? 'First 50 matches. Type more to narrow the list.' : 'Double-click or press Enter to fill the address.';
      setResult({ query, rows, note });
    }, 220);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, onChoose, onAutoChoose]);
  if (query !== result?.query) return <span role="status">Looking up post offices…</span>;
  return (
    <section className="cbox chead" aria-label="Matching post offices">
      <span className="ccap">Post Offices</span>
      <div className="cnote" role="status">{result.note}</div>
      {result.rows.length > 0 && <div className="max-h-32 overflow-auto">
        <DirectoryGrid rows={result.rows} columns={['PIN Code', 'Post Office', 'Taluk', 'District', 'State']}
          cells={(p) => [p.pincode, p.post_office, p.taluk, p.district, GST_STATES[p.state_code] ?? p.state_code]} open={onChoose} />
      </div>}
    </section>
  );
}
