// Durga's Login (specs/durga-login-plan.md): what the window says, and how what was typed in
// User Name is read.
import { describe, expect, it } from 'vitest';
import { LOGIN_SAY, capitals, loginKind } from '@/lib/login-form';

describe("the words of Durga's Login", () => {
  it("says Durga's sentence for a refusal, and StudFlow's own where Durga said nothing", () => {
    expect(LOGIN_SAY).toEqual({
      check: 'Check Username or Password for Sign in',
      needsInternet: 'Login needs the internet',
      tooMany: 'Too Many Tries. Wait a Few Minutes and Try Again',
      exitInBrowser: 'Close the browser tab to leave',
    });
  });
});

describe('the letters of User Name, as typed', () => {
  it.each([
    ['owner k', 'OWNER K'],
    ['owner@studflow.test', 'OWNER@STUDFLOW.TEST'],
    ['Office 2', 'OFFICE 2'],
    ['straße', 'STRAßE'],
    ['', ''],
  ])('%j shows as %j, the same length', (typed, shown) => {
    expect(capitals(typed)).toBe(shown);
    expect(capitals(typed)).toHaveLength(typed.length);
  });
});

describe('what was typed in User Name', () => {
  it('reads an e-mail, in small letters', () => {
    expect(loginKind(' Owner@StudFlow.Test ')).toEqual({ kind: 'email', email: 'owner@studflow.test' });
    expect(loginKind('OWNER@STUDFLOW.TEST')).toEqual({ kind: 'email', email: 'owner@studflow.test' });
  });

  it('reads a name, in capitals with its spaces joined', () => {
    expect(loginKind(' suresh   k ')).toEqual({ kind: 'name', name: 'SURESH K' });
    expect(loginKind('office\t2')).toEqual({ kind: 'name', name: 'OFFICE 2' });
    expect(loginKind('X')).toEqual({ kind: 'name', name: 'X' });
    expect(loginKind('a'.repeat(15))).toEqual({ kind: 'name', name: 'A'.repeat(15) });
  });

  it.each(['', '   ', 'A'.repeat(16), 'O-NER', 'ÄBC', 'ß', 'owner@', '@x', 'a b@c', 'a@b@c'])('reads %j as neither', (typed) => {
    expect(loginKind(typed)).toEqual({ kind: 'none' });
  });
});
