// Durga's screens on every device (specs/durga-everywhere-plan.md, owner 8 Dec 2026: "remove the new
// look"). Each loads when it is opened. Her Sales Invoice also has to be there when the internet is not: the
// frame of every page loads it before it asks for this device's offline copy (tests/offline-copy.test.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(file, 'utf8');

/** The pages that are one Durga screen each, and her eight reports. */
const SCREENS = ['customers', 'dispatch', 'money', 'stud-master', 'rate-master', 'orders'];
const REPORTS = ['sales-register', 'sales-report', 'payment-register', 'payment-pending', 'payment-invoice', 'dc-register', 'party-master', 'item-master'];

describe('the billing page', () => {
  it("loads Durga's Sales Invoice by one door, which the frame of every page opens before the offline copy is made", () => {
    // Two places that load it could be given two files by the build: the copy would keep one of them, and the
    // page without internet would ask for the other.
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.tsx?$/.test(file));
    expect(files.filter((file) => /billing\/screen'/.test(read(`src/${file}`)))).toEqual(['lib/invoice-door.ts']);
    expect(files.filter((file) => file.startsWith('app/(app)/billing/') && /'\.\/screen'/.test(read(`src/${file}`)))).toEqual([]);
    expect(read('src/lib/invoice-door.ts')).toContain("import('@/app/(app)/billing/screen')");
    expect(read('src/app/(app)/billing/view.tsx')).toContain('loadInvoice()');
    expect(read('src/components/offline-bar.tsx')).toContain('startServiceWorker(loadInvoice)');
  });

  it('is static, with nothing drawn on the server', () => {
    const page = read('src/app/(app)/billing/page.tsx');
    expect(page).toContain("export const dynamic = 'error'");
    expect(read('src/app/(app)/billing/view.tsx')).toContain('@/components/load-screen');
    for (const gone of ['@/lib/device-look', 'createClient', '@/lib/data']) expect(page, gone).not.toContain(gone);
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
    expect(pages).toHaveLength(14);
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
