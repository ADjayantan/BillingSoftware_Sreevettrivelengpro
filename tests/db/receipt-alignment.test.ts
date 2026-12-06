// 013: the screen shows where a payment's money goes with spreadMoney (billing-math.ts) before Save; the
// database posts it itself (private.plan_party_money) and refuses a save that differs from what was
// shown. Here many made-up parties get bills, payments on any date, Advance Posts and deletes; each
// payment and Advance Post is planned by the screen's own code (payment-screen.ts) from what party_dues
// says, and the database must post exactly that, use by use, and refuse what the screen says it refuses.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import type { MoneyPlan } from '@/lib/billing-math';
import { decimalToPaise, paiseToDecimal } from '@/lib/money';
import { advancePostProblem, postingOf, shownOf } from '@/lib/payment-screen';
import { partyDues, type PartyDues } from '@/lib/schemas/receipts';
import { ACTORS, TEST_TODAY, createTestDb, goodsLine, intraStatePayload, pgError, queryAs, seedMasterData, syncInvoice, type MasterData } from './harness';

let db: PGlite;
let md: MasterData;
beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
});
afterAll(async () => {
  await db.close();
});

let seed = 5122026;
const next = (below: number): number => {
  seed = (seed * 48_271) % 2_147_483_647; // Park–Miller: exact in a double
  return seed % below;
};
/** `days` before the test's today. */
const daysBack = (days: number): string => new Date(Date.parse(`${TEST_TODAY}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** What the party owes, as the screen reads it (the same schema as GET /api/customers/[id]/dues). */
async function dues(customer: string): Promise<PartyDues> {
  const [row] = await queryAs<{ d: unknown }>(db, ACTORS.staff, 'select public.party_dues($1) as d', [customer]);
  return partyDues.parse(row?.d);
}

/** Every use of the party's money as `<bill id | opening> <receipt id | new> <paise>`, with its payment id. */
async function uses(customer: string): Promise<Map<string, string>> {
  const { rows } = await db.query<{ id: string; use: string }>(
    `select p.id, coalesce(p.invoice_id::text, 'opening') || ' ' || case when p.from_advance then p.receipt_id::text else 'new' end
            || ' ' || (p.amount * 100)::bigint as use
       from public.payments as p join public.receipts as r on r.id = p.receipt_id
      where r.customer_id = $1`,
    [customer],
  );
  return new Map(rows.map((row) => [row.id, row.use]));
}
const usesOf = (plan: MoneyPlan): string[] => plan.uses.map((use) => `${use.due} ${use.source} ${use.paise}`).sort();
const newSince = (before: Map<string, string>, after: Map<string, string>): string[] =>
  [...after].filter(([id]) => !before.has(id)).map(([, use]) => use).sort();

/** What must always hold: each bill has received exactly its live uses, no payment gives more than it has. */
async function broken(customer: string): Promise<unknown[]> {
  const { rows } = await db.query(
    `select 'bill' as what, i.invoice_no as which from public.invoices as i
      where i.customer_id = $1 and i.amount_paid <> coalesce((select sum(p.amount) from public.payments as p
                                                               where p.invoice_id = i.id and p.voided_at is null), 0)
     union all
     select 'receipt', r.receipt_no from public.receipts as r
      where r.customer_id = $1 and r.amount < coalesce((select sum(p.amount) from public.payments as p
                                                         where p.receipt_id = r.id and p.voided_at is null), 0)
     union all
     select 'deleted', r.receipt_no from public.receipts as r
      where r.customer_id = $1 and r.voided_at is not null
        and exists (select 1 from public.payments as p where p.receipt_id = r.id and p.voided_at is null)`,
    [customer],
  );
  return rows;
}

const RATES = [1, 1.5, 2, 0.75, 3.25] as const;

describe('the screen and the database post a payment the same way', () => {
  it('for many parties, payments on any date, Advance Posts and deletes', async () => {
    let payments = 0;
    let posts = 0;
    for (let n = 0; n < 40; n += 1) {
      const opening = [0, 0, -25_000, next(300_000)][next(4)] ?? 0;
      const { rows } = await db.query<{ id: string }>(
        `insert into public.customers (name, state_code, address, opening_balance) values ($1, '33', '9 Mill Road, Tiruppur 641601', $2) returning id`,
        [`Alignment Party ${n}`, paiseToDecimal(opening)],
      );
      const customer = rows[0]!.id;

      const newBill = async (): Promise<string> => {
        const rate = RATES[next(RATES.length)] ?? 1;
        const subtotal = 1000 * rate;
        const half = subtotal * 0.09;
        const payload = intraStatePayload(md, {
          customer_id: customer,
          invoice_date: daysBack(next(30)),
          due_date: '2026-12-31',
          items: [goodsLine(md, { unit_rate: rate.toFixed(4), line_total: subtotal.toFixed(2) })],
          subtotal: subtotal.toFixed(2),
          cgst: half.toFixed(2),
          sgst: half.toFixed(2),
          grand_total: (subtotal + 2 * half).toFixed(2),
        });
        return (await syncInvoice(db, ACTORS.staff, payload)).invoice_id;
      };
      const bills: string[] = [];
      for (let b = next(4); b > 0; b -= 1) bills.push(await newBill());
      if (bills.length > 1 && next(3) === 0) {
        await queryAs(db, ACTORS.owner, `update public.invoices set cancelled_at = now(), cancellation_reason = 'wrong party' where id = $1`, [bills[0]]);
      }

      const pay = async (): Promise<void> => {
        const owed = await dues(customer);
        const before = await uses(customer);
        const amount = 100 + next(next(2) === 0 ? 100_000 : 400_000);
        const plan = postingOf(owed, amount);
        const [answer] = await queryAs<{ kept: string }>(db, ACTORS.staff, 'select * from public.record_receipt($1::jsonb)', [
          JSON.stringify({
            client_receipt_id: randomUUID(),
            customer_id: customer,
            amount: paiseToDecimal(amount),
            received_on: daysBack(next(240)),
            mode: 'cash',
            shown: shownOf(plan),
          }),
        ]);
        expect(answer!.kept).toBe(paiseToDecimal(plan.kept_paise));
        expect(newSince(before, await uses(customer))).toEqual(usesOf(plan));
        payments += 1;
      };
      const post = async (): Promise<void> => {
        const owed = await dues(customer);
        const before = await uses(customer);
        const plan = postingOf(owed, 0);
        const problem = advancePostProblem(owed);
        expect(problem === null).toBe(plan.uses.length > 0);
        if (problem !== null) {
          const refused = await pgError(queryAs(db, ACTORS.staff, 'select * from public.advance_post($1)', [customer]));
          expect(refused.message).toBe(`advance_post: ${problem}`);
          return;
        }
        const [answer] = await queryAs<{ used: string; items: number }>(db, ACTORS.staff, 'select * from public.advance_post($1)', [customer]);
        expect(answer).toMatchObject({
          used: paiseToDecimal(plan.uses.reduce((sum, use) => sum + use.paise, 0)),
          items: new Set(plan.uses.map((use) => use.due)).size,
        });
        expect(newSince(before, await uses(customer))).toEqual(usesOf(plan));
        posts += 1;
      };

      for (let step = 4 + next(10); step > 0; step -= 1) {
        const roll = next(12);
        if (roll < 5) await pay();
        else if (roll < 7) await post();
        else if (roll < 8) {
          const { rows: live } = await db.query<{ id: string }>(
            'select id from public.receipts where customer_id = $1 and voided_at is null order by received_on, receipt_seq',
            [customer],
          );
          const victim = live[next(Math.max(live.length, 1))];
          if (victim) await queryAs(db, ACTORS.owner, 'select * from public.void_receipt($1, $2)', [victim.id, 'entered by mistake']);
        } else {
          // Something new to owe, a bill or more opening balance, often while an advance is waiting.
          if (roll === 11) await queryAs(db, ACTORS.staff, 'update public.customers set opening_balance = opening_balance + $2 where id = $1', [customer, paiseToDecimal(next(90_000))]);
          else bills.push(await newBill());
          if (next(2) === 0) await post();
        }
        expect(await broken(customer)).toEqual([]);
      }

      const owed = await dues(customer);
      const left = owed.leftovers.reduce((sum, l) => sum + decimalToPaise(l.left), 0);
      expect(owed.advance).toBe(paiseToDecimal(left));
    }
    // The run did reach both kinds of posting, not only refusals.
    expect(payments).toBeGreaterThan(80);
    expect(posts).toBeGreaterThan(8);
    // About 12 s alone, three times that beside the whole suite: as long as billing-math-alignment's.
  }, 120_000);
});
