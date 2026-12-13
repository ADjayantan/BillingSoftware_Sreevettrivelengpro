import { z } from 'zod';
import { body, must, parseRow, query, route } from '@/lib/api/http';
import { listPinCodes, PIN_CODE_COLUMNS } from '@/lib/data';
import { listQuery } from '@/lib/schemas/common';
import { pinCodeInput, pinCodeRow } from '@/lib/schemas/masters';

const directoryQuery = listQuery.extend({ pin: z.string().regex(/^[1-9]\d{5}$/).optional() });

export const GET = route(async ({ request, supabase }) => {
  const { q, page, pin } = query(request, directoryQuery);
  return listPinCodes(supabase, q, page, pin);
});

export const POST = route(async ({ request, supabase }) => {
  const input = await body(request, pinCodeInput);
  return parseRow(pinCodeRow, must(await supabase.from('pin_codes').insert(input).select(PIN_CODE_COLUMNS).single()));
});
