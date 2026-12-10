// The cloud goes down while the shop is working, on the practice copy (specs/durga-everywhere-plan.md).
// Home is the only page this browser ever opened: what Durga's Sales Invoice needs must have come to
// this PC's copy by itself (src/lib/invoice-door.ts). Then the cloud stops and the internet goes, for the
// page and for its service worker too. The billing page must still open from the copy, keep a bill on
// this PC, and send it by itself once all is back.
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/outage.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'walk');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const page = await browser(9355);
let wrong = 0;
const check = (what, good, more = '') => {
  if (!good) wrong += 1;
  console.log(`${good ? 'ok   ' : 'WRONG'} ${what}${good ? '' : `  → ${more}`}`);
};
const text = (selector = 'body') => page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
const net = () => text('.classic-status .net');
const until = async (expression, ms = 8000) => {
  for (let left = ms; left > 0; left -= 150) {
    if (await page.run(`!!(${expression})`).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};
// By the key's place, as a keyboard sends it: modifiers 1 = Alt.
const alt = async (letter) => {
  const base = { key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), nativeVirtualKeyCode: letter.toUpperCase().charCodeAt(0), modifiers: 1 };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(250);
};
const enter = async () => {
  await page.key('Enter');
  await sleep(350);
};
try {
  await page.scheme('light');
  await page.size(1366, 768);
  await page.cdp('Page.bringToFront');
  await local('up');
  // The practice database is new at every start; a copy of the one before must not stay in this browser.
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page);
  await until(`document.querySelector('.classic-status .net')`);
  await sleep(9000); // the worker stores the page, the engine copies the customers
  check('signed in, on Home; the status bar says online', (await page.run('location.pathname')) === '/home' && /Online/.test(await net()), await net());

  await local('down');
  await page.go(`${APP}/home`, `document.body`);
  await sleep(500);
  // The proxy's own page (src/proxy.ts), outside the frame: its link is the only way to billing on it.
  check('Home says the cloud is silent, with the way to billing', /cloud is not answering/i.test(await text()) && (await page.run(`!!document.querySelector('a[href="/billing"]')`)), (await text()).slice(0, 200));

  // The browser's own cache may be emptied at any time (a phone keeps little), and it still held every
  // file this PC had opened: only this PC's copy, the service worker's, may count.
  await page.cdp('Network.clearBrowserCache');
  await page.offline(true);
  // A file that is nowhere: only a worker that can still reach the server gets an answer (a 404).
  check('the worker has no network either', await page.run(`fetch('/_next/static/offline-probe.js', { cache: 'no-store' }).then(() => false, () => true)`));
  await page.go(`${APP}/billing`, `document.body`);
  check("Durga's Sales Invoice opens from this PC's copy", await until(`document.querySelector('.cinv')`, 15000), (await text('main')).slice(0, 200));
  check('no internet is said on the status bar', await until(`/No internet/.test(document.querySelector('.classic-status .net')?.innerText)`), await net());
  check('the company name is still there', /Vettrivel/i.test(await text('.classic-status .mark-name')), await text('.classic-status .mark-name'));

  // A bill on this PC: the party and the product come from the copy. By the keyboard alone: Party Code,
  // Order Mode (DIRECT), Ref No, Item Code, Quantity, Rate.
  const inBox = (what) => until(`document.activeElement?.dataset.box === '${what}'`);
  const inPlace = (what) => until(`document.activeElement?.closest('[data-place="${what}"]')`);
  await inPlace('party');
  await page.type('a001');
  await until(`document.querySelector('[data-place="party"] [role="option"]')`);
  await enter();
  const party = () => page.run(`document.querySelector('.cord .cdrop-name input')?.value ?? ''`);
  check('a party from this PC', await until(`document.querySelector('.cord .cdrop-name input')?.value === 'Annai Tools'`), await party());
  await inBox('mode');
  await enter();
  await inBox('refNo');
  await page.type('at/4');
  await enter();
  await inBox('refDate');
  await enter();
  await inPlace('item');
  await page.type('p0005');
  await until(`document.querySelector('[data-place="item"] [role="option"]')`);
  await enter();
  await inBox('quantity');
  await page.type('300');
  await enter();
  await inBox('rate');
  await enter(); // the product's own rate: the line goes into the grid
  const total = () => page.run(`document.querySelector('[aria-label="Bill total"]')?.textContent ?? ''`);
  check('the total is made here', /2,21[23]\.00/.test(await total()), await total());
  await alt('s');
  await enter(); // Durga's "Are you Sure To Save": Yes
  check('saved on this device', await until(`/Saved on this device/.test(document.querySelector('main')?.innerText)`, 20000), (await text('main')).slice(0, 200));
  check('the status bar counts it', await until(`/1 bill kept here/.test(document.querySelector('.classic-status .net')?.innerText)`), await net());
  writeFileSync(join(out, 'outage-1-saved.png'), await page.shot());

  await page.offline(false);
  await local('up');
  check('it goes by itself and gets its number', await until(`/INV\\/26-27\\/\\d{4}/.test(document.querySelector('main')?.innerText)`, 60000), (await text('main')).slice(0, 300));
  check('the status bar is quiet again', await until(`/Online · all saved/.test(document.querySelector('.classic-status .net')?.innerText)`, 15000), await net());
  writeFileSync(join(out, 'outage-2-back.png'), await page.shot());
  console.log(wrong === 0 ? 'ALL GOOD' : `${wrong} WRONG`);
} catch (error) {
  writeFileSync(join(out, 'outage-failed.png'), await page.shot().catch(() => Buffer.alloc(0)));
  console.log('STOPPED', error.message, (await text().catch(() => '')).slice(0, 200));
} finally {
  await page.offline(false).catch(() => undefined);
  await local('up');
  page.close();
}
