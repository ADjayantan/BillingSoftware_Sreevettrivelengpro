// Durga's screens on every device (specs/durga-everywhere-plan.md, owner 8 Dec 2026: "remove the new
// look"). The billing page carries Durga's Sales Invoice itself: this PC's offline copy keeps every
// file the billing page names, and takes away what it does not, so a screen loaded later could be
// gone when the internet is.
import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(file, 'utf8');

/** The pages that are one Durga screen each, and her eight reports. */
const SCREENS = ['customers', 'dispatch', 'money', 'stud-master', 'rate-master'];
const REPORTS = ['sales-register', 'sales-report', 'payment-register', 'payment-pending', 'payment-invoice', 'dc-register', 'party-master', 'item-master'];

describe('the billing page', () => {
  it("carries Durga's Sales Invoice itself, so the offline copy keeps it", () => {
    const screen = read('src/app/(app)/billing/screen.tsx');
    expect(screen).toContain("import ClassicInvoice from './classic-invoice'");
    for (const gone of ['lazy(', '@/lib/device-look', 'LoadOrElse']) expect(screen, gone).not.toContain(gone);
    // The word alone: the page still calls useBillEditor, Durga's invoice's state.
    expect(screen).not.toMatch(/\bBillEditor\b/);
    expect(read('src/app/(app)/billing/classic-invoice.tsx')).not.toMatch(/from '\.\/screen'/);
  });

  it('keeps nothing that only the new look used', () => {
    const editor = read('src/app/(app)/billing/use-bill-editor.ts');
    for (const gone of ['glance', 'sameAgain', 'setRestored', 'setMoreOpen']) expect(editor, gone).not.toContain(gone);
  });

  it('leaves the reopening of an issued bill out of its first load', () => {
    // The build brings a module whole, with every export the page uses anywhere, lazy parts included
    // (/billing ≤ 170 KB, owner 8 Dec 2026: "Way 1"). An issued bill's boxes come from a file of their
    // own, which the billing page reaches only through found-bill-work.ts, loaded when first used.
    expect(read('src/lib/bill-form.ts')).not.toMatch(/export function formFromInvoice\b/);
    expect(read('src/lib/bill-reopen.ts')).toMatch(/export function formFromInvoice\b/);
    const folder = 'src/app/(app)/billing';
    const naming = readdirSync(folder).filter((file) => /\.tsx?$/.test(file) && read(`${folder}/${file}`).includes('@/lib/bill-reopen'));
    expect(naming).toEqual(['found-bill-work.ts']);
    expect(read(`${folder}/use-found-bill.ts`)).toContain("import('./found-bill-work')");
  });
});

describe('the other Durga screens', () => {
  it('are their pages, alone', () => {
    for (const view of [...SCREENS, 'reports'].map((dir) => `src/app/(app)/${dir}/view.tsx`)) {
      const text = read(view);
      expect(text, view).toContain('@/components/load-screen');
      for (const gone of ['@/lib/device-look', 'look-new-only']) expect(text, `${view}: ${gone}`).not.toContain(gone);
    }
    const pages = [...SCREENS.map((dir) => `src/app/(app)/${dir}/page.tsx`), ...REPORTS.map((name) => `src/app/(app)/reports/${name}/page.tsx`)];
    expect(pages).toHaveLength(13);
    for (const page of pages) {
      const text = read(page);
      for (const gone of ['createClient', '@/lib/data', 'PageHead']) expect(text, `${page}: ${gone}`).not.toContain(gone);
    }
  });

  it('wait for the browser, and say in one line when they cannot load', async () => {
    const { LoadScreen, SCREEN_NOT_LOADED, screenNotLoaded } = await import('@/components/load-screen');
    const { LoadOrElse } = await import('@/components/load-or-else');
    const served = renderToStaticMarkup(createElement(LoadScreen, null, createElement('p', null, 'the screen')));
    expect(served).toContain('Opening…');
    expect(served).not.toContain('the screen');
    expect(SCREEN_NOT_LOADED).toBe('This screen did not load. Check the internet, then press F5.');
    const said = renderToStaticMarkup(screenNotLoaded);
    expect(said).toContain('role="alert"');
    expect(said).toContain(SCREEN_NOT_LOADED);
    expect(LoadOrElse.getDerivedStateFromError()).toEqual({ failed: true });
    const broken = new LoadOrElse({ fallback: screenNotLoaded, children: createElement('p', null, 'the screen') });
    broken.state = LoadOrElse.getDerivedStateFromError();
    const shown = renderToStaticMarkup(createElement('div', null, broken.render()));
    expect(shown).toContain(SCREEN_NOT_LOADED);
    expect(shown).not.toContain('the screen');
  });
});

describe('the pages without a Durga screen', () => {
  it("keep the Find page's own box on a page of results: the top box that stood for it is gone", () => {
    // Until 8 Dec 2026 the new look's top bar had a find box from 832 px, so the Find page hid its own
    // while results showed (side:hidden). Durga's frame has none, and every device is wider than that.
    const boxes = read('src/app/(app)/find/page.tsx').match(/<FindBox\b[^>]*\/>/g) ?? [];
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).not.toMatch(/side:hidden/);
  });
});
