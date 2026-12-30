/**
 * Durga's Party Master (specs/durga-party-plan.md, task 3): the screen's state, the checks before
 * Save and Durga's words, spelling corrected. The checks are written out here, as client screens
 * import only the types of the Zod schemas; the routes' customerInput stays the last word. Pure.
 */
import type { GstFacts } from './gst-check';
import { isValidGstin } from './india';
import type { PartyType } from './master-options';
import type { Customer } from './schemas/masters';

export const PARTY_SAY = {
  modified: 'Party Details are Modified Successfully',
  deleteAsk: 'Are you Sure Delete This Entry',
  deleted: 'Party Code Deleted Successfully',
  codeTaken: 'Party Code Already Found',
  samePhone: 'This Phone or Mobile number already Found',
  enterAddress: 'Enter Street/Place Name',
  // StudFlow's own: GST keeps every party a bill was made to; quotes and lots point at it too.
  inUse: 'This party is on bills, quotes, job-work lots or in the Rate Master, so it stays. Choose Mem Mode DE-ACTIVE to stop using it',
  enterName: 'Type the party name',
  findWhat: 'Type a party code or name',
  notFound: 'No party has this code',
  noParties: 'No party found',
  needsInternet: 'The Party Master needs the internet',
  saveAnyway: 'Save it anyway?',
  clearAsk: 'Clear this party? It has not been saved.',
} as const;

/** 'K001 Kongu Pump Works' */
export const named = (party: Customer): string => `${party.party_code ? `${party.party_code} ` : ''}${party.name}`;

export const partySaved = (code: string): string => `Party Code Successfully Saved. And the Party Code is : ${code}`;
export const partyFound = (party: Customer): string => `Found ${named(party)}. Press Edit to change it`;
export const samePhoneAsk = (other: Customer): string => `${PARTY_SAY.samePhone}: ${named(other)}. ${PARTY_SAY.saveAnyway}`;

/** Durga's Start: nothing typed or chosen yet, so New and Find work. */
export const isBlankParty = (form: PartyForm): boolean => {
  const blank = blankParty();
  return (Object.keys(blank) as (keyof PartyForm)[]).every((box) => form[box] === blank[box]);
};

const CODE = /^[A-Z][A-Z0-9]{0,4}$/;

/**
 * What Find does with what was typed and the parties the cloud found for it: the party with that
 * code, else the only one found; otherwise the list shows what was looked for.
 */
export function partyLookup(typed: string, found: readonly Customer[]): { open: Customer } | { list: string; say: string | null } {
  const text = typed.trim();
  const code = found.find((party) => party.party_code === text.toUpperCase());
  const only = found.length === 1 ? found[0] : undefined;
  const open = code ?? only;
  if (open) return { open };
  if (found.length > 0) return { list: text, say: null };
  return { list: text, say: CODE.test(text.toUpperCase()) && /\d/.test(text) ? PARTY_SAY.notFound : PARTY_SAY.noParties };
}

/** The box a refusal of the routes is about, in the order the sentences could be confused. */
const REFUSED: readonly [RegExp, PartyBox][] = [
  [/^Party Code Already Found|^A party code is/, 'code'],
  [/^The state does not match/, 'state'],
  [/needs an address/, 'address'],
  [/^A GST date/, 'gstDate'],
  [/GSTIN/, 'gstin'],
];
export const refusedBox = (message: string): PartyBox | null => REFUSED.find(([words]) => words.test(message))?.[1] ?? null;

/** The boxes of the screen, as typed. */
export interface PartyForm {
  code: string;
  name: string;
  address: string;
  postOffice: string;
  pincode: string;
  taluk: string;
  district: string;
  partyType: PartyType;
  fax: string;
  website: string;
  state: string;
  phone: string;
  mobile: string;
  email: string;
  active: boolean;
  person: string;
  personMobile: string;
  gstin: string;
  gstDate: string;
  creditDays: string;
  opening: string;
  sez: boolean;
}
export type PartyBox = Exclude<keyof PartyForm, 'active' | 'sez'>;

export const blankParty = (): PartyForm => ({
  postOffice: '', pincode: '', taluk: '', district: '', partyType: 'ALL', fax: '', website: '',
  code: '', name: '', address: '', state: '33', phone: '', mobile: '', email: '', active: true,
  person: '', personMobile: '', gstin: '', gstDate: '', creditDays: '30', opening: '0', sez: false,
});

export function partyFromCustomer(party: Customer): PartyForm {
  return {
    code: party.party_code ?? '', name: party.name, address: party.street_place ?? (party.post_office || party.pincode || party.taluk || party.district ? '' : party.address ?? ''),
    postOffice: party.post_office ?? '', pincode: party.pincode ?? '', taluk: party.taluk ?? '', district: party.district ?? '',
    partyType: party.party_type ?? 'ALL', fax: party.fax ?? '', website: party.website ?? '',
    state: party.state_code, phone: party.phone ?? '',
    mobile: party.mobile ?? '', email: party.email ?? '', active: party.is_active, person: party.contact_person ?? '',
    personMobile: party.contact_mobile ?? '', gstin: party.gstin ?? '', gstDate: party.gst_date ?? '', creditDays: String(party.credit_days),
    opening: party.opening_balance, sez: party.is_sez,
  };
}

/** A new party with what the GST office says of its GST No (Verify & Add, specs/gst-verify.md). */
export const partyFromGst = ({ name, address, state, gstin, since, sez }: GstFacts): PartyForm => ({ ...blankParty(), name, address, state, gstin, gstDate: since, sez });

const place = (word: string) => word.trim().toUpperCase().replace(/\s+/g, ' ');

/** Keep legacy street lines intact. A post office and district can share their name. */
export function composePartyAddress(form: PartyForm): string {
  const street = form.address.trim();
  const seen = new Set(street.split(/[,\n]/).map(place));
  const towns = [...new Set([form.postOffice, form.taluk, form.district].map(place))].filter((town) => town && !seen.has(town));
  const pin = form.pincode.trim();
  const locality = [towns.join(', '), pin && !street.endsWith(pin) ? pin : ''].filter(Boolean).join(' - ');
  return [street, locality].filter(Boolean).join('\n');
}

/** What POST and PUT /api/customers take. An empty box is sent empty (cleared); an empty code asks the database for one. */
export function partyBody(form: PartyForm): Record<string, unknown> {
  return {
    name: form.name.trim(), gstin: form.gstin.replace(/\s+/g, '').toUpperCase(), phone: form.phone.trim(), state_code: form.state, is_sez: form.sez,
    credit_days: Number(form.creditDays), address: composePartyAddress(form), opening_balance: form.opening.trim() || '0', is_active: form.active,
    party_code: form.code.trim().toUpperCase(), mobile: form.mobile.trim(), email: form.email.trim(), contact_person: form.person.trim(),
    street_place: form.address.trim(), post_office: place(form.postOffice), pincode: form.pincode.trim(), taluk: place(form.taluk),
    district: place(form.district), party_type: form.partyType, fax: form.fax.trim(), website: form.website.trim(),
    contact_mobile: form.personMobile.trim(), gst_date: form.gstDate,
  };
}

const PHONE = /^\+?[0-9]{10,15}$/;
const phoneOk = (text: string): boolean => text.trim() === '' || PHONE.test(text.trim().replace(/[\s-]/g, ''));

/** The first box, top to bottom, that would be refused, with what to say; null when Save may go. */
export function partyProblem(form: PartyForm): { box: PartyBox; say: string } | null {
  const code = form.code.trim().toUpperCase();
  if (code !== '' && !CODE.test(code)) return { box: 'code', say: 'A party code is a letter and up to 4 more letters or digits, like K001' };
  if (form.name.trim() === '') return { box: 'name', say: PARTY_SAY.enterName };
  if (form.pincode.trim() && !/^[1-9]\d{5}$/.test(form.pincode.trim())) return { box: 'pincode', say: 'Enter a 6-digit PIN code' };
  if (composePartyAddress(form).length > 500) return { box: 'address', say: 'Shorten the full address to 500 characters' };
  const gstin = form.gstin.replace(/\s+/g, '').toUpperCase();
  if (gstin !== '') {
    if (!isValidGstin(gstin)) return { box: 'gstin', say: 'This GSTIN is not valid: check each character' };
    if (!gstin.startsWith(form.state)) return { box: 'state', say: 'The state does not match the first two digits of the GSTIN' };
    // Rule 46: a bill to a registered party shows the address.
    if (form.address.trim() === '') return { box: 'address', say: PARTY_SAY.enterAddress };
  }
  if (!phoneOk(form.phone)) return { box: 'phone', say: 'A phone number has 10 to 15 digits' };
  if (!phoneOk(form.mobile)) return { box: 'mobile', say: 'A mobile number has 10 to 15 digits' };
  const email = form.email.trim();
  if (email !== '' && (email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return { box: 'email', say: 'This e-mail does not look right' };
  if (form.person.trim().length > 60) return { box: 'person', say: 'A name of at most 60 letters' };
  if (!phoneOk(form.personMobile)) return { box: 'personMobile', say: 'A mobile number has 10 to 15 digits' };
  if (form.gstDate !== '' && gstin === '') return { box: 'gstDate', say: 'A GST date needs the GSTIN' };
  if (!/^\d{1,3}$/.test(form.creditDays.trim()) || Number(form.creditDays) > 365) return { box: 'creditDays', say: 'Credit days are 0 to 365' };
  if (!/^-?\d+(\.\d{1,2})?$/.test(form.opening.trim() || '0')) return { box: 'opening', say: 'Type the opening balance in rupees, like 1250.50' };
  return null;
}

/** Ten digits, however typed: '+91 98000-00001' and '9800000001' are one number. */
const tenDigits = (text: string | null): string => (text ?? '').replace(/\D/g, '').slice(-10);

/**
 * A number in Phone No. or Mobile No. that `saved` (the party as the cloud keeps it, null while new)
 * does not have yet. The others were asked about when they were saved; asking again at every
 * Update would only be noise.
 */
const isNew = (saved: Customer | null) => {
  const had = new Set([saved?.phone ?? null, saved?.mobile ?? null].map(tenDigits));
  return (digits: string): boolean => digits.length === 10 && !had.has(digits);
};

/** What to ask the cloud for before Save or Update: each new number, once. */
export const phonesToCheck = (form: PartyForm, saved: Customer | null = null): string[] =>
  [...new Set([form.phone, form.mobile].map(tenDigits).filter(isNew(saved)))];

/** Another party with a new number of this one, in either box: Durga asks before saving. */
export function samePhoneParty(form: PartyForm, others: readonly Customer[], saved: Customer | null): { party: Customer; box: 'phone' | 'mobile' } | null {
  const asked = isNew(saved);
  for (const box of ['phone', 'mobile'] as const) {
    const digits = tenDigits(form[box]);
    if (!asked(digits)) continue;
    const party = others.find((other) => other.id !== saved?.id && [other.phone, other.mobile].some((number) => tenDigits(number) === digits));
    if (party) return { party, box };
  }
  return null;
}
