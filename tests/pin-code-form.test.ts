import { describe, expect, it } from 'vitest';
import { PIN_SAY, blankPinCode, isBlankPin, pinBody, pinFromRow, pinProblem, pinStateCode, unchangedPin } from '@/lib/pin-code-form';
import { pinCodeInput } from '@/lib/schemas/masters';

describe('Durga Pin Code Master', () => {
  it('infers state code from Indian PIN prefixes and defaults to 33', () => {
    expect(pinStateCode('641021')).toBe('33');
    expect(pinStateCode('605001')).toBe('34');
    expect(pinStateCode('560058')).toBe('29');
    expect(pinStateCode('682001')).toBe('32');
    expect(pinStateCode('400001')).toBe('27');
    expect(pinStateCode('')).toBe('33');
  });

  it('validates all four fields in tab order and prepares API payload', () => {
    const empty = blankPinCode();
    expect(isBlankPin(empty)).toBe(true);
    expect(pinProblem(empty)).toEqual({ box: 'pincode', say: PIN_SAY.enterPin });
    expect(pinProblem({ ...empty, pincode: '641021' })).toEqual({ box: 'postOffice', say: PIN_SAY.enterOffice });
    expect(pinProblem({ ...empty, pincode: '641021', postOffice: 'SIDCO' })).toEqual({ box: 'taluk', say: PIN_SAY.enterTaluk });
    expect(pinProblem({ ...empty, pincode: '641021', postOffice: 'SIDCO', taluk: 'MADUKKARAI' })).toEqual({
      box: 'district',
      say: PIN_SAY.enterDistrict,
    });

    const form = { pincode: '641021', postOffice: '  sidco  industrial  estate ', taluk: 'madukkarai', district: 'coimbatore', state: '33' };
    expect(pinProblem(form)).toBeNull();
    const body = pinBody(form);
    expect(pinCodeInput.parse(body)).toEqual({
      pincode: '641021',
      post_office: 'SIDCO INDUSTRIAL ESTATE',
      taluk: 'MADUKKARAI',
      district: 'COIMBATORE',
      state_code: '33',
    });

    const saved = { id: '00000000-0000-4000-8000-000000000001', ...pinCodeInput.parse(body) };
    expect(unchangedPin(pinFromRow(saved), saved)).toBe(true);
    expect(unchangedPin({ ...pinFromRow(saved), taluk: 'POLLACHI' }, saved)).toBe(false);
  });
});
