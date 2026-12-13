// 012: Durga's Party Master. A party code from the database for every customer (the first letter
// of the name and 3 digits; a person may type the party's Durga code instead), and Durga's contact
// fields (specs/durga-party-plan.md).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ACTORS, createTestDb, migrationFiles, pgError, queryAs, type Actor } from './harness';

interface Party {
  id: string;
  name: string;
  party_code: string;
  search_text: string;
}

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

async function insert(facts: Record<string, unknown>, actor: Actor = ACTORS.staff, on: PGlite = db): Promise<Party> {
  const names = Object.keys(facts);
  const rows = await queryAs<Party>(
    on,
    actor,
    `insert into public.customers (${names.join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')})
     returning id, name, party_code, search_text`,
    Object.values(facts),
  );
  return rows[0]!;
}
const edit = async (id: string, set: string, params: unknown[] = []): Promise<Party> =>
  (await queryAs<Party>(db, ACTORS.staff, `update public.customers set ${set} where id = $1 returning id, name, party_code, search_text`, [id, ...params]))[0]!;

describe('party code', () => {
  it('is the first letter of the name and the next number for that letter', async () => {
    const kaveri = await insert({ name: 'Kaveri Bolts' });
    const kalyan = await insert({ name: 'kalyan nuts' });
    const annai = await insert({ name: 'Annai Tools' });
    expect([kaveri.party_code, kalyan.party_code, annai.party_code]).toEqual(['K001', 'K002', 'A001']);
  });

  it('takes a Durga code typed by a person, in capitals, and counts on after it', async () => {
    const durga = await insert({ name: 'Thangam Steels', party_code: ' t012 ' });
    const next = await insert({ name: 'Tirupur Fasteners' });
    expect([durga.party_code, next.party_code]).toEqual(['T012', 'T013']);
  });

  it('gives a code when the code is left empty', async () => {
    expect((await insert({ name: 'Uma Engineering', party_code: '  ' })).party_code).toBe('U001');
  });

  it('never repeats a code', async () => {
    await insert({ name: 'Ganga Engineering', party_code: 'G005' });
    expect((await pgError(insert({ name: 'Gokul Tools', party_code: 'g005' }))).code).toBe('23505');
  });

  it('refuses a code not shaped like a code', async () => {
    for (const bad of ['5K01', 'K00001', 'K-01', 'Ä001']) {
      expect((await pgError(insert({ name: `Bad ${bad}`, party_code: bad }))).code, bad).toBe('23514');
    }
  });

  it('gives a name that does not start with a letter the letter P', async () => {
    expect((await insert({ name: '3M Fasteners' })).party_code).toMatch(/^P\d{3}$/);
  });

  it('keeps its code when the name changes, and when an update says nothing of it', async () => {
    const lakshmi = await insert({ name: 'Lakshmi Tools' });
    expect((await edit(lakshmi.id, "name = 'Sri Lakshmi Tools'")).party_code).toBe(lakshmi.party_code);
    expect((await edit(lakshmi.id, 'party_code = null')).party_code).toBe(lakshmi.party_code);
  });

  it('may be changed by a person to the Durga code, which never repeats either', async () => {
    const vel = await insert({ name: 'Vel Fasteners' });
    expect((await edit(vel.id, 'party_code = $2', ['v021'])).party_code).toBe('V021');
    const other = await insert({ name: 'Vasan Bolts' });
    expect((await pgError(edit(other.id, 'party_code = $2', ['V021']))).code).toBe('23505');
  });

  it('counts past 999 with four digits', async () => {
    await insert({ name: 'Zenith Studs', party_code: 'Z999' });
    expect((await insert({ name: 'Zeal Tools' })).party_code).toBe('Z1000');
  });

  it('is found by the search, with the name, the phone, the mobile and the GSTIN', async () => {
    const yamuna = await insert({ name: 'Yamuna Tools', phone: '04220000000', mobile: '9800000004' });
    expect(yamuna.search_text).toBe(`${yamuna.party_code} YAMUNA TOOLS 04220000000 9800000004`);
  });
});

describe("Durga's contact fields", () => {
  it('takes a mobile, an e-mail, a contact person with their mobile, and a GST date with a GSTIN', async () => {
    const rows = await queryAs<Record<string, unknown>>(
      db,
      ACTORS.staff,
      `insert into public.customers (name, gstin, state_code, address, mobile, email, contact_person, contact_mobile, gst_date)
       values ('Bharani Castings', '33AABCM1234F1Z4', '33', 'Coimbatore', '+919800000005', 'accounts@example.com', 'R. Senthil', '9800000006', '2018-07-01')
       returning mobile, email, contact_person, contact_mobile, gst_date::text`,
    );
    expect(rows).toEqual([{ mobile: '+919800000005', email: 'accounts@example.com', contact_person: 'R. Senthil', contact_mobile: '9800000006', gst_date: '2018-07-01' }]);
  });

  it('refuses a mobile or an e-mail not shaped like one, and a GST date without a GSTIN', async () => {
    for (const [column, value] of [['mobile', '98000'], ['contact_mobile', 'call me'], ['email', 'no-at-sign'], ['email', 'two@@example.com'], ['contact_person', '   '], ['gst_date', '2018-07-01']]) {
      expect((await pgError(insert({ name: `Wrong ${column}`, [column as string]: value }))).code, `${column} ${value}`).toBe('23514');
    }
  });
});

describe('who may', () => {
  it('is everyone on the staff, as for any customer; nobody signed out', async () => {
    expect((await insert({ name: 'Owner Made' }, ACTORS.owner)).party_code).toBe('O001');
    expect((await pgError(insert({ name: 'Nobody' }, ACTORS.anon))).code).toBe('42501');
  });
});

describe('012 on a database in use', () => {
  it('gives every customer a code in the order they were made, changes nothing else, and still takes a customer saved the old way', async () => {
    const live = await createTestDb({ upTo: '011' });
    try {
      // PGlite can stamp consecutive inserts in one millisecond. Match 012's id tie-breaker.
      await live.exec(`insert into public.customers (id, name, phone) values ('00000000-0000-4000-8100-000000000001', 'Kongu Pump Works', '9800000007')`);
      await live.exec(`insert into public.customers (id, name) values ('00000000-0000-4000-8100-000000000002', 'Annai Tools')`);
      await live.exec(`insert into public.customers (id, name) values ('00000000-0000-4000-8100-000000000003', 'Kaveri Bolts')`);
      const rows = async () => (await live.query<Record<string, unknown>>('select * from public.customers order by created_at, id')).rows;
      const old = await rows();

      const party = migrationFiles().find(({ name }) => name.startsWith('012'));
      expect(party).toBeDefined();
      await live.exec(`set role supabase_postgres; ${party?.sql ?? ''}; reset role;`);

      const now = await rows();
      expect(now.map((row) => row.party_code)).toEqual(['K001', 'A001', 'K002']);
      now.forEach((row, i) => {
        const { party_code: _code, search_text: _search, mobile, email, contact_person, contact_mobile, gst_date, ...rest } = row;
        const { search_text: _oldSearch, ...before } = old[i]!;
        expect(_search).toBe(_code + ' ' + _oldSearch);
        expect(rest).toEqual(before);
        expect([mobile, email, contact_person, contact_mobile, gst_date]).toEqual([null, null, null, null, null]);
      });
      expect(now[0]!.search_text).toBe('K001 KONGU PUMP WORKS 9800000007');

      // What the version before this one sends: no code, no new fields.
      const saved = await insert({ name: 'Kalyan Nuts', state_code: '33', credit_days: 30, is_active: true }, ACTORS.staff, live);
      expect(saved.party_code).toBe('K003');
    } finally {
      await live.close();
    }
  });
});
