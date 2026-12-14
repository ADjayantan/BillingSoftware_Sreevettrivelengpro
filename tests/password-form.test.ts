// Durga's Password Change (specs/durga-password-plan.md): what the screen and its route say, and the
// check of a new password, counted as a person counts it and as Supabase limits it.
import { describe, expect, it } from 'vitest';
import { PASS_SAY, passwordProblem, whoOf } from '@/lib/password-form';

describe("the words of Durga's Password Change", () => {
  it("says Durga's sentences exactly, and StudFlow's own where Durga said nothing", () => {
    const { othersOut, ...sentences } = PASS_SAY;
    expect(sentences).toEqual({
      changed: 'User Password Changed Successfully',
      notMatched: 'New Password and Confirm Password Not Matched',
      empty: 'Type the New Password',
      tooShort: 'The password needs 8 or more letters, digits or signs',
      tooLong: 'The password is too long: 72 bytes at most (24 Tamil letters)',
      same: 'That is already the password. Nothing changed.',
      weak: 'The cloud finds this password too easy. Use a longer one, with letters and digits.',
      notHere: "The cloud's settings do not allow a password change here.",
      tooMany: 'Too Many Tries. Wait a few minutes, then try again.',
      needsInternet: 'Password change needs the internet. If you are not sure it changed, press Update again: it will say.',
      notChanged: 'The password did not change. Try again.',
      hint: '8 or more letters, digits or signs',
    });
    expect(othersOut('OWNER')).toBe('Every other phone, PC or browser signed in as OWNER is now signed out. Sign in there with the new password.');
  });

  it('names a person by the user name, else the e-mail, else as this user', () => {
    expect(whoOf({ userName: 'OWNER', group: 'OWNER', email: 'owner@studflow.test' })).toBe('OWNER');
    expect(whoOf({ userName: null, group: 'STAFF', email: 'staff@studflow.test' })).toBe('staff@studflow.test');
    expect(whoOf({ userName: null, group: 'STAFF', email: null })).toBe('this user');
    expect(whoOf(null)).toBe('this user');
  });
});

describe('the check of a new password', () => {
  const empty = { code: 'EMPTY', say: 'Type the New Password', focus: 'password' };
  const short = { code: 'TOO_SHORT', say: 'The password needs 8 or more letters, digits or signs', focus: 'password' };
  const long = { code: 'TOO_LONG', say: 'The password is too long: 72 bytes at most (24 Tamil letters)', focus: 'password' };
  const notMatched = { code: 'NOT_MATCHED', say: 'New Password and Confirm Password Not Matched', focus: 'confirm' };

  it.each([
    ['nothing typed', '', '', empty],
    ['only Confirm typed', '', 'Durga 2026', empty],
    ['7 letters', 'Durga26', 'Durga26', short],
    ['7 emoji (7 code points, 14 UTF-16 units)', '😀'.repeat(7), '😀'.repeat(7), short],
    ['73 bytes', 'a'.repeat(73), 'a'.repeat(73), long],
    ['25 Tamil letters (75 bytes)', 'அ'.repeat(25), 'அ'.repeat(25), long],
    ['two passwords', 'Durga 2026', 'Durga 2027', notMatched],
    ['a space more at the end', 'Durga 2026 ', 'Durga 2026', notMatched],
    ['too short and not matched: too short first', 'Durga26', 'Durga27', short],
  ])('refuses %s', (_, password, confirm, problem) => {
    expect(passwordProblem(password, confirm)).toEqual(problem);
  });

  it.each([
    ['8 letters', 'Durga 26'],
    ['8 emoji', '😀'.repeat(8)],
    ['72 bytes', 'a'.repeat(72)],
    ['24 Tamil letters (72 bytes)', 'அ'.repeat(24)],
    ['8 spaces', ' '.repeat(8)],
    ['Tamil and spaces at both ends', '  பாஸ்வேர்டு 1 '],
  ])('takes %s', (_, password) => {
    expect(passwordProblem(password, password)).toBeNull();
  });
});
