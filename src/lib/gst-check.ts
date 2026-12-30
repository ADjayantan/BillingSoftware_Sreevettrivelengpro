/**
 * Verify & Add (specs/gst-verify.md): a GST No checked with the GST office's own record. The Party Master
 * (gst-add.ts) and the Company page ask through here; the answer comes from our own route, never from the
 * service itself, whose key stays on the server. No React.
 */
import { api, isDown, type ApiResult } from './api-client';
import { cleanGstin } from './customer-form';
import { GST_STATES, isValidGstin } from './india';

export const GST_SAY = {
  hint: 'Verify the GST No, then press Add to fill the form. Press Save when ready.',
  partyFilled: 'Details filled. Check or edit them, then press Save.',
  empty: 'Type the GST No',
  notValid: 'This GST No is not valid: check each character',
  checking: 'Checking the GST No…',
  active: 'GST No is Active.',
  notFound: 'No business has this GST No',
  needsInternet: 'The GST check needs the internet',
  silent: 'The GST check is not answering. Try again in a minute',
  tooMany: 'Too many GST checks at once. Try again in a minute',
  // For the owner to put right: the key in Vercel's settings (GSTIN_API_KEY), or what is left to spend.
  notSet: 'The GST check is not switched on yet',
  keyRefused: 'The GST check does not take our key. Tell the owner',
  usedUp: 'The GST checks are used up. Tell the owner: more can be bought on gstinapi.in',
  // The Company page.
  companyHint: 'Type your own GST No: Verify checks it first, then Add fills the boxes below',
  ownState: 'Our own GST No starts with 33 (Tamil Nadu)',
  companyFilled: 'Added to the boxes below. Check them, then press Save company',
} as const;

/** What the GST office says of a business: the answer of POST /api/gst-check. */
export interface GstFacts {
  gstin: string;
  /** The name it trades under, else its legal one. */
  name: string;
  /** On the lines of a bill; '' when the office gave none. */
  address: string;
  /** The GST state code: '33'. */
  state: string;
  sez: boolean;
  /** The day of its registration, '2018-07-01'; '' when not known. */
  since: string;
  /** In the office's own word: Active, Cancelled, Suspended. */
  status: string;
}

/** `api`, or what stands in for it in the tests. */
export type AskCloud = <T>(path: string, method?: string, json?: unknown) => Promise<ApiResult<T>>;

/** Why this number is not worth a check; null when it is. `gstin` as cleanGstin gives it. */
export function gstProblem(gstin: string): string | null {
  if (gstin === '') return GST_SAY.empty;
  return isValidGstin(gstin) && gstin.slice(0, 2) in GST_STATES ? null : GST_SAY.notValid;
}

/** The office's facts about an active business, or what to say instead. */
export async function verifyGst(typed: string, call: AskCloud = api): Promise<{ facts: GstFacts } | { say: string }> {
  const gstin = cleanGstin(typed);
  const problem = gstProblem(gstin);
  if (problem) return { say: problem };
  const reply = await call<GstFacts>('/api/gst-check', 'POST', { gstin });
  if (!reply.ok) return { say: isDown(reply) ? GST_SAY.needsInternet : reply.message };
  // A bill to a cancelled number gives its buyer no tax back: a person adds such a party by hand, knowingly.
  if (!/^active$/i.test(reply.data.status)) return { say: `This GST No is ${reply.data.status}. It is not added` };
  return { facts: reply.data };
}
