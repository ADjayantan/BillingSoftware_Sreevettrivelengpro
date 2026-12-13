import { body, must, mustAffect, parse, parseRow, route } from '@/lib/api/http';
import { PIN_CODE_COLUMNS } from '@/lib/data';
import { id } from '@/lib/schemas/common';
import { pinCodeInput, pinCodeRow } from '@/lib/schemas/masters';

export const GET = route<{ id: string }>(async ({ supabase, params }) =>
  parseRow(pinCodeRow, must(await supabase.from('pin_codes').select(PIN_CODE_COLUMNS).eq('id', parse(id, params.id)).single())),
);

export const PUT = route<{ id: string }>(async ({ request, supabase, params }) => {
  const input = await body(request, pinCodeInput);
  return parseRow(pinCodeRow, mustAffect(await supabase.from('pin_codes').update(input).eq('id', parse(id, params.id)).select(PIN_CODE_COLUMNS)));
});

export const DELETE = route<{ id: string }>(async ({ supabase, params }) => {
  mustAffect(await supabase.from('pin_codes').delete().eq('id', parse(id, params.id)).select('id'));
  return { deleted: true };
});
