import { isAuthRetryableFetchError, isAuthSessionMissingError, isAuthWeakPasswordError, type AuthError } from '@supabase/supabase-js';
import { ApiError, body, route } from '@/lib/api/http';
import { PASS_SAY, passwordProblem } from '@/lib/password-form';
import { passwordChange } from '@/lib/schemas/password';
import { signedIn } from '@/lib/signed-in';

/** Supabase's settings that would ask more than Durga's screen does. Both stay off (Way 1). */
const SETTINGS = new Set(['reauthentication_needed', 'current_password_required', 'current_password_invalid']);

/** Supabase's refusal in our words. Its own message never goes out: it is not easy English, and not ours. */
function refusal(error: AuthError): ApiError {
  if (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500) return new ApiError(503, 'UNAVAILABLE', PASS_SAY.needsInternet);
  // This session was ended: a change of this password on another device ends every other session.
  if (isAuthSessionMissingError(error) || error.code === 'refresh_token_not_found') return new ApiError(401, 'UNAUTHENTICATED', 'Sign in again');
  if (error.status === 429) return new ApiError(429, 'TOO_MANY', PASS_SAY.tooMany);
  if (error.code === 'same_password') return new ApiError(422, 'SAME_PASSWORD', PASS_SAY.same);
  if (isAuthWeakPasswordError(error) || error.code === 'weak_password') return new ApiError(422, 'WEAK_PASSWORD', PASS_SAY.weak);
  if (error.code !== undefined && SETTINGS.has(error.code)) return new ApiError(403, 'NOT_ALLOWED_HERE', PASS_SAY.notHere);
  return new ApiError(400, 'NOT_CHANGED', PASS_SAY.notChanged);
}

/**
 * Durga's Password Change (specs/durga-password-plan.md): the person signed in sets their own new password,
 * the old one not asked (the owner's Way 1). The password goes to Supabase and nowhere else.
 */
export const POST = route(async ({ request, supabase }) => {
  const { password, confirm } = await body(request, passwordChange);
  const problem = passwordProblem(password, confirm);
  if (problem) throw new ApiError(400, problem.code, problem.say);
  await signedIn(supabase); // a former or unlisted person still signed in changes nothing
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw refusal(error);
  return { changed: true };
});
