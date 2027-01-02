// The Classic Party Master (specs/durga-party-plan.md, task 6) in a real Edge against the practice
// copy: a party typed with the keyboard alone, the code the database gives and one typed by hand,
// Durga's checks and questions, Find, Edit, Delete, Mem Mode, the bill's party list and Party Name
// box, every box inside its frame from 1024 to 1536 px, and Durga's own file missing (her one line).
// Pictures in pictures-classic/. Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-party-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, filesHolding, SCREEN_NOT_LOADED, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const page = await browser(9411);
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
const api = (path) => page.run(`fetch(${JSON.stringify(path)}).then((r) => r.json())`);
const partyNamed = async (name) => (await api(`/api/customers?q=${encodeURIComponent(name)}`)).data.rows.find((row) => row.name === name);

/** Where the cursor is: a box of the form, a button (alt-e), else the field's own name. */
const at = () => page.run(`(() => { const el = document.activeElement; if (!el) return '';
  if (el.dataset.box) return el.dataset.box; if (el.dataset.alt) return 'alt-' + el.dataset.alt;
  return el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase(); })()`);
const value = (box) => page.run(`document.querySelector('.cparty [data-box="${box}"]')?.value ?? null`);
const said = () => page.run(`document.querySelector('.cparty .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('.cparty .csay')?.textContent === ${JSON.stringify(words)}`);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const working = () => page.run(`[...document.querySelectorAll('.cparty .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
const shownName = () => page.run(`document.querySelector('#p-name')?.value ?? ''`);
const showing = (name) => until(`document.querySelector('#p-name')?.value === ${JSON.stringify(name)} && !document.querySelector('#c-find')`);
const list = () => page.run(`[...document.querySelectorAll('.cpm-list tbody tr')].map((r) => ({
  code: r.cells[0].textContent, name: r.cells[1].querySelector('.cpm-name > span')?.textContent ?? '',
  off: !!r.cells[1].querySelector('small') && r.classList.contains('cpm-off'), chosen: r.getAttribute('aria-selected') === 'true' }))`);
const START = ['New', 'Find', 'Cancel', 'Exit'];
const NEW = ['Save', 'New', 'Find', 'Cancel', 'Exit'];
const FOUND = ['New', 'Find', 'Edit', 'Delete', 'Print', 'Cancel', 'Exit'];
const EDIT = ['Update', 'Cancel', 'Exit'];

// Every box keeps inside its frame and shows all its words; the codes of the list are whole (a name
// may end in "…", its whole name on hover); nothing makes the page scroll sideways.
const spills = () => page.run(`(() => {
  const bad = [];
  const pen = document.createElement('canvas').getContext('2d');
  const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 24) || el.className;
  for (const el of document.querySelectorAll('.cparty .cinv-left input, .cparty .cinv-left select, .cparty .cinv-left textarea, .cparty .cinv-left label, .cparty .cbtns button, .cparty .cpm-list input')) {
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
    const words = el.tagName === 'BUTTON' || el.tagName === 'LABEL' || el.classList.contains('cnum') || el.classList.contains('cpm-code');
    if (words && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  for (const cell of document.querySelectorAll('.cpm-list tbody td:first-child')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('the code ' + cell.textContent + ' is cut');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);
/** Pixels between the bottom of the form and the status bar, the page at its top: below 0, it needs scrolling. */
const spareBelow = () => page.run(`(() => { scrollTo(0, 0); return Math.round(document.querySelector('.classic-status').getBoundingClientRect().top - document.querySelector('.cparty .cfoot').getBoundingClientRect().bottom); })()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP);
  const kongu = await partyNamed('Kongu Pump Works');
  const annai = await partyNamed('Annai Tools');
  const murugan = await partyNamed('Murugan Engineering Works');
  check(/^K\d{3}$/.test(kongu?.party_code ?? '') && /^A\d{3}$/.test(annai?.party_code ?? '') && /^M\d{3}$/.test(murugan?.party_code ?? ''), `the practice parties have codes: ${kongu?.party_code}, ${annai?.party_code}, ${murugan?.party_code}`);

  // ---- Start
  await page.go(`${APP}/customers`, `document.querySelector('.cparty')`);
  check(await until(`document.activeElement?.id === 'p-name'`), 'the cursor starts on Name');
  check(eq(await working(), START), `Start: ${(await working()).join(', ')}`);
  check(await page.run(`[...document.querySelectorAll('.cparty .cbtns button')].find((b) => b.textContent.trim() === 'Print')?.disabled === true`), 'Print is there, grey');
  check(await until(`document.querySelectorAll('.cpm-list tbody tr').length >= 8`), 'the list shows the parties');
  let rows = await list();
  check(rows.some((row) => row.code === kongu.party_code && row.name === 'KONGU PUMP WORKS'), 'Code | Party Name, names in capitals');
  await picture('party-start-1366');

  // ---- A new party with the keyboard alone; the database gives the code
  await type('Velan Pump Spares');
  check(eq(await working(), NEW), `a name typed: New, ${(await working()).join(', ')}`);
  // Keyboard entry opens the choices below the field, without a mouse click or a second Tab.
  const tabTo = (back = false) => press('Tab', 'Tab', 9, back ? 8 : 0);
  const expanded = (id) => page.run(`(() => {
    const box = document.getElementById('${id}');
    const field = box.previousElementSibling;
    if (box !== document.activeElement || box.size < 2 || !field) return false;
    const r = box.getBoundingClientRect();
    const selected = box.selectedOptions[0].getBoundingClientRect();
    return r.height > 40 && Math.abs(r.top - field.getBoundingClientRect().bottom) <= 1 &&
      selected.top >= r.top - 1 && selected.bottom <= r.bottom + 1 &&
      box.contains(document.elementFromPoint(r.left + 12, r.top + 10));
  })()`);
  await mouse('#p-district');
  await tabTo();
  check(await expanded('p-state') && await value('state') === '33', 'Tab from District opens State with Tamil Nadu visible');
  await picture('party-state-open');
  await press('ArrowDown', 'ArrowDown', 40);
  check(await value('state') !== '33', 'arrow keys change State');
  await press('Escape', 'Escape', 27);
  check((await at()) === 'state' && await value('state') === '33' && await page.run('document.activeElement.size <= 1'), 'Escape closes State and restores its value');
  await tabTo();
  check(await expanded('p-type'), 'next Tab opens Type');
  await picture('party-type-open');
  await press('ArrowDown', 'ArrowDown', 40);
  await enter();
  check((await at()) === 'phone' && await value('partyType') === 'PURCHASE', 'Enter accepts Type and moves to Phone without saving');
  await tabTo(true);
  check(await expanded('p-type'), 'Shift+Tab reopens the selected Type');
  await press('Home', 'Home', 36);
  await tabTo(true);
  check(await expanded('p-state') && await value('partyType') === 'ALL', 'Shift+Tab moves directly to State');
  await tabTo();
  await mouse('#p-type option[value="SALES"]');
  check(await value('partyType') === 'SALES' && await page.run('document.querySelector("#p-type").size <= 1'), 'clicking an option also selects it and closes the list');
  await tabTo(true);
  await tabTo();
  await press('Home', 'Home', 36);
  await tabTo();
  check((await at()) === 'phone' && await page.run('[...document.querySelectorAll(".cparty select")].every(s => s.size <= 1)'), 'one Tab leaves each open list, no extra key needed');
  await mouse('#p-email');
  await tabTo();
  check(await expanded('p-mem'), 'Tab from Email opens Mem Mode');
  await picture('party-mem-open');
  await press('ArrowDown', 'ArrowDown', 40);
  await press('Escape', 'Escape', 27);
  await tabTo();
  check((await at()) === 'fax' && await page.run("document.querySelector('#p-mem').value === 'active'"), 'Escape keeps ACTIVE, Tab continues to Fax');
  await mouse('#p-name');
  await enter();
  check((await at()) === 'address', 'Enter: on to Address');
  await type('12, Test Street,');
  await enter();
  await type('Sample Nagar, Coimbatore - 641 001.');
  await enter();
  check((await at()) === 'address', 'Enter at the end of a line: the next line of the address');
  await enter();
  for (const field of ['postOffice', 'pincode', 'taluk', 'district', 'partyType']) {
    check((await at()) === field, 'Enter goes to ' + field);
    await enter();
  }
  check((await at()) === 'phone', `Enter on an empty line: on to Phone No. (${await at()})`);
  const velanAddress = '12, Test Street,\nSample Nagar, Coimbatore - 641 001.';
  check((await value('address')) === velanAddress, `the address keeps its two lines: ${JSON.stringify(await value('address'))}`);
  await type('0422 2345678');
  await enter();
  check((await at()) === 'mobile', 'then Mobile No.');
  await type('9000020001');
  await enter();
  await type('velan@example.com');
  await enter();
  check((await at()) === 'fax', 'then Fax No.');
  await enter();
  check((await at()) === 'website', 'then Web Site');
  await enter();
  check((await at()) === 'person', `Enter passes Mem Mode, left ACTIVE (${await at()})`);
  await type('Ravi');
  await enter();
  await type('9000020002');
  await enter();
  check((await at()) === 'gstin', 'then GST No');
  await enter();
  check((await at()) === 'gstDate', 'GST Date');
  await enter();
  check((await at()) === 'opening', 'Enter from GST Date moves directly to Opening Balance');
  check(await page.run(`!document.querySelector('.cparty [data-box="creditDays"]') && !document.querySelector('.creg').textContent.includes('Credit Days')`), 'no credit term control on the party screen');
  await type('1500');
  await enter();
  check((await at()) === 'alt-s', `Enter on Opening Bal.: the cursor on Save (${await at()})`);
  await press('Tab', 'Tab', 9);
  check((await at()) === 'alt-n' && (await shownName()) === 'Velan Pump Spares' && !await question(), 'Tab from Save focuses New without clearing or submitting');
  await enter();
  check((await question()) === 'Clear this party? It has not been saved.', 'New asks before clearing an unsaved party');
  await press('n', 'KeyN', 78);
  check((await shownName()) === 'Velan Pump Spares' && (await value('opening')) === '1500', 'No keeps name and opening balance');
  await mouse('#p-opening');
  await enter();
  await press('Tab', 'Tab', 9);
  await press('Tab', 'Tab', 9, 8);
  check((await at()) === 'alt-s', 'Shift+Tab from New returns to Save');
  await picture('party-new-typed-1366');
  await enter();
  check(await until(`document.querySelector('.cparty .csay')?.textContent.startsWith('Party Code Successfully Saved. And the Party Code is : ')`), `Enter on Save: ${await said()}`);
  const velanCode = (await said()).split(' : ').pop();
  check((await partyNamed('Velan Pump Spares')).credit_days === 30, 'new parties keep the original default credit term');
  check(/^V\d{3}$/.test(velanCode) && (await value('code')) === velanCode, `the database gave the code: ${velanCode}`);
  check((await page.run(`document.querySelector('.cparty .cdelhint').textContent`)) === `Code ${velanCode}`, 'the foot shows it');
  check(eq(await working(), FOUND) && (await at()) === 'alt-n', `saved: New next, ${(await working()).join(', ')}`);
  const back = {};
  for (const box of ['address', 'mobile', 'email', 'person', 'personMobile', 'opening']) back[box] = await value(box);
  // The cloud keeps money with its paise: 1500 comes back 1500.00.
  check(eq(back, { address: velanAddress, mobile: '9000020001', email: 'velan@example.com', person: 'Ravi', personMobile: '9000020002', opening: '1500.00' }), `what came back from the cloud is what was typed: ${JSON.stringify(back)}`);
  check(await until(`[...document.querySelectorAll('.cpm-list tr[aria-selected="true"]')].length === 1 && document.querySelector('.cpm-list tr[aria-selected="true"]').cells[0].textContent === ${JSON.stringify(velanCode)}`), 'the list shows it, chosen');

  // ---- Start the next party by mouse without leaving Party Master.
  const clickNew = () => mouse('.cparty .cbtns button[data-alt="n"]');
  const freshParty = () => until(`location.pathname === '/customers' && document.querySelector('#p-name:not(:disabled)')?.value === '' && document.activeElement?.id === 'p-name' && document.querySelector('.cparty .chead .ccap')?.textContent === 'New Party'`);
  await clickNew();
  check(await freshParty() && eq(await working(), NEW), 'New after Save unlocks an empty party here');
  check(await value('code') === '' && await value('address') === '' && await value('mobile') === '' && await value('opening') === '0', 'nothing carries over from the saved party');
  await picture('party-new-ready-1366');

  // ---- A Durga code typed by hand; Ctrl+Enter saves from any box
  await mouse('.cparty [data-box="code"]');
  await type('kpw');
  check((await value('code')) === 'KPW', 'the code box writes capitals');
  await enter();
  check((await at()) === 'name', 'Enter: on to Name');
  await type('Kovai Precision Works');
  await enter();
  await type('3, Sample Road, Coimbatore');
  await enter();
  await enter();
  for (let i = 0; i < 5; i++) await enter(); // optional office, PIN, taluk, district and type
  await enter(); // no phone
  check((await at()) === 'mobile', `an empty Phone No. is passed (${await at()})`);
  await type('9000030001');
  await enter();
  await type('accounts@example.com');
  await enter();
  await enter(); // Fax
  await enter(); // Web Site
  await type('Selvi');
  await enter();
  await type('9000030002');
  await press('Enter', 'Enter', 13, 2);
  check(await saying('Party Code Successfully Saved. And the Party Code is : KPW'), `Ctrl+Enter saves; the code typed stays: ${await said()}`);

  // ---- A code that is taken: refused, the cursor on the code
  await alt('n');
  check(await freshParty(), 'Alt+N after a second Save stays on Party Master');
  await mouse('.cparty [data-box="code"]');
  await type(kongu.party_code);
  await enter();
  await type('Kongu Pump Works, second shed');
  await alt('s');
  check(await until(`document.querySelector('dialog[aria-label="Compare parties"]')?.textContent.includes('This party code already exists')`), 'an exact code opens the existing party for comparison');
  check(await page.run(`document.querySelector('dialog[aria-label="Compare parties"] tfoot button')?.textContent.includes('${kongu.party_code}') && !document.querySelector('dialog[aria-label="Compare parties"]')?.textContent.includes('save separately')`), 'only the existing party can be opened');
  await press('n', 'KeyN', 78);
  check(await saying('Party Code Already Found'), `a code another party has: ${await said()}`);
  check((await at()) === 'code', `and the cursor goes to the code (${await at()})`);
  await alt('c');
  check((await question()) === 'Clear this party? It has not been saved.', `Cancel on a typed party asks in Durga's box: ${await question()}`);
  await press('n', 'KeyN', 78);
  check(await until(`!document.querySelector('dialog.cdialog[open]')`) && (await shownName()) === 'Kongu Pump Works, second shed', 'No: the party stays');
  await alt('c');
  await press('y', 'KeyY', 89);
  check(await until(`!document.querySelector('dialog.cdialog[open]') && document.querySelector('#p-name')?.value === '' && document.querySelector('.cparty [data-box="code"]')?.value === ''`), 'Yes: cleared');

  // ---- The same mobile as another party: Durga asks, No goes back to the box
  await type('Sample Traders');
  await enter();
  await type('5, Test Lane, Tiruppur');
  await enter();
  await enter();
  for (let i = 0; i < 5; i++) await enter(); // optional office, PIN, taluk, district and type
  await enter(); // no phone
  await type(annai.phone);
  await alt('s');
  const annaiAsk = 'Possible duplicate. Is this a separate party?';
  check(await until(`document.querySelector('dialog[aria-label="Compare parties"]')?.textContent.includes(${JSON.stringify(annai.party_code)})`), 'phone match shows the actual existing party');
  check(await until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(annaiAsk)}`), `the mobile of Annai Tools: ${await question()}`);
  await picture('party-same-phone-1366');
  await press('n', 'KeyN', 78);
  check(await until(`!document.querySelector('dialog.cdialog[open]')`) && (await at()) === 'mobile' && eq(await working(), NEW), `No: nothing saved, the cursor on Mobile No. (${await at()})`);
  await alt('s');
  check(await until(`document.querySelector('dialog.cdialog[open]')`), 'Save again: asked again');
  await press('y', 'KeyY', 89);
  check(await until(`document.querySelector('.cparty .csay')?.textContent.startsWith('Party Code Successfully Saved')`), `Yes: saved all the same (${await said()})`);
  const sampleCode = (await said()).split(' : ').pop();
  check(/^S\d{3}$/.test(sampleCode), `S and the next number: ${sampleCode}`);

  // ---- Find: by code (small letters too), by part of a name, a list of several, nothing
  check(eq(await working(), FOUND), 'a saved party: New and Find are available immediately');
  await alt('c');
  check(await until(`document.querySelector('#p-name')?.value === ''`) && eq(await working(), START), 'Cancel: Start');
  await alt('f');
  check(await until(`document.activeElement?.id === 'c-find'`), 'Alt+F: the Code box takes a code or name');
  await type(kongu.party_code.toLowerCase());
  await enter();
  check(await showing('Kongu Pump Works'), `a code finds its party: ${await shownName()}`);
  check((await said()) === `Found ${kongu.party_code} Kongu Pump Works. Press Edit to change it`, `it says so: ${await said()}`);
  check(await page.run(`[...document.querySelectorAll('.cparty .cinv-left input, .cparty .cinv-left select, .cparty .cinv-left textarea')].every((box) => box.disabled)`), 'a found party cannot be changed until Edit');
  check((await at()) === 'alt-e', 'the cursor waits on Edit');
  await clickNew();
  check(await freshParty() && !await question(), 'New also works immediately after Find');
  check((await partyNamed('Kongu Pump Works')).party_code === kongu.party_code, 'New leaves the found party unchanged');
  await alt('c');
  await alt('f');
  await type('balaji');
  await enter();
  check(await showing('Sri Balaji Fabricators'), `part of a name, one party: it opens (${await shownName()})`);
  await alt('c');
  await alt('f');
  await type('works');
  await enter();
  check(await until(`document.querySelector('.cpm-list input')?.value === 'WORKS' && document.querySelectorAll('.cpm-list tbody tr').length === 3`), 'several parties: the list shows the three');
  rows = await list();
  check(eq(rows.map((row) => row.name).sort(), ['KONGU PUMP WORKS', 'KOVAI PRECISION WORKS', 'MURUGAN ENGINEERING WORKS']), `they are: ${rows.map((row) => row.name).join(', ')}`);
  await picture('party-find-list-1366');
  await mouse('.cpm-list input');
  await enter();
  check((await page.run('document.activeElement?.tagName')) === 'TR', 'Enter in the list box: on the first party');
  const first = rows[0].name;
  await enter();
  check(await until(`document.querySelector('#p-name')?.value.toUpperCase() === ${JSON.stringify(first)}`), `Enter on a row opens it: ${await shownName()}`);
  await alt('c');
  await alt('f');
  await type('Z999');
  await enter();
  check(await saying('No party has this code'), `a code nobody has: ${await said()}`);
  await press('Escape', 'Escape', 27);
  check(await until(`!document.querySelector('#c-find') && document.activeElement?.id === 'p-name'`), 'Esc leaves Find');
  await setBox('.cpm-list input', '');
  check(await until(`document.querySelectorAll('.cpm-list tbody tr').length >= 11`), 'the list box emptied: every party again');

  // ---- Edit: Enter walks to the box, Update keeps everything else
  await alt('f');
  await type(velanCode);
  await enter();
  check(await showing('Velan Pump Spares'), 'Velan Pump Spares found by its code');
  await alt('e');
  check(eq(await working(), EDIT) && (await at()) === 'name', `Alt+E: Edit, the cursor on Name (${await at()})`);
  await mouse('#p-district');
  await tabTo();
  check(await expanded('p-state') && await value('state') === '33', 'Edit opens the saved State, without changing it');
  await mouse('#p-name');
  for (let i = 0; i < 23 && (await at()) !== 'opening'; i += 1) await enter();
  check((await at()) === 'opening', 'Enter walks through the boxes to Opening Balance');
  await setBox('#p-opening', '1600');
  await alt('u');
  check(await saying('Party Details are Modified Successfully'), `Alt+U: ${await said()}`);
  const updated = await partyNamed('Velan Pump Spares');
  check(updated.credit_days === 30 && (await value('opening')) === '1600.00' && (await value('address')) === velanAddress && (await value('code')) === velanCode, 'updating the opening balance keeps the term, address and code');
  check(eq(await working(), FOUND), 'Find mode again');
  await alt('e');
  await type('Velan Pumps');
  check((await value('name')) === 'Velan Pumps', 'in Edit the name can change');
  await alt('n');
  check(await saying('Press Update or Cancel first'), `Alt+N in Edit: ${await said()}`);
  await alt('c');
  check(await showing('Velan Pump Spares') && eq(await working(), FOUND), 'Cancel in Edit: the party as it was');

  // ---- Delete: a party on no bill goes; one on bills stays
  check((await list()).some((row) => row.code === velanCode), 'Velan Pump Spares is in the list');
  await alt('d');
  check((await question()) === 'Are you Sure Delete This Entry', `Alt+D asks: ${await question()}`);
  await enter();
  check(await saying('Party Code Deleted Successfully'), `Yes: ${await said()}`);
  check(await until(`![...document.querySelectorAll('.cpm-list tbody tr')].some((r) => r.cells[0].textContent === ${JSON.stringify(velanCode)})`), 'and it leaves the list');
  // Read while the screen comes back from Delete's reply: on a busy PC it can take a moment longer.
  const started = await until(`(() => { const open = [...document.querySelectorAll('.cparty .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim());
    return JSON.stringify(open) === ${JSON.stringify(JSON.stringify(START))} && document.activeElement?.dataset.box === 'name'; })()`);
  check(started, `Start again, the cursor on Name${started ? '' : `: open ${(await working()).join(', ')}; the cursor on ${await at()}`}`);
  await alt('f');
  await type(murugan.party_code);
  await enter();
  check(await showing('Murugan Engineering Works'), 'Murugan Engineering Works, which has bills');
  await alt('d');
  await enter();
  check(await saying('This party is on bills, quotes, job-work lots or in the Rate Master, so it stays. Choose Mem Mode DE-ACTIVE to stop using it'), `Delete refused: ${await said()}`);
  check((await shownName()) === 'Murugan Engineering Works' && eq(await working(), FOUND), 'the party stays on the screen');

  // ---- Mem Mode DE-ACTIVE: kept, marked in the list
  await alt('c');
  await alt('f');
  await type(sampleCode);
  await enter();
  check(await showing('Sample Traders'), 'Sample Traders');
  await alt('e');
  await setBox('#p-mem', 'off');
  await alt('u');
  check(await saying('Party Details are Modified Successfully') && (await question()) === '', `Mem Mode DE-ACTIVE, updated: the mobile agreed to at Save is not asked about again (${await question() || await said()})`);
  check(await until(`[...document.querySelectorAll('.cpm-list tbody tr.cpm-off')].some((r) => r.cells[0].textContent === ${JSON.stringify(sampleCode)} && r.querySelector('small')?.textContent === 'DE-ACTIVE')`), 'the list says DE-ACTIVE');
  // A number typed in Edit is new: asked about, in its own box.
  await alt('e');
  await mouse('#p-phone');
  await type(kongu.phone);
  await alt('u');
  const konguAsk = `This Phone or Mobile number already Found: ${kongu.party_code} Kongu Pump Works. Save it anyway?`;
  check(await until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(konguAsk)}`), `Edit, the phone of Kongu Pump Works typed: ${await question()}`);
  await press('n', 'KeyN', 78);
  check(await until(`!document.querySelector('dialog.cdialog[open]') && document.activeElement?.dataset.box === 'phone'`) && eq(await working(), EDIT), 'No: still in Edit, the cursor on Phone No.');
  await setBox('#p-phone', '');
  await alt('u');
  check(await saying('Party Details are Modified Successfully'), 'the phone taken out: updated without a question');

  // ---- Every width of the PC: a full party, every box inside its frame
  await alt('c');
  await alt('f');
  await type(murugan.party_code);
  await enter();
  await showing('Murugan Engineering Works');
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: every box inside its frame, every word whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
    const listHeight = await page.run(`Math.round(document.querySelector('.cpm-list').getBoundingClientRect().height)`);
    check(listHeight >= 240, `${width} px: the list is ${listHeight} px high`);
    if (width >= 1366) {
      const spare = await spareBelow();
      check(spare >= 0, `${width} × ${height}: the whole party shows above the status bar (${spare} px to spare)`);
    }
    if (width === 1024 || width === 1366 || width === 1536) await picture(`party-found-${width}`);
  }
  await page.size(1366, 768);
  await sleep(300);

  // ---- The bill: its party list has the codes; a code typed in Party Code takes that party
  const offered = '.cord [data-place="party"] [role="option"]';
  const billParty = () => page.run(`document.querySelector('.cord .cdrop-name input')?.value ?? ''`);
  const onPartyCode = `document.activeElement?.getAttribute('aria-label') === 'Party Code'`;
  await page.go(`${APP}/billing`, `document.querySelector('.cord.csi')`);
  check(await until(`document.querySelector('.cparties thead')?.textContent === 'CodeParty Name'`), 'the bill\'s party list: Code | Party Name');
  check(await until(`[...document.querySelectorAll('.cparties tbody tr')].some((r) => r.cells[0].textContent === ${JSON.stringify(kongu.party_code)} && r.cells[1].textContent === 'KONGU PUMP WORKS')`), 'with each party\'s code');
  check(await until(onPartyCode), 'the cursor on Party Code');
  await type(kongu.party_code);
  check(await until(`document.querySelector('${offered}')?.textContent.includes('Kongu Pump Works')`), `${kongu.party_code} typed: Kongu Pump Works comes first`);
  check(await page.run(`document.querySelector('${offered}').textContent.includes(${JSON.stringify(`${kongu.party_code} · `)})`), 'and its line shows the code');
  check(await page.run(`!document.querySelector('.cord [data-place="party"] [role="listbox"]').textContent.includes('as new customer')`), 'a code that is taken: no "Add as new customer"');
  await picture('party-code-on-bill-1366');
  await enter();
  check(await until(`document.querySelector('.cord .cdrop-name input')?.value === 'Kongu Pump Works'`), `Enter takes it: ${await billParty()} in Party Name`);
  check(await until(`[...(document.querySelector('.cparties tr[aria-selected="true"]')?.cells ?? [])].map((c) => c.textContent).join('|') === ${JSON.stringify(`${kongu.party_code}|KONGU PUMP WORKS`)}`), 'the party list marks it');
  const freshBill = async () => {
    await alt('n');
    if (await until(`document.querySelector('dialog.cdialog[open]')`, 1200)) await press('y', 'KeyY', 89);
    return until(`document.querySelector('.cord .cdrop-name input')?.value === '' && document.activeElement.value === '' && ${onPartyCode}`);
  };
  check(await freshBill(), 'Alt+N: a new bill');
  await type('kpw');
  check(await until(`document.querySelector('${offered}')?.textContent.includes('Kovai Precision Works')`), 'a Durga code typed in small letters: Kovai Precision Works first');
  await enter();
  check(await until(`document.querySelector('.cord .cdrop-name input')?.value === 'Kovai Precision Works'`), `Enter takes it: ${await billParty()}`);
  check(await freshBill(), 'Alt+N: a new bill');
  await type('Sample');
  await sleep(800); // the search has answered
  check(!(await page.run(`[...document.querySelectorAll('${offered}')].some((o) => o.textContent.includes('Sample Traders'))`)), 'a DE-ACTIVE party is not offered on a bill');
  check(await page.run(`document.querySelector('.cord [data-place="party"] [role="listbox"]')?.textContent.includes('Add ‘Sample’ as new customer')`), 'a name not found: "Add as new customer" is offered as before');
  check(await freshBill(), 'and the bill left empty');

  // ---- A PC that chose the new look before 8 Dec 2026 still gets the Party Master, and the choice goes
  await page.run(`localStorage.setItem('studflow-look', 'new')`);
  await page.go(`${APP}/customers`, `document.querySelector('main')`);
  check(await until(`document.querySelector('.cparty')`) && (await page.run(`localStorage.getItem('studflow-look')`)) === null, 'with the old choice stored, a PC still shows the Party Master');

  // ---- Durga's own file cannot load (a PC offline before its first use here): her one line instead
  // (specs/durga-everywhere-plan.md). Only her file is held back, so the page around it still runs.
  const held = await filesHolding(page, 'cpm-row');
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.cdp('Network.setBlockedURLs', { urls: held });
  await page.go(`${APP}/customers`, `document.querySelector('main')`);
  check(held.length > 0 && await until(`!document.querySelector('.cparty') && document.querySelector('main').innerText.includes(${JSON.stringify(SCREEN_NOT_LOADED)})`, 15000),
    `Durga's file cannot load: "${SCREEN_NOT_LOADED}" (${held.length} file held back)`);
  await picture('party-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  // ---- Exit: a party being typed is not dropped without asking
  await page.go(`${APP}/customers`, `document.querySelector('.cparty')`);
  await until(`document.activeElement?.id === 'p-name'`);
  await type('Half typed');
  await alt('x');
  check((await question()) === 'Clear this party? It has not been saved.', `Alt+X on a typed party asks: ${await question()}`);
  await press('n', 'KeyN', 78);
  check((await page.run('location.pathname')) === '/customers' && (await shownName()) === 'Half typed', 'No: it stays');
  await alt('x');
  await press('y', 'KeyY', 89);
  check(await until(`location.pathname === '/home'`), 'Yes: Home');

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('party-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
