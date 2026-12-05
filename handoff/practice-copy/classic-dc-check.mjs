// The Classic Delivery Challan (specs/durga-dc-plan.md, task 4) in a real Edge against the practice
// copy: Find by number, party code, name and from the list; Edit and Update (a bad vehicle, a bad
// phone, No, Yes, nothing changed, an emptied box, Cancel, another PC's change kept); Delete opens
// the bill; Print opens the challan's three copies; New and Alt+N open a new bill; a cancelled
// bill's challan, also one cancelled while it is open here; every box inside its frame from 1024 to
// 1536 px; a phone keeps "Send goods", and so does a PC that cannot load Classic's file. Pictures in
// pictures-classic/. Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-dc-check.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { browser, signIn, sleep } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const page = await browser(9421);
let failed = 0;
let passed = 0;
const check = (ok, what) => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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
const yes = () => press('y', 'KeyY', 89);
const no = () => press('n', 'KeyN', 78);
const enter = async () => {
  await page.key('Enter');
  await sleep(300);
};
const type = async (text) => {
  await page.type(text);
  await sleep(200);
};
const mouse = async (selector, clicks = 1) => {
  const point = await page.run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (let clickCount = 1; clickCount <= clicks; clickCount += 1) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount });
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount });
  }
  await sleep(300);
};
/** A box's value set as React sees typing. */
const setBox = (selector, text) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(text)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
/** The cloud as this signed-in browser sees it; `status` beside the reply. */
const api = (path, method = 'GET', body) => page.run(`fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { 'content-type': 'application/json' }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ''} })
  .then(async (r) => ({ status: r.status, ...(await r.json()) }))`);
const partyNamed = async (name) => (await api(`/api/customers?q=${encodeURIComponent(name)}`)).data.rows.find((row) => row.name === name);
const kept = async (id) => (await api(`/api/deliveries/${id}`)).data.delivery;

/** Where the cursor is: a step of Where it is, a box of the challan, a button (alt-e), a row of the list, else the field's own name. */
const WHERE = `(() => { const el = document.activeElement; if (!el) return '';
  if (el.name === 'dc-step') return 'step-' + el.value + (el.checked ? ' (checked)' : '');
  if (el.dataset.box) return el.dataset.box; if (el.dataset.alt) return 'alt-' + el.dataset.alt;
  if (el.closest('.cdc-list tbody tr')) return 'row-' + el.closest('tr').cells[0].textContent;
  return el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase(); })()`;
const at = () => page.run(WHERE);
const cursorOn = (where) => until(`${WHERE} === ${JSON.stringify(where)}`);
const said = () => page.run(`document.querySelector('.cdc .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('.cdc .csay')?.textContent === ${JSON.stringify(words)}`);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const asked = (words) => until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(words)}`);
const working = () => page.run(`[...document.querySelectorAll('.cdc .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
const showing = (number) => until(`document.querySelector('output#c-find')?.textContent === ${JSON.stringify(number)}`);
const boxes = () => page.run(`(() => { const v = (b) => document.querySelector('.cdc [data-box="' + b + '"]')?.value ?? null;
  return { mode: v('mode'), vehicle: v('vehicle'), driver: v('driver'), phone: v('phone'), lr: v('lr'), status: document.querySelector('.cdc input[name="dc-step"]:checked')?.value ?? null }; })()`);
const head = () => page.run(`({ date: document.querySelector('#dc-date')?.value ?? '', bill: document.querySelector('.cdc-bill')?.textContent ?? '',
  billHref: document.querySelector('a.cdc-bill')?.getAttribute('href') ?? '', code: document.querySelector('.cdc-code')?.value ?? '',
  party: document.querySelector('#dc-party')?.value ?? '', to: document.querySelector('.cdc-to')?.textContent ?? '', freight: document.querySelector('.cdc-out')?.textContent ?? '' })`);
const goods = () => page.run(`[...document.querySelectorAll('.cdc-grid tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))`);
const foot = () => page.run(`document.querySelector('.cdc-items .cfoot')?.textContent ?? ''`);
const list = () => page.run(`[...document.querySelectorAll('.cdc-list tbody tr')].map((r) => ({ dc: r.cells[0].textContent, date: r.cells[1].textContent,
  party: r.cells[2].textContent, where: r.cells[3].textContent, gone: r.classList.contains('cgone'), chosen: r.getAttribute('aria-selected') === 'true' }))`);
const listShows = (numbers) => until(`${JSON.stringify(JSON.stringify(numbers))} === JSON.stringify([...document.querySelectorAll('.cdc-list tbody tr')].map((r) => r.cells[0].textContent))`);
const whereIs = (short) => page.run(`[...document.querySelectorAll('.cdc-list tbody tr')].find((r) => r.cells[0].textContent === ${JSON.stringify(short)})?.cells[3].textContent ?? null`);
// How a row of the list is drawn, cell by cell: the colour of its words and their line.
const rowLook = (short) => page.run(`[...([...document.querySelectorAll('.cdc-list tbody tr')].find((r) => r.cells[0].textContent === ${JSON.stringify(short)})?.cells ?? [])]
  .map((td) => { const s = getComputedStyle(td); return s.color + ' ' + s.textDecorationLine; })`);
// Every chosen row of a Classic list is white on the blue (#0078d7, 4.50 : 1); a cancelled one stays struck through.
const WHITE_STRUCK = 'rgb(255, 255, 255) line-through';
const readsAs = (looks, look) => looks.length === 4 && looks.every((one) => one === look);
const START = ['New', 'Find', 'Cancel', 'Exit'];
const FOUND = ['Edit', 'Delete', 'Print', 'Cancel', 'Exit'];
const EDIT = ['Update', 'Cancel', 'Exit'];
const KEPT = ['Print', 'Cancel', 'Exit'];

/** As the owner finds a challan: Cancel until Start, Find, the words, Enter. */
const find = async (text) => {
  for (let i = 0; i < 2 && (await page.run(`!!document.querySelector('output#c-find')?.textContent`)); i += 1) await alt('c');
  await alt('f');
  await until(`document.activeElement?.id === 'c-find' && document.activeElement.tagName === 'INPUT'`);
  await type(text);
  await enter();
};

// Every box keeps inside its frame and shows all its words; the goods never scroll sideways; the
// DC numbers and the steps of the list are whole (a party may end in "…"); the page does not scroll sideways.
const spills = () => page.run(`(() => {
  const bad = [];
  const pen = document.createElement('canvas').getContext('2d');
  const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 24) || el.className;
  for (const el of document.querySelectorAll('.cdc .cinv-left input:not([type=radio]), .cdc .cinv-left select, .cdc .cinv-left output, .cdc .cinv-left a, .cdc .cinv-left label, .cdc .cbtns button, .cdc .cdc-list input')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const frame = el.closest('.cbox, .cbtns, .cparties').getBoundingClientRect();
    if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves its frame');
    if (el.tagName === 'SELECT') {
      const style = getComputedStyle(el);
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20; // the arrow
      if (pen.measureText(el.selectedOptions[0]?.text ?? '').width > room) bad.push(nameOf(el) + ' cuts its words');
      continue;
    }
    const words = ['BUTTON', 'LABEL', 'OUTPUT', 'A'].includes(el.tagName);
    if (words && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  const grid = document.querySelector('.cdc-grid');
  if (grid && grid.scrollWidth > grid.clientWidth + 1) bad.push('the goods scroll sideways (' + grid.scrollWidth + ' in ' + grid.clientWidth + ')');
  for (const cell of document.querySelectorAll('.cdc-list tbody td:first-child, .cdc-list tbody td:nth-child(4)')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('"' + cell.textContent + '" is cut');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);
/** Pixels between the say line and the status bar, the page at its top: below 0, it needs scrolling. */
const spareBelow = () => page.run(`(() => { scrollTo(0, 0); return Math.round(document.querySelector('.classic-status').getBoundingClientRect().top - document.querySelector('.cdc .cinv-left > .cfoot').getBoundingClientRect().bottom); })()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  // In every frame until the challan screen is drawn: is any of "Send goods" on the screen? Classic
  // must hide it before the first paint, not a moment later.
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__newLookFrames = 0;
    const look = () => {
      const box = document.querySelector('.look-new-only');
      if (box && box.getClientRects().length > 0) window.__newLookFrames += 1;
      if (!document.querySelector('.cdc') && performance.now() < 15000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })()` });
  await signIn(page, APP);
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const [year, month] = today.split('-').map(Number);
  const first = month >= 4 ? year : year - 1;
  const fy = `${String(first).slice(2)}-${String(first + 1).slice(2)}`;
  const dc = (n) => `DC/${fy}/${String(n).padStart(4, '0')}`;
  const inv = (n) => `INV/${fy}/${String(n).padStart(4, '0')}`;
  const all = (await api('/api/deliveries')).data.rows;
  const row = (n) => all.find((r) => r.dc_no === dc(n));
  check(all.length === 16 && all[0].dc_no === dc(16) && all.every((r) => r.invoice_no === inv(Number(r.dc_no.slice(-4)))), `the practice copy has 16 challans, each with the bill of its number (${all.length}, newest ${all[0]?.dc_no})`);
  const murugan = await partyNamed('Murugan Engineering Works');
  const kongu = await partyNamed('Kongu Pump Works');

  // ---- Start
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);
  check((await page.run('window.__newLookFrames')) === 0, `at 1366 px /dispatch opens Durga's Delivery Challan, "Send goods" never on the screen (${await page.run('window.__newLookFrames')} frames)`);
  check(await cursorOn('alt-f'), `the cursor starts on Find (${await at()})`);
  check(eq(await working(), START), `Start: ${(await working()).join(', ')}`);
  check(await until(`document.querySelectorAll('.cdc-list tbody tr').length === 16`), 'the list shows the 16 challans');
  let rows = await list();
  const order = all.map((r) => r.dc_no.slice(-4));
  check(eq(rows.map((r) => r.dc), order), `newest first, as the bills: ${rows.map((r) => r.dc).join(' ')}`);
  check(eq([rows.find((r) => r.dc === '0016')?.where, rows.find((r) => r.dc === '0014')?.where, rows.find((r) => r.dc === '0001')?.where], ['○ Not packed', '➜ On the way', '✓ Delivered']), `where each is, a sign and words: ${rows.slice(0, 4).map((r) => `${r.dc} ${r.where}`).join(' · ')}`);
  const gone = rows.find((r) => r.dc === '0012');
  check(gone?.where === '✕ Cancelled' && gone.gone, `the cancelled bill's challan: ${gone?.where}, struck through`);
  check(rows.every((r) => /^\d\d-\d\d$/.test(r.date) && r.party === r.party.toUpperCase()), 'each row: DC No | Date DD-MM | PARTY | Where');
  check((await page.run(`document.querySelector('output#c-find')?.textContent`)) === '' && (await goods()).length === 0 && (await foot()) === 'The goods come from the bill', 'nothing shown yet');
  await picture('dc-start-1366');

  // ---- The first load of /dispatch: every script its HTML names, gzipped (CLAUDE.md: 170 KB a route).
  // The challan screen itself is loaded later, by import(), so it is not counted here.
  const html = await page.run(`fetch('/dispatch').then((r) => r.text())`);
  const sources = new Set([...html.matchAll(/<script\b([^>]*)>/g)].map(([, attrs]) => attrs).filter((attrs) => !/\bnoModule\b/i.test(attrs))
    .map((attrs) => /\bsrc="([^"]+)"/.exec(attrs)?.[1]).filter((src) => src?.startsWith('/_next/static/')));
  let bytes = 0;
  for (const src of sources) bytes += gzipSync(readFileSync(join(here, '..', '..', '.next', decodeURIComponent(src.replace(/^\/_next\//, '').split('?')[0])))).length;
  check(sources.size > 0 && bytes / 1024 <= 170, `/dispatch first load: ${sources.size} scripts, ${(bytes / 1024).toFixed(1)} KB gzipped of 170`);

  // ---- Find: nothing typed, a number nobody has
  await alt('f');
  check(await until(`document.activeElement?.id === 'c-find' && document.activeElement.tagName === 'INPUT' && document.activeElement.placeholder === 'DC No. or party'`), 'Alt+F: the DC No. box takes a number or a party');
  await enter();
  check(await saying('Enter DC No'), `Enter with nothing typed: "${await said()}"`);
  await type('99');
  await enter();
  check(await saying('No challan has this number'), `"99": "${await said()}"`);
  check(await until(`document.querySelector('.cdc-list input').value === '99' && document.querySelectorAll('.cdc-list tbody tr').length === 0`), 'the list looks for it too, and shows no other challan as if it matched');
  check(await until(`document.querySelector('.cdc-list .cnote')?.textContent === 'No challan found'`), 'the list says "No challan found"');
  await page.key('Escape');
  check(await cursorOn('alt-f') && eq(await working(), START), 'Escape: back to Start, the cursor on Find');

  // ---- Find by number: the whole challan from its bill
  await find('14');
  check(await showing(dc(14)), `"14" opens ${dc(14)}`);
  check(await saying(`Found ${dc(14)}. Press Edit to change it`), `it says "${await said()}"`);
  check(await cursorOn('alt-e'), `the cursor on Edit (${await at()})`);
  check(eq(await working(), FOUND), `Found: ${(await working()).join(', ')}`);
  const doc14 = (await api(`/api/deliveries/${row(14).id}`)).data;
  const h14 = await head();
  check(h14.bill === inv(14) && h14.billHref === `/invoices/${row(14).invoice_id}`, `Bill No. ${h14.bill}, a link to its bill`);
  check(h14.date === doc14.delivery.dc_date && h14.code === murugan.party_code && h14.party === 'Murugan Engineering Works', `Date ${h14.date}, Party ${h14.code} / ${h14.party}`);
  // The bill's own copy of the party (the practice seed's Murugan), on one line, its phone last.
  const snap14 = doc14.invoice.customer_snapshot;
  const place14 = (doc14.delivery.delivery_address ?? snap14.address ?? '').split(/[\r\n]+/).map((part) => part.trim()).filter(Boolean).join(', ');
  check(place14 !== '' && h14.to.startsWith(`Deliver to: ${place14}`) && (!snap14.phone || h14.to.replace(/\D/g, '').endsWith(snap14.phone.replace(/\D/g, ''))), `"${h14.to}"`);
  check(doc14.delivery.freight_paid_by === 'seller' && h14.freight === 'We pay, on bill', `Freight as billed: "${h14.freight}"`);
  const lines14 = await goods();
  check(lines14.length === 4 && lines14.every((l, i) => l[0] === String(i + 1) && /^P\d{4}$/.test(l[1])), `four goods, each with its product ID: ${lines14.map((l) => l[1]).join(' ')}`);
  // fill.mjs bills pieces without a weight; only the line billed by the kilo has one.
  check(doc14.items.every((i) => (i.billing_unit === 'kg') === (i.total_weight_kg !== null)), 'the practice bill: a weight only on the line billed by the kilo');
  check(eq(lines14.map((l) => l.slice(3)), [
    ['100', 'PCS', '', '42.50', '4,250.00', '7318'],
    ['40', 'PCS', '', '118.75', '4,750.00', '7318'],
    ['25.5', 'KG', '25.500', '96.00', '2,448.00', '7318'],
    ['200', 'PCS', '', '6.25', '1,250.00', '3926'],
  ]), `Qty | Unit | Kg | Rate | Value | HSN as billed: ${lines14.map((l) => l.slice(3).join(' | ')).join(' · ')}`);
  check((await foot()) === `4 items · 25.500 kg (3 have no weight) · Value 12,698.00 · From bill ${inv(14)}`, `the foot says the kilograms are not the whole: "${await foot()}"`);
  check(eq(await boxes(), { mode: 'own_vehicle', vehicle: 'TN66C9001', driver: 'Kumar', phone: '', lr: '', status: 'dispatched' }), `Dispatch Details and Where it is: ${JSON.stringify(await boxes())}`);
  check(await page.run(`[...document.querySelectorAll('.cdc-send input, .cdc-send select')].every((el) => el.disabled)`), 'shown, not open for change');
  await setBox('.cdc-list input', '');
  check(await until(`document.querySelectorAll('.cdc-list tbody tr').length === 16 && document.querySelector('.cdc-list tr[aria-selected="true"]')?.cells[0].textContent === '0014'`), 'the list marks it');
  await picture('dc-found-1366');
  await mouse('a.cdc-bill');
  check(await until(`location.pathname === ${JSON.stringify(`/invoices/${row(14).invoice_id}`)}`), 'Bill No. opens the bill');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);

  // ---- Find by party: its code in small letters, a name with two challans, then from the list
  await find(kongu.party_code.toLowerCase());
  check(await showing(dc(6)), `${kongu.party_code.toLowerCase()}: Kongu Pump Works' only challan opens, ${dc(6)}`);
  await find('noyyal');
  check(await until(`document.querySelector('.cdc-list input').value === 'NOYYAL'`) && (await listShows(['0016', '0007'])), `"noyyal": the list shows Noyyal Castings' two challans, newest first (${(await list()).map((r) => r.dc).join(', ')})`);
  check((await said()) === '' && (await page.run(`document.querySelector('input#c-find')?.value`)) === 'noyyal', 'nothing is said, the DC No. box keeps the words');
  await picture('dc-list-1366');
  await page.run(`document.querySelector('.cdc-list input').focus()`);
  await enter();
  check(await cursorOn('row-0016'), `Enter in the list's box: the first challan (${await at()})`);
  await enter();
  check(await showing(dc(16)), 'Enter opens it');
  await mouse('.cdc-list tbody tr:nth-child(2)', 2);
  check(await showing(dc(7)), 'a double-click opens the other');
  check(await until(`document.querySelector('.cdc-list tr[aria-selected="true"]')?.cells[0].textContent === '0007'`), 'and the list marks it');

  // ---- Edit and Update, with the keyboard
  await mouse('.cdc-list tbody tr:nth-child(1)', 2);
  check(await showing(dc(16)), `${dc(16)} again`);
  const id16 = row(16).id;
  check((await head()).to.startsWith('Deliver to: SIDCO, Coimbatore · Phone 9'), `with the party's phone: "${(await head()).to}"`);
  await alt('e');
  check(await saying(`Editing ${dc(16)}: change the Dispatch Details or Where it is, then Update`), `Alt+E: "${await said()}"`);
  check(await cursorOn('mode') && eq(await working(), EDIT), `the cursor on Mode; ${(await working()).join(', ')}`);
  await page.key('ArrowDown');
  await sleep(200);
  check((await boxes()).mode === 'transporter', `the arrow chooses the next way: ${(await boxes()).mode}`);
  await enter();
  check(await cursorOn('vehicle'), `Enter: Vehicle No (${await at()})`);
  await type('AB');
  await alt('u');
  check(await saying('Vehicle number looks like TN38AB1234'), `a short vehicle number, said before asking: "${await said()}"`);
  check(await cursorOn('vehicle') && (await question()) === '', 'the cursor back on Vehicle No, nothing asked');
  await setBox('#dc-vehicle', 'tn 38 ab-1234');
  await page.run(`document.querySelector('#dc-vehicle').focus()`);
  await enter();
  check(await cursorOn('driver'), `Enter: Driver (${await at()})`);
  await type('Selvam');
  await enter();
  check(await cursorOn('phone'), `Enter: Driver Phone (${await at()})`);
  await type('12345');
  await alt('u');
  check(await saying('Driver phone: use 10 to 15 digits'), `a short phone: "${await said()}"`);
  check(await cursorOn('phone'), 'the cursor back on Driver Phone');
  await setBox('#dc-phone', '98765 43210');
  await page.run(`document.querySelector('#dc-phone').focus()`);
  await enter();
  check(await cursorOn('lr'), `Enter: LR No (${await at()})`);
  await type('LR 7788');
  await enter();
  check(await cursorOn('step-pending (checked)'), `Enter: Where it is, on the step that is checked (${await at()})`);
  check((await page.run('scrollY')) === 0, `and the page stays put: nothing goes under the menu bar (scrolled ${await page.run('scrollY')} px)`);
  await page.key('ArrowDown');
  check(await until(`document.querySelector('.cdc input[name="dc-step"]:checked')?.value === 'packed'`), 'the arrow moves it to Packed');
  await enter();
  check(await cursorOn('alt-u'), `Enter: Update (${await at()})`);
  await picture('dc-edit-1366');
  await enter();
  check(await asked('Are you Sure To Update'), `Enter on Update asks: "${await question()}"`);
  await no();
  check(await saying('Delivery Challan Not Modified') && eq(await working(), EDIT), `No: "${await said()}", still in Edit`);
  const before = await kept(id16);
  check(before.status === 'pending' && before.vehicle_no === null && before.driver_name === null, 'nothing was sent');
  await alt('u');
  check(await asked('Are you Sure To Update'), 'Alt+U asks again');
  await picture('dc-update-ask-1366');
  await yes();
  check(await saying('Delivery Challan Modified successfully'), `Yes: "${await said()}"`);
  check(eq(await boxes(), { mode: 'transporter', vehicle: 'TN38AB1234', driver: 'Selvam', phone: '9876543210', lr: 'LR 7788', status: 'packed' }), `the boxes show it as kept: ${JSON.stringify(await boxes())}`);
  check(eq(await working(), FOUND) && (await cursorOn('alt-e')), 'shown again, the cursor on Edit');
  check(await until(`[...document.querySelectorAll('.cdc-list tbody tr')].find((r) => r.cells[0].textContent === '0016')?.cells[3].textContent === '▣ Packed'`), `the list: ${await whereIs('0016')}`);
  const after = await kept(id16);
  check(after.transport_mode === 'transporter' && after.vehicle_no === 'TN38AB1234' && after.driver_name === 'Selvam' && after.driver_phone === '9876543210' && after.lr_number === 'LR 7788' && after.status === 'packed', `the cloud keeps it: ${JSON.stringify({ mode: after.transport_mode, vehicle: after.vehicle_no, driver: after.driver_name, phone: after.driver_phone, lr: after.lr_number, status: after.status })}`);
  await picture('dc-updated-1366');

  // Nothing changed; an emptied box; Cancel
  await alt('e');
  await alt('u');
  check(await saying('Nothing was changed') && (await question()) === '' && eq(await working(), FOUND), `Edit, Update, nothing changed: "${await said()}", nothing asked`);
  await alt('e');
  await setBox('#dc-lr', '');
  await alt('u');
  await yes();
  check(await saying('Delivery Challan Modified successfully') && (await boxes()).lr === '', 'LR No emptied and updated');
  check((await kept(id16)).lr_number === null, 'the cloud keeps none');
  await alt('e');
  await setBox('#dc-driver', 'Somebody else');
  await alt('c');
  check(await saying(`Found ${dc(16)}. Press Edit to change it`) && (await boxes()).driver === 'Selvam' && eq(await working(), FOUND), 'Cancel in Edit: the challan as it was');
  check((await kept(id16)).driver_name === 'Selvam', 'nothing sent');

  // Another PC changes the vehicle meanwhile: only what changed here is sent
  check((await api(`/api/deliveries/${id16}`, 'PATCH', { vehicle_no: 'TN01X1111' })).status === 200, 'another PC changes the vehicle');
  await alt('e');
  await setBox('#dc-driver', 'Ravi');
  await alt('u');
  await yes();
  check(await saying('Delivery Challan Modified successfully'), 'the driver changed here, updated');
  const both = await kept(id16);
  check(both.vehicle_no === 'TN01X1111' && both.driver_name === 'Ravi' && both.status === 'packed', `the other PC's vehicle stays: ${both.vehicle_no}, ${both.driver_name}`);
  check((await boxes()).vehicle === 'TN01X1111', 'and the screen shows it now');
  await find('16');
  check(await showing(dc(16)) && eq(await boxes(), { mode: 'transporter', vehicle: 'TN01X1111', driver: 'Ravi', phone: '9876543210', lr: '', status: 'packed' }), `Find again: ${JSON.stringify(await boxes())}`);

  // ---- New and Alt+N: a new bill, which brings its challan
  await alt('e');
  await alt('n');
  check(await saying('Press Update or Cancel first') && eq(await working(), EDIT), 'Alt+N in Edit: "Press Update or Cancel first"');
  await alt('c');
  await alt('n');
  check(await until(`location.pathname === '/billing'`), 'Alt+N: a new bill');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);
  await mouse('.cdc .cbtns button[data-alt="n"]');
  check(await until(`location.pathname === '/billing'`), 'New: a new bill');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);

  // ---- Delete: a challan goes with its bill
  await find('16');
  await alt('d');
  check(await asked(`A challan is cancelled with its bill. Open bill ${inv(16)} to cancel it?`), `Alt+D: "${await question()}"`);
  await picture('dc-delete-ask-1366');
  await no();
  check(await saying('Delivery Challan Not Deleted'), `No: "${await said()}"`);
  await alt('d');
  await yes();
  check(await until(`location.pathname === ${JSON.stringify(`/invoices/${row(16).invoice_id}`)}`), 'Yes: its bill opens, where it can be cancelled');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);

  // ---- Print: the challan's three copies on A4
  await find('16');
  await alt('p');
  check(await asked('Do You want to Print This Report'), `Alt+P: "${await question()}"`);
  await yes();
  check(await until(`location.pathname === ${JSON.stringify(`/invoices/${row(16).invoice_id}/print`)} && location.search === '?paper=a4&docs=dc&copies=all'`, 15000), 'Yes: the print page, A4, the challan, all copies');
  const copies = `(() => { const t = document.body.textContent.toLowerCase(); return ['original for consignee', 'duplicate for transporter', 'triplicate for consigner'].every((w) => t.includes(w)) && !t.includes('original for recipient'); })()`;
  check(await until(copies, 15000), 'Original for Consignee, Duplicate for Transporter, Triplicate for Consigner; no bill');
  await picture('dc-print-a4');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);

  // ---- A cancelled bill's challan: found and printed, never changed
  await find('12');
  check(await showing(dc(12)), `"12": ${dc(12)}`);
  check(await saying(`Found ${dc(12)}. Its bill ${inv(12)} is cancelled, so the challan stays as it is`), `it says "${await said()}"`);
  check(eq(await working(), KEPT) && (await cursorOn('alt-p')), `Edit and Delete grey (${(await working()).join(', ')}), the cursor on Print`);
  await alt('e');
  check(eq(await working(), KEPT) && (await page.run(`document.querySelector('#dc-vehicle').disabled`)), 'Alt+E changes nothing');
  await setBox('.cdc-list input', '');
  check(await until(`document.querySelector('.cdc-list tr[aria-selected="true"]')?.cells[3].textContent === '✕ Cancelled'`), 'the list marks it, ✕ Cancelled');
  const chosenLook = await rowLook('0012');
  check(readsAs(chosenLook, WHITE_STRUCK), `chosen, its words are white on the blue like every chosen row, still struck through (${[...new Set(chosenLook)].join('; ')})`);
  await picture('dc-cancelled-1366');
  await alt('p');
  await yes();
  check(await until(`location.pathname.endsWith('/print') && /cancelled/i.test(document.body.textContent)`, 15000), 'it prints, CANCELLED on it');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cdc')`);

  // A bill cancelled on another PC while its challan is open here in Edit
  await find('15');
  check(await showing(dc(15)), `${dc(15)} open`);
  await alt('e');
  check((await api(`/api/invoices/${row(15).invoice_id}/cancel`, 'POST', { reason: 'Practice: cancelled on another PC' })).status === 201, 'another PC cancels its bill');
  await page.run(`document.querySelector('.cdc input[name="dc-step"][value="delivered"]').click()`);
  await alt('u');
  await yes();
  check(await saying('Delivery Challan Not Modified. Delivery challan of a cancelled bill stays as it is'), `Update: "${await said()}"`);
  check((await kept(row(15).id)).status === 'pending', 'and the cloud keeps it as it was');
  await find('15');
  check(await saying(`Found ${dc(15)}. Its bill ${inv(15)} is cancelled, so the challan stays as it is`) && eq(await working(), KEPT), 'Find again: it says so, Edit grey');
  // The other cancelled challan's row (0012, not chosen) under the cursor, as Tab through the list puts it there
  await page.run(`[...document.querySelectorAll('.cdc-list tbody tr')].find((r) => r.cells[0].textContent === '0012').focus()`);
  const focusLook = await rowLook('0012');
  check(readsAs(focusLook, WHITE_STRUCK), `a cancelled challan's row under the cursor reads the same (${[...new Set(focusLook)].join('; ')})`);
  await page.run(`document.activeElement.blur()`);
  const restLook = await rowLook('0012');
  check(readsAs(restLook, 'rgb(106, 106, 106) line-through'), `left, it is grey and struck through again (${[...new Set(restLook)].join('; ')})`);

  // ---- Every width of the PC: the longest challan, every box inside its frame
  await find('14');
  await showing(dc(14));
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: every box inside its frame, every word whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
    const apart = await page.run(`[...document.querySelectorAll('.cdc-pair')].filter((pair) => { const [a, b] = [...pair.children].map((el) => el.getBoundingClientRect());
      return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 4; }).map((pair) => pair.firstElementChild.textContent)`);
    check(apart.length === 0, `${width} px: each label of the head on the line of its box${apart.length ? `, not ${apart.join(', ')}` : ''}`);
    const listHeight = await page.run(`Math.round(document.querySelector('.cdc-list').getBoundingClientRect().height)`);
    check(listHeight >= 240, `${width} px: the list is ${listHeight} px high`);
    const spare = await spareBelow();
    const over = await page.run('document.documentElement.scrollHeight - innerHeight');
    check(width < 1280 || (spare >= 0 && over <= 0), `${width} × ${height}: ${over <= 0 ? 'the page fits the window' : `the page is ${over} px taller than the window`}, the words under Where it is ${spare} px above the status bar`);
    if (width === 1024 || width === 1366 || width === 1536) await picture(`dc-found-${width}`);
  }
  await page.size(1366, 768);
  await sleep(300);

  // ---- Exit
  await alt('x');
  check(await until(`location.pathname === '/home'`), 'Exit: Home');

  // ---- A phone keeps "Send goods"
  await page.size(390, 844, true);
  await page.go(`${APP}/dispatch`, `[...document.querySelectorAll('h1')].some((h) => h.textContent.trim() === 'Send goods')`);
  check(!(await page.run(`!!document.querySelector('.cdc')`)), 'at 390 px /dispatch is "Send goods"');
  await picture('dc-phone-390');
  await page.size(1366, 768);

  // ---- Classic's own file cannot load: "Send goods" takes over
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.size(900, 768);
  await page.go(`${APP}/dispatch`, `[...document.querySelectorAll('h1')].some((h) => h.textContent.trim() === 'Send goods')`);
  check((await page.run('window.__newLookFrames')) > 0, `at 900 px "Send goods" shows, and the frame count sees it (${await page.run('window.__newLookFrames')} frames)`);
  await page.cdp('Network.setBlockedURLs', { urls: ['*/_next/static/chunks/*'] });
  await page.size(1366, 768);
  await sleep(1500);
  check(await until(`innerWidth === 1366 && [...document.querySelectorAll('h1')].some((h) => h.textContent.trim() === 'Send goods') && !document.querySelector('.cdc') && !document.querySelector('main').innerText.includes('Opening…')`, 15000), 'Classic cannot load: "Send goods" instead');
  await picture('dc-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('dc-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
