import { route } from '@/lib/api/http';
import { signedIn } from '@/lib/signed-in';

/** Durga's Password Change, its User Details box (specs/durga-password-plan.md): who is signed in. */
export const GET = route(async ({ supabase }) => signedIn(supabase));
