import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFindHistory, findSuggestions, rememberFind } from '@/lib/find-history';

describe('Find suggestions', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps the latest first and brings frequent searches back without duplicates', () => {
    for (const term of ['ms    stud', ' MS Stud ', 'nut', 'cap', 'washer', 'screw', 'plate', 'pin']) rememberFind('items', term);
    const list = findSuggestions('items', '');
    expect(list.map((one) => one.text)).toEqual(['pin', 'MS Stud', 'plate', 'screw', 'washer']);
    expect(list[1]?.count).toBe(2);
    expect(findSuggestions('items', 's  STU').map((item) => item.text)).toEqual(['MS Stud']);
  });

  it('keeps groups and document types apart and clears every list on sign out', () => {
    for (const area of ['items:metal', 'items:plastic', 'bills', 'payments']) rememberFind(area, area);
    expect(findSuggestions('bills', '')).toEqual([{ scope: 'bills', text: 'bills', count: 1 }]);
    expect(findSuggestions('items:metal', 'plastic')).toEqual([]);
    clearFindHistory();
    expect(findSuggestions('payments', '')).toEqual([]);
    expect(findSuggestions('items:plastic', '')).toEqual([]);
  });

  it('bounds the list per scope and ignores blank and overlong terms', () => {
    rememberFind('items', '   ');
    rememberFind('items', 'X'.repeat(81));
    expect(findSuggestions('items', '')).toEqual([]);
    for (let i = 0; i < 25; i++) rememberFind('items', 'part-' + i);
    expect(findSuggestions('items', 'part-0')).toEqual([]);
    expect(findSuggestions('items', 'part-24')).toHaveLength(1);
  });

  it('continues with no suggestions when storage is damaged or unavailable', () => {
    vi.stubGlobal('sessionStorage', { getItem: () => 'broken' });
    expect(findSuggestions('parties', '')).toEqual([]);
    vi.stubGlobal('sessionStorage', undefined);
    rememberFind('items', 'part');
    expect(findSuggestions('items', '')).toEqual([]);
    expect(() => clearFindHistory()).not.toThrow();
  });
});
