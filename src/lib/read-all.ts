import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { parseRow } from '@/lib/api/http';

/** What to ask for at a time: Supabase's own "Max rows". */
export const PAGE_ROWS = 1000;

/**
 * Every row a query matches. Supabase cuts each answer at its "Max rows" setting (1000) and says
 * nothing, so one request is never known to be the whole table. Walks by id, which rows added
 * meanwhile cannot shift, and stops only at an empty page: a short one may just be a lower setting.
 */
export async function readAllRows<T extends { id: string }>(
  page: (after: string | null) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.at(-1)?.id ?? null);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

const page = (db: SupabaseClient, table: string, columns: string) => db.from(table).select(columns).order('id').limit(PAGE_ROWS);
/** A request for rows of one table, to narrow with filters. */
export type TableQuery = ReturnType<typeof page>;
type Narrow = (query: TableQuery) => TableQuery;
const every: Narrow = (query) => query;

/** Every row of a table that `narrow` keeps, as `schema` reads it. */
export async function readTable<S extends z.ZodType>(db: SupabaseClient, table: string, columns: string, schema: S, narrow: Narrow = every): Promise<z.output<S>[]> {
  const rows = await readAllRows<{ id: string }>((after) => {
    const query = narrow(page(db, table, columns));
    return (after === null ? query : query.gt('id', after)).overrideTypes<{ id: string }[], { merge: false }>();
  });
  return parseRow(z.array(schema), rows);
}

/** As many ids as fit comfortably into one address. */
const IDS = 100;

/** Every row whose `column` is one of `ids` (and that `narrow` keeps), a hundred ids at a time. */
export async function readTableIn<S extends z.ZodType>(
  db: SupabaseClient, table: string, columns: string, schema: S, column: string, ids: readonly string[], narrow: Narrow = every,
): Promise<z.output<S>[]> {
  const found: z.output<S>[] = [];
  const all = [...new Set(ids)];
  for (let i = 0; i < all.length; i += IDS) {
    const some = all.slice(i, i + IDS);
    found.push(...(await readTable(db, table, columns, schema, (query) => narrow(query.in(column, some)))));
  }
  return found;
}
