import { z } from 'zod';
import { body, must, parseRow, query, route } from '@/lib/api/http';
import { findReceipts } from '@/lib/data';
import { booksLater } from '@/lib/month-books';
import { receiptsQuery } from '@/lib/schemas/home';
import { receiptAnswer, receiptInput } from '@/lib/schemas/receipts';

/** "What came in": payments, newest first, found by number, party, reference or a bill they paid. */
export const GET = route(async ({ request, supabase }) => findReceipts(supabase, query(request, receiptsQuery)));

/** A payment from a party, posted by the database exactly as the screen showed it (or refused). */
export const POST = route(async ({ request, supabase }) => {
  const p_payload = await body(request, receiptInput);
  const rows = must(await supabase.rpc('record_receipt', { p_payload }));
  booksLater();
  return parseRow(z.array(receiptAnswer).length(1), rows)[0];
});
