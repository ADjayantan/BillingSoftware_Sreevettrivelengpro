// Migration 020: Durga Part 3 Masters (pin_codes, item_groups, Party & Item extra columns).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, createTestDb, pgError, queryAs, seedMasterData, type MasterData } from './harness';

describe('migration 020: durga masters', () => {
  let db: PGlite;
  let md: MasterData;

  beforeAll(async () => {
    db = await createTestDb();
    md = await seedMasterData(db);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('stores PIN codes in uppercase, blocks duplicates, enforces RLS and logs edits', async () => {
    const [pin] = await queryAs<{ id: string; pincode: string; post_office: string; taluk: string; district: string }>(
      db,
      ACTORS.staff,
      `insert into public.pin_codes (pincode, post_office, taluk, district, state_code)
       values ('641021', '  sidco  industrial  estate ', 'madukkarai', 'coimbatore', '33')
       returning id, pincode, post_office, taluk, district`,
    );
    if (!pin) throw new Error('Expected the saved office');
    expect(pin).toMatchObject({ pincode: '641021', post_office: 'SIDCO INDUSTRIAL ESTATE', taluk: 'MADUKKARAI', district: 'COIMBATORE' });

    const duplicate = await pgError(
      queryAs(
        db,
        ACTORS.staff,
        `insert into public.pin_codes (pincode, post_office, taluk, district, state_code)
         values ('641021', 'SIDCO INDUSTRIAL ESTATE', 'MADUKKARAI', 'COIMBATORE', '33')`,
      ),
    );
    expect(duplicate.code).toBe('23505');
    expect(duplicate.message).toContain('pin_codes_office_key');

    // Stranger (authenticated but not in app_users) gets zero rows on select and 42501 on insert.
    expect(await queryAs(db, ACTORS.stranger, 'select id from public.pin_codes')).toEqual([]);
    expect(
      (await pgError(
        queryAs(
          db,
          ACTORS.stranger,
          `insert into public.pin_codes (pincode, post_office, taluk, district) values ('641001', 'R S PURAM', 'COIMBATORE', 'COIMBATORE')`,
        ),
      )).code,
    ).toBe('42501');

    // Update triggers audit log.
    await queryAs(db, ACTORS.staff, `update public.pin_codes set taluk = 'coimbatore south' where id = $1`, [pin.id]);
    const logs = await db.query<{ action: string }>(
      `select action from private.audit_log where table_name = 'public.pin_codes' and row_id = $1`,
      [pin.id],
    );
    expect(logs.rows).toEqual([{ action: 'UPDATE' }]);

    expect((await pgError(queryAs(db, ACTORS.anon, 'select 1 from public.pin_codes'))).code).toBe('42501');
  });

  it('keeps old categories, supports typed product codes, and blocks deleting a group in use', async () => {
    const [group] = await queryAs<{ id: string; group_code: string; group_name: string; product_code: string }>(
      db,
      ACTORS.staff,
      `insert into public.item_groups (group_code, group_name, product_code, hsn_sac, size_length, rate)
       values ('std', '  threaded   studs ', 2, '7318', '150.00', '42.5000')
       returning id, group_code, group_name, product_code`,
    );
    if (!group) throw new Error('Expected the saved group');
    expect(group).toMatchObject({ group_code: 'STD', group_name: 'THREADED STUDS', product_code: '2' });

    const [custom] = await queryAs<{ product_code: string }>(db, ACTORS.staff,
      "insert into public.item_groups (group_code, group_name, product_code) values ('P1','PLASTIC','PL-001') returning product_code");
    expect(custom?.product_code).toBe('PL-001');

    const dupGroup = await pgError(
      queryAs(db, ACTORS.staff, `insert into public.item_groups (group_code, group_name, product_code) values ('STD', 'OTHER', 2)`),
    );
    expect(dupGroup.code).toBe('23505');
    expect(dupGroup.message).toContain('item_groups_code_key');

    expect(
      (await pgError(queryAs(db, ACTORS.staff, `insert into public.item_groups (group_code, group_name, product_code) values ('BAD', 'BAD CAT', '')`))).code,
    ).toBe('23514');

    expect(
      (await pgError(queryAs(db, ACTORS.staff, `insert into public.item_groups (group_code, group_name, rate) values ('NAN', 'NAN TEST', 'NaN')`))).code,
    ).toBe('23514');

    // Assign group to stud item -> delete of group must fail with 23503.
    await queryAs(
      db,
      ACTORS.staff,
      `update public.stud_items
          set short_description = 'M12 Stud',
              group_id = $1,
              purchase_unit = 'KGS',
              stock_unit = 'NOS',
              conversion_factor = '15.0185',
              location = ' rack  a1 ',
              opening_stock = '250.000',
              stock_date = '2026-12-01',
              min_stock = '50.000',
              max_stock = '1000.000',
              reorder_level = '100.000',
              reorder_qty = '300.000'
        where id = $2`,
      [group.id, md.studItemId],
    );

    const [item] = await queryAs<{ location: string; search_text: string; purchase_unit: string; opening_stock: string }>(
      db,
      ACTORS.staff,
      `select location, search_text, purchase_unit, opening_stock::text from public.stud_items where id = $1`,
      [md.studItemId],
    );
    expect(item?.location).toBe('RACK A1');
    expect(item?.purchase_unit).toBe('KGS');
    expect(item?.search_text).toContain('M12 STUD');
    expect(item?.search_text).toContain('RACK A1');

    const inUse = await pgError(queryAs(db, ACTORS.staff, `delete from public.item_groups where id = $1`, [group.id]));
    expect(inUse.code).toBe('23503');
    expect(inUse.message).toContain('stud_items_group_id_fkey');
  });

  it('stores Party Master extra address/type/contact columns and finds by PIN or district', async () => {
    const [party] = await queryAs<{ party_type: string; search_text: string }>(
      db,
      ACTORS.staff,
      `insert into public.customers (name, state_code, address, street_place, post_office, pincode, taluk, district, party_type, fax, website)
       values ('Kaveri Steels', '33', '88, Mill Road', '88, Mill Road', 'R S PURAM', '641002', 'COIMBATORE NORTH', 'COIMBATORE', 'PURCHASE', '0422-2223333', 'https://kaveri.example')
       returning party_type, search_text`,
    );
    expect(party?.party_type).toBe('PURCHASE');
    expect(party?.search_text).toContain('641002');
    expect(party?.search_text).toContain('COIMBATORE');

    const offices = () => queryAs(db, ACTORS.staff, "select post_office, taluk from public.pin_codes where pincode = '641002'");
    expect(await offices()).toEqual([{ post_office: 'R S PURAM', taluk: 'COIMBATORE NORTH' }]);
    await queryAs(db, ACTORS.staff, "update public.customers set taluk = 'OTHER' where pincode = '641002'");
    expect(await offices()).toEqual([{ post_office: 'R S PURAM', taluk: 'COIMBATORE NORTH' }]);
    await queryAs(db, ACTORS.staff, "update public.customers set pincode = '641003' where pincode = '641002'");
    expect(await queryAs(db, ACTORS.staff, "select taluk from public.pin_codes where pincode = '641003'")).toEqual([{ taluk: 'OTHER' }]);

    // Legacy insert without new columns still defaults party_type to ALL.
    const [legacy] = await queryAs<{ party_type: string }>(
      db,
      ACTORS.staff,
      `insert into public.customers (name, state_code) values ('Simple Buyer', '33') returning party_type`,
    );
    expect(legacy?.party_type).toBe('ALL');
  });
});
