import { z } from 'zod';

/**
 * POST /api/password, Durga's Password Change: the two boxes as typed. Their length is passwordProblem's
 * to judge (8 code points to 72 bytes); this only bounds the body, and trims nothing: a space counts.
 */
export const passwordChange = z.object({
  password: z.string().max(200),
  confirm: z.string().max(200),
});

/** public.signed_in_as() (migration 016): the caller's own row, or none. */
export const signedInRows = z
  .array(z.object({ user_name: z.string().nullable(), user_group: z.string(), email: z.string().nullable() }))
  .max(1);
