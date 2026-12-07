// 014: Durga's Rate Master. A rate per party, item, unit and date, kept as typed (specs/durga-rate-plan.md);
// a bill takes the newest one dated on or before its own date.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, USERS, createTestDb, pgError, queryAs, seedMasterData, type Actor, type MasterData } from './harness';

let db: PGlite;
let md: MasterData;
let otherItemId: string;
beforeAll(async () => {
  db = await createTestDb();
  md = await seedMasterData(db);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.stud_items (name, hsn_sac, gst_rate_percent, default_rate_per_piece) values ('Plastic Bush', '3926', 18, 6.25) returning id`,
  );
  otherItemId = rows[0]!.id;
});
afterAll(async () => {
  await db.close();
});

interface Rate {
  id: string;
  rate: string;
  created_by: string | null;
}

/** A rate as the Rate Master saves it: every box sent, the empty ones as 0. */
function rateRow(facts: Record<string, unknown>): Record<string, unknown> {
  return {
    customer_id: md.tnCustomerId,
    stud_item_id: md.studItemId,
    unit: 'pcs',
    rate: '42.50',
    rate_date: '2026-12-01',
    discount_percent: '0',
    cgst_percent: '9',
    sgst_percent: '9',
    igst_percent: '0',
    packing: '0',
    transport: '0',
    purchase_unit: null,
    conversion_factor: null,
    ...facts,
  };
}

async function addRate(facts: Record<string, unknown> = {}, actor: Actor = ACTORS.staff): Promise<Rate> {
  const row = rateRow(facts);
  const names = Object.keys(row);
  const rows = await queryAs<Rate>(
    db,
    actor,
    `insert into public.party_rates (${names.join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')})
     returning id, rate::text as rate, created_by::text as created_by`,
    Object.values(row),
  );
  return rows[0]!;
}

const clear = (): Promise<unknown> => db.exec('delete from public.party_rates');

describe('the Rate Master table', () => {
  it('lets staff add, read and delete a rate, and nobody change one', async () => {
    await clear();
    const rate = await addRate();
    expect(rate).toMatchObject({ rate: '42.50', created_by: USERS.staff.id });
    expect(await queryAs(db, ACTORS.owner, 'select rate::text as rate from public.party_rates where id = $1', [rate.id])).toEqual([{ rate: '42.50' }]);

    expect((await pgError(queryAs(db, ACTORS.anon, 'select * from public.party_rates'))).code).toBe('42501');
    expect((await pgError(addRate({ rate_date: '2026-12-02' }, ACTORS.anon))).code).toBe('42501');
    expect(await queryAs(db, ACTORS.stranger, 'select * from public.party_rates')).toEqual([]);
    expect((await pgError(addRate({ rate_date: '2026-12-02' }, ACTORS.stranger))).code).toBe('42501');
    // No Edit in Durga's Rate Master: a wrong rate is deleted and typed again.
    expect((await pgError(queryAs(db, ACTORS.staff, `update public.party_rates set rate = 1 where id = $1`, [rate.id]))).code).toBe('42501');
    expect((await pgError(queryAs(db, ACTORS.owner, `update public.party_rates set rate = 1 where id = $1`, [rate.id]))).code).toBe('42501');

    expect(await queryAs(db, ACTORS.staff, 'delete from public.party_rates where id = $1 returning id', [rate.id])).toHaveLength(1);
    const log = await queryAs(
      db,
      ACTORS.sqlEditor,
      `select action, actor_id::text as actor, old_row ->> 'rate' as rate from private.audit_log where table_name = 'public.party_rates' and row_id = $1`,
      [rate.id],
    );
    expect(log).toEqual([{ action: 'DELETE', actor: USERS.staff.id, rate: '42.50' }]);
  });

  it('gives the cron key a read for the weekly backup, and nothing else', async () => {
    await clear();
    const rate = await addRate();
    expect(await queryAs(db, ACTORS.service, 'select count(*)::int as n from public.party_rates')).toEqual([{ n: 1 }]);
    expect((await pgError(addRate({ rate_date: '2026-12-03' }, ACTORS.service))).code).toBe('42501');
    expect((await pgError(queryAs(db, ACTORS.service, 'delete from public.party_rates where id = $1', [rate.id]))).code).toBe('42501');
  });

  it('stamps who added a rate and when, whatever the client sends', async () => {
    await clear();
    const [row] = await queryAs<{ by: string; forged: boolean }>(
      db,
      ACTORS.staff,
      `insert into public.party_rates (customer_id, stud_item_id, unit, rate, rate_date, discount_percent, cgst_percent, sgst_percent,
                                       igst_percent, packing, transport, created_by, created_at)
       values ($1, $2, 'pcs', 42.5, '2026-12-01', 0, 9, 9, 0, 0, 0, $3, '2020-01-01')
       returning created_by::text as by, created_at < '2021-01-01' as forged`,
      [md.tnCustomerId, md.studItemId, USERS.owner.id],
    );
    expect(row).toEqual({ by: USERS.staff.id, forged: false });
  });

  it('keeps one rate per party, item, unit and date', async () => {
    await clear();
    await addRate();
    const twice = await pgError(addRate({ rate: '43.00' }));
    expect(twice.code).toBe('23505');
    expect(twice.message).toContain('party_rates_one_a_day');
    await addRate({ unit: 'kg', rate: '96.00' });
    await addRate({ rate_date: '2026-12-02' });
    await addRate({ customer_id: md.kaCustomerId });
    await addRate({ stud_item_id: otherItemId, rate: '6.00' });
  });

  it.each([
    ['a rate of 0', { rate: '0' }],
    ['a discount of 100%', { discount_percent: '100' }],
    ['a tax over 100%', { igst_percent: '100.001' }],
    ['a negative packing charge', { packing: '-1' }],
    ['a negative transport charge', { transport: '-0.01' }],
    ['a purchase unit in small letters', { purchase_unit: 'kgs' }],
    ['a purchase unit of 6 letters', { purchase_unit: 'KILOGM' }],
    ['a conversion factor of 0', { conversion_factor: '0' }],
    ['a date before 2000', { rate_date: '1999-12-31' }],
  ])('refuses %s', async (_label, facts) => {
    await clear();
    expect((await pgError(addRate(facts))).code).toBe('23514');
  });

  it('has no tax % of its own: a person types it', async () => {
    await clear();
    const row = Object.fromEntries(Object.entries(rateRow({})).filter(([name]) => name !== 'cgst_percent'));
    const names = Object.keys(row);
    const err = await pgError(
      queryAs(db, ACTORS.staff, `insert into public.party_rates (${names.join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row)),
    );
    expect(err.code).toBe('23502');
  });

  it('keeps a product or a party that has rates', async () => {
    await clear();
    await addRate({ stud_item_id: otherItemId });
    expect((await pgError(queryAs(db, ACTORS.owner, 'delete from public.stud_items where id = $1', [otherItemId]))).code).toBe('23503');
    expect((await pgError(queryAs(db, ACTORS.owner, 'delete from public.customers where id = $1', [md.tnCustomerId]))).code).toBe('23503');
  });
});

describe('party_rates_on: the rates a bill takes', () => {
  interface On {
    stud_item_id: string;
    unit: string;
    rate: string;
    discount_percent: string;
  }
  const on = async (customer: string, day: string, items: string[], actor: Actor = ACTORS.staff): Promise<On[]> =>
    (await queryAs<On>(db, actor, 'select * from public.party_rates_on($1, $2, $3)', [customer, day, items])).sort((a, b) =>
      `${a.stud_item_id}${a.unit}`.localeCompare(`${b.stud_item_id}${b.unit}`),
    );

  beforeAll(async () => {
    await clear();
    await addRate({ rate: '40.00', rate_date: '2026-11-01' });
    await addRate({ rate: '41.00', rate_date: '2026-12-01', discount_percent: '2.5' });
    // A rise typed in advance: not taken before its date.
    await addRate({ rate: '43.00', rate_date: '2027-01-01' });
    await addRate({ unit: 'kg', rate: '96.00', rate_date: '2026-11-15' });
    await addRate({ customer_id: md.kaCustomerId, rate: '39.00', rate_date: '2026-12-01', cgst_percent: '0', sgst_percent: '0', igst_percent: '18' });
    await addRate({ stud_item_id: otherItemId, rate: '6.00', rate_date: '2026-12-01' });
  });

  it("gives the newest rate dated on or before the bill's day, for each unit", async () => {
    expect(await on(md.tnCustomerId, '2026-12-06', [md.studItemId])).toEqual([
      { stud_item_id: md.studItemId, unit: 'kg', rate: '96.00', discount_percent: '0.00' },
      { stud_item_id: md.studItemId, unit: 'pcs', rate: '41.00', discount_percent: '2.50' },
    ]);
  });

  it('gives a back-dated bill the rate of its own day', async () => {
    expect((await on(md.tnCustomerId, '2026-11-20', [md.studItemId])).map(({ unit, rate }) => [unit, rate])).toEqual([
      ['kg', '96.00'],
      ['pcs', '40.00'],
    ]);
    expect((await on(md.tnCustomerId, '2026-11-10', [md.studItemId])).map(({ unit, rate }) => [unit, rate])).toEqual([['pcs', '40.00']]);
  });

  it('takes a rate typed in advance from its date on', async () => {
    expect((await on(md.tnCustomerId, '2026-12-31', [md.studItemId])).find((r) => r.unit === 'pcs')?.rate).toBe('41.00');
    expect((await on(md.tnCustomerId, '2027-01-01', [md.studItemId])).find((r) => r.unit === 'pcs')?.rate).toBe('43.00');
  });

  it('gives nothing before the first rate, another party’s never, and only the items asked for', async () => {
    expect(await on(md.tnCustomerId, '2026-10-31', [md.studItemId])).toEqual([]);
    expect((await on(md.kaCustomerId, '2026-12-06', [md.studItemId, otherItemId])).map(({ rate }) => rate)).toEqual(['39.00']);
    expect((await on(md.tnCustomerId, '2026-12-06', [otherItemId])).map(({ rate }) => rate)).toEqual(['6.00']);
    expect(await on(md.tnCustomerId, '2026-12-06', [])).toEqual([]);
  });

  it('shows nothing to anyone not on the access list', async () => {
    expect(await on(md.tnCustomerId, '2026-12-06', [md.studItemId], ACTORS.stranger)).toEqual([]);
    expect((await pgError(on(md.tnCustomerId, '2026-12-06', [md.studItemId], ACTORS.anon))).code).toBe('42501');
  });
});

describe("party_rates_listed: the Rate Master's list", () => {
  interface Listed {
    rate: string;
    rate_date: string;
    unit: string;
    discount_percent: string;
    cgst_percent: string;
    packing: string;
    purchase_unit: string | null;
    conversion_factor: string | null;
    party: { id: string; name: string; party_code: string; state_code: string; is_sez: boolean };
  }
  const listed = (item: string, skip: number, take: number, actor: Actor = ACTORS.staff): Promise<Listed[]> =>
    queryAs<Listed>(db, actor, 'select * from public.party_rates_listed($1, $2, $3)', [item, skip, take]);

  beforeAll(async () => {
    await clear();
    await addRate({ rate: '40.00', rate_date: '2026-11-01' });
    await addRate({ rate: '41.00', rate_date: '2026-12-01', discount_percent: '2.5', packing: '0.5', purchase_unit: 'KGS', conversion_factor: '0.0666' });
    await addRate({ unit: 'kg', rate: '96.00', rate_date: '2026-11-15' });
    await addRate({ customer_id: md.kaCustomerId, rate: '39.00', rate_date: '2026-12-01', cgst_percent: '0', sgst_percent: '0', igst_percent: '18' });
    await addRate({ stud_item_id: otherItemId, rate: '6.00', rate_date: '2026-12-01' });
  });

  it("lists every party's rates of the item, by party code, newest date first", async () => {
    const rows = await listed(md.studItemId, 0, 51);
    expect(rows.map((row) => [row.party.party_code, row.rate_date, row.unit, row.rate])).toEqual([
      ['B001', '2026-12-01', 'pcs', '39.00'],
      ['M001', '2026-12-01', 'pcs', '41.00'],
      ['M001', '2026-11-15', 'kg', '96.00'],
      ['M001', '2026-11-01', 'pcs', '40.00'],
    ]);
    expect(rows[1]).toMatchObject({
      discount_percent: '2.50', cgst_percent: '9.000', packing: '0.50', purchase_unit: 'KGS', conversion_factor: '0.0666',
      party: { id: md.tnCustomerId, name: 'Murugan Engineering Works', party_code: 'M001', state_code: '33', is_sez: false },
    });
  });

  it('gives p_take rows from p_skip, and at most 101', async () => {
    expect((await listed(md.studItemId, 1, 2)).map((row) => row.rate)).toEqual(['41.00', '96.00']);
    expect(await listed(md.studItemId, 4, 51)).toEqual([]);
    expect(await listed(md.studItemId, 0, 1000)).toHaveLength(4);
  });

  it('shows nothing to anyone not on the access list', async () => {
    expect(await listed(md.studItemId, 0, 51, ACTORS.stranger)).toEqual([]);
    expect((await pgError(listed(md.studItemId, 0, 51, ACTORS.anon))).code).toBe('42501');
  });
});
