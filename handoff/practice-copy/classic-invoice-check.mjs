// The Classic invoice (specs/durga-invoice-plan.md, task 8) in a real Edge against the practice copy:
// a bill typed with the keyboard alone, Durga's keys and checks, one bill whichever look draws it,
// every box inside its frame from 1024 to 1536 px, Classic's own file missing, the cloud down.
// Pictures in pictures-classic/. Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-invoice-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const page = await browser(9401);
let failed = 0;
let passed = 0;
const check = (ok, what) => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const picture = async (name) => writeFileSync(join(out, `${name}.png`), await page.shot());
const until = async (expression, ms = 8000) => {
  for (let left = ms; left > 0; left -= 150) {
    if (await page.run(`!!(${expression})`).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};
// By the key's place, as a keyboard sends it: modifiers 1 = Alt.
const press = async (key, code, vk, modifiers = 0) => {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(250);
};
const alt = (letter) => press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 1);
const enter = async () => {
  await page.key('Enter');
  await sleep(350);
};
const type = async (text) => {
  await page.type(text);
  await sleep(200);
};
// A real mouse: one click chooses a row, two bring it back to the entry row.
const mouse = async (selector, clicks) => {
  const point = await page.run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (let clickCount = 1; clickCount <= clicks; clickCount += 1) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount });
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount });
  }
  await sleep(300);
};
const setDate = (selector, iso) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(iso)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
/** Where the cursor is: the entry row's box, else the field's own name. */
const at = () => page.run(`document.activeElement?.closest('[data-entry-box]')?.getAttribute('data-entry-box') ?? document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? ''`);
const entryValue = (name) => page.run(`document.querySelector('[data-entry-box="${name}"] input')?.value ?? ''`);
const rows = () => page.run(`[...document.querySelectorAll('.citems .ctable tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()))`);
const total = () => page.run(`document.querySelector('[aria-label="Bill total"]')?.textContent ?? ''`);
const said = () => page.run(`document.querySelector('.cinv .csay')?.textContent ?? ''`);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const main = () => page.run(`document.querySelector('main')?.innerText ?? ''`);
const suggestion = (place) => until(`document.querySelector('${place} [role="option"]')`);
const newLookLines = () => page.run(`[...document.querySelectorAll('form[aria-label="New bill"] [data-line]')].map((line) => {
  const box = line.querySelector('[data-box="text"]');
  return (box?.matches('input') ? box : box?.querySelector('input'))?.value ?? '';
}).filter(Boolean)`);
// Every box keeps inside its frame (its cell of the entry row, its column of the tax box) and shows
// all its words. An input is about 20 letters wide unless told otherwise: in a narrow cell of the
// entry row it ran under its neighbour, its number hidden. A select's words are measured, as a
// select shows no overflow of its own.
const spills = () => page.run(`(() => {
  const bad = [];
  const pen = document.createElement('canvas').getContext('2d');
  const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.closest('.centry > *')?.querySelector('.chead-cap')?.textContent || el.textContent.trim().slice(0, 24);
  for (const el of document.querySelectorAll('.cinv-left input, .cinv-left select, .cinv-left button, .cinv-left output, .cinv-left .cstate, .cbtns button, .cparties input')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const frame = (el.closest('.centry > *, .ctaxgrid > *') ?? el.closest('.cbox, .cbtns, .cparties')).getBoundingClientRect();
    if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves its frame');
    if (el.tagName === 'SELECT') {
      const style = getComputedStyle(el);
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20; // the arrow
      if (pen.measureText(el.selectedOptions[0]?.text ?? '').width > room) bad.push(nameOf(el) + ' cuts its words');
      continue;
    }
    const words = el.tagName === 'BUTTON' || el.tagName === 'OUTPUT' || el.classList.contains('cnum') || el.classList.contains('cstate');
    if (words && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  return bad;
})()`);
const describeWidth = () => page.run(`Math.round(document.querySelector('[data-entry-box="text"] input')?.getBoundingClientRect().width ?? 0)`);
const oneLineHead = () => page.run(`Math.abs(document.querySelector('#c-type').getBoundingClientRect().top - document.querySelector('#c-due').getBoundingClientRect().top) < 4`);
/** Pixels between the bottom of the tax box and the status bar, the page at its top: below 0, NET AMOUNT needs scrolling. */
const spareBelow = () => page.run(`(() => { scrollTo(0, 0); return Math.round(document.querySelector('.classic-status').getBoundingClientRect().top - document.querySelector('.ctax').getBoundingClientRect().bottom); })()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  // A device seen for the first time: nothing of an earlier run stays in this browser.
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP);
  await page.go(`${APP}/billing`, `document.querySelector('.cinv')`);
  check(await page.run(`!document.querySelector('form[aria-label="New bill"]')`), 'at 1366 px a new bill opens in Classic');
  check(await until(`document.activeElement?.getAttribute('aria-label') === 'Customer'`), 'the cursor starts on Party Name');

  // Party Name: Enter takes the suggestion and goes on to the item.
  await type('Kongu');
  await suggestion('[data-place="customer"]');
  await enter();
  check(await until(`document.querySelector('[data-place="customer"] input')?.value === 'Kongu Pump Works'`), 'Party Name: Enter takes the suggestion');
  check(await until(`document.activeElement?.closest('[data-entry-box="text"]')`), 'and the cursor goes on to Item Code / Description');
  check(await until(`/^K\\d{3}\\|KONGU PUMP WORKS$/.test([...(document.querySelector('.cparties tr[aria-selected="true"]')?.cells ?? [])].map((c) => c.textContent).join('|'))`), 'the party list marks the party, with its code');

  // Line 1, a product: its rate and GST % come with it, so Enter on Rate puts it in the grid.
  await type('M16');
  await suggestion('[data-entry-box="text"]');
  await enter();
  check((await at()) === 'quantity', 'a product: Enter goes on to Quantity');
  await type('200');
  await enter();
  check((await at()) === 'rate' && (await entryValue('rate')) === '118.75', `then Rate, the product's 118.75: ${await at()} ${await entryValue('rate')}`);
  await enter();
  let grid = await rows();
  check(grid.length === 1 && grid[0][3] === '200' && grid[0][6] === '23,750.00' && grid[0][8] === '18', `line 1 in the grid: ${JSON.stringify(grid[0])}`);
  check((await at()) === 'text', 'and the cursor is back on Item Code');

  // Line 2, typed by hand: no product, so GST % waits for a person.
  await type('Special washer 3 mm');
  await sleep(600); // the product search has answered: nothing
  await enter();
  check((await at()) === 'quantity', 'an item typed by hand: Enter goes on to Quantity');
  await type('500');
  await enter();
  await type('2.40');
  await enter();
  check((await at()) === 'gst', `no product: the cursor waits on GST % (${await at()})`);
  check(await page.run(`document.querySelector('[data-entry-box="gst"] input').classList.contains('cdue')`), 'GST % is marked to be filled');
  await type('18');
  await enter();
  grid = await rows();
  check(grid.length === 2 && grid[1][1] === '' && grid[1][2] === 'Special washer 3 mm' && grid[1][8] === '18', `line 2 in the grid: ${JSON.stringify(grid[1])}`);

  // Line 3, a product sold by the kg, left in the entry row while the widths are looked at.
  await type('M10');
  await suggestion('[data-entry-box="text"]');
  await enter();
  await type('25.5');
  await enter();
  check((await entryValue('rate')) === '96' && (await page.run(`document.querySelector('.centry select:not([disabled])').value`)) === 'kg', 'M10 comes by the kg at 96');
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: every box inside its frame, every number whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
    const room = await describeWidth();
    check(room >= 200, `${width} px: Item Code / Description is ${room} px wide (at least 200)`);
    if (width >= 1280) check(await oneLineHead(), `${width} px: Invoice Type, Invoice No., Date and Due on one line`);
    if (width >= 1366) {
      const spare = await spareBelow();
      check(spare >= 0, `${width} × ${height}: the whole bill shows, NET AMOUNT above the status bar (${spare} px to spare)`);
    }
    if (width === 1024 || width === 1536) await picture(`invoice-typing-${width}`);
  }
  await page.size(1366, 768);
  await sleep(300);
  await picture('invoice-typing-1366');
  check((await at()) === 'rate', 'the cursor stayed on Rate');
  await enter();
  grid = await rows();
  check(grid.length === 3 && grid[2][3] === '25.5' && grid[2][4] === 'kg' && grid[2][6] === '2,448.00', `line 3 in the grid: ${JSON.stringify(grid[2])}`);
  // By hand: 23,750 + 1,200 + 2,448 = 27,398; CGST and SGST 9% each, per line: 2,465.82 each; 32,329.64 → 32,330.
  check((await total()) === '₹32,330.00', `NET AMOUNT ₹32,330.00: ${await total()}`);

  // Durga's Delete key: the chosen row goes.
  await mouse('.citems .ctable tbody tr:nth-child(2)', 1);
  await press('Delete', 'Delete', 46);
  grid = await rows();
  check(grid.length === 2 && !grid.some((row) => row[2].startsWith('Special washer')), 'the Delete key takes the chosen row out');
  check((await total()) === '₹30,914.00', `and the total follows, ₹30,914.00: ${await total()}`);

  // A double-clicked row comes back to the entry row; Enter on Rate puts it back in its place.
  await mouse('.citems .ctable tbody tr:nth-child(1)', 2);
  check((await at()) === 'quantity' && (await entryValue('quantity')) === '200', 'a double-clicked row comes back to the entry row, on Quantity');
  await type('240');
  await enter();
  await enter();
  grid = await rows();
  check(grid.length === 2 && grid[0][3] === '240' && grid[0][6] === '28,500.00', `changed in its place: ${JSON.stringify(grid[0])}`);
  check((await total()) === '₹36,519.00', `₹36,519.00: ${await total()}`);

  // Alt+U is the entry row's Update (Durga's button wins over the Utilities menu).
  await type('M16');
  await suggestion('[data-entry-box="text"]');
  await enter();
  await type('10');
  await alt('u');
  grid = await rows();
  check(grid.length === 3 && grid[2][3] === '10', `Alt+U puts the line in the grid: ${grid.length} rows`);
  check(await page.run(`!document.querySelector('.classic-bar > details[open]')`), 'and does not open the Utilities menu');
  check((await total()) === '₹37,920.00', `₹37,920.00 (1,187.50 more, GST 106.88 + 106.88): ${await total()}`);
  const classicTotal = await total();

  // Clearing an unsaved bill asks in Durga's box, never the browser's (which stops every key).
  for (const [letter, what] of [['n', 'Alt+N'], ['c', 'Alt+C (Cancel)']]) {
    await alt(letter);
    check((await question()) === 'Clear this bill? It has not been saved.', `${what} on an unsaved bill asks in Durga's box: ${await question()}`);
    await press('Escape', 'Escape', 27);
    check((await question()) === '' && (await rows()).length === 3, `${what}, Esc: the bill stays`);
  }

  // One bill, whichever look draws it: below 1024 px, then a half screen, keep every line. The width
  // alone chooses the look (specs/sign-out-plan.md).
  await page.size(1000, 768);
  check(await until(`document.querySelector('form[aria-label="New bill"]')`), 'at 1000 px the new look draws the bill');
  let lines = await newLookLines();
  check(lines.length === 3 && (await total()) === classicTotal, `the same 3 lines and total there: ${lines.length} lines, ${await total()}`);
  await page.run(`(() => { const box = document.querySelector('form[aria-label="New bill"] [data-line] [data-box="quantity"]'); const input = box.matches('input') ? box : box.querySelector('input'); input.focus(); input.select(); })()`);
  await type('250');
  await sleep(400);
  const newLookTotal = await total();
  await picture('invoice-new-look-same-bill');
  await page.size(1366, 768);
  check(await until(`document.querySelector('.cinv')`), 'at 1366 px Classic is back');
  grid = await rows();
  check(grid.length === 3 && grid[0][3] === '250' && (await total()) === newLookTotal, `with the change made in the new look: ${JSON.stringify(grid.map((row) => row[3]))}, ${await total()}`);
  await page.size(683, 768); // a 1366 window snapped to half the screen
  check(await until(`document.querySelector('form[aria-label="New bill"]')`), 'a half-screen window shows the new look');
  lines = await newLookLines();
  check(lines.length === 3, `still 3 lines: ${lines.length}`);
  await page.size(1366, 768);
  check(await until(`document.querySelector('.cinv')`) && (await rows()).length === 3 && (await total()) === newLookTotal, 'full width again: Classic, the same 3 lines');
  await sleep(800); // the draft goes to disk
  // A PC that chose the new look before 8 Dec 2026 still gets Durga's screen, and the choice goes.
  await page.run(`localStorage.setItem('studflow-look', 'new')`);
  await page.go(`${APP}/billing`, `document.querySelector('main')`);
  check(await until(`document.querySelector('.cinv')`) && (await page.run(`localStorage.getItem('studflow-look')`)) === null, 'with the old choice stored, a PC still shows the Sales Invoice Entry');
  check(await until(`document.querySelectorAll('.citems .ctable tbody tr').length === 3`) && (await total()) === newLookTotal, 'after a reload the bill comes back from this PC');

  // Sign out on the status bar with this bill on the screen (review focus 2 of specs/sign-out-plan.md):
  // the question names the bills on this PC, and No (the walk answers every browser box No) keeps all.
  const asked = /^browser confirm box: \d+ bills? (is|are) still on this device\. They stay here and go out when you sign in again\. Sign out\?$/;
  await mouse('.classic-status .cs-out', 1);
  for (let i = 0; i < 40 && !page.logs.some((line) => asked.test(line)); i += 1) await sleep(200);
  await sleep(500); // what a Yes would have done would have started by now
  check(page.logs.some((line) => asked.test(line)) && (await page.run('location.pathname')) === '/billing' && (await rows()).length === 3
    && (await total()) === newLookTotal && (await page.run(`fetch('/api/ping').then((r) => r.status)`)) === 200,
  `the question names the bills on this PC, and No keeps the bill and the session: ${page.logs.find((line) => asked.test(line))?.slice(21, 60) ?? 'no question'}`);
  page.logs.splice(0, page.logs.length, ...page.logs.filter((line) => !asked.test(line)));

  // Classic's own file cannot load (offline before its first use here): the new look takes the bill.
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.size(900, 768);
  await page.go(`${APP}/billing`, `document.querySelector('form[aria-label="New bill"]')`);
  await page.cdp('Network.setBlockedURLs', { urls: ['*/_next/static/chunks/*'] });
  await page.size(1366, 768);
  // React first takes the new width, asks for Classic's file and shows "Opening…" while it fails:
  // a look straight after the resize would still see the 900 px drawing.
  await sleep(1500);
  check(await until(`innerWidth === 1366 && document.querySelector('form[aria-label="New bill"]') && !document.querySelector('.cinv') && !document.querySelector('main').innerText.includes('Opening…')`, 15000), 'Classic cannot load: the new-look editor opens instead');
  check((await newLookLines()).length === 3 && (await total()) === newLookTotal, 'on the same bill');
  await picture('invoice-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  // Save: Durga's question, No first, then Yes; the number comes back.
  await page.go(`${APP}/billing`, `document.querySelector('.cinv') && document.querySelectorAll('.citems .ctable tbody tr').length === 3`);
  await alt('s');
  check((await question()) === 'Are you Sure To Save', `Alt+S asks: ${await question()}`);
  await press('Escape', 'Escape', 27);
  check((await question()) === '' && (await said()) === 'Sales Invoice Not Saved' && (await rows()).length === 3, `Esc is No: ${await said()}`);
  await alt('s');
  await enter(); // with its character, as a keyboard sends it: a button answers only that
  check(await until(`/INV\\/26-27\\/\\d{4}/.test(document.querySelector('main').innerText)`, 20000), 'Enter is Yes: saved, with its bill number');
  check(/Sales Invoice Saved successfully/.test(await main()), 'Durga\'s words: Sales Invoice Saved successfully');
  await picture('invoice-saved-1366');
  const firstNo = /INV\/26-27\/\d{4}/.exec(await main())?.[0] ?? '';

  // Durga's "Check Last Invoice Date": not before the last bill.
  await alt('n');
  check(await until(`document.querySelector('.cinv') && document.querySelectorAll('.citems .ctable tbody tr').length === 0`), 'Alt+N on the saved bill opens a new one');
  await mouse('.cparties tbody tr:nth-child(1)', 2);
  check(await until(`document.querySelector('[data-place="customer"] input')?.value === 'Annai Tools'`), 'a double-click in the party list takes the party');
  check(await until(`document.activeElement?.closest('[data-entry-box="text"]')`), 'and the cursor goes on to the item');
  await type('M16');
  await suggestion('[data-entry-box="text"]');
  await enter();
  await type('4');
  await enter();
  await enter();
  const yesterday = await page.run(`(() => { const d = new Date(document.querySelector('#c-date').max + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })()`);
  await setDate('#c-date', yesterday);
  await sleep(300);
  await alt('s');
  check((await said()) === 'Check Last Invoice Date' && (await question()) === '' && (await at()) === 'c-date', `dated before the last bill: ${await said()}, cursor on ${await at()}`);
  await setDate('#c-date', await page.run(`document.querySelector('#c-date').max`));
  await sleep(300);

  // The cloud stops: the bill is kept on this PC and gets its number when the cloud is back.
  await local('down');
  await alt('s');
  check((await question()) === 'Are you Sure To Save', 'with the cloud down, Save still asks');
  await enter(); // with its character, as a keyboard sends it: a button answers only that
  check(await until(`/Saved on this device/.test(document.querySelector('main').innerText)`, 20000), 'saved on this device');
  await picture('invoice-cloud-down-1366');
  await local('up');
  check(await until(`/INV\\/26-27\\/\\d{4}/.test(document.querySelector('main').innerText)`, 60000), 'the cloud is back: it gets its number by itself');

  // Step 2b, a bill already made: found by its number, read-only, edited and updated, found by
  // party from the list, printed, cancelled with its reason; and offline, Find says why not.
  const buttonsOpen = () => page.run(`[...document.querySelectorAll('.cbtn')].filter((b) => !b.disabled).map((b) => b.textContent.trim()).join(' ')`);
  const shortNo = String(Number(firstNo.split('/')[2]));
  await alt('n');
  check(await until(`document.querySelector('.cinv') && document.querySelectorAll('.citems .ctable tbody tr').length === 0`), 'a new bill again');
  check((await buttonsOpen()) === 'New Find Cancel Exit', `an empty bill is Durga's Start: ${await buttonsOpen()}`);
  await alt('f');
  check(await until(`document.activeElement?.id === 'c-find'`), 'Alt+F: the cursor goes to the Invoice No. box');
  check(await until(`document.querySelectorAll('.cbills tbody tr').length > 0`), 'and the bills list shows the latest bills');
  await enter();
  check((await said()) === 'Enter Invoice No', `Enter on an empty box asks for the number: ${await said()}`);
  await type(shortNo);
  await enter();
  check(await until(`document.querySelector('.cinvno')?.textContent === ${JSON.stringify(firstNo)}`), `"${shortNo}" finds ${firstNo}`);
  check((await rows()).length === 3 && (await total()) === newLookTotal, `the bill as saved: ${(await rows()).length} lines, ${await total()}`);
  check((await said()) === `Found ${firstNo}. Press Edit to change it`, `it says: ${await said()}`);
  check((await buttonsOpen()) === 'Edit Delete Print Cancel Exit', `Find opens Edit, Delete, Print, Cancel, Exit: ${await buttonsOpen()}`);
  check(await until(`document.activeElement?.textContent.trim() === 'Edit'`), 'the cursor waits on Edit');
  check(await page.run(`document.querySelector('[data-entry-box="quantity"] input').disabled && document.querySelector('[aria-label="Customer"]').disabled && !document.querySelector('[aria-label="Say or type the bill"]')`), 'read-only, and Say or type is not there');
  check(await page.run(`['quantity', 'rate', 'gst'].every((name) => document.querySelector('[data-entry-box="' + name + '"] input').value === '')`), 'the entry row is empty before Edit');
  check(await page.run(`(() => { const box = document.querySelector('.cbills').getBoundingClientRect(); const table = document.querySelector('.cbills table'); return table.getBoundingClientRect().right <= box.right + 0.5 && [...table.querySelectorAll('td')].every((cell) => cell.classList.contains('cname') || cell.scrollWidth <= cell.clientWidth + 1); })()`), 'the bills list fits its box, every number and amount whole');
  check(await oneLineHead(), '1366 px: the bill number keeps the header on one line');
  let bad = await spills();
  check(bad.length === 0, `a found bill: every box inside its frame${bad.length ? `: ${bad.join('; ')}` : ''}`);
  await mouse('.citems .ctable tbody tr:nth-child(1)', 2);
  check((await said()) === 'Edit is not Activated. Click Edit Option before Double Click the Item', `a double-click before Edit: ${await said()}`);
  await page.size(1536, 864);
  await sleep(400);
  await picture('find-1536');
  await page.size(1366, 768);
  await sleep(300);

  await alt('e');
  check((await buttonsOpen()) === 'Update Cancel Exit', `Edit opens Update, Cancel, Exit: ${await buttonsOpen()}`);
  check(await page.run(`document.querySelector('#c-date').disabled && document.querySelector('[aria-label="Customer"]').disabled && !document.querySelector('[data-entry-box="quantity"] input').disabled`), 'Edit: the date and the party stay, the lines open');
  bad = await spills();
  check(bad.length === 0, `in Edit: every box inside its frame${bad.length ? `: ${bad.join('; ')}` : ''}`);
  await page.size(1536, 864);
  await sleep(400);
  await picture('edit-1536');
  await page.size(1366, 768);
  await sleep(300);
  await mouse('.citems .ctable tbody tr:nth-child(1)', 2);
  check((await at()) === 'quantity' && (await entryValue('quantity')) === '250', `a double-clicked row comes to the entry row: ${await entryValue('quantity')}`);
  await type('300');
  await enter();
  await enter();
  // By hand: M16 300 × 118.75 = 35,625 (GST 3,206.25 + 3,206.25), M10 2,448 (220.32 + 220.32), M16 10 = 1,187.50 (106.88 + 106.88): 46,327.40.
  check((await total()) === '₹46,327.00', `the changed bill, ₹46,327.00: ${await total()}`);
  await alt('u');
  check((await question()) === 'Are you Sure To Update', `Alt+U, the entry row empty, asks: ${await question()}`);
  await press('Escape', 'Escape', 27);
  check((await said()) === 'Sales Invoice Not Modified', `Esc is No: ${await said()}`);
  await alt('u');
  await enter(); // with its character, as a keyboard sends it: a button answers only that
  check(await until(`document.querySelector('.cinv .csay')?.textContent === 'Sales Invoice Modified successfully'`, 15000), `Yes: ${await said()}`);
  check((await buttonsOpen()) === 'Edit Delete Print Cancel Exit' && (await total()) === '₹46,327.00', 'shown again as stored, read-only');
  const stored = await page.run(`fetch('/api/invoices?q=' + encodeURIComponent(${JSON.stringify(firstNo)})).then((r) => r.json()).then((j) => j.data.rows.find((r) => r.invoice_no === ${JSON.stringify(firstNo)})?.grand_total ?? null)`);
  check(stored === '46327.00', `the database has the new total, the number kept: ${stored}`);

  await alt('c');
  check((await buttonsOpen()) === 'New Find Cancel Exit', 'Cancel goes back to Start');
  await alt('f');
  await until(`document.activeElement?.id === 'c-find'`);
  await type('Annai');
  await enter();
  check(await until(`document.querySelectorAll('.cbills tbody tr').length > 0 && [...document.querySelectorAll('.cbills tbody tr')].every((r) => r.textContent.includes('ANNAI'))`), 'letters in the box search the list by party');
  await mouse('.cbills tbody tr:nth-child(1)', 2);
  check(await until(`document.querySelector('[aria-label="Customer"]')?.value === 'Annai Tools'`), 'a double-click in the list opens that bill');

  await alt('p');
  check((await question()) === 'Do You want to Print This Report', `Alt+P asks: ${await question()}`);
  await enter();
  check(await until(`location.pathname.endsWith('/print') && location.search.includes('copies=all')`, 15000), 'Yes opens the bill\'s print page, all copies');
  check(await until(`/TRIPLICATE FOR SUPPLIER/.test(document.documentElement.textContent)`, 15000), 'the three copies of Rule 48 are there');
  await page.go(`${APP}/billing`, `document.querySelector('.cinv')`);

  await alt('f');
  await until(`document.activeElement?.id === 'c-find'`);
  await type(shortNo);
  await enter();
  await until(`document.querySelector('.cinvno')?.textContent === ${JSON.stringify(firstNo)}`);
  await alt('d');
  check((await question()) === 'Are you Sure To Cancel This Bill. The number stays', `Alt+D asks: ${await question()}`);
  check(await until(`document.activeElement?.getAttribute('aria-label') === 'Why is it cancelled?'`), 'and asks why, the cursor in the box');
  await type('ab');
  check(await page.run(`[...document.querySelectorAll('dialog.cdialog[open] button')].find((b) => b.textContent.trim() === 'Yes').disabled`), 'Yes waits for a reason of 3 letters');
  await type('c party returned the goods');
  await enter();
  check(await until(`document.querySelector('.cinv .csay')?.textContent === 'Sales Invoice Cancelled successfully'`, 15000), `Yes: ${await said()}`);
  check((await buttonsOpen()) === 'Print Cancel Exit', `a cancelled bill opens only: ${await buttonsOpen()}`);
  check(await page.run(`document.querySelector('.cinvno').textContent === ${JSON.stringify(firstNo)} && /✕ Cancelled: abc party returned the goods/.test(document.querySelector('.chead').innerText)`), 'it keeps its number, and shows the reason');

  await alt('c');
  await local('down');
  await alt('f');
  await sleep(600);
  if (await page.run(`document.activeElement?.id === 'c-find'`)) {
    await type(shortNo);
    await enter();
  }
  check(await until(`document.querySelector('.cinv .csay')?.textContent === 'Find, Edit, Delete and Print need the internet'`, 15000), `without the cloud: ${await said()}`);
  await local('up');
  await alt('c');

  // Seven lines: the grid keeps its size and shows its newest line; the bill stays on one screen.
  await alt('n');
  await until(`document.querySelector('.cinv')`);
  await type('Siruvani');
  await suggestion('[data-place="customer"]');
  await enter();
  await until(`document.activeElement?.closest('[data-entry-box="text"]')`);
  for (let kg = 1; kg <= 7; kg += 1) {
    await type('M10');
    await suggestion('[data-entry-box="text"]');
    await enter();
    await type(String(kg));
    await enter();
    await enter();
  }
  check((await rows()).length === 7, `seven lines typed: ${(await rows()).length}`);
  check(await page.run(`(() => { const box = document.querySelector('.cgrid').getBoundingClientRect(); const last = document.querySelector('.citems .ctable tbody tr:last-child').getBoundingClientRect(); return last.top >= box.top - 1 && last.bottom <= box.bottom + 1; })()`), 'the grid scrolls to show its newest line');
  for (const [width, height] of [[1366, 768], [1536, 864]]) {
    await page.size(width, height);
    await sleep(400);
    const spare = await spareBelow();
    check(spare >= 0, `${width} × ${height}, seven lines: NET AMOUNT above the status bar (${spare} px to spare)`);
  }
  await picture('invoice-seven-lines-1536');

  // A bill of 14 lakh: every figure still shows whole, at the narrowest Classic and on a laptop.
  await page.size(1366, 768);
  await sleep(300);
  await type('M16');
  await suggestion('[data-entry-box="text"]');
  await enter();
  await type('10000');
  await enter();
  await enter();
  // By hand: 1 to 7 kg at 96 = 2,688, GST 241.92 + 241.92; 10,000 × 118.75 = 11,87,500, GST 1,06,875 + 1,06,875;
  // 14,04,421.84, rounded 14,04,422.
  check((await total()) === '₹14,04,422.00', `₹14,04,422.00: ${await total()}`);
  for (const width of [1024, 1366]) {
    await page.size(width, 768);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px, 14 lakh: every figure whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
  }
  await picture('invoice-big-bill-1366');

  // Alt+X (Durga's Exit) leaves; a bill being typed waits on this PC.
  await sleep(800);
  await alt('x');
  check(await until(`location.pathname === '/home'`), 'Alt+X goes Home');
  await page.go(`${APP}/billing`, `document.querySelector('.cinv')`);
  check(await until(`document.querySelector('[data-place="customer"] input')?.value === 'Siruvani Motors'`), 'and the bill being typed is still there');

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('invoice-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
