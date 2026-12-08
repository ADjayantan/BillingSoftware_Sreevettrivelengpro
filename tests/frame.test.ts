// The frame around every page, and the words of the whole software (specs/new-look.md).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CLASSIC_MENU, menuLinks } from '@/components/frame/classic-menu';
import { MAKE, MENU } from '@/components/frame/menu';
import { deviceState } from '@/lib/queue-note';

vi.mock('next/navigation', () => ({ usePathname: () => '/invoices/abc', useRouter: () => ({ push: () => undefined }) }));
vi.mock('@/app/login/actions', () => ({ signOut: async () => undefined }));

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => (statSync(`${dir}/${name}`).isDirectory() ? files(`${dir}/${name}`) : [`${dir}/${name}`]));
const pageOf = (href: string): string => `src/app/(app)${href.split('?')[0] ?? ''}/page.tsx`;

describe('the menu', () => {
  const entries = [...MENU, ...MAKE].flatMap((group) => group.entries);

  it('leads only to pages that exist', () => {
    for (const { href } of entries) expect(existsSync(pageOf(href)), href).toBe(true);
    expect(new Set(MENU.flatMap((group) => group.entries).map(({ href }) => href)).size).toBe(MENU.flatMap((group) => group.entries).length);
  });

  it('reaches every page that is a place of its own', () => {
    // A screen of the Classic look alone (the Rate Master, specs/durga-rate-plan.md; the reports,
    // specs/durga-report-plan.md) is reached from Durga's menu bar.
    const classic = CLASSIC_MENU.flatMap(menuLinks).map(({ href }) => pageOf(href));
    const reached = new Set([...entries.map(({ href }) => pageOf(href)), ...classic, pageOf('/find'), pageOf('/more')]);
    const places = files('src/app/(app)').filter((file) => file.endsWith('/page.tsx') && !file.includes('['));
    expect(places.filter((file) => !reached.has(file))).toEqual([]);
  });
});

describe('the frame', () => {
  it('is the same for everybody: no data in it, and it knows which page is open', async () => {
    const { default: AppLayout } = await import('@/app/(app)/layout');
    const html = renderToStaticMarkup(createElement(AppLayout, null, createElement('p', null, 'the page')));
    expect(html).toContain('<p>the page</p>');
    expect(html).toContain('StudFlow'); // until this device knows the company's name
    for (const { label } of MENU.flatMap((group) => group.entries)) expect(html).toContain(label);
    expect([...html.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)].map(([tag]) => /href="([^"]*)"/.exec(tag)?.[1])).toEqual(['/invoices', '/invoices']);
    expect(html).toMatch(/popovertarget="make-menu"/i);
    expect(html).not.toMatch(/₹|GSTIN\s*:|@/);
  });

  it('every sign stands beside words, or its button has a name', async () => {
    const { default: AppLayout } = await import('@/app/(app)/layout');
    const html = renderToStaticMarkup(createElement(AppLayout, null));
    for (const [, tag = '', inside = ''] of html.matchAll(/<(?:button|a)([^>]*)>(.*?)<\/(?:button|a)>/gs)) {
      const words = inside.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, '').trim();
      expect(words !== '' || tag.includes('aria-label='), `${tag} ${inside.slice(0, 40)}`).toBe(true);
    }
  });

  it("ends Durga's status bar with Sign out, and offers no other look", async () => {
    // specs/sign-out-plan.md: a PC always shows Durga's look, and Sign out stays in sight there.
    const { default: AppLayout } = await import('@/app/(app)/layout');
    const html = renderToStaticMarkup(createElement(AppLayout, null));
    const status = /<footer class="classic-status">(.*?)<\/footer>/s.exec(html)?.[1] ?? '';
    expect(status).toContain('<button class="cs-out" type="submit">');
    expect(status.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).toMatch(/ Sign out$/);
    const top = /<nav class="top-nav"[^>]*>(.*?)<\/nav>/s.exec(html)?.[1] ?? '';
    expect(top).toContain('More');
    expect(top).not.toContain('Sign out');
    expect(html).not.toMatch(/New look|Classic look/);
  });
});

describe('what the menu says about this device', () => {
  it.each([
    ['online', 0, 0, 'ok', 'Online · all saved'],
    ['online', 1, 0, 'wait', 'Sending 1 bill'],
    ['online', 3, 0, 'wait', 'Sending 3 bills'],
    ['offline', 0, 0, 'offline', 'No internet · billing works'],
    ['offline', 2, 0, 'offline', 'No internet · 2 bills kept here'],
    ['signed_out', 2, 0, 'attention', 'Signed out'],
    ['online', 0, 1, 'attention', '1 bill needs you'],
    ['offline', 4, 2, 'attention', '2 bills need you'],
  ] as const)('%s, %d waiting, %d for a person', (connection, pending, attention, state, text) => {
    expect(deviceState(connection, { pending, attention })).toEqual({ state, text });
  });
});

describe('the software speaks easy English', () => {
  // What it understands may be Tamil or Tanglish (src/lib/gemini.ts); what it says may not.
  const TANGLISH = /tanglish|vanakkam|nandri|\b(irukku|pannunga|panniten|anuppunga|venum|vendaam|kuduppaanga|paarunga|paathukkonga|kidaikkaadhu|innaikku|aagudhu|mudinju|baaki|namma|macha|kanakku|thogai)\w*|\w-ku\b/i;
  const spoken = [...files('src/app'), ...files('src/components'), ...files('public')]
    .filter((file) => /\.(tsx|html|json)$/.test(file) || /src\/app\/api\/cron\/.*\.ts$/.test(file))
    .concat(['src/lib/whatsapp.ts', 'src/lib/telegram.ts', 'src/lib/queue-note.ts', 'src/lib/bill-state.ts', 'src/lib/bill-form.ts', 'src/lib/api-client.ts', 'src/lib/api/http.ts', 'public/sw.js'])
    // The PC app: what the page says about printing and voice, and the program's own windows.
    .concat(['src/lib/desktop.ts', 'desktop/src/main.ts'])
    // Connecting Google Drive from the Company page.
    .concat(['src/lib/drive-words.ts'])
    // Durga's words on the Classic entry screens (specs/durga-invoice-plan.md), and the bill editor
    // both looks draw, which speaks from a .ts file since it left screen.tsx.
    .concat(['src/lib/entry-mode.ts', 'src/app/(app)/billing/use-bill-editor.ts', 'src/app/(app)/billing/use-found-bill.ts', 'src/lib/party-form.ts'])
    // The AI fill and the voice, loaded on the first press (specs/durga-rate-plan.md).
    .concat(['src/app/(app)/billing/ai-fill.ts'])
    // Durga's Delivery Challan (specs/durga-dc-plan.md) and the words for where goods are.
    .concat(['src/lib/challan-screen.ts', 'src/lib/goods-steps.ts'])
    // Durga's Payment Entry (specs/durga-payment-plan.md), the words for how money came, and the new
    // look's Money received.
    .concat(['src/lib/payment-screen.ts', 'src/lib/pay-ways.ts', 'src/lib/money-in.ts'])
    // Durga's Item Master (specs/durga-item-plan.md) and Rate Master (specs/durga-rate-plan.md).
    .concat(['src/lib/item-form.ts', 'src/lib/rate-form.ts'])
    // Durga's reports (specs/durga-report-plan.md): the screen, the pages, and what the builders write
    // on them (headings, totals, notes).
    .concat(['src/lib/report-words.ts', 'src/lib/report-form.ts', 'src/lib/report-sheets.ts'])
    .concat(['src/lib/report-rows.ts', 'src/lib/report-sales.ts', 'src/lib/report-money.ts', 'src/lib/report-masters.ts', 'src/lib/reports.ts'])
    // Durga's Login (specs/durga-login-plan.md) and the sign-in's answers.
    .concat(['src/lib/login-form.ts', 'src/app/login/actions.ts']);

  it('in every file that says something', () => {
    expect(spoken.length).toBeGreaterThan(45);
    const found = spoken.flatMap((file) => readFileSync(file, 'utf8').split('\n').flatMap((line, i) => (TANGLISH.test(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 100)}`] : [])));
    expect(found).toEqual([]);
  });
});
