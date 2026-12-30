import type { ReportDoc, ReportRow } from './report-doc';

export type MasterReportName = 'item-master' | 'party-master';

export function indexField(name: MasterReportName, reportFor: string): string {
  if (name === 'party-master') return reportFor === 'PARTY CODE' ? 'Party Code' : 'Party Name';
  return reportFor === 'LOCATION' ? 'Location' : reportFor === 'DESCRIPTION' ? 'Description' : 'Item Code';
}

export function initial(row: ReportRow, column: number): string {
  const first = row.cells[column]?.trim().toUpperCase().charAt(0) ?? '';
  return /^[A-Z]$/.test(first) ? first : '#';
}

export function groupItems(doc: ReportDoc, id: string): ReportDoc {
  if (!id) return doc;
  const label = id === 'none' ? 'No group' : doc.itemGroups?.find((group) => group.id === id)?.label;
  const rows = doc.rows.filter((row) => (row.itemGroup ?? 'none') === id);
  return { ...doc, rows, scope: `${doc.scope} · Group: ${label ?? 'Unavailable'}`, notes: rows.length ? [`Items: ${rows.length}`] : [] };
}

const compact = (s: string): string => s.toUpperCase().replace(/\s+/g, '');

/** Filter the complete selected range before pagination, so the screen, count and print agree. */
export function searchMaster(doc: ReportDoc, name: MasterReportName, field: string, letter: string, search: string): ReportDoc {
  const query = compact(search);
  if (!letter && !query) return doc;
  const party = name === 'party-master';
  const column = doc.columns.findIndex((item) => item.head === field);
  const matches = doc.rows.filter((row) => {
    if (letter && initial(row, column) !== letter) return false;
    return !query || row.cells.some((value, i) => (!party || i > 0) && compact(value).includes(query));
  });
  const rows = party ? matches.map((row, i) => ({ ...row, cells: [String(i + 1), ...row.cells.slice(1)] })) : matches;
  const scope = [doc.scope, letter && `${field}: ${letter}`, query && `Search: ${search.trim()}`].filter(Boolean).join(' · ');
  return { ...doc, scope, rows, notes: rows.length ? [`${party ? 'Parties' : 'Items'}: ${rows.length}`] : [] };
}
