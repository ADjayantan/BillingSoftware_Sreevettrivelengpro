/**
 * Verify & Add in Durga's Party Master (specs/gst-verify.md): the business of a GST No becomes a party at one
 * press. What the screen does with the outcome is its own; no React.
 */
import { api, isDown } from './api-client';
import { cleanGstin } from './customer-form';
import { GST_SAY, gstProblem, verifyGst, type AskCloud } from './gst-check';
import { named, PARTY_SAY, partyBody, partyFromGst, partyProblem, partySaved, refusedBox, type PartyBox, type PartyForm } from './party-form';
import type { Customer } from './schemas/masters';

export type GstAdded =
  /** Nothing changed: back to the GST No. */
  | { to: 'gst'; say: string }
  /** In the Party Master: just added, or there before. */
  | { to: 'party'; party: Customer; added: boolean; say: string }
  /** Its details stand in the boxes, not saved. */
  | { to: 'form'; form: PartyForm; box: PartyBox | null; say: string }
  /** Parties with a name like it (`like`: their ids): the person says whether it is another one. */
  | { to: 'ask'; form: PartyForm; like: string[]; text: string };

const failed = (reply: { code: string; message: string }): string => (isDown(reply) ? PARTY_SAY.needsInternet : reply.message);
const hereAlready = (party: Customer): GstAdded => ({ to: 'party', party, added: false, say: `This GST No is already in the Party Master: ${named(party)}` });

/** `id`: the new party's own, made at the press, so that a reply lost on the way never makes a second party. */
export async function verifyAndAdd(typed: string, id: string, call: AskCloud = api): Promise<GstAdded> {
  const gstin = cleanGstin(typed);
  const problem = gstProblem(gstin);
  if (problem) return { to: 'gst', say: problem };
  // One GST No is one party. Asked first: a check is paid for, and this is not.
  const known = await call<{ rows: Customer[] }>(`/api/customers?q=${gstin}`);
  if (!known.ok) return { to: 'gst', say: failed(known) };
  const holder = known.data.rows.find((party) => party.gstin === gstin);
  if (holder) return hereAlready(holder);

  const checked = await verifyGst(gstin, call);
  if ('say' in checked) return { to: 'gst', say: checked.say };
  const form = partyFromGst(checked.facts);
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
