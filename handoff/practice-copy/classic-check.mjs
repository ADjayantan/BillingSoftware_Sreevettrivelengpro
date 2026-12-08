// The Classic look, Durga's (specs/durga-look.md, step 1; specs/sign-out-plan.md), in a real Edge
// against the practice copy: a PC always in Durga's look, the menu bar and its keys, the status bar
// with Sign out in sight, the new look below 1024 px, phones and print untouched. Pictures in
// pictures-classic/. Run on fresh data: node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const page = await browser(9381);
let failed = 0;
let passed = 0;
const check = (ok, what) => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const J = JSON.stringify;
const shown = (selector) => page.run(`(() => { const e = document.querySelector(${J(selector)}); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; })()`);
// What a person sees, not only what a script can click: inside the window, and nothing lying over it.
const inSight = (selector) => page.run(`(() => {
  const e = document.querySelector(${J(selector)});
  if (!e) return false;
  const r = e.getBoundingClientRect();
  if (r.width === 0 || r.height === 0 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return false;
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && e.contains(top);
})()`);
// A real mouse press in the middle of it, as a person clicks; false when there is nothing to press.
const click = async (selector) => {
  const at = await page.run(`(() => { const e = document.querySelector(${J(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!at) return false;
  for (const type of ['mousePressed', 'mouseReleased']) await page.cdp('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  return true;
};
const picture = async (name) => writeFileSync(join(out, `${name}.png`), await page.shot());
// By the key's place (KeyT), as a keyboard sends it: modifiers 1 = Alt.
const press = async (key, code, vk, modifiers = 0) => {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(150);
};
const alt = (letter) => press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 1);
const openMenu = () => page.run(`document.querySelector('.classic-bar > details[open]')?.dataset.key ?? ''`);
const focused = () => page.run(`document.activeElement?.textContent ?? ''`);
// While a page is being left the question has no answer yet.
const path = () => page.run('location.pathname + location.hash').catch(() => '');
const company = () => page.run(`localStorage.getItem('studflow-company')`).catch(() => null);
const OUT = '.classic-status .cs-out';

await page.size(1536, 864);
// A device seen for the first time: nothing from an earlier run may stay in this browser.
await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
await signIn(page, APP);
// A PC that chose the new look before 8 Dec 2026 (specs/sign-out-plan.md): Durga's look anyway, and
// the choice goes. Waiting for the page only, so that a wrong look is a FAIL line, not a stop.
await page.run(`localStorage.setItem('studflow-look', 'new')`);
await page.go(`${APP}/home`, `!!document.querySelector('main')`);

check(await page.run(`document.documentElement.dataset.look === 'classic'`) && await shown('.classic-bar') && !(await shown('.top-nav')), "a PC that chose the new look before shows Durga's look");
check(await page.run(`localStorage.getItem('studflow-look') === null`), 'and that choice is gone');
check(await shown('.classic-bar'), 'Durga menu bar shows at 1536 px');
check(!(await shown('.head')) && !(await shown('.top-nav')), 'the new look bars stay hidden');
check(await shown('.classic-status'), 'status bar shows');
const status = await page.run(`document.querySelector('.classic-status').innerText`);
check(/Year 20\d\d-\d\d/.test(status) && /Online|Sending|No internet|Signed out|need/.test(status), `status bar: ${status.replace(/\s+/g, ' ').trim()}`);
// The words themselves (textContent): innerText follows CSS, a closed <details> included.
const order = await page.run(`[...document.querySelectorAll('.classic-bar > *')].map((e) => (e.querySelector(':scope > summary') ?? e).textContent.trim()).join('|')`);
check(order === 'Master|Master - Report|Transaction|Transaction - Reports|Utilities|Exit|Backup', `menus in Durga order: ${order}`);
// As drawn (innerText): a flex box once dropped the spaces beside the underlined letter.
// Durga's two report menus share R (specs/durga-report-plan.md): Alt+R opens the first, again the second.
const drawnTop = await page.run(`[...document.querySelectorAll('.classic-bar > [data-key="r"] > summary')].map((e) => e.innerText).join('|')`);
check(drawnTop === 'Master - Report|Transaction - Reports', `menus drawn with their spaces: ${drawnTop}`);
await picture('home-1536');

await alt('t');
check((await openMenu()) === 't', 'Alt+T opens Transaction');
check((await focused()) === 'Invoice', 'the first item, Invoice, has the focus');
// Drawn only while open: a closed <details> draws nothing, so innerText is read now.
const drawnItems = await page.run(`[...document.querySelectorAll('[data-key="t"] .cm-item')].map((a) => a.innerText).join('|')`);
check(drawnItems === 'Invoice|Purchase Entry|Payment Entry|Customer Order|Delivery Challan|Job Work', `items drawn with their spaces: ${drawnItems}`);
await picture('transaction-menu-1536');
await press('ArrowDown', 'ArrowDown', 40);
check((await focused()) === 'Purchase Entry', 'Down moves to Purchase Entry');
await press('ArrowUp', 'ArrowUp', 38);
await press('ArrowUp', 'ArrowUp', 38);
check((await focused()) === 'Job Work', 'Up from the first comes round to the last');
await press('ArrowRight', 'ArrowRight', 39);
check((await openMenu()) === 'r' && (await focused()) === 'Sales', 'Right opens Transaction - Reports, its Sales submenu first');
await press('ArrowLeft', 'ArrowLeft', 37);
check((await openMenu()) === 't', 'Left goes back to Transaction');
await press('Escape', 'Escape', 27);
check((await openMenu()) === '' && (await focused()).startsWith('Transaction'), 'Esc closes and keeps the place');

await alt('m');
await press('p', 'KeyP', 80);
await sleep(600);
for (let i = 0; i < 30 && (await path()) !== '/customers'; i += 1) await sleep(200);
check((await path()) === '/customers', 'Alt+M then P opens Party Master (Customers)');
check((await openMenu()) === '', 'the menu closes after choosing');
await alt('x');
for (let i = 0; i < 30 && (await path()) !== '/home'; i += 1) await sleep(200);
check((await path()) === '/home', 'Alt+X (Exit) goes home');
await alt('b');
for (let i = 0; i < 30 && !(await path()).startsWith('/company'); i += 1) await sleep(200);
check((await path()) === '/company#drive', 'Alt+B (Backup) opens Company, Google Drive');

await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
await press('k', 'KeyK', 75, 2); // Ctrl+K: the find box on top is hidden in Classic
for (let i = 0; i < 30 && (await path()) !== '/find'; i += 1) await sleep(200);
check((await path()) === '/find', 'Ctrl+K opens the Find page');
await press('n', 'KeyN', 78, 1); // Alt+N: the Find page has no new record, so a new bill
for (let i = 0; i < 30 && (await path()) !== '/billing'; i += 1) await sleep(200);
check((await path()) === '/billing', 'Alt+N still opens a new bill');

await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
await page.run(`document.querySelector('.classic-bar > details[data-key="u"] > summary').click()`);
await sleep(200);
check((await openMenu()) === 'u', 'a click opens Utilities');
await page.run(`document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
await sleep(150);
check((await openMenu()) === '', 'a click elsewhere closes it');

// The static billing page wears the same frame.
await page.size(1366, 768);
await page.go(`${APP}/billing`, `!!document.querySelector('[data-billing]')`);
check(await shown('.classic-bar') && await shown('.classic-status'), 'the billing page has the Classic frame at 1366 px');
await picture('billing-1366');

await page.size(1024, 768);
await page.go(`${APP}/home`);
check(await shown('.classic-bar'), 'Classic still shows at 1024 px');
await page.size(1023, 768);
await sleep(300);
check(!(await shown('.classic-bar')) && await shown('.top-nav'), 'below 1024 px the new look shows');
await alt('t');
check((await openMenu()) === '', 'in the new look Alt+T opens nothing');
// A 1280 laptop at 150 %, a window snapped to half a screen: the new look's row, More included,
// fits from 832 px, where the row first shows.
for (const width of [832, 900, 1000, 1023]) {
  await page.size(width, 768);
  await sleep(300);
  const row = await page.run(`(() => {
    const row = document.querySelector('.top-nav-in');
    const box = row.getBoundingClientRect();
    const more = [...row.querySelectorAll('a')].find((a) => a.textContent.trim() === 'More')?.getBoundingClientRect();
    return { scroll: row.scrollWidth, client: row.clientWidth, more: !!more && more.width > 0 && more.left >= box.left && more.right <= box.right };
  })()`);
  check(row.scroll <= row.client && row.more, `the new look's row has every entry in sight at ${width} px: ${row.scroll} of ${row.client} px${row.more ? '' : ', More out of sight'}`);
  if (width === 900) await picture('new-look-900');
}

await page.size(390, 844, true, 2);
await page.go(`${APP}/home`);
check(!(await shown('.classic-bar')) && !(await shown('.classic-status')) && await shown('.phone-bar'), 'a phone keeps the new look');
await picture('home-phone-390');

await page.size(1536, 864);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' });
check(!(await shown('.classic-bar')) && !(await shown('.classic-status')), 'nothing of Classic is printed');
await page.cdp('Emulation.setEmulatedMedia', { media: '' });

// ---- Sign out on the status bar (specs/sign-out-plan.md): in sight at every PC width, at its right end.
for (const [width, height] of [[1024, 768], [1036, 703], [1366, 768], [1536, 864]]) {
  await page.size(width, height);
  await page.go(`${APP}/home`, `!!document.querySelector('.classic-status')`);
  const bar = (await page.run(`document.querySelector('.classic-status').innerText`)).replace(/\s+/g, ' ').trim();
  check(await inSight(OUT) && bar.endsWith('Sign out'), `Sign out is in sight on the status bar at ${width} px: ${bar}`);
  if (width === 1036 || width === 1536) await picture(`home-${width}`);
}
check(!(await page.run(`/New look|Classic look/.test(document.body.textContent)`)), 'nothing on the PC offers another look');
// The longest the bar may say, written in for measuring only.
await page.size(1024, 768);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-status')`);
await page.run(`(() => {
  const name = document.querySelector('.classic-status .mark-name');
  const net = document.querySelector('.classic-status .net');
  if (name) name.textContent = 'Sri Practice Precision Fasteners Engineering Works Pvt. Ltd.';
  if (net?.lastChild) net.lastChild.textContent = 'No internet · 2 bills kept here';
})()`);
await sleep(200);
check(await inSight(OUT), 'with a company name of 60 letters and the longest connection words, Sign out is in sight at 1024 px');

// ---- Without the cloud Sign out changes nothing on this PC and says so; with it, Durga's Login.
const SAY = 'Sign out needs the internet. Nothing on this device was changed.';
const asked = `browser alert box: ${SAY}`;
await page.size(1366, 768);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-status')`);
for (let i = 0; i < 25 && !(await company()); i += 1) await sleep(200); // the name comes once and is kept here
const name = await company();
await page.cdp('Network.enable');
await page.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const offlinePress = await click(OUT);
for (let i = 0; i < 25 && !page.logs.includes(asked); i += 1) await sleep(200);
await sleep(500);
check(offlinePress && page.logs.includes(asked) && (await path()) === '/home' && !!name && (await company()) === name,
  `with no internet Sign out changes nothing and says so${offlinePress ? '' : ' (nothing to press)'}`);
// That box was the answer asked for, not an error.
page.logs.splice(0, page.logs.length, ...page.logs.filter((line) => line !== asked));
await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await sleep(500);
const onlinePress = await click(OUT);
for (let i = 0; i < 50 && (await path()) !== '/login'; i += 1) await sleep(200);
await sleep(800);
check(onlinePress && (await path()) === '/login' && await shown('.clogin') && !(await company()), "Sign out opens Durga's Login");
await signIn(page, APP);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
check(await shown('.classic-bar') && await shown('.classic-status'), "signing in again shows Durga's look");

const errors = page.logs.filter((line) => !/favicon|Failed to load resource/.test(line));
check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);

console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
page.close();
process.exit(failed ? 1 : 0);
