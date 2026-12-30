// The Classic look, Durga's (specs/durga-look.md, step 1; specs/sign-out-plan.md;
// specs/durga-everywhere-plan.md), in a real Edge against the practice copy: Durga's look on every
// device, the menu bar and its keys, the app's two keys (Alt+N, Ctrl+K), the status bar with Sign out
// in sight, a window narrower than her 1024 px, a phone, print untouched. Pictures in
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

check(await page.run(`document.documentElement.dataset.look === 'classic'`) && await shown('.classic-bar'), "a PC that chose the new look before shows Durga's look");
check(await page.run(`localStorage.getItem('studflow-look') === null`), 'and that choice is gone');
check(await shown('.classic-bar'), 'Durga menu bar shows at 1536 px');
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
const visibleMenu = () => page.run(`[...document.querySelectorAll('.classic-bar > details[open] .cm-item')].map(a => a.innerText).join('|')`);
await alt('m');
check((await visibleMenu()) === 'Item Master|Groups|Party Master|Metal Rates|Company', 'Master keeps Groups and Metal Rates without Pin Code Master or Rate Master');
await picture('shop-masters-1536');
await press('Escape', 'Escape', 27);
await alt('r');
check((await visibleMenu()) === 'Item Master|Party Master', 'Master - Report only offers items and parties');
await press('Escape', 'Escape', 27);

await alt('t');
check((await openMenu()) === 't', 'Alt+T opens Transaction');
check((await focused()) === 'Invoice', 'the first item, Invoice, has the focus');
// Drawn only while open: a closed <details> draws nothing, so innerText is read now.
const drawnItems = await page.run(`[...document.querySelectorAll('[data-key="t"] .cm-item')].map((a) => a.innerText).join('|')`);
check(drawnItems === 'Invoice|Purchase Entry|Payment Entry|Purchase Order|Delivery Challan', `items drawn with their spaces: ${drawnItems}`);
await picture('transaction-menu-1536');
await press('ArrowDown', 'ArrowDown', 40);
check((await focused()) === 'Purchase Entry', 'Down moves to Purchase Entry');
await press('ArrowUp', 'ArrowUp', 38);
await press('ArrowUp', 'ArrowUp', 38);
check((await focused()) === 'Delivery Challan', 'Up from the first comes round to the last');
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

// ---- The app's two keys (specs/durga-everywhere-plan.md): Ctrl+K the Find page; Alt+N a page's own
// New first, else a new bill.
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
await press('k', 'KeyK', 75, 2); // Ctrl+K
for (let i = 0; i < 30 && (await path()) !== '/find'; i += 1) await sleep(200);
check((await path()) === '/find', 'Ctrl+K opens the Find page');
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
await alt('n');
for (let i = 0; i < 30 && (await path()) !== '/billing'; i += 1) await sleep(200);
check((await path()) === '/billing', 'on Home, Alt+N opens a new bill');
// Quotations: with no quotation yet its form is open by itself, so it is hidden first.
const quoteForm = `!!document.querySelector('form[aria-label="New quotation"]')`;
await page.go(`${APP}/quotes`, `!!document.querySelector('section[aria-label="Quotations list"]')`);
await page.run(`[...document.querySelectorAll('main button')].find((b) => b.textContent.trim() === 'Hide form')?.click()`);
await sleep(300);
const quoteHidden = !(await page.run(quoteForm));
await alt('n');
await sleep(800);
check(quoteHidden && (await page.run(quoteForm)) && (await path()) === '/quotes',
  `on Quotations, Alt+N opens its own empty form and stays there${quoteHidden ? '' : ' (the form could not be hidden first)'}`);
// Party Master: the cursor taken away from Name first; Durga's New puts it back, on the same page.
await page.go(`${APP}/customers`, `!!document.querySelector('.cparty')`);
await click('.cpm-list input');
await sleep(300);
const awayFromName = await page.run(`document.activeElement?.id !== 'p-name'`);
await alt('n');
await sleep(800);
check(awayFromName && (await path()) === '/customers' && (await page.run(`document.querySelector('#p-name')?.value === '' && document.activeElement?.id === 'p-name'`)),
  "on the Party Master, Alt+N opens Durga's New and stays on /customers");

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

// ---- A window narrower than Durga's 1024 px (a 1280 laptop at 150 %, a window snapped to half a
// screen): her screen keeps its width and the window scrolls sideways; the status bar keeps to the
// window, so Sign out is never past its edge.
await page.size(1024, 768);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
check(await shown('.classic-bar'), 'Classic shows at 1024 px');
const firstMenuAt = () => page.run(`document.querySelector('.classic-bar > *').getBoundingClientRect().left`);
const at1024 = await firstMenuAt();
await page.size(900, 768);
await sleep(400);
const narrow = await page.run(`(() => ({ scroll: document.documentElement.scrollWidth, bar: document.querySelector('.classic-bar').getBoundingClientRect().left }))()`);
const at900 = await firstMenuAt();
// The bar's own padding stands before its first menu (6 px), at every width.
check(narrow.scroll === 1024 && narrow.bar === 0 && at900 === at1024,
  `at 900 px the page is 1024 px wide (${narrow.scroll}), the menu bar starts at the left edge (${narrow.bar}) and its first menu where it is at 1024 px (${at900} px)`);
check(await inSight(OUT), 'at 900 px Sign out is inside the window, and nothing lies over it');
await picture('home-900');

await page.size(390, 844, true, 2);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
check(await shown('.classic-bar') && await shown('.classic-status') && (await page.run('document.documentElement.clientWidth')) === 1024,
  "a phone gets Durga's look, laid out 1024 px wide");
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
