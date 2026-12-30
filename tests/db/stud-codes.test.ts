import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, createTestDb, migrationFiles, pgError, queryAs } from './harness';

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.close(); });

const add = async (code: string) => (await queryAs<{ id: string; sku_code: string }>(db, ACTORS.staff,
  "insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent) values ('Sample item',$1,'7318',18) returning id,sku_code", [code]))[0];
const change = (id: string, code: string) => queryAs(db, ACTORS.staff, 'update public.stud_items set sku_code=$2 where id=$1 returning id', [id, code]);

describe('manually chosen item codes', () => {
  it('normalizes case and spaces and prevents another item taking the same code', async () => {
    const item = await add('  metal|150x12|007  ');
    expect(item?.sku_code).toBe('METAL|150X12|007');
    expect((await pgError(add('metal|150x12|007'))).code).toBe('23505');
    expect((await pgError(add(' METAL|150X12|007 '))).code).toBe('23505');
  });
  it('keeps the same two formats and length checks when the generator is gone', async () => {
    expect((await add('Z'.repeat(40)))?.sku_code).toBe('Z'.repeat(40));
    for (const code of ['A|150X12|9', 'Z'.repeat(41), 'B|BUSH|001']) {
      expect((await pgError(add(code))).code).toBe('23514');
    }
  });
  it('keeps a deleted or renamed code reserved while allowing the same item to retain its own code', async () => {
    const item = await add('KEEP-01');
    if (!item) throw new Error('Missing item');
    await change(item.id, 'KEEP-02');
    expect((await pgError(add('KEEP-01'))).code).toBe('23505');
    await change(item.id, 'keep-02');
    await queryAs(db, ACTORS.owner, 'delete from public.stud_items where id=$1', [item.id]);
    expect((await pgError(queryAs(db, ACTORS.staff,
      "insert into public.stud_items (id,name,sku_code,hsn_sac,gst_rate_percent) values ($1,'Replacement','KEEP-02','7318',18)", [item.id]))).code).toBe('23505');
    for (const code of ['KEEP-01', 'KEEP-02']) expect((await pgError(add(code))).code).toBe('23505');
  });
  it('allows a retry after a failed transaction and protects the reservation table', async () => {
    expect((await pgError(queryAs(db, ACTORS.staff,
      "insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent) values ('Bad','RETRY-01','7318',101)"))).code).toBe('23514');
    expect(await add('RETRY-01')).toBeDefined();
    expect((await pgError(queryAs(db, ACTORS.staff,'select * from private.item_code_history'))).code).toBe('42501');
    expect((await db.query<{ old: string | null }>("select to_regprocedure('public.stud_code_options()') as old")).rows[0]?.old).toBeNull();
  });
  it('preserves old item codes and deleted generator allocations during upgrade', async () => {
    const old = await createTestDb({ upTo: '020' });
    try {
      await queryAs(old,ACTORS.staff,
        "insert into public.stud_items (name,sku_code,material_grade,length_mm,diameter_mm,thread_type,unit_weight_kg,unit_weight_is_manual,hsn_sac,gst_rate_percent) values ('Sample stud','A|150X12|001','MS',150,12,'Both ends',0.2,true,'7318',18)");
      await queryAs(old,ACTORS.owner,"delete from public.stud_items where sku_code='A|150X12|001'");
      await queryAs(old,ACTORS.staff,"insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent) values ('Old product','EXISTING-1','7318',18)");
      await queryAs(old,ACTORS.staff,"insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent) values ('Deleted product','OLD-MANUAL','7318',18)");
      await queryAs(old,ACTORS.owner,"delete from public.stud_items where sku_code='OLD-MANUAL'");
      const migration = migrationFiles().find((m) => m.name.startsWith('021'));
      if (!migration) throw new Error('Missing migration');
      await old.exec('set role supabase_postgres');
      await old.exec(migration.sql);
      await old.exec('reset role');
      expect((await pgError(queryAs(old,ACTORS.staff,
        "insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent) values ('Reuse','A|150X12|001','7318',18)"))).code).toBe('23505');
      expect((await old.query("select sku_code from public.stud_items where sku_code='EXISTING-1'")).rows).toHaveLength(1);
      expect((await pgError(queryAs(old,ACTORS.staff,
        "insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent) values ('Reuse','OLD-MANUAL','7318',18)"))).code).toBe('23505');
    } finally { await old.close(); }
  });
});
