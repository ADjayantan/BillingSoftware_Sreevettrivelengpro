import { describe, expect, it } from 'vitest';
import {
  GROUP_CATEGORIES, GROUP_SAY, blankGroup, categoryName, groupBody, groupFromRow, groupLookup, groupProblem, isBlankGroup, unchangedGroup,
} from '@/lib/group-form';
import { itemGroupInput, type ItemGroup } from '@/lib/schemas/masters';

describe('Durga Group Master', () => {
  it('maps product codes 0 to 9 to Durga category names', () => {
    expect(GROUP_CATEGORIES).toHaveLength(10);
    expect(categoryName(0)).toBe('RAW MATERIAL');
    expect(categoryName(1)).toBe('SEMI FINISHED ITEMS');
    expect(categoryName(8)).toBe('JIGS & TIES');
    expect(categoryName(9)).toBe('CAPITAL GOODS');
  });

  it('validates group code, name, category and optional HSN/size/rate', () => {
    const empty = blankGroup();
    expect(isBlankGroup(empty)).toBe(true);
    expect(groupProblem(empty)).toEqual({ box: 'code', say: GROUP_SAY.checkCode });
    expect(groupProblem({ ...empty, code: 'STD' })).toEqual({ box: 'name', say: GROUP_SAY.enterName });
    expect(groupProblem({ ...empty, code: 'STD', name: 'Threaded Studs', hsn: '73181' })).toMatchObject({ box: 'hsn' });
    expect(groupProblem({ ...empty, code: 'STD', name: 'Threaded Studs', size: '0' })).toMatchObject({ box: 'size' });

    const valid = { code: 'std', name: ' threaded  studs ', productCode: '2', hsn: '7318', size: '150', rate: '42.5' };
    expect(groupProblem(valid)).toBeNull();
    const parsed = itemGroupInput.parse(groupBody(valid));
    expect(parsed).toEqual({
      group_code: 'STD',
      group_name: 'THREADED STUDS',
      product_code: 2,
      hsn_sac: '7318',
      size_length: '150',
      rate: '42.5',
    });

    const saved: ItemGroup = { id: '00000000-0000-4000-8000-000000000001', ...parsed };
    expect(unchangedGroup(groupFromRow(saved), saved)).toBe(true);
    expect(unchangedGroup({ ...groupFromRow(saved), rate: '45' }, saved)).toBe(false);
    expect(groupLookup('std', [saved])).toEqual({ open: saved });
    expect(groupLookup('NOPE', [saved])).toEqual({ open: saved });
    expect(groupLookup('NOPE', [])).toEqual({ say: GROUP_SAY.notFound });
  });
});
