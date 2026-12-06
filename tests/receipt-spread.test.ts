// 013: where the money of a payment goes (specs/durga-payment-plan.md, "Posting"). The database posts
// the same way (private.plan_party_money); tests/db/receipt-alignment.test.ts proves the two agree.
import { describe, expect, it } from 'vitest';
import { BillingMathError, NEW_MONEY, spreadMoney, summarizePosting, type DueItem, type MoneySource } from '@/lib/billing-math';

const due = (key: string, due_paise: number): DueItem => ({ key, due_paise });
const left = (key: string, left_paise: number): MoneySource => ({ key, left_paise });

describe('spreadMoney', () => {
  it('clears what is due in the order given (the opening balance first), and keeps the rest', () => {
    expect(spreadMoney([due('opening', 100_000), due('a', 177_000), due('b', 118_000)], [], 500_000)).toEqual({
      uses: [
        { due: 'opening', source: NEW_MONEY, paise: 100_000 },
        { due: 'a', source: NEW_MONEY, paise: 177_000 },
        { due: 'b', source: NEW_MONEY, paise: 118_000 },
      ],
      kept_paise: 105_000,
    });
  });

  it('stops where the money stops: one bill part paid, the ones after it nothing', () => {
    expect(spreadMoney([due('opening', 100_000), due('a', 177_000), due('b', 118_000)], [], 150_000)).toEqual({
      uses: [
        { due: 'opening', source: NEW_MONEY, paise: 100_000 },
        { due: 'a', source: NEW_MONEY, paise: 50_000 },
      ],
      kept_paise: 0,
    });
  });

  it('takes what is left of older payments first, oldest first, then the new money', () => {
    expect(spreadMoney([due('a', 60_000), due('b', 30_000)], [left('r1', 20_000), left('r2', 50_000)], 25_000)).toEqual({
      uses: [
        { due: 'a', source: 'r1', paise: 20_000 },
        { due: 'a', source: 'r2', paise: 40_000 },
        { due: 'b', source: 'r2', paise: 10_000 },
        { due: 'b', source: NEW_MONEY, paise: 20_000 },
      ],
      kept_paise: 5_000,
    });
  });

  it('Advance Post: no new money, only what older payments left', () => {
    expect(spreadMoney([due('a', 30_000), due('b', 40_000)], [left('r1', 50_000)], 0)).toEqual({
      uses: [
        { due: 'a', source: 'r1', paise: 30_000 },
        { due: 'b', source: 'r1', paise: 20_000 },
      ],
      kept_paise: 0,
    });
  });

  it('keeps all of it when nothing is due, and passes over what is 0', () => {
    expect(spreadMoney([], [left('r1', 10_000)], 5_000)).toEqual({ uses: [], kept_paise: 5_000 });
    expect(spreadMoney([due('a', 0), due('b', 1_000)], [left('r1', 0)], 1_000)).toEqual({
      uses: [{ due: 'b', source: NEW_MONEY, paise: 1_000 }],
      kept_paise: 0,
    });
  });

  it('refuses paise that are not whole and not negative, a payment called like the new money, and a due named twice', () => {
    for (const wrong of [
      () => spreadMoney([], [], -1),
      () => spreadMoney([], [], 1.5),
      () => spreadMoney([due('a', Number.NaN)], [], 0),
      () => spreadMoney([], [left('r1', -5)], 0),
      () => spreadMoney([due('a', 2 ** 53)], [], 0),
      () => spreadMoney([], [left(NEW_MONEY, 5)], 0),
      () => spreadMoney([due('a', 5), due('a', 6)], [], 0),
    ]) {
      expect(wrong).toThrow(BillingMathError);
    }
  });

  it('never posts more than is due or more than there is, and places all it can', () => {
    let seed = 20261205;
    const next = (below: number): number => {
      seed = (seed * 48_271) % 2_147_483_647; // Park–Miller: exact in a double
      return seed % below;
    };
    for (let round = 0; round < 500; round += 1) {
      const dues = Array.from({ length: next(6) }, (_, i) => due(`d${i}`, next(4) === 0 ? 0 : next(300_000)));
      const sources = Array.from({ length: next(4) }, (_, i) => left(`r${i}`, next(3) === 0 ? 0 : next(200_000)));
      const fresh = next(2) === 0 ? 0 : next(400_000);
      const plan = spreadMoney(dues, sources, fresh);

      const sum = (keep: (use: (typeof plan.uses)[number]) => boolean): number =>
        plan.uses.filter(keep).reduce((total, use) => total + use.paise, 0);
      for (const item of dues) expect(sum((use) => use.due === item.key)).toBeLessThanOrEqual(item.due_paise);
      for (const money of sources) expect(sum((use) => use.source === money.key)).toBeLessThanOrEqual(money.left_paise);
      expect(plan.kept_paise).toBe(fresh - sum((use) => use.source === NEW_MONEY));
      expect(plan.uses.every((use) => use.paise > 0)).toBe(true);

      const owed = dues.reduce((total, item) => total + item.due_paise, 0);
      const there = sources.reduce((total, money) => total + money.left_paise, 0) + fresh;
      expect(sum(() => true)).toBe(Math.min(owed, there));
      // Older money is used up before the new money is touched.
      if (sum((use) => use.source === NEW_MONEY) > 0) expect(sum((use) => use.source !== NEW_MONEY)).toBe(there - fresh);
    }
  });
});

describe('summarizePosting', () => {
  const item = (key: string, due_paise: number, adjusted_paise: number, from_advance_paise: number, balance_paise: number) =>
    ({ key, due_paise, adjusted_paise, from_advance_paise, balance_paise });

  it('says what each item got and still owes, what was used and what is kept (picture 1)', () => {
    const dues = [due('opening', 1_200_000), due('a', 544_000), due('b', 619_500), due('c', 1_498_364)];
    expect(summarizePosting(dues, [], spreadMoney(dues, [], 5_000_000))).toEqual({
      items: [
        item('opening', 1_200_000, 1_200_000, 0, 0),
        item('a', 544_000, 544_000, 0, 0),
        item('b', 619_500, 619_500, 0, 0),
        item('c', 1_498_364, 1_498_364, 0, 0),
      ],
      placed_paise: 3_861_864,
      from_advance_paise: 0,
      kept_paise: 1_138_136,
      advance_left_paise: 0,
      owed_paise: 0,
    });
  });

  it('counts older money apart from the new, and what the older payments still have', () => {
    const one = [due('a', 100_000)];
    expect(summarizePosting(one, [left('r1', 30_000)], spreadMoney(one, [left('r1', 30_000)], 100_000))).toEqual({
      items: [item('a', 100_000, 70_000, 30_000, 0)], placed_paise: 100_000, from_advance_paise: 30_000, kept_paise: 30_000, advance_left_paise: 0, owed_paise: 0,
    });
    const bill = [due('a', 800_000)];
    expect(summarizePosting(bill, [left('r3', 500_000)], spreadMoney(bill, [left('r3', 500_000)], 0))).toMatchObject({
      items: [item('a', 800_000, 0, 500_000, 300_000)], placed_paise: 500_000, advance_left_paise: 0, owed_paise: 300_000,
    });
    const small = [due('a', 10_000)];
    expect(summarizePosting(small, [left('r1', 50_000)], spreadMoney(small, [left('r1', 50_000)], 0))).toMatchObject({ advance_left_paise: 40_000, owed_paise: 0 });
  });

  it('refuses a posting that is not of these dues and this money', () => {
    const dues = [due('a', 1_000)];
    const sources = [left('r1', 500)];
    for (const wrong of [
      { uses: [{ due: 'b', source: NEW_MONEY, paise: 100 }], kept_paise: 0 },
      { uses: [{ due: 'a', source: 'r9', paise: 100 }], kept_paise: 0 },
      { uses: [{ due: 'a', source: NEW_MONEY, paise: 1_001 }], kept_paise: 0 },
      { uses: [{ due: 'a', source: 'r1', paise: 501 }], kept_paise: 0 },
      { uses: [{ due: 'a', source: NEW_MONEY, paise: -1 }], kept_paise: 0 },
      { uses: [], kept_paise: 1.5 },
    ]) {
      expect(() => summarizePosting(dues, sources, wrong)).toThrow(BillingMathError);
    }
    // A key given twice would merge two items (or two payments) into one.
    expect(() => summarizePosting([due('a', 5), due('a', 6)], [], { uses: [], kept_paise: 0 })).toThrow(BillingMathError);
    expect(() => summarizePosting([], [left('r1', 5), left('r1', 6)], { uses: [], kept_paise: 0 })).toThrow(BillingMathError);
  });

  it('adds up, whatever is due and whatever money there is', () => {
    let seed = 20261206;
    const next = (below: number): number => {
      seed = (seed * 48_271) % 2_147_483_647; // Park–Miller: exact in a double
      return seed % below;
    };
    for (let round = 0; round < 500; round += 1) {
      const dues = Array.from({ length: next(6) }, (_, i) => due(`d${i}`, next(4) === 0 ? 0 : next(300_000)));
      const sources = Array.from({ length: next(4) }, (_, i) => left(`r${i}`, next(3) === 0 ? 0 : next(200_000)));
      const fresh = next(2) === 0 ? 0 : next(400_000);
      const plan = spreadMoney(dues, sources, fresh);
      const summary = summarizePosting(dues, sources, plan);

      const total = (values: number[]): number => values.reduce((sum, value) => sum + value, 0);
      expect(summary.items.map((one) => one.key)).toEqual(dues.map((one) => one.key));
      for (const one of summary.items) expect(one.adjusted_paise + one.from_advance_paise + one.balance_paise).toBe(one.due_paise);
      expect(summary.placed_paise).toBe(total(plan.uses.map((use) => use.paise)));
      expect(summary.from_advance_paise).toBe(total(summary.items.map((one) => one.from_advance_paise)));
      expect(summary.owed_paise).toBe(total(summary.items.map((one) => one.balance_paise)));
      expect(summary.placed_paise + summary.owed_paise).toBe(total(dues.map((one) => one.due_paise)));
      expect(summary.advance_left_paise).toBe(total(sources.map((one) => one.left_paise)) - summary.from_advance_paise);
      expect(summary.kept_paise + summary.placed_paise - summary.from_advance_paise).toBe(fresh);
    }
  });
});
