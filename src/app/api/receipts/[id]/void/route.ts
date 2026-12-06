import { z } from 'zod';
import { body, must, parse, parseRow, route } from '@/lib/api/http';
import { booksLater } from '@/lib/month-books';
import { id } from '@/lib/schemas/common';
import { voidInput } from '@/lib/schemas/invoices';
import { deletedReceipt } from '@/lib/schemas/receipts';

/** The owner deletes a whole payment, with a reason: every bill it paid owes again (the database checks who asks). */
export const POST = route<{ id: string }>(async ({ request, supabase, params }) => {
  const { reason } = await body(request, voidInput);
  const rows = must(await supabase.rpc('void_receipt', { p_receipt_id: parse(id, params.id), p_reason: reason }));
  booksLater();
  return parseRow(z.array(deletedReceipt).length(1), rows)[0];
});
