// Durga's Party Master: the screen's state, its checks before Save and Durga's words
// (specs/durga-party-plan.md, task 3).
import { describe, expect, it } from 'vitest';
import {
  blankParty, isBlankParty, PARTY_SAY, partyBody, partyFound, partyFromCustomer, partyLookup, partyProblem, partySaved, phonesToCheck, refusedBox,
  samePhoneAsk, samePhoneParty, type PartyForm,
} from '@/lib/party-form';
import { NO_PARTY_DETAILS } from '@/lib/party-details';
import { customerInput, type Customer } from '@/lib/schemas/masters';

const GSTIN = '33AABCM1234F1Z4';
const kongu: Customer = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Kongu Pump Works', gstin: GSTIN, phone: '04220000000', state_code: '33', is_sez: false,
  credit_days: 45, address: 'SF No. 112, Avinashi Road, Coimbatore - 641004', opening_balance: '1250.50', is_active: true,
  ...NO_PARTY_DETAILS, party_code: 'K001', mobile: '9800000001', email: 'accounts@example.com', contact_person: 'R. Senthil', contact_mobile: '9800000002', gst_date: '2018-07-01',
};
const typed = (change: Partial<PartyForm>): PartyForm => ({ ...blankParty(), name: 'Periyar Tools', ...change });

describe("Durga's words, spelling corrected", () => {
  it('names the code a new party was given, and the party found', () => {
    expect(partySaved('P001')).toBe('Party Code Successfully Saved. And the Party Code is : P001');
    expect(partyFound(kongu)).toBe('Found K001 Kongu Pump Works. Press Edit to change it');
  });

  it("asks and answers as Durga's Party Master does", () => {
    expect(PARTY_SAY).toMatchObject({
      modified: 'Party Details are Modified Successfully',
      deleteAsk: 'Are you Sure Delete This Entry',
      deleted: 'Party Code Deleted Successfully',
      codeTaken: 'Party Code Already Found',
      samePhone: 'This Phone or Mobile number already Found',
      enterAddress: 'Enter Street/Place Name',
    });
  });

  // Bills, quotes and job-work lots all point at a customer (001, 011): any of them keeps it.
  it('says what keeps a party that is in use, in easy English', () => {
    expect(PARTY_SAY.inUse).toBe('This party is on bills, quotes, job-work lots or in the Rate Master, so it stays. Choose Mem Mode DE-ACTIVE to stop using it');
  });

  it('names the other party with the same number, then asks', () => {
    expect(samePhoneAsk(kongu)).toBe('This Phone or Mobile number already Found: K001 Kongu Pump Works. Save it anyway?');
  });

  it('asks before a typed party is cleared, as the bill does', () => {
    expect(PARTY_SAY.clearAsk).toBe('Clear this party? It has not been saved.');
  });
});

describe('Start and New', () => {
  it('is Start until something is typed or chosen', () => {
    expect(isBlankParty(blankParty())).toBe(true);
    expect(isBlankParty({ ...blankParty(), name: 'P' })).toBe(false);
    expect(isBlankParty({ ...blankParty(), state: '29' })).toBe(false);
    expect(isBlankParty({ ...blankParty(), active: false })).toBe(false);
  });
});

describe('Find', () => {
  const annai: Customer = { ...kongu, id: '00000000-0000-4000-8000-000000000002', name: 'Annai Tools', party_code: 'A001' };

  it('opens the party whose code was typed, however it was typed', () => {
    expect(partyLookup(' k001 ', [annai, kongu])).toEqual({ open: kongu });
  });

  it('opens the only party a name finds', () => {
    expect(partyLookup('kongu', [kongu])).toEqual({ open: kongu });
  });

  it('lists the parties when a name finds more than one', () => {
    expect(partyLookup('works', [annai, kongu])).toEqual({ list: 'works', say: null });
  });

  it('says what was not found: a code, or a party', () => {
    expect(partyLookup('K009', [])).toEqual({ list: 'K009', say: 'No party has this code' });
    expect(partyLookup('zebra traders', [])).toEqual({ list: 'zebra traders', say: 'No party found' });
  });
});

describe('the cursor after a refusal', () => {
  it.each([
    ['Party Code Already Found', 'code'],
    ['A party code is a letter and up to 4 more letters or digits, like K001', 'code'],
    ['The state does not match the GSTIN', 'state'],
    ['A GST-registered customer needs an address', 'address'],
    ['A GST date needs the GSTIN', 'gstDate'],
    ['Another customer already has this GSTIN', 'gstin'],
    ['Something went wrong. Try again.', null],
  ] as const)('goes to the box the database refused: %s', (message, box) => {
    expect(refusedBox(message)).toBe(box);
  });
});

describe('the screen and the customer', () => {
  it('shows a customer in the boxes and sends back what the routes take', () => {
    const form = partyFromCustomer(kongu);
    expect(form).toMatchObject({ code: 'K001', name: 'Kongu Pump Works', mobile: '9800000001', person: 'R. Senthil', gstDate: '2018-07-01', creditDays: '45', opening: '1250.50', active: true });
    const body = partyBody(form);
    expect(customerInput.parse(body)).toMatchObject({
      name: 'Kongu Pump Works', gstin: GSTIN, phone: '04220000000', state_code: '33', credit_days: 45, address: kongu.address, opening_balance: '1250.50',
      is_active: true, party_code: 'K001', mobile: '9800000001', email: 'accounts@example.com', contact_person: 'R. Senthil', contact_mobile: '9800000002', gst_date: '2018-07-01',
    });
  });

  it('sends an empty box as cleared, and an empty code for the database to give one', () => {
    const body = customerInput.parse(partyBody(typed({})));
    expect(body).toMatchObject({ party_code: null, mobile: null, email: null, contact_person: null, contact_mobile: null, gst_date: null, gstin: null, address: null });
  });
});

describe('the checks before Save', () => {
  it('passes a party with a name and nothing wrong', () => {
    expect(partyProblem(typed({}))).toBeNull();
    expect(partyProblem(partyFromCustomer(kongu))).toBeNull();
  });

  it.each([
    [{ name: '  ' }, 'name'],
    [{ code: '5K01' }, 'code'],
    [{ gstin: '33AABCM1234F1Z9' }, 'gstin'],
    [{ gstin: '29AACCB5678G1ZD', state: '33', address: 'Bengaluru' }, 'state'],
    [{ mobile: '98000' }, 'mobile'],
    [{ personMobile: 'call me' }, 'personMobile'],
    [{ phone: '12' }, 'phone'],
    [{ email: 'no-at-sign' }, 'email'],
    [{ gstDate: '2018-07-01' }, 'gstDate'],
    [{ creditDays: '400' }, 'creditDays'],
    [{ opening: 'ten' }, 'opening'],
  ] as const)('puts the cursor on the wrong box: %j', (change, box) => {
    expect(partyProblem(typed(change))?.box).toBe(box);
  });

  it("asks for the address of a GST-registered party in Durga's words (Rule 46: the bill shows it)", () => {
    expect(partyProblem(typed({ gstin: GSTIN }))).toEqual({ box: 'address', say: 'Enter Street/Place Name' });
  });
});

describe('the same phone or mobile', () => {
  const others: Customer[] = [kongu, { ...kongu, id: '00000000-0000-4000-8000-000000000002', name: 'Annai Tools', party_code: 'A001', phone: null, mobile: '9800000009' }];

  it('finds another party with that number, in either box, however it is typed', () => {
    expect(samePhoneParty(typed({ mobile: '+91 98000 00009' }), others, null)?.party.name).toBe('Annai Tools');
    expect(samePhoneParty(typed({ phone: '98000-00001' }), others, null)?.party.name).toBe('Kongu Pump Works');
  });

  // After "No", the cursor goes to the number to change.
  it('names the box that holds the number already found', () => {
    expect(samePhoneParty(typed({ mobile: '9800000009' }), others, null)?.box).toBe('mobile');
    expect(samePhoneParty(typed({ phone: '98000 00009', mobile: '9811111111' }), others, null)?.box).toBe('phone');
    expect(samePhoneParty(typed({ phone: '9811111111', mobile: '98000 00001' }), others, null)?.box).toBe('mobile');
  });

  it('does not count the party itself, nor an empty box', () => {
    expect(samePhoneParty(partyFromCustomer(kongu), others, kongu)).toBeNull();
    // The cloud may already hold the party's new number (changed on another PC): still not another party.
    expect(samePhoneParty({ ...partyFromCustomer(kongu), mobile: '9800000077' }, [{ ...kongu, mobile: '9800000077' }], kongu)).toBeNull();
    expect(samePhoneParty(typed({}), others, null)).toBeNull();
  });

  // Asked once: a number agreed to at Save is not asked about again when, say, Mem Mode changes.
  it('on Update asks only about a number the party did not have', () => {
    const sample: Customer = { ...kongu, id: '00000000-0000-4000-8000-000000000003', name: 'Sample Traders', party_code: 'S003', phone: null, mobile: '9800000009' };
    const saved = partyFromCustomer(sample);
    expect(samePhoneParty({ ...saved, active: false }, others, sample)).toBeNull();
    expect(phonesToCheck({ ...saved, active: false }, sample)).toEqual([]);
    // Moved from Mobile No. to Phone No.: still the same number.
    expect(phonesToCheck({ ...saved, phone: '98000 00009', mobile: '' }, sample)).toEqual([]);
    // Typed in Edit: asked about, in its own box.
    expect(phonesToCheck({ ...saved, phone: '98000 00001' }, sample)).toEqual(['9800000001']);
    expect(samePhoneParty({ ...saved, mobile: '98000 00001' }, others, sample)).toMatchObject({ party: { name: 'Kongu Pump Works' }, box: 'mobile' });
  });

  // The cloud keeps a phone as digits ('+919800000001'), so its last ten digits find it in either box.
  it('looks for each number once, by its last ten digits', () => {
    expect(phonesToCheck(typed({ phone: '0422 0000000', mobile: '+91 98000 00001' }))).toEqual(['4220000000', '9800000001']);
    expect(phonesToCheck(typed({ phone: '98000-00001', mobile: '9800000001' }))).toEqual(['9800000001']);
    expect(phonesToCheck(typed({ phone: '12' }))).toEqual([]);
  });
});

it('keeps a legacy street intact and composes the saved address once across edits', () => {
  const form = { ...blankParty(), name: 'Sample Buyer', address: 'Sample Street', pincode: '644001', postOffice: 'east', taluk: 'East', district: 'Test' };
  const saved = customerInput.parse(partyBody(form));
  expect(saved.address).toBe('Sample Street\nEAST, TEST - 644001');
  expect(saved.street_place).toBe('Sample Street');
  expect(partyBody(partyFromCustomer({ ...kongu, address: saved.address, street_place: form.address, post_office: form.postOffice, pincode: form.pincode, taluk: form.taluk, district: form.district }))).toMatchObject({ address: saved.address });
  expect(partyProblem({ ...form, pincode: '000000' })?.box).toBe('pincode');
  expect(partyProblem({ ...form, address: 'a'.repeat(499) })?.box).toBe('address');
});
