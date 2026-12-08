// 015: Durga's short user names (specs/durga-login-plan.md). The sign-in asks the server for
// the e-mail of a name; nobody else may ask, or anyone could collect e-mails by trying names.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, USERS, createTestDb, pgError, queryAs, type Actor } from './harness';

let db: PGlite;

async function email(typed: string | null, actor: Actor = ACTORS.service): Promise<string | null> {
  const [row] = await queryAs<{ r: string | null }>(db, actor, 'select public.login_email($1) as r', [typed]);
  return row!.r;
}

/** What the go-live line does in the SQL editor. */
const giveName = (who: keyof typeof USERS, name: string | null): Promise<unknown> =>
  queryAs(db, ACTORS.sqlEditor, 'update private.app_users set user_name = $1 where user_id = $2', [name, USERS[who].id]);

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

describe("the user names of Durga's Login", () => {
  it('finds the e-mail of an active name, typed any way', async () => {
    for (const typed of ['OWNER', 'owner', '  Owner ']) expect(await email(typed)).toBe(USERS.owner.email);
    expect(await email('office')).toBe(USERS.staff.email);
  });

  it('joins the spaces of a name', async () => {
    await giveName('staff', 'SURESH K');
    try {
      expect(await email('suresh   k')).toBe(USERS.staff.email);
      expect(await email('SURESH\tK')).toBe(USERS.staff.email);
      expect(await email('OFFICE')).toBeNull();
    } finally {
      await giveName('staff', 'OFFICE');
    }
  });

  it('answers null for an unknown, empty, inactive or e-mail-shaped name', async () => {
    for (const typed of ['NOBODY', '', '   ', null, 'FORMER', USERS.owner.email]) expect(await email(typed)).toBeNull();
  });

  it('refuses everyone but the server', async () => {
    for (const actor of [ACTORS.anon, ACTORS.owner, ACTORS.staff, ACTORS.stranger, ACTORS.former]) {
      expect((await pgError(email('OWNER', actor))).code).toBe('42501');
    }
  });

  it.each(['owner', 'A'.repeat(16), 'TWO  SPACES', ' LEAD', 'TRAIL ', 'O-NER', 'ÄBC', ''])(
    "keeps names in Durga's shape: refuses %j",
    async (name) => {
      expect((await pgError(giveName('former', name))).code).toBe('23514');
    },
  );

  it("takes every name in Durga's shape", async () => {
    try {
      for (const name of ['X', 'A'.repeat(15), 'SURESH K 2', '007']) {
        await giveName('former', name);
        const [row] = await queryAs<{ name: string }>(db, ACTORS.sqlEditor, 'select user_name as name from private.app_users where user_id = $1', [USERS.former.id]);
        expect(row!.name).toBe(name);
      }
    } finally {
      await giveName('former', 'FORMER');
    }
  });

  it('gives a name to one person only', async () => {
    expect((await pgError(giveName('staff', 'OWNER'))).code).toBe('23505');
  });

  it('writes a name given into the edit log', async () => {
    await giveName('former', 'OLD STAFF');
    try {
      const [row] = await queryAs<{ before: string; after: string }>(
        db,
        ACTORS.sqlEditor,
        `select old_row ->> 'user_name' as before, new_row ->> 'user_name' as after from private.audit_log
          where table_name = 'private.app_users' and row_id = $1 order by id desc limit 1`,
        [USERS.former.id],
      );
      expect(row).toEqual({ before: 'FORMER', after: 'OLD STAFF' });
    } finally {
      await giveName('former', 'FORMER');
    }
  });

  it('is locked down', async () => {
    const [fn] = await queryAs<{ definer: boolean; config: string[] }>(
      db,
      ACTORS.sqlEditor,
      `select prosecdef as definer, proconfig as config from pg_proc where oid = 'public.login_email(text)'::regprocedure`,
    );
    expect(fn!.definer).toBe(true);
    expect(fn!.config.map((setting) => setting.replace(/"/g, ''))).toEqual(['search_path=']);
    const [can] = await queryAs<Record<string, boolean>>(
      db,
      ACTORS.sqlEditor,
      `select has_function_privilege('anon', 'public.login_email(text)', 'execute') as anon,
              has_function_privilege('authenticated', 'public.login_email(text)', 'execute') as signed_in,
              has_function_privilege('service_role', 'public.login_email(text)', 'execute') as server`,
    );
    expect(can).toEqual({ anon: false, signed_in: false, server: true });
  });
});
