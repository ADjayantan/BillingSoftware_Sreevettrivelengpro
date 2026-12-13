import { z } from 'zod';
import { must, parseRow, route } from '@/lib/api/http';
import type { MetalOptions } from '@/lib/stud-code';

const options = z.object({
  metals: z.array(z.object({ grade: z.string(), letter: z.string(), serial: z.number().int().positive() })),
  sizes: z.array(z.tuple([z.string(), z.string()])),
  names: z.array(z.string()),
  threads: z.array(z.string()),
  hsn: z.array(z.string()),
  gst: z.array(z.string()),
  piece: z.array(z.string()),
  kg: z.array(z.string()),
  next: z.string().regex(/^[A-Z]+$/),
});

export const GET = route(async ({ supabase }): Promise<MetalOptions> =>
  parseRow(options, must(await supabase.rpc('stud_code_options'))));
