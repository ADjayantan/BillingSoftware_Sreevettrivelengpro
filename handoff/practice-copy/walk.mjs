// Walks like a person, with real keys, through what no Durga walk covers, on the practice copy at
// 1366 × 768 in Durga's frame (specs/durga-everywhere-plan.md): money on a bill's page and its Undo,
// the cancel rule, Ctrl+K to the Find page, found by P.O. number and by a whole bill number, Home for
// staff, "nothing found" said in words, a broken address. Pictures in walk/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'walk');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const DB = process.env.DB ?? 'http://127.0.0.1:54321';
const page = await browser(9353);
let wrong = 0;
const check = (what, good, more = '') => {
  if (!good) wrong += 1;
  console.log(`${good ? 'ok   ' : 'WRONG'} ${what}${good ? '' : `  → ${more}`}`);
};
const sql = (query) => fetch(`${DB}/local/sql`, { method: 'POST', body: query }).then((r) => r.json());
const text = (selector = 'main') => page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
const shot = async (name) => writeFileSync(join(out, `${name}.png`), await page.shot());
const until = async (expression, ms = 6000) => {
  for (let left = ms; left > 0; left -= 120) {
    if (await page.run(expression).catch(() => false)) return true;
    await sleep(120);
  }
  return false;
};
// A control drawn by the server does nothing until React has taken it over; since the loading
// shell (64ed469) pages arrive in parts, so the walk waits for that before it acts.
const live = (element) => `((e) => !!e && Object.keys(e).some((k) => k.startsWith('__reactProps')))(${element})`;
const clickText = async (words, inside = 'body') => {
  const find = `[...document.querySelectorAll(${JSON.stringify(inside)} + ' button, ' + ${JSON.stringify(inside)} + ' a')].find((x) => x.offsetParent !== null && x.textContent.trim().toLowerCase().startsWith(${JSON.stringify(words.toLowerCase())}))`;
  if (!(await until(live(find)))) throw new Error(`no button ${words}`);
  await page.run(`${find}.click()`);
};
// By the key's place (KeyK), as a keyboard sends it: modifiers 2 = Ctrl.
const ctrl = async (letter) => {
  const vk = letter.toUpperCase().charCodeAt(0);
  const base = { key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 2 };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(150);
};
try {
  await page.scheme('light');
  await page.cdp('Network.clearBrowserCookies');
  await page.size(1366, 768);
  await page.cdp('Page.bringToFront');
  await signIn(page);
  check('sign-in starts at Home', (await page.run('location.pathname')) === '/home');

  // ---- One bill: money on its page, the Undo, and the cancel rule. The walk's bill is the one with
  // P.O. PO/1187 (fill.mjs), which came with money of its own (paid_now): no Undo here can leave it
  // without a receipt, so the cancel below is always refused and the practice data stays as it was.
  const [bill] = await sql(`select id, invoice_no from public.invoices where po_no = 'PO/1187'`);
  await page.go(`${APP}/invoices/${bill.id}`, `document.querySelector('section[aria-label="Money"]')`);
  await clickText('Record money', 'main');
  await sleep(250);
  check('Record money has the rest filled in', (await page.run(`document.querySelector('dialog[open] input[name="amount"]').value`)) === '9984.00');
  await shot('1-record');
  await page.run(`(() => { const e = document.querySelector('dialog[open] input[name="amount"]'); e.focus(); e.select(); })()`);
  await page.type('984');
  await clickText('Save', 'dialog[open]');
  check('UPI needs its number here too', await until(`/Type the UTR, cheque or other number/.test(document.querySelector('dialog[open]')?.innerText ?? '') && document.activeElement?.name === 'reference'`), await text('dialog[open]'));
  await page.type('UTR 5150');
  await clickText('Save', 'dialog[open]');
  check('the balance goes down', await until(`/₹9,000\\.00/.test(document.querySelector('section[aria-label="Money"]').innerText)`), await text('section[aria-label="Money"]'));
  check('what happened names the payment', await until(`/₹984\\.00 received\\s*REC\\/26-27\\/\\d{4} · UPI/.test(document.querySelector('section[aria-label="What happened"]').innerText)`), await text('section[aria-label="What happened"]'));
  await clickText('Undo', 'section[aria-label="What happened"]');
  await sleep(250);
  check('Undo says it deletes the whole payment', /This deletes the whole payment/.test(await text('dialog[open]')), await text('dialog[open]'));
  await page.run(`document.querySelector('dialog[open] input[name="reason"]').focus()`);
  await page.type('typed twice');
  await clickText('Delete payment', 'dialog[open]');
  const undone = await until(`/₹9,984\\.00/.test(document.querySelector('section[aria-label="Money"]').innerText)`);
  // Only the owner may delete a payment: if it is refused, say who the walk is signed in as (/api/books is the owner's).
  const signedInAs = () => page.run(`fetch('/api/books').then((r) => (r.status === 200 ? 'signed in as the owner' : 'NOT signed in as the owner: /api/books ' + r.status))`);
  check('Undo brings it back', undone, undone ? '' : `${await text('section[aria-label="Money"]')} · ${await signedInAs()}`);
  await clickText('Cancel bill', 'main');
  await sleep(250);
  await page.run(`document.querySelector('dialog[open] input[name="reason"]').focus()`);
  await page.type('test of a refusal');
  await clickText('Cancel this bill', 'dialog[open]');
  check('a bill with money on it cannot be cancelled, and says why', await until(`/receipts; void them before cancelling|has receipts/.test(document.querySelector('dialog[open]')?.innerText ?? '')`), await page.run(`document.querySelector('dialog[open]')?.innerText ?? 'no dialog'`));
  await shot('2-refused');

  // ---- Finding: Ctrl+K opens the Find page (Durga's keys, frame/classic-keys.tsx)
  await page.go(`${APP}/home`, `!!document.querySelector('.classic-bar')`);
  await ctrl('k');
  check('Ctrl+K opens the Find page', await until(`location.pathname === '/find' && !!document.querySelector('main input[name="q"]')`), await page.run('location.pathname'));
  await page.run(`document.querySelector('main input[name="q"]').focus()`);
  await page.type('PO/1187');
  await page.key('Enter');
  check('found by P.O. number', await until(`location.pathname === '/find' && /Murugan Engineering Works/.test(document.querySelector('main').innerText)`), (await text()).slice(0, 200));
  await shot('3-found');
  await page.go(`${APP}/find?q=${encodeURIComponent(bill.invoice_no.toLowerCase())}`, `document.querySelector('main')`);
  check('a whole bill number opens that bill', await until(`location.pathname === '/invoices/${bill.id}'`), await page.run('location.pathname'));

  // ---- Staff, and an empty list
  await page.cdp('Network.clearBrowserCookies');
  await signIn(page, APP, 'staff@studflow.test');
  await page.go(`${APP}/home`, `document.querySelector('section[aria-label="Figures"]')`);
  check('staff has Home, without the Excel line', !/Excel book/.test(await text('section[aria-label="Safe and in order"]')), await text('section[aria-label="Safe and in order"]'));
  await page.go(`${APP}/invoices?q=${encodeURIComponent("nobody';--")}`, `document.querySelector('main')`);
  check('nothing found is said in words', /Nothing found for/.test(await text()));
  await page.go(`${APP}/invoices?show=rubbish&page=-4&month=99`, `document.querySelector('main')`);
  check('a broken address is the plain list', /16 bills|17 bills|15 bills/.test(await text()), (await text()).slice(0, 120));
  await shot('4-list');
  console.log(page.logs.length ? `console: ${page.logs.join(' | ').slice(0, 600)}` : 'no errors in the console');
  console.log(wrong === 0 ? 'ALL GOOD' : `${wrong} WRONG`);
} catch (error) {
  await shot('failed');
  console.log('STOPPED', error.message, (await text().catch(() => '')).slice(0, 300));
} finally {
  page.close();
}
