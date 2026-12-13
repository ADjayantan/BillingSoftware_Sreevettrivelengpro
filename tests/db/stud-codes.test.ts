import { afterAll, beforeAll, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, createTestDb, pgError, queryAs } from './harness';
import type { MetalOptions } from '@/lib/stud-code';

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.close(); });

const options = async () => (await queryAs<{ opts: MetalOptions }>(db, ACTORS.staff, 'select public.stud_code_options() as opts'))[0]?.opts;
const insert = (grade: string, code: string, length = 150, dia = 12) =>
  queryAs<{ id: string }>(db, ACTORS.staff, `insert into public.stud_items
    (name,sku_code,material_grade,length_mm,diameter_mm,thread_type,unit_weight_kg,unit_weight_is_manual,hsn_sac,gst_rate_percent)
    values ('Stud',$1,$2,$3,$4,'Both ends',0.2,true,'7318',18) returning id`, [code, grade, length, dia]);

it('reserves only on save, rejects stale previews, counts per metal and never reuses deleted numbers', async () => {
  expect(await options()).toMatchObject({ metals: [], next: 'A' });
  await insert('MS','OLD-1');
  expect((await options())?.next).toBe('A');
  expect((await pgError(insert('MS','A|200X12|001'))).code).toBe('23514');
  const first = (await insert('MS','A|150X12|001'))[0];
  expect((await pgError(insert('MS','A|150X12|001'))).code).toBe('23514');
  expect((await pgError(insert('SS','A|150X12|001'))).code).toBe('23514');
  const second = (await insert('MS','A|200X16|002',200,16))[0];
  await insert('SS 304','B|150X12|001');
  await queryAs(db, ACTORS.staff, "update public.stud_items set name='New name' where id=$1",[first?.id]);
  expect((await pgError(queryAs(db, ACTORS.staff, "update public.stud_items set length_mm=200 where id=$1",[first?.id]))).code).toBe('23514');
  await queryAs(db, ACTORS.owner, 'delete from public.stud_items where id=$1',[second?.id]);
  expect(await options()).toMatchObject({ metals: [{ grade: 'MS', letter: 'A', serial: 3 }, { grade: 'SS 304', letter: 'B', serial: 2 }], next: 'C' });
  expect(await options()).toMatchObject({ sizes: [['150', '12']], names: ['New name', 'Stud'], threads: ['Both ends'], hsn: ['7318'], gst: ['18'] });
  await insert('SS   304','B|75.5X8.125|002',75.5,8.125);
  expect((await db.query("select private.metal_letter(27) as letters")).rows).toEqual([{ letters: 'AA' }]);
});

it('keeps the register private and refuses a non-staff lookup', async () => {
  for (const actor of [ACTORS.anon, ACTORS.stranger, ACTORS.service]) {
    expect((await pgError(queryAs(db,actor,'select public.stud_code_options()'))).code).toBe('42501');
  }
  expect((await pgError(queryAs(db,ACTORS.staff,'select * from private.stud_code_register'))).code).toBe('42501');
});
