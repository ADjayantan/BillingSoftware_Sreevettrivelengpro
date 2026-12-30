// Verify & Add (specs/gst-verify.md): a GST No typed, checked with the GST office's own record, and the party
// made from it. The screens' side: our own routes are played by `cloud`, which answers in order and keeps
// what it was asked. Every GST No here is made up (a PAN never has the digits 0000).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GstBar } from '@/app/(app)/customers/gst-bar';
import type { ApiResult } from '@/lib/api-client';
import { addParty, gstPartyDraft, verifiedPartySay, verifyForParty } from '@/lib/gst-add';
import { GST_SAY, gstProblem, verifyGst, type GstFacts } from '@/lib/gst-check';
import { NO_PARTY_DETAILS } from '@/lib/party-details';
import { partyFromGst } from '@/lib/party-form';
import { customerInput, type Customer } from '@/lib/schemas/masters';

const GSTIN = '33AAAFK0000A1ZP';
const facts = (over: Partial<GstFacts> = {}): GstFacts => ({
  gstin: GSTIN, name: 'KAVERI PUMP INDUSTRIES', address: '12/3, Sample Nagar\nCoimbatore - 641004', state: '33', sez: false, since: '2018-07-01', status: 'Active', ...over,
});
const party = (over: Partial<Customer> = {}): Customer => ({
  id: '00000000-0000-4000-8000-000000000001', name: 'KAVERI PUMP INDUSTRIES', gstin: GSTIN, phone: null, state_code: '33', is_sez: false, credit_days: 30,
  address: '12/3, Sample Nagar\nCoimbatore - 641004', opening_balance: '0.00', is_active: true, ...NO_PARTY_DETAILS, party_code: 'K001', gst_date: '2018-07-01', ...over,
});
const ID = '00000000-0000-4000-8000-0000000000aa';

const ok = (data: unknown): ApiResult<never> => ({ ok: true, data: data as never });
const no = (status: number, code: string, message: string, details?: Record<string, unknown>): ApiResult<never> => ({ ok: false, status, code, message, ...(details ? { details } : {}) });
const OFFLINE = no(0, 'OFFLINE', 'No connection. Nothing is lost: try again when the internet is back.');

/** Our routes: these answers, in this order. Asked more often, or left unasked, the test says so. */
function cloud(...answers: ApiResult<never>[]) {
  const asked: { path: string; method: string; json: unknown }[] = [];
  const call = async <T>(path: string, method = 'GET', json?: unknown): Promise<ApiResult<T>> => {
    asked.push({ path, method, json });
    const answer = answers.shift();
    if (!answer) throw new Error(`nobody expected ${method} ${path}`);
    return answer;
  };
  return { asked, call, left: () => answers.length };
}

describe('the line over the Party Master', () => {
  const draw = (over: Partial<Parameters<typeof GstBar>[0]> = {}): string =>
    renderToStaticMarkup(createElement(GstBar, { gstin: '', onGstin: () => undefined, onVerify: () => undefined, onAdd: () => undefined, canAdd: false, busy: false, say: null, ...over }));

  it('has GST No, Verify (Alt+V) and Add (disabled until verified), and says what it is for', () => {
    const html = draw();
    expect(html).toMatch(/<label[^>]*for="p-verify"[^>]*>GST No<\/label>/);
    expect(html).toContain('<u>V</u>erify');
    expect(html).toContain('<u>A</u>dd');
    expect(html).toContain('data-alt="v"'); // the menu bar leaves the letter alone
    expect(html).not.toContain('data-alt="a"');
    expect(html).toContain('Verify the GST No, then press Add to fill the form. Press Save when ready.');
  });

  it('opens Add (Alt+A) once a GST No is verified Active', () => {
    const html = draw({ gstin: GSTIN, canAdd: true, say: verifiedPartySay(facts()) });
    expect(html).toContain('data-alt="v"');
    expect(html).toContain('data-alt="a"');
    expect(html).toContain('KAVERI PUMP INDUSTRIES (Coimbatore - 641004). Press Add to fill the form');
  });

  it('says what came of a check in its place', () => {
    const html = draw({ gstin: GSTIN, say: GST_SAY.notFound });
    expect(html).toContain(GST_SAY.notFound);
    expect(html).toContain('role="status"');
    expect(html).not.toContain('Verify the GST No, then press Add to fill the form. Press Save when ready.');
  });

  it('cannot be pressed twice while it checks', () => {
    const html = draw({ gstin: GSTIN, canAdd: true, busy: true, say: GST_SAY.checking });
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).toMatch(/<input[^>]*readOnly=""/i);
    expect(html).not.toContain('data-alt');
  });
});

describe('the GST No that was typed', () => {
  it('may be checked when every character is right', () => {
    expect(gstProblem(GSTIN)).toBeNull();
    expect(gstProblem('29AAACB0000C1ZP')).toBeNull();
  });

  it.each([
    ['nothing', '', GST_SAY.empty],
    ['14 characters', GSTIN.slice(0, 14), GST_SAY.notValid],
    ['a slip in one', '33AAAFK0000A1ZQ', GST_SAY.notValid],
    ['a state there is not', '99AAACG0000L1ZU', GST_SAY.notValid],
  ])('is refused before anything is asked: %s', (_, typed, say) => {
    expect(gstProblem(typed)).toBe(say);
  });
});

describe('a check (verifyGst)', () => {
  it("asks our own route for the number, however it was typed, and gives the office's facts", async () => {
    const { call, asked } = cloud(ok(facts()));
    expect(await verifyGst(' 33 aaafk 0000 a1zp ', call)).toEqual({ facts: facts() });
    expect(asked).toEqual([{ path: '/api/gst-check', method: 'POST', json: { gstin: GSTIN } }]);
  });

  it('asks nobody about a number that cannot be one', async () => {
    const { call, asked } = cloud();
    expect(await verifyGst('33AAAFK0000A1ZQ', call)).toEqual({ say: GST_SAY.notValid });
    expect(asked).toEqual([]);
  });

  it.each(['Cancelled', 'Suspended', 'Inactive'])('takes no business that is %s', async (status) => {
    const { call } = cloud(ok(facts({ status })));
    expect(await verifyGst(GSTIN, call)).toEqual({ say: `This GST No is ${status}. It is not added` });
  });

  it('says what our route said, and what is missing without the internet', async () => {
    expect(await verifyGst(GSTIN, cloud(no(404, 'GST_NOT_FOUND', GST_SAY.notFound)).call)).toEqual({ say: GST_SAY.notFound });
    expect(await verifyGst(GSTIN, cloud(OFFLINE).call)).toEqual({ say: GST_SAY.needsInternet });
  });
});

describe('the party of a checked GST No', () => {
  it("has the office's name, address, state and date in the Party Master's boxes, the rest as a new party", () => {
    expect(partyFromGst(facts())).toEqual({
      postOffice: '', pincode: '', taluk: '', district: '', partyType: 'ALL', fax: '', website: '',
      code: '', name: 'KAVERI PUMP INDUSTRIES', address: '12/3, Sample Nagar\nCoimbatore - 641004', state: '33', phone: '', mobile: '', email: '', active: true,
      person: '', personMobile: '', gstin: GSTIN, gstDate: '2018-07-01', creditDays: '30', opening: '0', sez: false,
    });
  });

  it('is a party of another state, or an SEZ unit, as the office says', () => {
    expect(partyFromGst(facts({ gstin: '29AAACB0000C1ZP', state: '29' }))).toMatchObject({ state: '29', sez: false });
    expect(partyFromGst(facts({ sez: true }))).toMatchObject({ state: '33', sez: true });
  });
});

describe('Verify, then Add in the Party Master', () => {
  const none = ok({ rows: [], hasMore: false });

  it('Verify checks once, Add drafts and Save sends the completed party without another lookup', async () => {
    const first = cloud(none, ok(facts()));
    const checked = await verifyForParty('33aaafk0000a1zp', first.call);
    expect(checked).toEqual({
      to: 'verified',
      facts: facts(),
      say: 'GST No is Active: KAVERI PUMP INDUSTRIES (Coimbatore - 641004). Press Add to fill the form',
    });
    expect(first.left()).toBe(0);
    expect(first.asked.map(({ path, method }) => `${method} ${path}`)).toEqual([`GET /api/customers?q=${GSTIN}`, 'POST /api/gst-check']);

    if (checked.to !== 'verified') throw new Error('it was to verify');
    const draft = gstPartyDraft(checked.facts);
    expect(draft).toEqual({ form: partyFromGst(facts()), box: 'postOffice', say: GST_SAY.partyFilled });
    expect(first.asked).toHaveLength(2);
    const edited = { ...draft.form, email: 'office@example.test', mobile: '9000000000', creditDays: '45' };
    const saved = party();
    const second = cloud(ok(saved));
    expect(await addParty(edited, ID, [], second.call)).toEqual({
      to: 'party', party: saved, added: true, say: 'Party Code Successfully Saved. And the Party Code is : K001',
    });
    expect(second.left()).toBe(0);
    expect(second.asked.map(({ path, method }) => `${method} ${path}`)).toEqual(['POST /api/customers']);
    // What our route takes: the boxes of the Party Master, under an id of its own (a reply lost on the way makes no second party).
    expect(second.asked[0]?.json).toMatchObject({ id: ID, different_from: [], mobile: edited.mobile, email: edited.email, credit_days: 45 });
    expect(customerInput.parse(second.asked[0]?.json)).toMatchObject({ name: 'KAVERI PUMP INDUSTRIES', gstin: GSTIN, state_code: '33', address: '12/3, Sample Nagar\nCoimbatore - 641004', gst_date: '2018-07-01', party_code: null });
  });

  it('shows the party that has this GST No already on Verify, and spends no check on it', async () => {
    const here = party();
    // The list finds by a part too: only the party with this very number counts.
    const { call, asked } = cloud(ok({ rows: [party({ id: ID, gstin: null, name: `Old ${GSTIN}` }), here], hasMore: false }));
    expect(await verifyForParty(GSTIN, call)).toEqual({ to: 'party', party: here, say: 'This GST No is already in the Party Master: K001 KAVERI PUMP INDUSTRIES' });
    expect(asked).toHaveLength(1);
  });

  it('shows it too when another device was quicker before Save', async () => {
    const here = party({ party_code: 'K009' });
    const { call } = cloud(no(409, 'CUSTOMER_EXISTS', 'This GSTIN is already KAVERI PUMP INDUSTRIES', { existing: here, same_name: true }));
    expect(await addParty(gstPartyDraft(facts()).form, ID, [], call)).toEqual({ to: 'party', party: here, added: false, say: 'This GST No is already in the Party Master: K009 KAVERI PUMP INDUSTRIES' });
  });

  it('asks on Save before saving beside a party with a name like it, then adds it as another', async () => {
    const like = party({ id: '00000000-0000-4000-8000-000000000002', name: 'Kaveri Pumps', gstin: null, party_code: 'K002' });
    const first = cloud(no(409, 'CUSTOMER_SIMILAR', 'Is it one of these customers?', { candidates: [like] }));
    const asked = await addParty(gstPartyDraft(facts()).form, ID, [], first.call);
    expect(asked).toEqual({ to: 'ask', form: partyFromGst(facts()), like: [like.id], candidates: [like] });
    if (asked.to !== 'ask') throw new Error('it was to ask');

    const second = cloud(ok(party()));
    expect(await addParty(asked.form, ID, asked.like, second.call)).toMatchObject({ to: 'party', added: true });
    expect(second.asked).toMatchObject([{ path: '/api/customers', method: 'POST', json: { id: ID, different_from: [like.id] } }]);
  });

  it('keeps those already said to be others when it has to ask again', async () => {
    const like = party({ id: '00000000-0000-4000-8000-000000000003', name: 'Kaveri Pump', party_code: 'K003' });
    const { call } = cloud(no(409, 'CUSTOMER_SIMILAR', 'Is it one of these customers?', { candidates: [like] }));
    expect(await addParty(partyFromGst(facts()), ID, ['one'], call)).toMatchObject({ to: 'ask', like: ['one', like.id] });
  });

  it('fills the boxes and focuses the address when the office gave no address', () => {
    expect(gstPartyDraft(facts({ address: '' }))).toEqual({
      form: partyFromGst(facts({ address: '' })), box: 'address', say: 'GST No is Active. Enter Street/Place Name',
    });
  });

  it('keeps the draft and explains a failed Save', async () => {
    const lost = cloud(OFFLINE);
    expect(await addParty(gstPartyDraft(facts()).form, ID, [], lost.call)).toEqual({ to: 'form', form: partyFromGst(facts()), box: null, say: 'The Party Master needs the internet' });
    const refused = cloud(no(422, 'RULE_BROKEN', 'A GST-registered customer needs an address'));
    expect(await addParty(gstPartyDraft(facts()).form, ID, [], refused.call)).toMatchObject({ to: 'form', box: 'address', say: 'A GST-registered customer needs an address' });
  });

  it('changes nothing and goes back to the GST No when Verify could not check it', async () => {
    expect(await verifyForParty('', cloud().call)).toEqual({ to: 'gst', say: GST_SAY.empty });
    expect(await verifyForParty('33AAAFK0000A1ZQ', cloud().call)).toEqual({ to: 'gst', say: GST_SAY.notValid });
    expect(await verifyForParty(GSTIN, cloud(OFFLINE).call)).toEqual({ to: 'gst', say: 'The Party Master needs the internet' });
    expect(await verifyForParty(GSTIN, cloud(none, no(424, 'GST_SILENT', GST_SAY.silent)).call)).toEqual({ to: 'gst', say: GST_SAY.silent });
    expect(await verifyForParty(GSTIN, cloud(none, ok(facts({ status: 'Cancelled' }))).call)).toEqual({ to: 'gst', say: 'This GST No is Cancelled. It is not added' });
  });
});
