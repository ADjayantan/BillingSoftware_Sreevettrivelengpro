// Verify & Add (specs/gst-verify.md), the server's side: what is read from the GST service's answer
// (gstinapi.in), and what is said when it gives none. The service itself is played here, in the shape its
// own description gives; every GST No and business is made up.
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { GST_SAY } from '@/lib/gst-check';
import { gstFacts, lookUpGstin } from '@/lib/gst-lookup';

const GSTIN = '33AAAFK0000A1ZP';

/** The service's answer about a business, as its description has it (include=profile). */
const answer = (data: Record<string, unknown> = {}, address_details: Record<string, unknown> | null = {}) => ({
  success: true,
  gstin: GSTIN,
  profile_complete: true,
  credits_remaining: 9,
  data: {
    gstin: GSTIN, legal_name: 'SAMPLE RAMASAMY', trade_name: 'KAVERI PUMP INDUSTRIES', status: 'Active', taxpayer_type: 'Regular', business_constitution: 'Proprietorship',
    registration_date: '2018-07-01', cancellation_date: null, state_code: '33', address: 'SF No. 12/3, Sample Road, Sample Nagar, Coimbatore, Tamil Nadu', city: 'Sample Nagar', pincode: '641004',
    nature_of_business: ['Factory / Manufacturing'], block_status: 'Unblocked', additional_addresses: null,
    ...data,
    address_details: address_details && {
      building_number: 'SF No. 12/3', building_name: 'Kaveri Complex', floor: 'Ground Floor', street: 'Sample Road', landmark: null, locality: 'Sample Nagar, Peelamedu',
      city: 'Coimbatore', district: 'Coimbatore', state: 'Tamil Nadu', pincode: '641004', ...address_details,
    },
  },
});
const read = (data?: Record<string, unknown>, details?: Record<string, unknown> | null) => gstFacts(answer(data, details), GSTIN);

describe("what is read from the GST office's record", () => {
  it('is the name, the address, the state, the date and whether the business is active', () => {
    expect(read()).toEqual({
      gstin: GSTIN, name: 'KAVERI PUMP INDUSTRIES', address: 'SF No. 12/3, Kaveri Complex, Ground Floor\nSample Road, Sample Nagar, Peelamedu\nCoimbatore - 641004',
      state: '33', sez: false, since: '2018-07-01', status: 'Active',
    });
  });

  it.each([null, '', '  ', 'NA', 'N/A', '-'])('takes the legal name when the trade name is %j', (trade_name) => {
    expect(read({ trade_name })?.name).toBe('SAMPLE RAMASAMY');
  });

  it('cleans what a person would not have typed', () => {
    expect(read({ trade_name: '  KAVERI   PUMPS &amp; SPARES,\n' })?.name).toBe('KAVERI PUMPS & SPARES');
    expect(read({ trade_name: 'K'.repeat(140) })?.name).toBe('K'.repeat(120)); // the Party Master's own limit
  });

  it.each(['M/S KAVERI PUMPS', 'M/s. KAVERI PUMPS', 'm/s.KAVERI PUMPS', 'MESSRS KAVERI PUMPS'])('leaves out the M/s. that the bill prints itself: %s', (trade_name) => {
    expect(read({ trade_name })?.name).toBe('KAVERI PUMPS');
  });

  it.each([['0', 'SF No. 12/3, Kaveri Complex'], ['00', 'SF No. 12/3, Kaveri Complex'], ['1', 'SF No. 12/3, Kaveri Complex, Floor 1'], ['1st Floor', 'SF No. 12/3, Kaveri Complex, 1st Floor']])('writes a floor as a person would: %s', (floor, first) => {
    expect(read({}, { floor })?.address.split('\n')[0]).toBe(first);
  });

  it('says no place twice in the address', () => {
    expect(read({}, { building_name: null, floor: '', street: 'Avinashi Road', locality: 'Peelamedu, COIMBATORE', city: 'Coimbatore', district: 'Coimbatore' })?.address).toBe('SF No. 12/3, Avinashi Road, Peelamedu\nCoimbatore - 641004');
    expect(read({}, { building_name: null, floor: null, locality: 'Singanallur', city: 'Singanallur', district: 'Coimbatore' })?.address).toBe('SF No. 12/3, Sample Road\nSinganallur, Coimbatore - 641004');
  });

  it('puts the PIN code after what there is of the address', () => {
    expect(read({}, { city: null, district: null })?.address).toBe('SF No. 12/3, Kaveri Complex, Ground Floor\nSample Road, Sample Nagar, Peelamedu - 641004');
    expect(read({}, { city: null, district: null, pincode: null })?.address).toBe('SF No. 12/3, Kaveri Complex, Ground Floor\nSample Road, Sample Nagar, Peelamedu - 641004');
    expect(read({ pincode: 641004 }, { pincode: 641004 })?.address).toMatch(/Coimbatore - 641004$/);
    expect(read({ pincode: null }, { pincode: null })?.address).toMatch(/Coimbatore$/);
  });

  it('takes the address in one line when it comes in no parts', () => {
    const line = 'SF No. 12/3, Sample Road, Sample Nagar, Coimbatore, Tamil Nadu';
    expect(read({}, null)?.address).toBe(`${line} - 641004`);
    const empty = { building_number: null, building_name: null, floor: null, street: null, landmark: null, locality: null, city: null, district: null, pincode: null };
    expect(read({}, empty)?.address).toBe(`${line} - 641004`);
    expect(read({ address: `${line}, 641004` }, null)?.address).toBe(`${line}, 641004`);
    expect(read({ address: null }, null)?.address).toBe('');
  });

  it.each(['SEZ Unit', 'SEZ Developer', 'sez unit'])('knows an SEZ by the kind of taxpayer: %s', (taxpayer_type) => {
    expect(read({ taxpayer_type })?.sez).toBe(true);
  });

  it('leaves out a date that is none', () => {
    expect(read({ registration_date: null })?.since).toBe('');
    expect(read({ registration_date: '01/07/2018' })?.since).toBe('');
    expect(read({ registration_date: '2018-07-01T00:00:00.000Z' })?.since).toBe('2018-07-01');
  });

  it("takes the state from the number itself, and never another business's record", () => {
    expect(read({ state_code: '29' })?.state).toBe('33');
    expect(read({ gstin: '29AAACB0000C1ZP' })).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['words', 'down for repair'],
    ['no record', { success: true }],
    ['no status', answer({ status: null })],
    ['no name at all', answer({ trade_name: null, legal_name: '' })],
  ])('is nothing when the answer is not a record: %s', (_, said) => {
    expect(gstFacts(said, GSTIN)).toBeNull();
  });
});

describe('asking the service', () => {
  const KEY = 'sample-gst-key-0001';
  const env = { NODE_ENV: 'test' as const, GSTIN_API_KEY: ` ${KEY} ` };
  let spies: MockInstance[] = [];
  beforeEach(() => {
    spies = (['log', 'info', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
  });
  afterEach(() => {
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toContain(KEY);
    expect(logged).not.toContain(GSTIN); // the PAN of a person is inside it
    for (const spy of spies) spy.mockRestore();
  });

  const service = (status: number, json: unknown) => vi.fn<typeof fetch>(async () => new Response(typeof json === 'string' ? json : JSON.stringify(json), { status }));
  const refusal = async (fetchImpl: typeof fetch, using: NodeJS.ProcessEnv = env): Promise<{ status?: number; code?: string; message?: string }> =>
    lookUpGstin(GSTIN, { env: using, fetchImpl }).then(() => ({}), (error: { status: number; code: string; message: string }) => ({ status: error.status, code: error.code, message: error.message }));

  it('sends our key to the service alone, and waits no longer than a person would', async () => {
    const fetchImpl = service(200, answer());
    expect(await lookUpGstin(GSTIN, { env, fetchImpl })).toMatchObject({ name: 'KAVERI PUMP INDUSTRIES', status: 'Active' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`https://www.gstinapi.in/v1/gstin/${GSTIN}?include=profile`);
    expect(init?.headers).toEqual({ 'x-api-key': KEY, accept: 'application/json' });
    expect(init).toMatchObject({ redirect: 'error', cache: 'no-store' }); // a redirect would carry the key elsewhere
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([{}, { GSTIN_API_KEY: '' }, { GSTIN_API_KEY: '  ' }])('asks nothing until the key is there: %j', async (keys) => {
    const fetchImpl = service(200, answer());
    expect(await refusal(fetchImpl, { NODE_ENV: 'test', ...keys })).toEqual({ status: 409, code: 'GST_NOT_SET', message: GST_SAY.notSet });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [400, 404, 'GST_NOT_FOUND', GST_SAY.notFound],
    [404, 404, 'GST_NOT_FOUND', GST_SAY.notFound],
    [401, 424, 'GST_KEY', GST_SAY.keyRefused],
    [403, 424, 'GST_KEY', GST_SAY.keyRefused],
    [402, 424, 'GST_USED_UP', GST_SAY.usedUp],
    [429, 424, 'GST_BUSY', GST_SAY.tooMany],
    [500, 424, 'GST_SILENT', GST_SAY.silent],
    [502, 424, 'GST_SILENT', GST_SAY.silent],
  ])('says in our words what its %d means', async (said, status, code, message) => {
    expect(await refusal(service(said, { success: false, error: 'THE SERVICE SAYS' }))).toEqual({ status, code, message });
  });

  it.each([
    ['is not a record', service(200, { success: true })],
    ['is a web page', service(200, '<html>Just a moment…</html>')],
    ['is of another business', service(200, answer({ gstin: '29AAACB0000C1ZP' }))],
    ['never comes', vi.fn<typeof fetch>(async () => { throw new TypeError(`fetch failed ${KEY}`); })],
    ['takes too long', vi.fn<typeof fetch>(async () => { throw new DOMException('The operation timed out', 'TimeoutError'); })],
  ])('says the check is not answering when its answer %s', async (_, fetchImpl) => {
    expect(await refusal(fetchImpl)).toEqual({ status: 424, code: 'GST_SILENT', message: GST_SAY.silent });
  });
});
