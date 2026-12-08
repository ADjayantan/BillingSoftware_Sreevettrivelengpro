// The Classic Rate Master (specs/durga-rate-plan.md, task 4) in a real Edge against the practice copy:
// Alt+M, R opens it; rates typed with the keyboard alone (a NOS rate less a discount, the same again
// refused, KGS for the same day, a party of another state, a typed tax % kept when the party changes);
// Durga's other sentences; Find, a rate opened from the list and deleted; New and Cancel asking about a
// typed rate; a bill in both looks taking the party's rate of its date (not a rate dated tomorrow, not
// offline, never over a typed rate), "Same items again" too; an item in the Rate Master kept by the Item
// Master; every box whole from 1024 to 1536 px and the list scrolling sideways; a phone, the new look and
// a PC that cannot load Classic's file shown the note; Exit asking. Pictures in pictures-classic/.
// Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-rate-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const page = await browser(9451);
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
// By the key's place, as a keyboard sends it: modifiers 1 = Alt, 2 = Ctrl.
const press = async (key, code, vk, modifiers = 0) => {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(250);
};
const alt = (letter) => press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 1);
const ctrlEnter = () => press('Enter', 'Enter', 13, 2);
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
/** A box's value set as React sees typing: a select. */
const setBox = (selector, text) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(text)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
/** Select what a box holds and type over it, as a person does. */
const retype = async (selector, text) => {
  await mouse(selector);
  await page.run(`document.querySelector(${JSON.stringify(selector)}).select()`);
  await type(text);
};
const api = (path, method = 'GET', body) =>
  page.run(`fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { 'content-type': 'application/json' }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ''} }).then((r) => r.json())`);
const productNamed = async (name) => (await api(`/api/stud-items?q=${encodeURIComponent(name)}`)).data.rows.find((row) => row.name === name);
const partyNamed = async (name) => (await api(`/api/customers?q=${encodeURIComponent(name)}`)).data.rows.find((row) => row.name === name);
const idOf = (no) => `P${String(no).padStart(4, '0')}`;
const dmy = (iso) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const dayAfter = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const R = '.crate';
const ITEM = `${R} [data-place="item"] input`;
const PARTY = `${R} [data-place="party"] input`;
const box = (name) => `${R} [data-box="${name}"]`;
/** Where the cursor is: a box, a find box (item, party), a row of the list, a button (alt-s). */
const at = () => page.run(`(() => { const el = document.activeElement; if (!el) return '';
  if (el.dataset.box) return el.dataset.box; const place = el.closest('[data-place]'); if (place) return place.dataset.place;
  if (el.closest('.crate-list tbody')) return 'row'; if (el.dataset.alt) return 'alt-' + el.dataset.alt;
  return el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase(); })()`);
const value = (name) => page.run(`document.querySelector('${box(name)}')?.value ?? null`);
const closed = (name) => page.run(`document.querySelector('${box(name)}')?.disabled ?? null`);
const text = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.value ?? null`);
const out_ = (label) => page.run(`document.querySelector('${R} output[aria-label="${label}"]')?.textContent ?? ''`);
const fig = (name) => page.run(`document.querySelector('${R} [data-fig="${name}"]')?.textContent ?? null`);
const figures = async () => ({ discount: await fig('discount'), cgst: await fig('cgst'), sgst: await fig('sgst'), igst: await fig('igst'), roundOff: await fig('roundOff'), net: await fig('net') });
const taxes = async () => [await value('cgst'), await value('sgst'), await value('igst')];
const takes = () => page.run(`document.querySelector('${R} .crate-takes')?.textContent ?? ''`);
const said = () => page.run(`document.querySelector('${R} .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('${R} .csay')?.textContent === ${JSON.stringify(words)}`);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const asked = (words) => until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(words)}`);
const answered = () => until(`!document.querySelector('dialog.cdialog[open]')`);
const working = () => page.run(`[...document.querySelectorAll('${R} .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
const drawn = () => page.run(`[...document.querySelectorAll('${R} .cbtns button')].map((b) => b.textContent.trim())`);
const list = () => page.run(`[...document.querySelectorAll('.crate-list tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))`);
const rowOf = async (code, date, unit) => (await list()).find((cells) => cells[0] === code && cells[3] === dmy(date) && cells[8] === unit);
const listed = (code, date, unit, wanted = true) =>
  until(`${wanted ? '' : '!'}[...document.querySelectorAll('.crate-list tbody tr')].some((r) => r.cells[0].textContent === ${JSON.stringify(code)} && r.cells[3].textContent === ${JSON.stringify(dmy(date))} && r.cells[8].textContent === ${JSON.stringify(unit)})`);
const openMenu = () => page.run(`document.querySelector('.classic-bar > details[open]')?.dataset.key ?? ''`);
/** Is this product in the PC's copy (IndexedDB "studflow")? Null when there is no copy to look in. */
const inCopy = (id) => page.run(`new Promise((done) => {
  const open = indexedDB.open('studflow');
  open.onupgradeneeded = () => open.transaction.abort();
  open.onerror = () => done(null);
  open.onsuccess = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains('cached_stud_items')) { db.close(); done(null); return; }
    const get = db.transaction('cached_stud_items').objectStore('cached_stud_items').get(${JSON.stringify(id)});
    get.onsuccess = () => { db.close(); done(get.result !== undefined); };
    get.onerror = () => { db.close(); done(null); };
  };
})`);
const START = ['New', 'Find', 'Cancel', 'Exit'];
const NEW = ['Save', 'Cancel', 'Exit'];
const FINDING = ['Cancel', 'Exit'];
const FOUND = ['Delete', 'Cancel', 'Exit'];
const HEADS = 'P Code|Party Name|Rate|Date|Discount|Net Amount|Itemcode|Description|S Unit|P Unit|Conv|Disc Amt|CGST|CGST Amt|SGST|SGST Amt|IGST|IGST Amt|Packing Amt|Trans Amt|Rndoff';
const SAY = {
  checkItem: 'Check Item Code or Item Description',
  wrongItem: 'Enter Correct Itemcode or Item Description',
  noRates: 'Rate for this Item not Exists in Rate Master. Create New Rate Entry',
  notAllowed: 'This Provision is not allowed for this Entry',
  deleted: 'Rate for this Item Code & Date deleted Successfully',
  twice: 'Rate for this Item with This Date already Entered',
  saved: 'Rate for this Item Code with this Date Saved Successfully',
  saveAsk: 'Are you Sure To Save this Entry',
  deleteAsk: 'Are you Sure To Delete this Entry',
  clearAsk: 'Clear this rate? It has not been saved.',
  note: 'The Rate Master is on the PC, in the Classic look.',
};
const CLEAR_BILL = 'Clear this bill? It has not been saved.';

// Every box keeps inside its frame and shows all its words; every column head is whole; nothing makes
// the page scroll sideways (the list scrolls inside its own frame).
const spills = () => page.run(`(() => {
  const bad = [];
  const pen = document.createElement('canvas').getContext('2d');
  const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 24) || el.className;
  for (const el of document.querySelectorAll('.crate .cinv-left input, .crate .cinv-left select, .crate .cinv-left label, .crate .cinv-left output, .crate .cinv-left .clabel, .crate .cbtns button')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const frame = el.closest('.cbox, .cbtns, .crate-top, .cfoot').getBoundingClientRect();
    if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves its frame');
    if (el.tagName === 'SELECT') {
      const style = getComputedStyle(el);
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20; // the arrow
      if (pen.measureText(el.selectedOptions[0]?.text ?? '').width > room) bad.push(nameOf(el) + ' cuts its words');
      continue;
    }
    const words = el.tagName === 'BUTTON' || el.tagName === 'LABEL' || el.tagName === 'OUTPUT' || el.classList.contains('clabel') || el.classList.contains('cnum');
    if (words && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  // Nothing lies over another: a label over a box takes its clicks (Date of Rate's did, over Rate / Unit).
  const parts = [...document.querySelectorAll('.crate .cinv-left input, .crate .cinv-left select, .crate .cinv-left label, .crate .cinv-left output, .crate .cinv-left .clabel')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  for (let i = 0; i < parts.length; i += 1) for (let j = i + 1; j < parts.length; j += 1) {
    const a = parts[i], b = parts[j];
    if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (ra.left < rb.right - 0.5 && rb.left < ra.right - 0.5 && ra.top < rb.bottom - 0.5 && rb.top < ra.bottom - 0.5) bad.push(nameOf(a) + ' lies over ' + nameOf(b));
  }
  for (const head of document.querySelectorAll('.crate-list thead th')) if (head.scrollWidth > head.clientWidth + 1) bad.push('the head ' + head.textContent + ' is cut');
  for (const cell of document.querySelectorAll('.crate-list tbody td')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('the cell ' + cell.textContent + ' is cut');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);
/** Rates of the list seen whole, under its heads. */
const rowsSeen = () => page.run(`(() => { const box = document.querySelector('.crate-list .crate-scroll').getBoundingClientRect();
  const top = document.querySelector('.crate-list thead').getBoundingClientRect().bottom;
  return [...document.querySelectorAll('.crate-list tbody tr')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= top - 0.5 && b.bottom <= box.bottom + 0.5; }).length; })()`);
const sideways = () => page.run(`(() => { const s = document.querySelector('.crate-list .crate-scroll'); return s.scrollWidth > s.clientWidth + 1; })()`);

/** A rate typed with the keyboard alone, from the item box: the item by ID, Store Unit as it comes, the party by code. */
const typeRate = async (item, party, rate) => {
  await type(idOf(item.product_no));
  await enter();
  await until(`document.activeElement?.dataset.box === 'unit'`);
  await enter();
  await type(party.party_code);
  await enter();
  await until(`document.activeElement?.dataset.box === 'rate'`);
  await type(rate);
};

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP);
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const stud = await productNamed('SS 304 Stud M12 × 150 mm, both ends threaded');
  const bush = await productNamed('Plastic Bush 25 mm, pump spare');
  const murugan = await partyNamed('Murugan Engineering Works');
  const annai = await partyNamed('Annai Tools');
  check(stud?.default_rate_per_piece === '42.500000' && bush && murugan?.party_code && annai?.party_code,
    `the practice items and parties: ${idOf(stud?.product_no)} at 42.50 a piece, ${murugan?.party_code} ${murugan?.name}, ${annai?.party_code} ${annai?.name}`);
  // A party of another state, for IGST.
  const mysore = (await api('/api/customers', 'POST', { name: 'Mysore Valve Works', gstin: '', phone: '', state_code: '29', is_sez: false, credit_days: 30, address: 'Peenya, Bengaluru', opening_balance: '0', is_active: true })).data;
  check(mysore?.state_code === '29' && !!mysore.party_code, `a party of Karnataka: ${mysore?.party_code} ${mysore?.name}`);

  // ---- Alt+M, R
  await page.go(`${APP}/home`, `document.querySelector('.classic-bar')`);
  await alt('m');
  await press('r', 'KeyR', 82);
  const opened = await until(`location.pathname === '/rate-master' && document.querySelector('.crate')`, 10000);
  check(opened, 'the Rate Master opens from Master (Alt+M, R)');
  if (!opened) throw new Error('no Rate Master');
  check((await openMenu()) === '', 'the menu closes after choosing');

  // ---- Start
  check(await until(`document.activeElement?.closest('[data-place="item"]')`), 'the cursor starts on Item Description');
  check(eq(await working(), START), `Start: ${(await working()).join(', ')}`);
  check(eq(await drawn(), ['New', 'Find', 'Save', 'Delete', 'Cancel', 'Exit']), `Durga's six buttons, Edit, Update and Print not drawn: ${(await drawn()).join(', ')}`);
  check((await page.run(`[...document.querySelectorAll('.crate-list thead th')].map((th) => th.textContent).join('|')`)) === HEADS, "the list: Durga's 21 columns");
  check((await value('date')) === today && (await value('unit')) === 'pcs', `Date of Rate starts as today (${await value('date')}), Store Unit NOS`);
  check((await takes()) === 'A bill takes the newest rate dated on or before its date', `the foot: ${await takes()}`);
  await picture('rate-start-1366');

  // ---- A rate with the keyboard alone: 42.50 a NOS, less 2.5%
  await type(idOf(stud.product_no));
  await enter();
  check(await until(`document.querySelector('${R} output[aria-label="Item Code"]')?.textContent === ${JSON.stringify(stud.sku_code)}`), `the item by its ID: Item Code ${await out_('Item Code')}, ${await text(ITEM)}`);
  check((await at()) === 'unit' && (await value('unit')) === 'pcs', `Enter: on to Store Unit, NOS (${await at()})`);
  check(eq(await working(), NEW), `an item chosen: ${(await working()).join(', ')}`);
  await enter();
  check((await at()) === 'party', `then Party Name: Purchase Unit and Conversion Factor are on Tab only (${await at()})`);
  await type(murugan.party_code);
  await enter();
  check(await until(`document.querySelector('${R} output[aria-label="Party Code"]')?.textContent === ${JSON.stringify(murugan.party_code)}`), `the party by its code: ${await out_('Party Code')} ${await text(PARTY)}`);
  check(eq(await taxes(), ['9', '9', '0']), `GST 18 in Tamil Nadu: CGST, SGST, IGST ${(await taxes()).join(', ')}`);
  check((await at()) === 'rate', `then Rate / Unit (${await at()})`);
  await type('42.50');
  await enter();
  check((await at()) === 'date', `then Date of Rate (${await at()})`);
  await enter();
  check((await at()) === 'discount', `then Discount (${await at()})`);
  await type('2.5');
  check(eq(await figures(), { discount: '1.06', cgst: '3.73', sgst: '3.73', igst: '0.00', roundOff: '+0.10', net: '49.00' }), `42.50 less 2.5%: ${JSON.stringify(await figures())}`);
  check((await takes()) === 'A bill takes 41.44 a NOS: the rate less the discount', `the foot: ${await takes()}`);
  const order = [];
  for (let i = 0; i < 6; i += 1) {
    await enter();
    order.push(await at());
  }
  check(eq(order, ['cgst', 'sgst', 'igst', 'packing', 'transport', 'alt-s']), `then CGST, SGST, IGST, Packing, Transport and Save: ${order.join(', ')}`);
  await picture('rate-new-typed-1366');
  await enter();
  check(await asked(SAY.saveAsk), `Enter on Save asks: ${await question()}`);
  await enter();
  check(await saying(SAY.saved), `Yes: ${await said()}`);
  check(await listed(murugan.party_code, today, 'NOS'), 'the list shows it');
  const first = await rowOf(murugan.party_code, today, 'NOS');
  check(eq(first, [murugan.party_code, murugan.name.toUpperCase(), '42.50', dmy(today), '2.5', '49.00', stud.sku_code, stud.name.toUpperCase(), 'NOS', '', '', '1.06', '9', '3.73', '9', '3.73', '0', '0.00', '0.00', '0.00', '+0.10']),
    `in Durga's 21 columns: ${first?.join(' | ')}`);
  check(eq(await working(), FOUND) && (await closed('rate')) === true && (await value('rate')) === '42.50', `saved: shown as found, closed (${(await working()).join(', ')})`);
  const saved = (await api(`/api/party-rates?item=${stud.id}`)).data.rows.find((row) => row.customer_id === murugan.id && row.unit === 'pcs' && row.rate_date === today);
  check(saved?.rate === '42.50' && saved.discount_percent === '2.50' && saved.cgst_percent === '9.000' && saved.igst_percent === '0.000' && saved.packing === '0.00' && saved.purchase_unit === null,
    `the cloud keeps what was typed: ${JSON.stringify(saved)}`);

  // ---- The same party, item, unit and date again: refused on Date of Rate
  await alt('n');
  check(await until(`document.querySelector('${ITEM}')?.value === '' && document.activeElement?.closest('[data-place="item"]')`) && eq(await working(), START), 'Alt+N: an empty rate, Start');
  await typeRate(stud, murugan, '43');
  await ctrlEnter();
  check(await asked(SAY.saveAsk), `Ctrl+Enter asks: ${await question()}`);
  await yes();
  check(await saying(SAY.twice) && (await at()) === 'date', `the same again: ${await said()} (${await at()})`);

  // ---- KGS for the same day is another rate
  await setBox(box('unit'), 'kg');
  await retype(box('rate'), '320');
  check((await takes()) === 'A bill takes 320.00 a KGS', `a KGS rate: ${await takes()}`);
  await ctrlEnter();
  await yes();
  check(await saying(SAY.saved), `KGS for the same day: ${await said()}`);
  check(await listed(murugan.party_code, today, 'KGS'), 'the list shows NOS and KGS');

  // ---- A party of another state: IGST
  await alt('n');
  await typeRate(stud, mysore, '40');
  check(eq(await taxes(), ['0', '0', '18']), `Karnataka: IGST 18 (${(await taxes()).join(', ')})`);
  check(eq(await figures(), { discount: '0.00', cgst: '0.00', sgst: '0.00', igst: '7.20', roundOff: '-0.20', net: '47.00' }), `40.00 with IGST: ${JSON.stringify(await figures())}`);
  await ctrlEnter();
  await yes();
  check(await saying(SAY.saved) && (await listed(mysore.party_code, today, 'NOS')), `saved for ${mysore.party_code}`);

  // ---- A tax % typed by a person stays when the party changes
  await alt('n');
  await typeRate(stud, murugan, '41');
  await retype(box('cgst'), '6');
  check(eq(await taxes(), ['6', '9', '0']), `CGST typed: ${(await taxes()).join(', ')}`);
  await retype(PARTY, mysore.party_code);
  await enter();
  check(await until(`document.querySelector('${R} output[aria-label="Party Code"]')?.textContent === ${JSON.stringify(mysore.party_code)}`) && eq(await taxes(), ['6', '9', '0']),
    `another party: what was typed stays (${await out_('Party Code')}: ${(await taxes()).join(', ')})`);
  await alt('c');
  check(await asked(SAY.clearAsk), `Cancel on a typed rate asks: ${await question()}`);
  await yes();
  check(await until(`document.querySelector('${ITEM}')?.value === ''`) && eq(await working(), START), 'Yes: Start');

  // ---- Durga's other sentences
  await mouse(box('rate'));
  await type('10');
  check(eq(await working(), NEW), 'a rate typed with no item: Save opens');
  await alt('s');
  check(await saying(SAY.checkItem) && (await at()) === 'item', `Save with no item: ${await said()} (${await at()})`);
  await type('NO SUCH THING');
  await enter();
  check(await saying(SAY.wrongItem) && (await at()) === 'item', `words that are no item: ${await said()} (${await at()})`);
  await alt('e');
  check(await saying(SAY.notAllowed), `Alt+E: ${await said()}`);
  await alt('u');
  check(await saying(SAY.notAllowed) && (await openMenu()) === '', `Alt+U: ${await said()}, and the Utilities menu stays shut`);
  await alt('c');
  await yes();
  await alt('f');
  check(eq(await working(), FINDING) && (await at()) === 'item' && (await closed('rate')) === true, `Find: the cursor on Item Description, the boxes closed (${(await working()).join(', ')})`);
  await enter();
  check(await saying(SAY.checkItem), `Find with no item: ${await said()}`);
  await type(idOf(bush.product_no));
  await enter();
  check(await saying(SAY.noRates), `an item without rates: ${await said()}`);

  // ---- Find a rate, open it from the list, Delete with both answers
  await alt('c');
  await alt('f');
  await type(idOf(stud.product_no));
  await enter();
  check(await until(`document.activeElement?.closest('.crate-list tbody tr')`), `the item's rates: the cursor on the first (${await at()})`);
  const found = (await list()).map((cells) => `${cells[0]} ${cells[8]} ${cells[2]}`);
  check(eq(found, [`${murugan.party_code} NOS 42.50`, `${murugan.party_code} KGS 320.00`, `${mysore.party_code} NOS 40.00`]), `by party code, NOS before KGS: ${found.join('; ')}`);
  await mouse('.crate-list tbody tr:nth-child(2)', 2);
  check(await until(`document.querySelector('${box('unit')}')?.value === 'kg' && document.querySelector('${box('rate')}')?.value === '320.00'`) && (await closed('rate')) === true,
    `double-click opens a rate, closed: ${await value('unit')} ${await value('rate')}`);
  check(eq(await working(), FOUND), `a rate shown: ${(await working()).join(', ')}`);
  await ctrlEnter();
  check(await saying(SAY.notAllowed), `Ctrl+Enter on a rate found: ${await said()}`);
  await alt('d');
  check(await asked(SAY.deleteAsk), `Alt+D asks: ${await question()}`);
  await no();
  check((await answered()) && (await listed(murugan.party_code, today, 'KGS')), 'No: it stays');
  await alt('d');
  await enter();
  check(await saying(SAY.deleted), `Yes: ${await said()}`);
  check(await listed(murugan.party_code, today, 'KGS', false), 'the list read again without it');
  check(eq(await working(), FINDING) && (await value('rate')) === '', `no rate shown (${(await working()).join(', ')})`);
  await picture('rate-found-1366');

  // ---- New and Cancel ask about a typed rate
  await alt('c');
  await mouse(box('rate'));
  await type('5');
  await alt('n');
  check(await asked(SAY.clearAsk), `New on a typed rate asks: ${await question()}`);
  await no();
  check((await answered()) && (await value('rate')) === '5', 'No: it stays');
  await alt('c');
  await yes();
  check(await until(`document.querySelector('${box('rate')}')?.value === ''`), 'Cancel, Yes: cleared');

  // ---- The bill takes the party's rate of its date
  // A rise typed in advance: not taken until its day.
  const rise = await api('/api/party-rates', 'POST', {
    customer_id: murugan.id, stud_item_id: stud.id, unit: 'pcs', rate: '45.00', rate_date: dayAfter(today, 1), discount_percent: '0', cgst_percent: '9', sgst_percent: '9', igst_percent: '0',
    packing: '0', transport: '0', purchase_unit: null, conversion_factor: null,
  });
  check(rise.data?.rate === '45.00', `a rate dated tomorrow: ${rise.data?.rate ?? JSON.stringify(rise.error)}`);
  await page.go(`${APP}/billing`, `document.querySelector('.cinv [data-place="customer"] input')`);
  const entryRate = () => page.run(`document.querySelector('.cinv [data-entry-box="rate"] input')?.value ?? null`);
  const entryItem = '.cinv [data-entry-box="text"] input';
  await page.run(`document.querySelector('.cinv [data-place="customer"] input').focus()`);
  await type(murugan.party_code);
  await enter();
  await mouse(entryItem);
  await type(idOf(stud.product_no));
  await enter();
  check(await until(`document.querySelector('.cinv [data-entry-box="rate"] input')?.value === '41.44'`), `Classic bill, ${murugan.party_code}: 41.44 a piece, not tomorrow's 45 (${await entryRate()})`);
  await picture('rate-classic-bill-1366');
  await retype(entryItem, idOf(stud.product_no));
  await enter();
  await retype('.cinv [data-entry-box="rate"] input', '40');
  await retype('.cinv [data-place="customer"] input', annai.party_code);
  await enter();
  check(await until(`document.querySelector('.cinv [data-place="customer"] input')?.value === ${JSON.stringify(annai.name)}`) && (await entryRate()) === '40', `another party: the rate typed stays (${await entryRate()})`);
  await retype(entryItem, idOf(stud.product_no));
  await enter();
  check(await until(`document.querySelector('.cinv [data-entry-box="rate"] input')?.value === '42.5'`), `${annai.party_code}, no rate of its own: the item's 42.50 (${await entryRate()})`);
  await alt('c');
  if (await asked(CLEAR_BILL)) await yes();

  // The new look, below 1024 px (specs/sign-out-plan.md): "Same items again", a product picked, and offline.
  await page.size(1000, 768);
  await page.go(`${APP}/billing`, `document.querySelector('[data-place="customer"] input') && !document.querySelector('.cinv')`);
  await page.run(`document.querySelector('[data-place="customer"] input').focus()`);
  await type(murugan.party_code);
  await enter();
  check(await until(`[...document.querySelectorAll('main button')].some((b) => b.textContent === 'Same items again')`, 10000), `the new look at 1000 px, ${murugan.party_code}: "Same items again"`);
  await page.run(`[...document.querySelectorAll('main button')].find((b) => b.textContent === 'Same items again').click()`);
  const firstRate = () => page.run(`document.querySelector('[data-line] [data-box="rate"] input')?.value ?? null`);
  check(await until(`document.querySelector('[data-line] [data-box="rate"] input')?.value === '41.44'`), `the last bill's stud at the party's 41.44 (${await firstRate()})`);
  await picture('rate-same-again-1000');
  check(await until(`[...document.querySelectorAll('[data-line] [data-box="text"] input')].some((i) => i.value === '')`), 'a blank line to type the next item in');
  const blankLine = `[...document.querySelectorAll('[data-line] [data-box="text"] input')].find((i) => i.value === '')`;
  await page.run(`${blankLine}.focus()`);
  await type(idOf(stud.product_no));
  await enter();
  const lastRate = () => page.run(`(() => { const lines = [...document.querySelectorAll('[data-line]')].filter((l) => l.querySelector('[data-box="text"] input')?.value !== ''); return lines.at(-1)?.querySelector('[data-box="rate"] input')?.value ?? null; })()`);
  check(await until(`(() => { const lines = [...document.querySelectorAll('[data-line]')].filter((l) => l.querySelector('[data-box="text"] input')?.value !== ''); return lines.length === 2 && lines[1].querySelector('[data-box="rate"] input')?.value === '41.44'; })()`),
    `a product picked: 41.44 (${await lastRate()})`);
  // Offline: the PC's copy has the products' own rates.
  for (let i = 0; i < 80 && (await inCopy(stud.id)) !== true; i += 1) await sleep(250);
  await local('down');
  await page.run(`${blankLine}.focus()`);
  await type(idOf(stud.product_no));
  await enter();
  check(await until(`(() => { const lines = [...document.querySelectorAll('[data-line]')].filter((l) => l.querySelector('[data-box="text"] input')?.value !== ''); return lines.length === 3 && lines[2].querySelector('[data-box="rate"] input')?.value === '42.5'; })()`, 15000),
    `the cloud silent: the item's own 42.50 from this PC's copy (${await lastRate()})`);
  await local('up');
  await page.size(1366, 768);

  // ---- An item in the Rate Master stays in the Item Master
  const washer = (await api('/api/stud-items', 'POST', {
    name: 'Rate Test Washer', sku_code: '', hsn_sac: '7318', gst_rate_percent: '18', default_rate_per_piece: '2.00', default_rate_per_kg: null,
    diameter_mm: null, length_mm: null, thread_type: null, material_grade: null, manual_unit_weight_kg: null, is_active: true,
  })).data;
  const washerRate = await api('/api/party-rates', 'POST', {
    customer_id: murugan.id, stud_item_id: washer?.id, unit: 'pcs', rate: '1.90', rate_date: today, discount_percent: '0', cgst_percent: '9', sgst_percent: '9', igst_percent: '0',
    packing: '0', transport: '0', purchase_unit: null, conversion_factor: null,
  });
  check(!!washer?.id && washerRate.data?.rate === '1.90', `an item on no bill, with a rate: ${idOf(washer?.product_no)}`);
  await page.go(`${APP}/stud-master`, `document.querySelector('.citem')`);
  await alt('f');
  await type(idOf(washer.product_no));
  await enter();
  await until(`document.querySelector('.citem output.cinvno')?.textContent === ${JSON.stringify(idOf(washer.product_no))}`);
  await alt('d');
  await enter();
  check(await until(`document.querySelector('.citem .csay')?.textContent === 'This item is on bills or in the Rate Master, so it stays. Choose Status DE-ACTIVE to stop using it'`),
    `Item Master, Delete: ${await page.run(`document.querySelector('.citem .csay')?.textContent ?? ''`)}`);

  // ---- Every width of the PC: a rate shown, every box whole, the list scrolling sideways
  for (const party of ['Kongu Pump Works', 'Marudham Valves', 'Siruvani Motors', 'Sri Balaji Fabricators', 'Noyyal Castings']) {
    const who = await partyNamed(party);
    await api('/api/party-rates', 'POST', {
      customer_id: who.id, stud_item_id: stud.id, unit: 'pcs', rate: '41.75', rate_date: dayAfter(today, -3), discount_percent: '1.25', cgst_percent: '9', sgst_percent: '9', igst_percent: '0',
      packing: '0.35', transport: '0.20', purchase_unit: 'KGS', conversion_factor: '0.1332',
    });
  }
  await page.go(`${APP}/rate-master`, `document.querySelector('.crate')`);
  await until(`document.activeElement?.closest('[data-place="item"]')`);
  await alt('f');
  await type(idOf(stud.product_no));
  await enter();
  await until(`document.activeElement?.closest('.crate-list tbody tr')`);
  await enter();
  check(await until(`document.querySelector('${box('rate')}')?.value === '41.75'`), `Enter on a row opens it: ${await value('rate')} for ${await out_('Party Code')}`);
  check((await value('purchaseUnit')) === 'KGS' && (await value('factor')) === '0.1332' && (await fig('roundOff')) !== '', 'with its Purchase Unit and Conversion Factor');
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: every box inside its frame, every word whole, nothing over another${bad.length ? `: ${bad.join('; ')}` : ''}`);
    check(await sideways(), `${width} px: the list scrolls sideways inside its frame`);
    const seen = await rowsSeen();
    check(seen >= 4, `${width} × ${height}: ${seen} rates of the list seen whole`);
    const over = await page.run('(scrollTo(0, 0), document.documentElement.scrollHeight - innerHeight)');
    check(width < 1280 || over <= 0, `${width} × ${height}: ${over <= 0 ? 'the page fits the window' : `the page is ${over} px taller than the window`}`);
    if (width === 1024 || width === 1366 || width === 1536) await picture(`rate-shown-${width}`);
  }
  await page.size(1366, 768);
  await sleep(300);

  // ---- Below 1024 px and on a phone: the note. The width alone chooses the look (specs/sign-out-plan.md).
  await page.size(1000, 768);
  check(await until(`!document.querySelector('.crate') && document.querySelector('main')?.innerText.includes(${JSON.stringify(SAY.note)})`), `at 1000 px: ${SAY.note}`);
  await page.size(1366, 768);
  check(await until(`document.querySelector('.crate')`), 'at 1366 px the Rate Master is back');
  // A PC that chose the new look before 8 Dec 2026 still gets the Rate Master, and the choice goes.
  await page.run(`localStorage.setItem('studflow-look', 'new')`);
  await page.go(`${APP}/rate-master`, `document.querySelector('main')`);
  check(await until(`document.querySelector('.crate')`) && (await page.run(`localStorage.getItem('studflow-look')`)) === null, 'with the old choice stored, a PC still shows the Rate Master');
  await page.size(390, 844, true);
  await page.go(`${APP}/rate-master`, `document.querySelector('main')?.innerText.includes(${JSON.stringify(SAY.note)})`);
  check(!(await page.run(`!!document.querySelector('.crate')`)), `at 390 px: ${SAY.note}`);
  await picture('rate-phone-390');
  await page.size(1366, 768);

  // ---- Classic's own file cannot load: the note
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.size(900, 768);
  await page.go(`${APP}/rate-master`, `document.querySelector('main')?.innerText.includes(${JSON.stringify(SAY.note)})`);
  await page.cdp('Network.setBlockedURLs', { urls: ['*/_next/static/chunks/*'] });
  await page.size(1366, 768);
  await sleep(1500);
  check(await until(`innerWidth === 1366 && !document.querySelector('.crate') && document.querySelector('main').innerText.includes(${JSON.stringify(SAY.note)}) && !document.querySelector('main').innerText.includes('Opening…')`, 15000),
    'Classic cannot load: the note instead');
  await picture('rate-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  // ---- Exit: a rate being typed is not dropped without asking
  await page.go(`${APP}/rate-master`, `document.querySelector('.crate')`);
  await until(`document.activeElement?.closest('[data-place="item"]')`);
  await mouse(box('rate'));
  await type('7');
  await alt('x');
  check(await asked(SAY.clearAsk), `Alt+X on a typed rate asks: ${await question()}`);
  await no();
  check((await page.run('location.pathname')) === '/rate-master' && (await value('rate')) === '7', 'No: it stays');
  await alt('x');
  await yes();
  check(await until(`location.pathname === '/home'`), 'Yes: Home');

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('rate-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
