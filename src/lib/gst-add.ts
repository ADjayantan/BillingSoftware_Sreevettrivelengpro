/**
 * Verify, then Add in Durga's Party Master (specs/gst-verify.md): Verify checks a GST No and shows who holds
 * it without changing the books; Add makes a party of the checked record if the person wants it. No React.
 */
import { api, isDown } from './api-client';
import { cleanGstin } from './customer-form';
import { GST_SAY, gstProblem, verifyGst, type AskCloud, type GstFacts } from './gst-check';
import { named, PARTY_SAY, partyBody, partyFromGst, partyProblem, partySaved, refusedBox, type PartyBox, type PartyForm } from './party-form';
import type { Customer } from './schemas/masters';

export type GstChecked =
  /** Nothing changed: back to the GST No. */
  | { to: 'gst'; say: string }
  /** Already in the Party Master: shown, no check spent, nothing to add. */
  | { to: 'party'; party: Customer; say: string }
  /** Active at the GST office: shown at the top, ready for Add if wanted. */
  | { to: 'verified'; facts: GstFacts; say: string };

export type GstAdded =
  /** In the Party Master: just added, or there before. */
  | { to: 'party'; party: Customer; added: boolean; say: string }
  /** Its details stand in the boxes, not saved. */
  | { to: 'form'; form: PartyForm; box: PartyBox | null; say: string }
  /** Parties with a name like it (`like`: their ids): the person says whether it is another one. */
  | { to: 'ask'; form: PartyForm; like: string[]; text: string };

const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? PARTY_SAY.needsInternet : reply.message);
const alreadySay = (party: Customer): string => `This GST No is already in the Party Master: ${named(party)}`;
const hereAlready = (party: Customer): GstAdded => ({ to: 'party', party, added: false, say: alreadySay(party) });

/** What Verify says when the number is Active, before the person decides whether to press Add. */
export function verifiedPartySay({ name, address }: GstFacts): string {
  const place = address.split('\n').map((line) => line.trim()).filter(Boolean).pop() ?? '';
  return `GST No is Active: ${name}${place ? ` (${place})` : ''}. Press Add to save`;
}

/** Step 1 (Verify): checks who holds the GST No, saving nothing. */
export async function verifyForParty(typed: string, call: AskCloud = api): Promise<GstChecked> {
  const gstin = cleanGstin(typed);
  const problem = gstProblem(gstin);
  if (problem) return { to: 'gst', say: problem };
  // One GST No is one party. Asked first: a check is paid for, and this is not.
  const known = await call<{ rows: Customer[] }>(`/api/customers?q=${gstin}`);
  if (!known.ok) return { to: 'gst', say: failed(known) };
  const holder = known.data.rows.find((party) => party.gstin === gstin);
  if (holder) return { to: 'party', party: holder, say: alreadySay(holder) };

  const checked = await verifyGst(gstin, call);
  if ('say' in checked) return { to: 'gst', say: checked.say };
  return { to: 'verified', facts: checked.facts, say: verifiedPartySay(checked.facts) };
}

/** Step 2 (Add): `id` is made at the press, so a reply lost on the way never makes a second party, and no second GST check is spent. */
export async function addVerifiedParty(facts: GstFacts, id: string, call: AskCloud = api): Promise<GstAdded> {
  const form = partyFromGst(facts);
  const missing = partyProblem(form);
  if (missing) return { to: 'form', form, box: missing.box, say: `${GST_SAY.active} ${missing.say}` };
  return addParty(form, id, [], call);
}

/**
 * Saves it as the bill's counter saves a new customer (counter-customer.ts): never beside the same GST No, nor
 * beside a name like it until the person says it is another (`others`: the ids said to be others).
 */
export async function addParty(form: PartyForm, id: string, others: readonly string[], call: AskCloud = api): Promise<GstAdded> {
  const saved = await call<Customer>('/api/customers', 'POST', { ...partyBody(form), id, different_from: others });
  if (saved.ok) return { to: 'party', party: saved.data, added: true, say: `${GST_SAY.active} ${partySaved(saved.data.party_code ?? '')}` };
  const { existing, candidates = [] } = (saved.details ?? {}) as { existing?: Customer; candidates?: Customer[] };
  if (saved.code === 'CUSTOMER_EXISTS' && existing) return hereAlready(existing);
  if (saved.code === 'CUSTOMER_SIMILAR' && candidates.length > 0) {
    return {
      to: 'ask', form, like: [...others, ...candidates.map((party) => party.id)],
      text: `A party with a name like this already Found: ${candidates.map(named).join(', ')}. ${PARTY_SAY.saveAnyway}`,
    };
  }
  return { to: 'form', form, box: refusedBox(saved.message), say: failed(saved) };
}
