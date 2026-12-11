// Every page at every size, from a phone to the owner's PC, in Durga's look (specs/durga-everywhere-plan.md):
// nothing wider than her 1024 px, nothing out of its box, no text squeezed into a column of a few letters.
// On a phone the page is laid out 1024 px wide and the menu bar is as tall as at 1366, so its text was
// not enlarged; at 1366 with a bigger default font the menu bar and the status bar are still in sight.
// A line is printed only for a page with something wrong. Arguments: widths to look at (default: all).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'widths');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const WIDTHS = process.argv.slice(2).map(Number).filter(Boolean);
const PHONES = [360, 390];
const page = await browser(9361);

const LOOK = `(() => {
  const bad = [];
  const say = (what, e) => bad.push(what + ': ' + (e.innerText || e.getAttribute('aria-label') || e.tagName).replace(/\\s+/g, ' ').slice(0, 44));
  const root = document.documentElement;
  // Durga's screen keeps its 1024 px: a narrower window scrolls sideways up to there, never further.
  const widest = Math.max(root.clientWidth, 1024);
  if (root.scrollWidth > widest) bad.push((root.scrollWidth - widest) + 'px wider than ' + widest);
  const scrolls = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { if (['auto', 'scroll'].includes(getComputedStyle(p).overflowX)) return true; } return false; };
  for (const e of document.querySelectorAll('main *')) {
    if (e.offsetParent === null || e.closest('svg') || e.closest('.sr-only')) continue;
    const box = e.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const parent = e.parentElement.getBoundingClientRect();
    if (box.right > parent.right + 2 && getComputedStyle(e).position === 'static' && !scrolls(e)) say('out of its box by ' + Math.round(box.right - parent.right), e);
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim().length > 6);
    if (own && !e.closest('.sr-only')) {
      const all = document.createRange();
      all.selectNodeContents(e);
      const lines = new Set([...all.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4))).size;
      const longest = Math.max(...[...e.childNodes].filter((n) => n.nodeType === 3).flatMap((n) => n.data.split(/\\s+/)).map((w) => w.length));
      if (lines >= 4 && all.getBoundingClientRect().width < 110) say('squeezed (' + lines + ' lines in ' + Math.round(box.width) + 'px)', e);
      if (longest > 3 && longest < 16 && getComputedStyle(e).overflowWrap === 'anywhere') {
        const range = document.createRange();
        for (const n of e.childNodes) if (n.nodeType === 3) for (const m of n.data.matchAll(/[A-Za-z]{4,15}/g)) {
          range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
          const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          if (tops.size > 1) { say('word cut in two (' + m[0] + ')', e); break; }
        }
      }
    }
  }
  return [...new Set(bad)].slice(0, 12);
})()`;
// Durga's two bars as a person sees them: drawn, inside the window, the menu bar's last menu too.
const BARS = `(() => {
  const inside = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; };
  const bad = [];
  if (!inside(document.querySelector('.classic-bar > :last-child'))) bad.push('the menu bar is not all in sight');
  if (!inside(document.querySelector('.classic-status .cs-out'))) bad.push('the status bar, Sign out, is not in sight');
  return bad;
})()`;
const barHeight = () => page.run(`document.querySelector('.classic-bar')?.getBoundingClientRect().height ?? 0`);

try {
  await page.scheme('light');
  await page.cdp('Network.clearBrowserCookies');
  await page.size(1366, 768);
  await signIn(page);
  const bill = (await page.run(`fetch('/api/invoices').then((r) => r.json())`)).data.rows[3]?.id;
  const pages = [['home', '/home'], ['bills', '/invoices'], ['invoice-print', '/invoice-print'], ['dc-print', '/dc-print'], ['bill', `/invoices/${bill}`], ['money', '/money'], ['orders', '/orders'], ['dispatch', '/dispatch'], ['customers', '/customers'], ['products', '/stud-master'], ['find', '/find?q=engineering'], ['rates', '/rates'], ['books', '/books'], ['jobwork', '/job-work'], ['company', '/company'], ['more', '/more'], ['password', '/password'], ['billing', '/billing']];
  await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
  const at1366 = await barHeight();
  for (const width of WIDTHS.length ? WIDTHS : [...PHONES, 900, 1024, 1093, 1280, 1366, 1536]) {
    const phone = PHONES.includes(width);
    await page.size(width, phone ? 844 : width === 1536 ? 864 : 768, phone, 1);
    for (const [name, path] of pages) {
      await page.go(`${APP}${path}`, `document.querySelector('main')`);
      await sleep(name === 'billing' ? 900 : 300);
      const bad = await page.run(LOOK);
      if (phone) {
        const laid = await page.run('document.documentElement.clientWidth');
        if (laid !== 1024) bad.push(`laid out ${laid} px wide, not 1024`);
        const tall = await barHeight();
        if (tall !== at1366) bad.push(`the menu bar is ${tall} px tall, ${at1366} at 1366: its words were enlarged`);
      }
      if (bad.length) console.log(`${width} ${name}\n   ${bad.join('\n   ')}`);
      writeFileSync(join(out, `${width}-${name}.png`), await page.shot());
    }
  }
  // The browser's own default font made bigger (20 px for 16): Durga's two bars still in sight.
  await page.size(1366, 768);
  await page.cdp('Page.setFontSizes', { fontSizes: { standard: 20 } });
  for (const [name, path] of pages) {
    await page.go(`${APP}${path}`, `document.querySelector('main')`);
    await sleep(300);
    const bad = await page.run(BARS);
    if (bad.length) console.log(`1366, font 20 px: ${name}\n   ${bad.join('\n   ')}`);
    if (name === 'home' || name === 'billing') writeFileSync(join(out, `1366-font20-${name}.png`), await page.shot());
  }
  await page.cdp('Page.setFontSizes', { fontSizes: { standard: 16 } });
  console.log(page.logs.filter((line) => !/chrome-extension|Receiving end/.test(line)).join('\n') || 'no errors in the console');
} finally {
  page.close();
}
