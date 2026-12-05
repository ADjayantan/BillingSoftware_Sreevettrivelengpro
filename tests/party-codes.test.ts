// Durga's party codes on the bill (specs/durga-party-plan.md, task 5): a code typed in the Party
// Name box finds that party first, and the bill shows the code of the party it found.
import { describe, expect, it } from 'vitest';
import { codeFirst, customerDetail, customerOptions } from '@/lib/master-search';
import { NO_PARTY_DETAILS } from '@/lib/party-details';
import type { Customer } from '@/lib/schemas/masters';

const party = (party_code: string | null, name: string, gstin: string | null = null): Customer => ({
  id: `00000000-0000-4000-8000-00000000000${name.length % 10}`, name, gstin, phone: null, state_code: '33', is_sez: false,
  credit_days: 30, address: null, opening_balance: '0', is_active: true, ...NO_PARTY_DETAILS, party_code,
});

describe('a party code typed in the bill', () => {
  // A Durga code like KPW may also sit inside another party's name or GSTIN, which comes first by name.
  const akpw = party('A001', 'AKPW Traders');
  const kongu = party('KPW', 'Kongu Pump Works');

  it('puts the party with that code first, however it was typed', () => {
    expect(codeFirst([akpw, kongu], ' kpw ').map(({ name }) => name)).toEqual(['Kongu Pump Works', 'AKPW Traders']);
  });

  it('keeps the order of the rest, and of everything when no code matches', () => {
    expect(codeFirst([akpw, kongu], 'pump')).toEqual([akpw, kongu]);
    expect(codeFirst([akpw, kongu], '')).toEqual([akpw, kongu]);
  });

  // A code that is taken is not a new party: the list then offers no "Add 'KPW' as new customer".
  it('marks the party whose code was typed as the one meant', () => {
    const options = customerOptions([akpw, kongu], [], ' kpw ');
    expect(options.map(({ label, exact }) => [label, exact ?? false])).toEqual([['Kongu Pump Works', true], ['AKPW Traders', false]]);
    expect(customerOptions([akpw, kongu], [], 'pump').some((option) => option.exact)).toBe(false);
  });

  it('lists a party saved only on this PC first, and never a DE-ACTIVE one', () => {
    const here = party(null, 'Only Here Party');
    const off = { ...party('K002', 'Kaveri Steel Castings'), is_active: false }; // ids differ by name length
    const options = customerOptions([kongu, off], [here], 'k');
    expect(options.map(({ label, detail }) => [label, detail])).toEqual([
      ['Only Here Party', 'No GSTIN · Tamil Nadu (33) · new, saved on this device'],
      ['Kongu Pump Works', 'KPW · No GSTIN · Tamil Nadu (33)'],
    ]);
  });

  it('names the code beside the GSTIN and state, and leaves it out when there is none yet', () => {
    expect(customerDetail(party('K001', 'Kongu Pump Works', '33AABCM1234F1Z4'))).toBe('K001 · 33AABCM1234F1Z4 · Tamil Nadu (33)');
    expect(customerDetail(party(null, 'Only Here Party'))).toBe('No GSTIN · Tamil Nadu (33)');
  });
});
