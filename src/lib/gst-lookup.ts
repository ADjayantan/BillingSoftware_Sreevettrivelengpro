import 'server-only';
import { ApiError } from '@/lib/api/http';
import { GST_SAY, type GstFacts } from '@/lib/gst-check';
import { gstRecord, type GstRecord } from '@/lib/schemas/gst';

/**
 * The GST office's record of a business (specs/gst-verify.md). The GST portal itself answers only a person
 * (it asks for the letters of a picture), so this goes through gstinapi.in, which reads the GST network for
 * each call. A check that finds a business costs one credit; any other is free. To use another service,
 * change this file and schemas/gst.ts.
 */
const SERVICE = 'https://www.gstinapi.in/v1/gstin/';
const TIMEOUT_MS = 15_000;

/** Never 502 to 504: api-client.ts reads those as our own cloud being down, and this says nothing about it. */
const notHere = (code: string, say: string): ApiError => new ApiError(424, code, say);
const silent = (): ApiError => notHere('GST_SILENT', GST_SAY.silent);
const notFound = (): ApiError => new ApiError(404, 'GST_NOT_FOUND', GST_SAY.notFound);

/** What each of the service's refusals means; anything else is its own trouble. */
const REFUSED: Readonly<Record<number, () => ApiError>> = {
  400: notFound, // its own check of the number's shape
  404: notFound,
  401: () => notHere('GST_KEY', GST_SAY.keyRefused),
  403: () => notHere('GST_KEY', GST_SAY.keyRefused),
  402: () => notHere('GST_USED_UP', GST_SAY.usedUp),
  429: () => notHere('GST_BUSY', GST_SAY.tooMany),
};

/** `gstin` already checked (gstAsk): it becomes part of an address. */
export async function lookUpGstin(gstin: string, { env = process.env, fetchImpl = fetch }: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}): Promise<GstFacts> {
  const key = env.GSTIN_API_KEY?.trim();
  if (!key) throw new ApiError(409, 'GST_NOT_SET', GST_SAY.notSet);
  let status: number | 'no answer' = 'no answer';
  let answer: unknown = null;
  try {
    const response = await fetchImpl(`${SERVICE}${gstin}?include=profile`, {
      headers: { 'x-api-key': key, accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error', // a redirect would take the key along
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    answer = await response.json();
  } catch {
    // No answer, or a web page instead of one. Not the library's own words: they may hold the key.
  }
  const facts = status === 200 ? gstFacts(answer, gstin) : null;
  if (facts) return facts;
  // For the logs: the number holds a person's PAN, so it stays out of them.
  console.error('gst check', status);
  throw (typeof status === 'number' && REFUSED[status]?.()) || silent();
}

/** What the record says, as our screens want it; null when it is no record, or another business's. */
export function gstFacts(answer: unknown, asked: string): GstFacts | null {
  const read = gstRecord.safeParse(answer);
  if (!read.success) return null;
  const { data } = read.data;
  // The bill writes M/s. before a name by itself.
  const name = (tidy(data.trade_name) || tidy(data.legal_name)).replace(/^(m\/s\b\.?|messrs\b\.?)\s*/i, '');
  if (data.gstin.trim().toUpperCase() !== asked || name === '') return null;
  return {
    gstin: asked,
    name: name.slice(0, 120).trim(),
    address: addressOf(data),
    state: asked.slice(0, 2),
    sez: /^SEZ\b/i.test(tidy(data.taxpayer_type)),
    since: /^\d{4}-\d{2}-\d{2}(?=T|$)/.exec(tidy(data.registration_date))?.[0] ?? '',
    status: tidy(data.status),
  };
}

/** One line of plain words: 'NA', '-' and '0' (a floor there is not) say nothing. */
function tidy(text: string | null | undefined): string {
  const line = (text ?? '').replace(/&amp;/gi, '&').replace(/[\s\p{Cc}]+/gu, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  return /^(n\.?\/?a\.?|nil|null|none|[-.]+|0+)$/i.test(line) ? '' : line;
}

/** A first line shorter than this takes the next one beside it. */
const ONE_LINE = 45;

/** The address as a bill has it: the house, the road, the town with its PIN code, no place said twice. */
function addressOf({ address, pincode, address_details: parts }: GstRecord): string {
  const said = new Set<string>();
  const once = (...from: (string | null | undefined)[]): string => {
    const kept: string[] = [];
    for (const word of from.flatMap((part) => tidy(part).split(',')).map((one) => one.trim())) {
      if (word === '' || said.has(word.toUpperCase())) continue;
      said.add(word.toUpperCase());
      kept.push(word);
    }
    return kept.join(', ');
  };
  const town = once(parts?.city, parts?.district); // first: the road's line leaves out what stands here
  const house = once(parts?.building_number, parts?.building_name, tidy(parts?.floor).replace(/^\d{1,2}$/, 'Floor $&'));
  const road = once(parts?.street, parts?.landmark, parts?.locality);
  const start = house !== '' && road !== '' && house.length + road.length <= ONE_LINE ? [`${house}, ${road}`] : [house, road];
  const lines = [...start, town].filter(Boolean);
  if (lines.length === 0) lines.push(...[tidy(address)].filter(Boolean));
  const last = lines.pop();
  if (last === undefined) return '';
  const pin = tidy(parts?.pincode) || tidy(pincode);
  return [...lines, pin === '' || last.includes(pin) ? last : `${last} - ${pin}`].join('\n').slice(0, 500);
}
