import { describe, expect, it } from 'vitest';
import { groupItems, indexField, searchMaster } from '@/lib/master-report-search';
import type { ReportDoc } from '@/lib/report-doc';

function fixture(headers: string[], rows: string[][]): ReportDoc {
  return {
    title: 'Practice', printed: '2026-09-20', company: { name: 'Practice', address: null }, scope: 'All',
    columns: headers.map((head) => ({ head, width: 10, align: 'left' })),
    rows: rows.map((cells) => ({ cells })), notes: [],
  };
}

describe('Master report index, before printing or showing pages', () => {
  const items = fixture(['Item Code', 'Description', 'Stock'], [
    ['1-B', 'Fastener', '0 NOS'], ['A|150X12|001', 'Pin', '—'], ['AB-2', 'Plate', '8 KGS'], ['Z-3', 'Pin', '15 NOS'],
  ]);
  const parties = fixture(['S.No', 'Party Code', 'Party Name', 'GST No', 'Address', 'Phone'], [
    ['1', 'A001', 'Blue Works', 'TEST-A', 'North', ''],
    ['2', 'Z001', 'Alpha', 'TEST-Z', 'East', '12345 00000'],
    ['3', 'Z002', 'Amber', '', 'West', ''],
  ]);

  it('uses codes by default and follows the selected description or location index', () => {
    expect(indexField('party-master', 'PARTY CODE')).toBe('Party Code');
    expect(indexField('party-master', 'DESCRIPTION')).toBe('Party Name');
    expect(indexField('item-master', 'ITEM CODE')).toBe('Item Code');
    expect(indexField('item-master', 'DESCRIPTION')).toBe('Description');
    expect(indexField('item-master', 'LOCATION')).toBe('Location');
    expect(searchMaster(items, 'item-master', 'Description', 'P', 'pin').rows).toHaveLength(2);
  });

  it('combines a letter and a case-insensitive query without losing digits or punctuation', () => {
    const pick = (letter: string, query: string) => searchMaster(items, 'item-master', 'Item Code', letter, query);
    expect(pick('A', '').rows).toHaveLength(2);
    expect(pick('A', 'a|150x12|001').rows[0]?.cells[2]).toBe('—');
    expect(pick('#', '').rows[0]?.cells[2]).toBe('0 NOS');
    expect(pick('A', 'z-3').notes).toEqual([]);
    expect(pick('', '')).toBe(items);
  });

  it('searches within a group without mixing unassigned products into the results', () => {
    const all = {
      ...items, itemGroups: [{ id: 'steel', label: 'SS - Steel' }],
      rows: items.rows.map((row, i) => ({ ...row, itemGroup: i === 1 || i === 3 ? 'steel' : null })),
    };
    const steel = groupItems(all, 'steel');
    expect(steel.scope).toContain('SS - Steel');
    expect(steel.notes).toEqual(['Items: 2']);
    expect(searchMaster(steel, 'item-master', 'Item Code', 'A', '').rows.map((row) => row.cells[0])).toEqual(['A|150X12|001']);
    expect(groupItems(all, 'none').rows).toHaveLength(2);
    expect(groupItems(all, 'missing').rows).toEqual([]);
    expect(groupItems(all, '')).toBe(all);
  });

  it('searches party details, renumbers the filtered rows and keeps the original list', () => {
    const pick = (query: string) => searchMaster(parties, 'party-master', 'Party Code', 'Z', query);
    for (const term of ['alpha', 'z001', 'test-z', 'east', '1234500000']) {
      expect(pick(term).rows[0]?.cells.slice(0, 2)).toEqual(['1', 'Z001']);
    }
    expect(pick('west').notes).toEqual(['Parties: 1']);
    expect(pick('west').scope).toContain('Party Code: Z');
    expect(pick('blue').rows).toEqual([]);
    expect(parties.rows[1]?.cells[0]).toBe('2');
  });
});
