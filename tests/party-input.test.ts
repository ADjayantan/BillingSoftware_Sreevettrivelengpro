// Durga's Party Master fields on a customer, as the routes take and give them
// (specs/durga-party-plan.md, migration 012).
import { describe, expect, it } from 'vitest';
import { customerInput, customerRow } from '@/lib/schemas/masters';

const base = { name: 'Kongu Pump Works', state_code: '33', credit_days: 30 };
const NEW = ['party_code', 'mobile', 'email', 'contact_person', 'contact_mobile', 'gst_date'] as const;

describe('a customer as sent', () => {
  it('leaves out what was not sent, so a save from a screen without the new fields keeps them', () => {
    const parsed = customerInput.parse(base);
    for (const key of NEW) expect(parsed, key).not.toHaveProperty(key);
  });

  it('clears a field sent empty, and asks the database for a code when the code is empty', () => {
    const parsed = customerInput.parse({ ...base, party_code: '', mobile: '', email: '', contact_person: '', contact_mobile: '', gst_date: null });
    expect(parsed).toMatchObject({ party_code: null, mobile: null, email: null, contact_person: null, contact_mobile: null, gst_date: null });
  });

  it('takes a typed Durga code in capitals, and a mobile with the spaces people type', () => {
    const parsed = customerInput.parse({ ...base, party_code: ' k012 ', mobile: '98000 00001', contact_mobile: '+91 98000-00002' });
    expect(parsed).toMatchObject({ party_code: 'K012', mobile: '9800000001', contact_mobile: '+919800000002' });
  });

  it('says which field is wrong: a code, a mobile or an e-mail not shaped like one, a GST date without a GSTIN', () => {
    const wrong = (extra: Record<string, unknown>): string | undefined => customerInput.safeParse({ ...base, ...extra }).error?.issues[0]?.path.join('.');
    expect(wrong({ party_code: '5K01' })).toBe('party_code');
    expect(wrong({ party_code: 'K00001' })).toBe('party_code');
    expect(wrong({ mobile: '98000' })).toBe('mobile');
    expect(wrong({ email: 'no-at-sign' })).toBe('email');
    expect(wrong({ gst_date: '2018-07-01' })).toBe('gst_date');
  });
});

describe('a customer as read', () => {
  it('reads the new fields, and a copy saved on a PC before 012 as empty', () => {
    const old = { id: '00000000-0000-4000-8000-000000000001', name: 'Old', gstin: null, phone: null, state_code: '33', is_sez: false, credit_days: 30, address: null, opening_balance: '0.00', is_active: true };
    expect(customerRow.parse(old)).toMatchObject({ party_code: null, mobile: null, email: null, contact_person: null, contact_mobile: null, gst_date: null });
    expect(customerRow.parse({ ...old, party_code: 'K001', mobile: '9800000001', gst_date: '2018-07-01' })).toMatchObject({ party_code: 'K001', mobile: '9800000001', gst_date: '2018-07-01' });
  });
});
