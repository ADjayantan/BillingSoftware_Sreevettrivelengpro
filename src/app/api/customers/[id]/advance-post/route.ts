import { z } from 'zod';
import { must, parse, parseRow, route } from '@/lib/api/http';
import { booksLater } from '@/lib/month-books';
import { id } from '@/lib/schemas/common';
import { advanceAnswer } from '@/lib/schemas/receipts';

/** Durga's Advance Post: what is left of the party's payments goes on what it owes, today. */
export const POST = route<{ id: string }>(async ({ supabase, params }) => {
  const rows = must(await supabase.rpc('advance_post', { p_customer_id: parse(id, params.id) }));
  booksLater();
  return parseRow(z.array(advanceAnswer).length(1), rows)[0];
});
