// The Classic Item Master (specs/durga-item-plan.md, task 2) in a real Edge against the practice copy:
// a stud typed with the keyboard alone, an item without a size, Durga's checks and questions (the same
// description, a taken code), Find by Product ID, own code, name and from the list, Edit and Update
// (nothing changed, a change, a dated balance, a cancelled rate edit), Status DE-ACTIVE on the bill and in
// this PC's copy, Delete with and without bills, every box inside its frame from 1024 to 1536 px, a
// phone, and Durga's own file missing (her one line). Pictures in pictures-classic/.
// Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-item-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, filesHolding, SCREEN_NOT_LOADED, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const page = await browser(9412);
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
/** Space as a keyboard sends it: a tick box turns on the key's way up. */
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
/** A box's value set as React sees typing: the list's own find box, a select. */
const setBox = (selector, text) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(text)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
/** Select what a box holds and type over it, as a person does. */
const retype = async (box, text) => {
  await mouse(`.citem [data-box="${box}"]`);
  await page.run(`document.querySelector('.citem [data-box="${box}"]').select()`);
  await type(text);
};
const api = (path) => page.run(`fetch(${JSON.stringify(path)}).then((r) => r.json())`);
const product = async (no) => (await api(`/api/stud-items?q=${no}`)).data.rows.find((row) => row.product_no === no);
const productNamed = async (name) => (await api(`/api/stud-items?q=${encodeURIComponent(name)}`)).data.rows.find((row) => row.name === name);
const idOf = (no) => `P${String(no).padStart(4, '0')}`;

/** Where the cursor is: a box of the form, a button (alt-e), else the field's own name. */
const at = () => page.run(`(() => { const el = document.activeElement; if (!el) return '';
  if (el.dataset.box) return el.dataset.box; if (el.dataset.alt) return 'alt-' + el.dataset.alt;
  return el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase(); })()`);
const value = (box) => page.run(`document.querySelector('.citem [data-box="${box}"]')?.value ?? null`);
const said = () => page.run(`document.querySelector('.citem .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('.citem .csay')?.textContent === ${JSON.stringify(words)}`);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const asked = (words) => until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(words)}`);
const answered = () => until(`!document.querySelector('dialog.cdialog[open]')`);
const working = () => page.run(`[...document.querySelectorAll('.citem .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
const productId = () => page.run(`document.querySelector('.citem output.cinvno')?.textContent ?? ''`);
const showing = (id) => until(`document.querySelector('.citem output.cinvno')?.textContent === ${JSON.stringify(id)} && !document.querySelector('#c-find')`);
const list = () => page.run(`[...document.querySelectorAll('.citem-list tbody tr')].map((r) => ({
  code: r.cells[0].textContent, name: r.cells[1].querySelector('.cpm-name > span')?.textContent ?? '', hsn: r.cells[2].textContent, gst: r.cells[3].textContent,
  piece: r.cells[4].textContent, kg: r.cells[5].textContent, off: r.classList.contains('cpm-off') && r.cells[1].querySelector('small')?.textContent === 'DE-ACTIVE',
  chosen: r.getAttribute('aria-selected') === 'true' }))`);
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
const copyIs = async (id, wanted, ms = 10000) => {
  for (let left = ms; left > 0; left -= 250) {
    if ((await inCopy(id)) === wanted) return true;
    await sleep(250);
  }
  return false;
};
const START = ['New', 'Groups', 'Find', 'Cancel', 'Exit'];
const NEW = ['Save', 'New', 'Groups', 'Find', 'Cancel', 'Exit'];
const FOUND = ['New', 'Groups', 'Find', 'Edit', 'Delete', 'Print', 'Cancel', 'Exit'];
const EDIT = ['Groups', 'Update', 'Cancel', 'Exit'];
const SAVE_ASK = 'Are you Sure To Save this Entry';

// Every box keeps inside its frame and shows all its words; the codes of the list are whole; nothing
// makes the page scroll sideways.
const spills = () => page.run(`(() => {
  const bad = [];
  const pen = document.createElement('canvas').getContext('2d');
  const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 24) || el.className;
  for (const el of document.querySelectorAll('.citem .cinv-left input, .citem .cinv-left select, .citem .cinv-left label, .citem .cinv-left output, .citem .cinv-left .clabel, .citem .cbtns button, .citem-list input')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const frame = el.closest('.cbox, .cbtns, .citem-list, .citem-top').getBoundingClientRect();
    if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves its frame');
    if (el.tagName === 'SELECT') {
      const style = getComputedStyle(el);
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20; // the arrow
      if (pen.measureText(el.selectedOptions[0]?.text ?? '').width > room) bad.push(nameOf(el) + ' cuts its words');
      continue;
    }
    const words = el.tagName === 'BUTTON' || el.tagName === 'LABEL' || el.tagName === 'OUTPUT' || el.classList.contains('clabel') || el.classList.contains('cnum') || el.classList.contains('citem-code');
    if (words && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  for (const cell of document.querySelectorAll('.citem-list tbody td:first-child')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('the code ' + cell.textContent + ' is cut');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);
/** Items of the list seen whole, under its heads. */
const rowsSeen = () => page.run(`(() => { const box = document.querySelector('.citem-list .citem-scroll').getBoundingClientRect();
  const top = document.querySelector('.citem-list thead').getBoundingClientRect().bottom;
  return [...document.querySelectorAll('.citem-list tbody tr')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= top - 0.5 && b.bottom <= box.bottom + 0.5; }).length; })()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  // Every PUT the page sends, counted: Update with nothing changed must send none.
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__puts = 0;
    const send = window.fetch;
    window.fetch = (url, options) => { if (options?.method === 'PUT') window.__puts += 1; return send(url, options); };
  })()` });
  await signIn(page, APP);
  const billed = await productNamed('MS Stud M10 × 80 mm');
  const bush = await productNamed('Plastic Bush 25 mm, pump spare');
  check(billed?.is_active === true && bush?.is_active === true, `the practice items: ${idOf(billed?.product_no)} ${billed?.name}, ${idOf(bush?.product_no)} ${bush?.name}`);

  // ---- This PC's copy of the products, as a bill on it fills it
  await page.go(`${APP}/billing`, `document.querySelector('.cinv')`);
  check(await copyIs(billed.id, true, 20000), 'the bill screen filled this PC\'s copy of the products');

  // ---- Start
  await page.go(`${APP}/stud-master`, `document.querySelector('.citem')`);
  check(await until(`document.activeElement?.dataset.box === 'code'`), 'the cursor starts on Item Code');
  check(eq(await working(), START), `Start: ${(await working()).join(', ')}`);
  check(await page.run(`[...document.querySelectorAll('.citem .cbtns button')].find((b) => b.textContent.trim() === 'Print')?.disabled === true`), 'Print is there, grey');
  check(await page.run(`[...document.querySelectorAll('.citem-list thead th')].map((th) => th.textContent).join('|')`) === 'Item Code|Description|HSN|GST %|Rate / Piece|Rate / Kg', 'the list: Item Code | Description | HSN | GST % | Rate / Piece | Rate / Kg');
  check(await until(`document.querySelectorAll('.citem-list tbody tr').length >= 4`), 'the list shows the items');
  let rows = await list();
  const billedRow = rows.find((row) => row.code === idOf(billed.product_no));
  check(eq(billedRow && { ...billedRow, chosen: false }, { code: idOf(billed.product_no), name: 'MS STUD M10 × 80 MM', hsn: '7318', gst: '18', piece: '', kg: '96.00', off: false, chosen: false }), `an item without its own code shows its ID; the description in capitals: ${JSON.stringify(billedRow)}`);
  await picture('item-start-1366');

  // A click on an already blank screen must visibly start a new item.
  const tab = (backward = false) => press('Tab', 'Tab', 9, backward ? 8 : 0);
  const clickNew = () => mouse('.citem > .cbtns button[data-alt="n"]');
  await clickNew();
  check(eq(await working(), NEW) && (await at()) === 'code' && (await said()).includes('Enter Item Code'), 'New opens a blank entry ready for typing');
  check(await value('cgst') === '9' && await value('sgst') === '9' && await value('gst') === '18', 'fresh GST defaults are 9 + 9 = 18');
  await picture('item-new-ready-1366');
  await alt('c');
  check(!(await question()) && eq(await working(), START), 'Cancel on an untouched new entry needs no discard confirmation');
  await clickNew();

  // ---- A stud with the keyboard alone
  await type('ms-m12-75');
  check((await value('code')) === 'MS-M12-75', 'Item Code writes capitals');
  check(eq(await working(), NEW), `something typed: New, ${(await working()).join(', ')}`);
  await enter();
  check((await at()) === 'hsn', 'Enter: on to HSN Code');
  await type('731815');
  await enter();
  check((await at()) === 'gst', 'Enter goes straight to the total IGST rate');
  check(await page.run(`[...document.querySelectorAll('.citem-tax label')].map(el=>el.textContent.trim()).join(',') === 'CGST %,SGST %,IGST %'`), 'all three GST boxes beside HSN');
  await type('18');
  check(await value('cgst') === '9' && await value('sgst') === '9', 'total rate fills both halves');
  await retype('cgst', '2.5');
  check(await value('sgst') === '2.5' && await value('gst') === '5', 'editing CGST fills SGST and the total');
  await retype('sgst', '9');
  check(await value('cgst') === '9' && await value('gst') === '18', 'editing SGST fills CGST and the total');
  await enter();
  check((await at()) === 'name', 'then Description');
  await type('MS Stud M12 X 75');
  await enter();
  check(await page.run(`document.querySelector('.citem .chead #item-group') !== null`), 'group is in item details');
  check(await page.run(`[...document.querySelectorAll('.citem .creg :is(input,select,output,button)')].map(x=>x.dataset.box).join(',') === 'ratePiece,rateKg'`), 'only rate per piece and rate per kg in green');
  check(await page.run(`[...document.querySelectorAll('.citem .citems :is(input,select,output,button)')].map(x=>x.dataset.box).join(',') === 'stockDate,openingStock'`), 'only stock date and balance in yellow');
  check((await at()) === 'groupId', 'Enter: Item Group');
  await enter();
  check((await at()) === 'ratePiece', 'then Rate / Piece');
  await type('4.50');
  await enter();
  await type('68');
  await enter();
  check((await at()) === 'stockDate', 'Enter from Rate / Kg goes to Stock Date');
  await setBox('#stockDate', '2026-05-20');
  await enter();
  check((await at()) === 'openingStock', 'then Balance Stock');
  await type('50.25');
  await tab();
  check((await at()) === 'alt-s', 'Tab from Balance Stock goes to Save');
  await tab();
  check((await at()) === 'alt-n' && await value('openingStock') === '50.25' && !await question(), 'Tab to New does not discard or save');
  await enter();
  check(await asked('Clear this item? It has not been saved.'), 'New asks before discarding a draft');
  await press('n', 'KeyN', 78);
  await mouse('#openingStock');
  await enter();
  check((await at()) === 'alt-s', 'Enter from Balance Stock focuses Save');
  await picture('item-new-typed-1366');
  await enter();
  check(await asked(SAVE_ASK), `Enter on Save asks: ${await question()}`);
  await enter();
  check(await until(`document.querySelector('.citem .csay')?.textContent.startsWith('Item Master Entry Saved. And the Product ID is : P')`), `Yes: ${await said()}`);
  const studId = (await said()).split(' : ').pop();
  const stud = await product(Number(studId.slice(1)));
  check((await productId()) === studId && stud?.sku_code === 'MS-M12-75', `the ID shows beside Item Code: ${await productId()}`);
  check(eq(await working(), FOUND) && (await at()) === 'alt-n', `saved: New next, ${(await working()).join(', ')}`);
  check(stud?.name === 'MS Stud M12 X 75' && stud.hsn_sac === '731815' && stud.gst_rate_percent === '18.00' && stud.diameter_mm === null && stud.length_mm === null
    && stud.thread_type === null && stud.material_grade === null && stud.unit_weight_kg === null && stud.stock_date === '2026-05-20' && Number(stud.opening_stock) === 50.25 && stud.min_stock === null && stud.max_stock === null && stud.unit_weight_is_manual === false
    && stud.default_rate_per_piece === '4.500000' && stud.default_rate_per_kg === '68.000000' && stud.is_active, `the cloud keeps what was typed: ${JSON.stringify(stud)}`);
  check(await until(`document.querySelector('.citem-list tr[aria-selected="true"]')?.cells[0].textContent === 'MS-M12-75'`), 'the list shows it, chosen');
  check(await copyIs(stud.id, true), 'and this PC\'s copy has it, for a bill made without the cloud');

  // ---- The next item must work with the mouse alone after saving.
  await clickNew();
  check(await until(`location.pathname === '/stud-master' && document.querySelector('#i-code:not(:disabled)')?.value === '' && document.activeElement?.dataset.box === 'code'`), 'New after Save unlocks and focuses the code');
  check(eq(await working(), NEW) && (await productId()) === '' && (await value('name')) === '', 'fresh entry, no previous name or Product ID');

  await mouse('#i-name');
  check((await value('name')) === '' && await page.run("document.querySelector('#last-description')?.textContent.includes('MS Stud M12 X 75')"), 'last saved description offered only');
  await tab();
  check((await at()) === 'name' && await value('name') === 'MS Stud M12 X 75', 'Tab fills in place');
  await press('Backspace', 'Backspace', 8);
  await type('6');
  check(await value('name') === 'MS Stud M12 X 76', 'edit last character with Backspace');
  await setBox('#i-name', '');
  await tab();
  await tab(true);
  await mouse('#last-description');
  check((await at()) === 'name' && await value('name') === 'MS Stud M12 X 75', 'click also fills the previous description');
  await setBox('#i-name', '');
  await mouse('#i-code');

  // ---- An item without a size: its description is needed
  await enter();
  check((await at()) === 'hsn', 'Enter moves on to HSN; a code is required before Save');
  await type('3926');
  await enter();
  await type('18');
  await alt('s');
  check(await saying('Enter Item Code') && (await at()) === 'code', 'Save needs a manual item code');
  await type('WASHER-12');
  await alt('s');
  check(await saying('Empty Item Description not Accepted') && (await at()) === 'name', `no description and no size: ${await said()} (${await at()})`);
  await type('Plastic Washer 12 mm');
  await enter();
  check((await at()) === 'groupId', 'the group is optional');
  await enter();
  check((await at()) === 'ratePiece', 'then Rate / Piece');
  await type('1.20');
  await press('Enter', 'Enter', 13, 2);
  check(await asked(SAVE_ASK), `Ctrl+Enter asks from any box: ${await question()}`);
  await press('y', 'KeyY', 89);
  check(await until(`document.querySelector('.citem .csay')?.textContent.startsWith('Item Master Entry Saved. And the Product ID is : P')`), `Y: ${await said()}`);
  const washerId = (await said()).split(' : ').pop();
  const washer = await product(Number(washerId.slice(1)));
  check(washer?.sku_code === 'WASHER-12' && washer.diameter_mm === null && washer.unit_weight_kg === null && washer.unit_weight_is_manual === false, `manual code with no assumed weight: ${washer?.sku_code}, ${washer?.unit_weight_kg}`);
  check(await until(`[...document.querySelectorAll('.citem-list tbody tr')].some((r) => r.cells[0].textContent === ${JSON.stringify("WASHER-12")})`), 'the list shows its manual Item Code');

  // ---- The same description twice: Durga asks, No goes back to the box
  await alt('n');
  await type('WASHER-TWIN');
  await enter();
  await type('3926');
  await enter();
  await type('18');
  await enter();
  await type('plastic  WASHER 12 mm');
  await alt('s');
  const twinAsk = `This Item Description is already Found: ${washerId} Plastic Washer 12 mm. Save it anyway?`;
  check(await asked(twinAsk), `the same description, its case and spaces aside: ${await question()}`);
  await picture('item-same-name-1366');
  await press('n', 'KeyN', 78);
  check(await answered() && (await at()) === 'name' && eq(await working(), NEW), `No: nothing saved, the cursor on Description (${await at()})`);
  await alt('s');
  check(await asked(twinAsk), 'Save again: asked again');
  await press('y', 'KeyY', 89);
  check(await asked(SAVE_ASK), `Yes: then Durga's own question, ${await question()}`);
  await press('n', 'KeyN', 78);
  check(await answered() && eq(await working(), NEW), 'No to it: still not saved');
  await alt('s');
  await press('y', 'KeyY', 89);
  await asked(SAVE_ASK);
  await press('y', 'KeyY', 89);
  check(await until(`document.querySelector('.citem .csay')?.textContent.startsWith('Item Master Entry Saved. And the Product ID is : P')`), `Yes and Yes: a second item of that description, by choice (${await said()})`);
  const twinId = (await said()).split(' : ').pop();
  check(twinId !== washerId, `${twinId}, not ${washerId}`);

  // ---- A code another item has, and a code like a Product ID
  await alt('n');
  await type('MS-M12-75');
  await enter();
  await type('731815');
  await enter();
  await type('18');
  await enter();
  await type('Another stud of the same code');
  await alt('s');
  await asked(SAVE_ASK);
  await press('y', 'KeyY', 89);
  check(await saying('Item Code Already Found') && (await at()) === 'code', `a code another item has: ${await said()} (${await at()})`);
  await retype('code', 'p0012');
  await alt('s');
  check(await saying('Codes like P0007 are product IDs, given automatically: use another code') && (await at()) === 'code', `a code like a Product ID: ${await said()}`);
  check(!(await question()), 'refused before any question');
  await alt('c');
  check((await question()) === 'Clear this item? It has not been saved.', `Cancel on a typed item asks in Durga's box: ${await question()}`);
  await press('n', 'KeyN', 78);
  check(await answered() && (await value('name')) === 'Another stud of the same code', 'No: the item stays');
  await alt('c');
  await press('y', 'KeyY', 89);
  check(await until(`!document.querySelector('dialog.cdialog[open]') && document.querySelector('.citem [data-box="name"]')?.value === '' && document.querySelector('.citem [data-box="code"]')?.value === ''`), 'Yes: cleared');

  // ---- Find: the Product ID, an own code, a name, several, nothing
  await alt('f');
  check(await until(`document.activeElement?.id === 'c-find'`), 'Alt+F: the Item Code box takes an ID, code or name');
  await type(studId.slice(1).replace(/^0+/, ''));
  await enter();
  check(await showing(studId), `the Product ID's number alone opens it: ${await productId()}`);
  check((await said()) === `Found ${studId} MS Stud M12 X 75. Press Edit to change it`, `it says so: ${await said()}`);
  check(await page.run(`[...document.querySelectorAll('.citem .cinv-left input, .citem .cinv-left select')].every((box) => box.disabled)`), 'a found item cannot be changed until Edit');
  check((await at()) === 'alt-e', 'the cursor waits on Edit');
  check((await value('ratePiece')) === '4.50' && (await value('rateKg')) === '68.00', `its rates as Durga shows them: ${await value('ratePiece')} and ${await value('rateKg')}`);
  check(eq(await working(), FOUND), `Found: ${(await working()).join(', ')}`);
  await clickNew();
  check((await at()) === 'code' && (await value('code')) === '' && (await productId()) === '' && eq(await working(), NEW), 'New after Find clears the selected item');
  await alt('c');
  check(await until(`document.querySelector('.citem output.cinvno')?.textContent === ''`) && eq(await working(), START), 'Cancel: Start');
  await alt('f');
  await type('ms-m12-75');
  await enter();
  check(await showing(studId), 'its own code, in small letters, opens it');
  await alt('c');
  await alt('f');
  await type('bush');
  await enter();
  check(await showing(idOf(bush.product_no)), `part of a name, one item: it opens (${await value('name')})`);
  await alt('c');
  await alt('f');
  await type('washer');
  await enter();
  check(await until(`document.querySelector('.citem-list input')?.value === 'WASHER' && document.querySelectorAll('.citem-list tbody tr').length === 2`), 'several items: the list shows the two');
  await picture('item-find-list-1366');
  await mouse('.citem-list input');
  await enter();
  check((await page.run('document.activeElement?.tagName')) === 'TR', 'Enter in the list box: on the first item');
  await enter();
  check(await until(`document.querySelector('.citem [data-box="name"]')?.value === 'Plastic Washer 12 mm'`), `Enter on a row opens it: ${await productId()}`);
  await alt('c');
  await alt('f');
  await type('XY9');
  await enter();
  check(await saying('Item Code Not Found'), `a code nobody has: ${await said()}`);
  await press('Escape', 'Escape', 27);
  check(await until(`!document.querySelector('#c-find') && document.activeElement?.dataset.box === 'code'`), 'Esc leaves Find');
  await alt('f');
  await type('hex bolt');
  await enter();
  check(await saying('No item found'), `words nothing has: ${await said()}`);
  await press('Escape', 'Escape', 27);
  await setBox('.citem-list input', '');
  check(await until(`document.querySelectorAll('.citem-list tbody tr').length >= 7`), 'the list box emptied: every item again');
  // The sixth item is below what a 768 px window shows of the list: scrolled to first, as a person does.
  const studRow = `.citem-list tbody tr:nth-child(${(await list()).findIndex((row) => row.code === 'MS-M12-75') + 1})`;
  await page.run(`document.querySelector(${JSON.stringify(studRow)}).scrollIntoView({ block: 'nearest' })`);
  await mouse(studRow, 2);
  check(await showing(studId), 'a double-click on a row opens it');

  // ---- Update: nothing changed sends nothing; a change is asked about and kept
  await alt('e');
  check(eq(await working(), EDIT) && (await at()) === 'code', `Alt+E: Edit, the cursor on Item Code (${await at()})`);
  const putsBefore = await page.run('window.__puts');
  await alt('u');
  check(await saying('Item Master Entry Not Modified'), `Update with nothing changed: ${await said()}`);
  check((await page.run('window.__puts')) === putsBefore && eq(await working(), FOUND), 'nothing was sent; the item shown again');
  await alt('e');
  await enter();
  await enter();
  check((await at()) === 'gst', 'Enter walks to GST %');
  await type('12');
  await alt('u');
  check(await asked(SAVE_ASK), `Update asks: ${await question()}`);
  await enter();
  check(await saying('Item Master Entry Saved'), `Yes: ${await said()}`);
  check((await product(stud.product_no))?.gst_rate_percent === '12.00' && (await value('gst')) === '12', 'GST 12 kept in the cloud and shown');
  check((await page.run('window.__puts')) === putsBefore + 1, 'one PUT');
  check(await value('cgst') === '6' && await value('sgst') === '6', 'updating an old item also updates both halves');

  // ---- The dated balance can be zero, and must not be negative.
  await alt('e');
  await retype('openingStock', '-1');
  await alt('u');
  check((await said()).includes('Enter stock') && await at() === 'openingStock', 'negative balance blocked');
  await retype('openingStock', '0');
  await alt('u');
  await asked(SAVE_ASK);
  await enter();
  check(await saying('Item Master Entry Saved'), 'new balance saved');
  const kept = await product(stud.product_no);
  check(kept.stock_date === '2026-05-20' && kept.opening_stock !== null && Number(kept.opening_stock) === 0 && Number(kept.default_rate_per_kg) === 68, 'date, zero balance and kg rate reloaded');
  await alt('e');
  await retype('rateKg', '99');
  await alt('n');
  check(await saying('Press Update or Cancel first'), 'Alt+N in Edit: finish the edit first');
  await alt('c');
  check(await showing(studId) && (await value('rateKg')) === '68.00' && eq(await working(), FOUND), 'Cancel restores the previous rate');

  // ---- Status DE-ACTIVE: kept and marked here, gone from the bill and this PC's copy
  await alt('e');
  await setBox('.citem #i-status', 'off');
  await alt('u');
  await asked(SAVE_ASK);
  await enter();
  check(await saying('Item Master Entry Saved'), 'DE-ACTIVE, updated');
  check(await until(`[...document.querySelectorAll('.citem-list tbody tr.cpm-off')].some((r) => r.cells[0].textContent === 'MS-M12-75' && r.querySelector('small')?.textContent === 'DE-ACTIVE')`), 'the list says DE-ACTIVE');
  check(await copyIs(stud.id, false), 'this PC\'s copy no longer has it');
  await alt('c');
  await alt('f');
  await type('ms-m12-75');
  await enter();
  check(await showing(studId) && (await value('code')) === 'MS-M12-75', 'Find still opens it');
  await page.go(`${APP}/billing`, `document.querySelector('.cinv')`);
  await mouse('.cord .cge-desc input');
  await type('M12 X 75');
  await sleep(900); // the search has answered
  check(!(await page.run(`[...document.querySelectorAll('.cord .cge-desc [role="option"]')].some((o) => o.textContent.includes('MS Stud M12 X 75'))`)), 'a DE-ACTIVE item is not offered on a bill');
  await page.run(`document.querySelector('.cord .cge-desc input').select()`);
  await type('SS 304');
  check(await until(`[...document.querySelectorAll('.cord .cge-desc [role="option"]')].some((o) => o.textContent.includes('SS 304 Stud'))`), 'an item in use still is');
  await page.go(`${APP}/stud-master`, `document.querySelector('.citem')`);
  await alt('f');
  await type('ms-m12-75');
  await enter();
  await showing(studId);
  await alt('e');
  await setBox('.citem #i-status', 'active');
  await alt('u');
  await asked(SAVE_ASK);
  await enter();
  check(await saying('Item Master Entry Saved') && (await product(stud.product_no))?.is_active === true, 'ACTIVE again');
  check(await copyIs(stud.id, true), 'and back in this PC\'s copy');

  // ---- Delete: an item on no bill goes; one on bills stays
  await alt('c');
  await alt('f');
  await type(twinId);
  await enter();
  check(await showing(twinId), `${twinId}, on no bill`);
  await alt('d');
  check((await question()) === 'Are you Sure To Delete this Entry', `Alt+D asks: ${await question()}`);
  await enter();
  check(await saying('Item Code Deleted Successfully'), `Yes: ${await said()}`);
  check(await until(`![...document.querySelectorAll('.citem-list tbody tr')].some((r) => r.cells[0].textContent === ${JSON.stringify(twinId)})`), 'and it leaves the list');
  const started = await until(`(() => { const open = [...document.querySelectorAll('.citem .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim());
    return JSON.stringify(open) === ${JSON.stringify(JSON.stringify(START))} && document.activeElement?.dataset.box === 'code'; })()`);
  check(started, `Start again, the cursor on Item Code${started ? '' : `: open ${(await working()).join(', ')}; the cursor on ${await at()}`}`);
  await alt('f');
  await type(idOf(billed.product_no));
  await enter();
  check(await showing(idOf(billed.product_no)), `${billed.name}, which is on bills`);
  await alt('d');
  await enter();
  check(await saying('This item is on bills or in the Rate Master, so it stays. Choose Status DE-ACTIVE to stop using it'), `Delete refused: ${await said()}`);
  check((await value('name')) === billed.name && eq(await working(), FOUND), 'the item stays on the screen');

  // ---- Every width of the PC: a full stud, every box inside its frame, the list seen
  await alt('c');
  await alt('f');
  await type('ms-m12-75');
  await enter();
  await showing(studId);
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: every box inside its frame, every word whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
    const seen = await rowsSeen();
    check(seen >= 4, `${width} × ${height}: ${seen} items of the list seen whole`);
    const over = await page.run('(scrollTo(0, 0), document.documentElement.scrollHeight - innerHeight)');
    check(width < 1280 || over <= 0, `${width} × ${height}: ${over <= 0 ? 'the page fits the window' : `the page is ${over} px taller than the window`}`);
    if (width === 1024 || width === 1366 || width === 1536) await picture(`item-found-${width}`);
  }
  await page.size(1366, 768);
  await sleep(300);

  // ---- A PC that chose the new look before 8 Dec 2026 still gets the Item Master, and the choice goes
  await page.run(`localStorage.setItem('studflow-look', 'new')`);
  await page.go(`${APP}/stud-master`, `document.querySelector('main')`);
  check(await until(`document.querySelector('.citem')`) && (await page.run(`localStorage.getItem('studflow-look')`)) === null, 'with the old choice stored, a PC still shows the Item Master');

  // ---- A phone gets the Item Master, laid out 1024 px wide (specs/durga-everywhere-plan.md)
  await page.size(390, 844, true);
  await page.go(`${APP}/stud-master`, `document.querySelector('.citem')`);
  check(await page.run(`document.documentElement.clientWidth === 1024`), "at 390 px /stud-master is Durga's Item Master, 1024 px wide");
  await picture('item-phone-390');
  await page.size(1366, 768);

  // ---- Durga's own file cannot load (a PC offline before its first use here): her one line instead.
  // Only her file is held back, so the page around it still runs.
  const held = await filesHolding(page, 'citem-rates');
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.cdp('Network.setBlockedURLs', { urls: held });
  await page.go(`${APP}/stud-master`, `document.querySelector('main')`);
  check(held.length > 0 && await until(`!document.querySelector('.citem') && document.querySelector('main').innerText.includes(${JSON.stringify(SCREEN_NOT_LOADED)})`, 15000),
    `Durga's file cannot load: "${SCREEN_NOT_LOADED}" (${held.length} file held back)`);
  await picture('item-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  // ---- Exit: an item being typed is not dropped without asking
  await page.go(`${APP}/stud-master`, `document.querySelector('.citem')`);
  await until(`document.activeElement?.dataset.box === 'code'`);
  await type('HALF');
  await alt('x');
  check((await question()) === 'Clear this item? It has not been saved.', `Alt+X on a typed item asks: ${await question()}`);
  await press('n', 'KeyN', 78);
  check((await page.run('location.pathname')) === '/stud-master' && (await value('code')) === 'HALF', 'No: it stays');
  await alt('x');
  await press('y', 'KeyY', 89);
  check(await until(`location.pathname === '/home'`), 'Yes: Home');

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('item-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
