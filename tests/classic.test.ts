// The Durga look, "Classic" (specs/durga-look.md, step 1): the menu bar, the per-device
// choice made before the first paint, the keys, and the year in the status bar.
import { existsSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ClassicBar } from '@/components/frame/classic-bar';
import { CLASSIC_MENU, mnemonic } from '@/components/frame/classic-menu';
import { MENU } from '@/components/frame/menu';
import { altLetter, stepIndex } from '@/lib/classic-keys';
import { financialYear } from '@/lib/india';
import { CLASSIC_FROM_PX, classicShowing, LOOK_KEY, LOOK_SCRIPT, lookFrom } from '@/lib/device-look';

const pageOf = (href: string): string => `src/app/(app)${href.split(/[?#]/)[0] ?? ''}/page.tsx`;
const hrefs = CLASSIC_MENU.flatMap((menu) => (menu.items ? menu.items.map((item) => item.href) : [menu.href ?? '']));

describe('the Classic menu bar', () => {
  it("has Durga's menus in Durga's order, with their Alt letters", () => {
    // "Master - Report" and "Company Change" wait: no report screens yet, and one company.
    expect(CLASSIC_MENU.map((menu) => [menu.label, menu.key])).toEqual([
      ['Master', 'M'], ['Transaction', 'T'], ['Transaction - Reports', 'R'], ['Utilities', 'U'], ['Exit', 'X'], ['Backup', 'B'],
    ]);
  });

  it("offers Durga's masters, the Rate Master after the Party Master", () => {
    expect(CLASSIC_MENU[0]?.items?.map((item) => [item.label, item.key, item.href])).toEqual([
      ['Item Master', 'I', '/stud-master'], ['Party Master', 'P', '/customers'], ['Rate Master', 'R', '/rate-master'], ['Metal Rates', 'T', '/rates'], ['Company', 'O', '/company'],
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
    const letters = (list: readonly { label: string; key: string }[]): void => {
      for (const { label, key } of list) expect(label.toLowerCase(), label).toContain(key.toLowerCase());
      expect(new Set(list.map(({ key }) => key.toLowerCase())).size).toBe(list.length);
    };
    letters(CLASSIC_MENU);
    for (const menu of CLASSIC_MENU) if (menu.items) letters(menu.items);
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
      for (const item of menu.items ?? []) expect(html).toContain(`href="${item.href}"`);
    }
    expect(html.match(/<details name="classic-menu"/g)).toHaveLength(CLASSIC_MENU.filter((menu) => menu.items).length);
    expect(html).not.toContain('aria-current');
    expect(html).not.toMatch(/@/);
  });

  it('keeps each label in one piece, so the flex box keeps its spaces ("Transaction - Reports", not "Transaction -Reports")', () => {
    const html = renderToStaticMarkup(createElement(ClassicBar));
    expect(html).toContain('<span>Transaction - <u>R</u>eports</span>');
    expect(html).toContain('<span>Customer <u>O</u>rder</span>');
  });
});

describe('the look of this device', () => {
  it('is Classic unless this device chose the new look', () => {
    expect(lookFrom(null)).toBe('classic');
    expect(lookFrom('classic')).toBe('classic');
    expect(lookFrom('new')).toBe('new');
    expect(lookFrom('something else')).toBe('classic');
  });

  it('shows Classic only on a wide screen', () => {
    expect(CLASSIC_FROM_PX).toBe(1024);
    expect(classicShowing('classic', 1024)).toBe(true);
    expect(classicShowing('classic', 1023)).toBe(false);
    expect(classicShowing('new', 1536)).toBe(false);
  });

  it('is set before the first paint by a script that agrees with lookFrom, even when storage is blocked', () => {
    expect(LOOK_SCRIPT).toContain(JSON.stringify(LOOK_KEY));
    const run = (storage: { getItem: (key: string) => string | null }): string | undefined => {
      const document = { documentElement: { dataset: {} as Record<string, string> } };
      new Function('document', 'localStorage', LOOK_SCRIPT)(document, storage);
      return document.documentElement.dataset.look;
    };
    for (const stored of [null, 'classic', 'new', 'x']) {
      expect(run({ getItem: (key) => (key === LOOK_KEY ? stored : null) }), String(stored)).toBe(lookFrom(stored));
    }
    expect(run({ getItem: () => { throw new Error('blocked'); } })).toBe('classic');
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
