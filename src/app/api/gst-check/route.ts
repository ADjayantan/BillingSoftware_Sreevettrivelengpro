import { body, route } from '@/lib/api/http';
import { lookUpGstin } from '@/lib/gst-lookup';
import { gstAsk } from '@/lib/schemas/gst';
import { signedIn } from '@/lib/signed-in';

/** Verify & Add (specs/gst-verify.md): what the GST office says of a GST No. Sent as a body, to stay out of the logs. */
export const POST = route(async ({ request, supabase }) => {
  const { gstin } = await body(request, gstAsk);
  await signedIn(supabase); // each check is paid for: only for our own people
  return lookUpGstin(gstin);
});
