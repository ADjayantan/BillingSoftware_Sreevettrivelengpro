'use client';

import { FindInput } from '@/components/find-input';
import { useMemo, useState } from 'react';
import { groupItems, indexField, initial, searchMaster, type MasterReportName } from '@/lib/master-report-search';
import type { ReportDoc } from '@/lib/report-doc';
import { ReportPages } from './report-pages';

const keys = ['', ...'ABCDEFGHIJKLM', '#', ...'NOPQRSTUVWXYZ'];

export function MasterResults({ name, reportFor, doc, busy, say, shown, group, selectGroup }: {
  group: string; selectGroup: (id: string) => void;
  name: MasterReportName; reportFor: string; doc: ReportDoc | null; busy: boolean; say: string | null; shown: number;
}) {
  const [letter, setLetter] = useState('');
  const [query, setQuery] = useState('');
  const field = indexField(name, reportFor);
  const filtered = useMemo(() => doc && groupItems(doc, group), [doc, group]);
  const available = useMemo(() => {
    const column = filtered?.columns.findIndex((item) => item.head === field) ?? -1;
    return new Set(filtered?.rows.map((row) => initial(row, column)));
  }, [field, filtered]);
  const result = useMemo(() => filtered && searchMaster(filtered, name, field, letter, query), [filtered, name, field, letter, query]);
  const party = name === 'party-master';
  const clear = () => { setLetter(''); setQuery(''); selectGroup(''); };

  return (
    <div className="master-results">
      <div className="master-search">
        {!party && <>
          <label htmlFor="report-group">Item Group</label>
          <select id="report-group" className="cfield" data-enter-skip disabled={!doc} value={group}
            onChange={(event) => { selectGroup(event.target.value); setLetter(''); setQuery(''); }}>
            <option value="">All groups</option>
            {doc?.itemGroups?.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            {group && group !== 'none' && !doc?.itemGroups?.some((g) => g.id === group) && <option value={group}>Group unavailable</option>}
            <option value="none">No group</option>
          </select>
        </>}
        <label htmlFor="master-search">Search</label>
        <FindInput scope={name + ':' + group} live id="master-search" type="search" className="cfield" autoComplete="off" maxLength={80} data-enter-skip
          placeholder={party ? 'Party code, name, GST no, address or phone' : 'Item code or description'}
          value={query} onText={setQuery}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
            if (event.key === 'Escape') { event.preventDefault(); clear(); }
          }} />
        <button type="button" disabled={!letter && !query && !group} onClick={clear}>Clear</button>
        <span aria-live="polite">{result ? `${result.rows.length} of ${filtered?.rows.length} ${party ? 'parties' : 'items'}` : ''}</span>
        <strong>A–Z by {field}</strong>
      </div>
      <ReportPages key={JSON.stringify([shown, group, letter, query])} doc={result} busy={busy} say={say} />
      <div className="master-letters" role="group" aria-label={`Browse by ${field}`}>
        {keys.map((key) => (
          <button type="button" key={key} aria-pressed={letter === key}
            title={key === '#' ? 'Numbers and other characters' : key ? `${field} starts with ${key}` : 'All initials'}
            disabled={!!key && !available.has(key)} onClick={() => setLetter(key)}>
            {key || 'All'}
          </button>
        ))}
      </div>
    </div>
  );
}
