// 016: who is signed in, for Durga's Password Change (specs/durga-password-plan.md). A person reads
// their own user name, group and e-mail, and nobody else's; a former or unlisted person reads nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, USERS, createTestDb, pgError, queryAs, type Actor } from './harness';

let db: PGlite;

interface Who {
  user_name: string | null;
  user_group: string;
  email: string | null;
}
const who = (actor: Actor): Promise<Who[]> => queryAs<Who>(db, actor, 'select * from public.signed_in_as()');

/** What the go-live line does in the SQL editor. */
const giveName = (whom: keyof typeof USERS, name: string | null): Promise<unknown> =>
  queryAs(db, ACTORS.sqlEditor, 'update private.app_users set user_name = $1 where user_id = $2', [name, USERS[whom].id]);

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

describe("who is signed in, for Durga's Password Change", () => {
  it('tells an active person who they are', async () => {
    expect(await who(ACTORS.owner)).toEqual([{ user_name: 'OWNER', user_group: 'owner', email: 'owner@studflow.test' }]);
    expect(await who(ACTORS.staff)).toEqual([{ user_name: 'OFFICE', user_group: 'staff', email: 'staff@studflow.test' }]);
  });

  it('gives null for a person without a user name', async () => {
    await giveName('staff', null);
    try {
      expect(await who(ACTORS.staff)).toEqual([{ user_name: null, user_group: 'staff', email: 'staff@studflow.test' }]);
    } finally {
      await giveName('staff', 'OFFICE');
    }
  });

  it('tells nobody else anything', async () => {
    expect(await who(ACTORS.former)).toEqual([]);
    expect(await who(ACTORS.stranger)).toEqual([]);
  });

  it('is refused to anyone not signed in', async () => {
    expect((await pgError(who(ACTORS.anon))).code).toBe('42501');
  });

  it('is locked down', async () => {
    const [fn] = await queryAs<{ definer: boolean; config: string[] }>(
      db,
      ACTORS.sqlEditor,
      `select prosecdef as definer, proconfig as config from pg_proc where oid = 'public.signed_in_as()'::regprocedure`,
    );
    expect(fn!.definer).toBe(true);
    expect(fn!.config.map((setting) => setting.replace(/"/g, ''))).toEqual(['search_path=']);
    const [can] = await queryAs<Record<string, boolean>>(
      db,
      ACTORS.sqlEditor,
      `select has_function_privilege('anon', 'public.signed_in_as()', 'execute') as anon,
              has_function_privilege('authenticated', 'public.signed_in_as()', 'execute') as signed_in,
              has_function_privilege('service_role', 'public.signed_in_as()', 'execute') as server`,
    );
    expect(can).toEqual({ anon: false, signed_in: true, server: false });
  });
});
