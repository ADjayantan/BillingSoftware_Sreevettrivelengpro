// The Classic look, Durga's (specs/durga-look.md, step 1), in a real Edge against the practice copy:
// the menu bar and its keys, the status bar, the switch, phones and print untouched. Pictures in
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
const shown = (selector) => page.run(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; })()`);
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
const path = () => page.run('location.pathname + location.hash');

await page.size(1536, 864);
// A device seen for the first time: the look chosen in an earlier run must not stay in this browser.
await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
await signIn(page, APP);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);

check(await page.run(`document.documentElement.dataset.look === 'classic'`), 'a new device starts in Classic');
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

await page.size(390, 844, true, 2);
await page.go(`${APP}/home`);
check(!(await shown('.classic-bar')) && !(await shown('.classic-status')) && await shown('.phone-bar'), 'a phone keeps the new look');
await picture('home-phone-390');

await page.size(1536, 864);
await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' });
check(!(await shown('.classic-bar')) && !(await shown('.classic-status')), 'nothing of Classic is printed');
await page.cdp('Emulation.setEmulatedMedia', { media: '' });

await page.run(`document.querySelector('.cs-switch').click()`);
await sleep(300);
check(await page.run(`document.documentElement.dataset.look === 'new'`) && await shown('.top-nav') && !(await shown('.classic-bar')), '"New look" switches this device');
await page.go(`${APP}/home`);
check(await page.run(`document.documentElement.dataset.look === 'new'`) && !(await shown('.classic-bar')), 'and it stays after a reload, without the other look first');
await picture('new-look-1536');
await alt('t');
check((await openMenu()) === '', 'in the new look Alt+T opens nothing');
// The top menu writes in capitals by CSS, so the words are read with textContent.
await page.run(`[...document.querySelectorAll('.top-nav button')].find((b) => b.textContent.trim() === 'Classic look').click()`);
await sleep(300);
check(await page.run(`document.documentElement.dataset.look === 'classic'`) && await shown('.classic-bar'), '"Classic look" in the top menu switches back');

const errors = page.logs.filter((line) => !/favicon|Failed to load resource/.test(line));
check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);

console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
page.close();
process.exit(failed ? 1 : 0);
