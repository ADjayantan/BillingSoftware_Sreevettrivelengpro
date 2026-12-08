// The Durga look, "Classic" (specs/durga-look.md, step 1): the menu bar, the look by width alone
// (specs/sign-out-plan.md), the keys, and the year in the status bar.
import { existsSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClassicBar } from '@/components/frame/classic-bar';
import { CLASSIC_MENU, menuLinks, mnemonic, type ClassicItem, type ClassicSub } from '@/components/frame/classic-menu';
import { MENU } from '@/components/frame/menu';
import { altLetter, stepIndex } from '@/lib/classic-keys';
import { financialYear } from '@/lib/india';
import * as deviceLook from '@/lib/device-look';

const pageOf = (href: string): string => `src/app/(app)${href.split(/[?#]/)[0] ?? ''}/page.tsx`;
const hrefs = CLASSIC_MENU.flatMap((menu) => (menu.items ? menuLinks(menu).map((item) => item.href) : [menu.href ?? '']));
type Shape = [string, string, string | Shape[]];
const shape = (entries: readonly (ClassicItem | ClassicSub)[] = []): Shape[] =>
  entries.map((entry) => ('items' in entry ? [entry.label, entry.key, shape(entry.items)] : [entry.label, entry.key, entry.href]));

describe('the Classic menu bar', () => {
  it("has Durga's menus in Durga's order, with their Alt letters", () => {
    // "Company Change" waits: one company. Durga's two report menus share R.
    expect(CLASSIC_MENU.map((menu) => [menu.label, menu.key])).toEqual([
      ['Master', 'M'], ['Master - Report', 'R'], ['Transaction', 'T'], ['Transaction - Reports', 'R'], ['Utilities', 'U'], ['Exit', 'X'], ['Backup', 'B'],
    ]);
  });

  it("offers Durga's masters, the Rate Master after the Party Master", () => {
    expect(shape(CLASSIC_MENU[0]?.items)).toEqual([
      ['Item Master', 'I', '/stud-master'], ['Party Master', 'P', '/customers'], ['Rate Master', 'R', '/rate-master'], ['Metal Rates', 'T', '/rates'], ['Company', 'O', '/company'],
    ]);
  });

  it("offers Durga's reports in Durga's submenus (specs/durga-report-plan.md)", () => {
    expect(shape(CLASSIC_MENU[1]?.items)).toEqual([
      ['Item Master', 'I', '/reports/item-master'], ['Party Master', 'P', '/reports/party-master'],
    ]);
    expect(shape(CLASSIC_MENU[3]?.items)).toEqual([
      ['Sales', 'S', [['Invoice Print', 'P', '/invoices'], ['Sales Register', 'R', '/reports/sales-register'], ['Sales Report', 'S', '/reports/sales-report']]],
      ['Payment', 'P', [['Payment Register', 'R', '/reports/payment-register'], ['Payment Pending', 'P', '/reports/payment-pending'], ['Payment Reg - Invoice', 'I', '/reports/payment-invoice']]],
      ['Delivery Challan', 'D', [['DC Register', 'R', '/reports/dc-register']]],
      ['GSTR-1', 'G', '/gstr1'],
      ['Excel Books', 'E', '/books'],
    ]);
  });

  it('leads only to pages that exist', () => {
    for (const href of hrefs) expect(existsSync(pageOf(href)), href).toBe(true);
  });

  it('reaches every page of the menu, so Classic hides nothing', () => {
    const reached = new Set(hrefs.map(pageOf));
    expect(MENU.flatMap((group) => group.entries).map(({ href }) => href).filter((href) => !reached.has(pageOf(href)))).toEqual([]);
  });

  it('gives every menu and item a letter of its own name, once per list, and leaves the browser its letters', () => {
    const letters = (list: readonly { label: string; key: string }[], twice: readonly string[] = []): void => {
      for (const { label, key } of list) expect(label.toLowerCase(), label).toContain(key.toLowerCase());
      const keys = list.map(({ key }) => key.toLowerCase());
      expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual(twice);
    };
    // Only Durga's two report menus share a letter: a second Alt+R goes on to the second.
    letters(CLASSIC_MENU, ['r']);
    for (const menu of CLASSIC_MENU) {
      letters(menu.items ?? []);
      for (const entry of menu.items ?? []) if ('items' in entry) letters(entry.items);
    }
    // Chrome and Edge keep Alt+D, Alt+E and Alt+F for themselves.
    expect(CLASSIC_MENU.filter(({ key }) => /^[def]$/i.test(key))).toEqual([]);
  });

  it('underlines the Alt letter where it first stands', () => {
    expect(mnemonic('Purchase Entry', 'R')).toEqual(['Pu', 'r', 'chase Entry']);
    expect(mnemonic('Metal Rates', 'T')).toEqual(['Me', 't', 'al Rates']);
    expect(mnemonic('Exit', 'X')).toEqual(['E', 'x', 'it']);
    expect(mnemonic('Master', 'M')).toEqual(['', 'M', 'aster']);
  });

  it('is plain HTML from the server: menus that open without a script, and no page marked as open', () => {
    const html = renderToStaticMarkup(createElement(ClassicBar));
    for (const menu of CLASSIC_MENU) {
      expect(html).toContain(`data-key="${menu.key.toLowerCase()}"`);
      for (const item of menuLinks(menu)) expect(html).toContain(`href="${item.href}"`);
    }
    expect(html.match(/<details name="classic-menu"/g)).toHaveLength(CLASSIC_MENU.filter((menu) => menu.items).length);
    // Durga's Sales, Payment and Delivery Challan: each a list of its own, one open at a time.
    expect(html.match(/<details name="classic-sub" class="cm-sub" data-key="[a-z]"><summary class="cm-subname">/g)).toHaveLength(3);
    expect(html).not.toContain('aria-current');
    expect(html).not.toMatch(/@/);
  });

  it('keeps each label in one piece, so the flex box keeps its spaces ("Transaction - Reports", not "Transaction -Reports")', () => {
    const html = renderToStaticMarkup(createElement(ClassicBar));
    expect(html).toContain('<span>Transaction - <u>R</u>eports</span>');
    expect(html).toContain('<span>Master - <u>R</u>eport</span>');
    expect(html).toContain('<span>Payment Reg - <u>I</u>nvoice</span>');
    expect(html).toContain('<span>Customer <u>O</u>rder</span>');
  });
});

describe('the look of this device', () => {
  // specs/sign-out-plan.md (owner, 8 Dec 2026: "Durga only on PC"): nothing to choose, nothing kept.
  it("is the width alone: Durga's look from 1024 px", () => {
    expect(deviceLook.CLASSIC_FROM_PX).toBe(1024);
    expect(deviceLook.classicShowing(1024)).toBe(true);
    expect(deviceLook.classicShowing(1536)).toBe(true);
    expect(deviceLook.classicShowing(1023)).toBe(false);
    expect(deviceLook.classicShowing(390)).toBe(false);
  });

  it('offers no way to choose a look', () => {
    expect(Object.keys(deviceLook).sort()).toEqual(['CLASSIC_FROM_PX', 'LOOK_KEY', 'LOOK_SCRIPT', 'classicNow', 'classicShowing', 'onLookChange']);
  });

  it("is Durga's on <html> from the server", async () => {
    const { default: RootLayout } = await import('@/app/layout');
    const html = renderToStaticMarkup(createElement(RootLayout, null, createElement('p', null, 'the page')));
    expect(html).toContain('<html lang="en-IN" data-look="classic">');
  });

  it('clears the choice a device made before, even when storage is blocked', () => {
    const run = (removeItem: () => void): { dataset: Record<string, string>; calls: string[] } => {
      const calls: string[] = [];
      const document = { documentElement: { dataset: {} as Record<string, string> } };
      const storage = {
        getItem: (key: string) => { calls.push(`getItem ${key}`); return 'new'; },
        setItem: (key: string) => { calls.push(`setItem ${key}`); },
        clear: () => { calls.push('clear'); },
        removeItem: (key: string) => { calls.push(`removeItem ${key}`); removeItem(); },
      };
      new Function('document', 'localStorage', deviceLook.LOOK_SCRIPT)(document, storage);
      return { dataset: document.documentElement.dataset, calls };
    };
    expect(run(() => undefined)).toEqual({ dataset: {}, calls: ['removeItem studflow-look'] });
    expect(() => run(() => { throw new Error('blocked'); })).not.toThrow();
  });
});

describe('the keys of the menu bar', () => {
  const key = (code: string, extra: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) =>
    ({ code, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });

  it('reads Alt + a letter, and nothing else', () => {
    expect(altLetter(key('KeyT'))).toBe('t');
    expect(altLetter(key('KeyX'))).toBe('x');
    expect(altLetter(key('Digit1'))).toBeNull();
    expect(altLetter(key('KeyT', { altKey: false }))).toBeNull();
    // AltGr is Ctrl+Alt: it types letters on some keyboards and must not open a menu.
    expect(altLetter(key('KeyT', { ctrlKey: true }))).toBeNull();
    expect(altLetter(key('KeyT', { metaKey: true }))).toBeNull();
    expect(altLetter(key('KeyT', { shiftKey: true }))).toBeNull();
  });

  it('moves through a list and comes round at the ends', () => {
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(-1, 1, 3)).toBe(0); // nothing chosen yet: down takes the first
    expect(stepIndex(-1, -1, 3)).toBe(2); // and up the last
    expect(stepIndex(0, 1, 0)).toBe(-1);
  });
});

describe('the year in the status bar', () => {
  it('runs April to March', () => {
    expect(financialYear('2026-12-01')).toBe('2026-27');
    expect(financialYear('2027-03-31')).toBe('2026-27');
    expect(financialYear('2027-04-01')).toBe('2027-28');
    expect(financialYear('2099-04-01')).toBe('2099-00');
  });
});
