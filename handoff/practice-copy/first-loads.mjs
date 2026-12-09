// The first load of the main pages against CLAUDE.md's budget, 170 KB gzip a route: every script a page's
// HTML names (not the noModule ones), gzipped, as the built practice copy serves it. Next 16's own build
// prints no sizes, so this is the check. KB here is 1024 bytes, as every size reported so far. Run on
// fresh data (it opens the newest bill):
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/first-loads.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { browser, signIn } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = process.env.APP ?? 'http://localhost:3100';
const DB = process.env.DB ?? 'http://127.0.0.1:54321';
const BUDGET = 170 * 1024;
const sql = async (query) => {
  const reply = await fetch(`${DB}/local/sql`, { method: 'POST', body: query });
  if (!reply.ok) throw new Error(`${query.slice(0, 60)}: ${await reply.text()}`);
  const json = await reply.json();
  return Array.isArray(json) ? json : json.rows;
};

const page = await browser(9441);
let over = 0;
try {
  await signIn(page, APP);
  const [bill] = await sql(`select id from public.invoices where cancelled_at is null order by invoice_date desc, invoice_seq desc limit 1`);
  if (!bill) throw new Error('no bill to open: run fill.mjs first');
  const routes = ['/billing', '/money', `/invoices/${bill.id}`, '/customers', '/dispatch', '/stud-master', '/rate-master', '/password', '/reports/sales-register', '/reports/payment-pending', '/home', '/login'];
  for (const route of routes) {
    // /login is measured signed out: a signed-in visit is sent on to /home.
    const html = await page.run(`fetch(${JSON.stringify(route)}, { credentials: ${JSON.stringify(route === '/login' ? 'omit' : 'same-origin')} }).then((r) => r.text())`);
    const sources = new Set([...html.matchAll(/<script\b([^>]*)>/g)].map(([, attrs]) => attrs).filter((attrs) => !/\bnoModule\b/i.test(attrs))
      .map((attrs) => /\bsrc="([^"]+)"/.exec(attrs)?.[1]).filter((src) => src?.startsWith('/_next/static/')));
    let bytes = 0;
    const texts = [];
    for (const src of sources) {
      const file = readFileSync(join(ROOT, '.next', decodeURIComponent(src.replace(/^\/_next\//, '').split('?')[0])));
      texts.push(file.toString('utf8'));
      bytes += gzipSync(file).length;
    }
    if (bytes > BUDGET) over += 1;
    const name = route.startsWith('/invoices/') ? '/invoices/[id]' : route;
    console.log(`${name}: ${sources.size} scripts, ${bytes} bytes = ${(bytes / 1024).toFixed(2)} KB of 170${bytes > BUDGET ? ' OVER' : ''}`);
    // The offline copy keeps only the files the billing page names (public/sw.js): Durga's Sales
    // Invoice must be one of them, or a PC offline has no screen to bill on (specs/durga-everywhere-plan.md).
    if (route === '/billing') {
      const named = texts.some((text) => text.includes('"cinv"'));
      if (!named) over += 1;
      console.log(`${named ? 'ok   ' : 'WRONG'} the billing page names Durga's Sales Invoice`);
    }
  }
  console.log(over ? `${over} OVER` : 'ALL GOOD');
} catch (error) {
  over += 1;
  console.log('STOPPED', error.message);
} finally {
  page.close();
  process.exit(over ? 1 : 0);
}
