// Verify & Add (specs/gst-verify.md) in a real Edge against the practice copy, whose GST service is a
// pretend one (local-check.mjs: made-up numbers and businesses): a party made from its GST No alone, by
// the keyboard and by the mouse; a number that is wrong, of nobody, of a closed business, of a party that
// is there already; a name like another party's; no address; the service down, the cloud down; every box
// in its frame from 1024 to 1536 px; our own GST No on the Company page. Pictures in pictures-classic/.
// Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/gst-verify-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const DB = process.env.DB ?? 'http://127.0.0.1:54321';
if (APP !== 'http://localhost:3100' || DB !== 'http://127.0.0.1:54321') throw new Error('Use the local practice copy');
const local = (what) => fetch(`${DB}/local/${what}`).then((r) => r.json());
/** The numbers the GST service was asked so far: each one would cost a credit. */
const asked = () => local('gst');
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
const until = async (expression, ms = 10000) => {
  for (let left = ms; left > 0; left -= 150) {
    if (await page.run(`!!(${expression})`).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};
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
const mouse = async (selector) => {
  const point = await page.run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  await sleep(300);
};
const api = (path) => page.run(`fetch(${JSON.stringify(path)}).then((r) => r.json())`);
const parties = async (q) => (await api(`/api/customers?q=${encodeURIComponent(q)}`)).data.rows;

const at = () => page.run(`(() => { const el = document.activeElement; if (!el) return '';
  if (el.dataset.box) return el.dataset.box; if (el.dataset.alt) return 'alt-' + el.dataset.alt;
  return el.id || el.getAttribute('aria-label') || el.tagName.toLowerCase(); })()`);
const value = (box) => page.run(`document.querySelector('.cparty [data-box="${box}"]')?.value ?? null`);
const top = () => page.run(`document.querySelector('.cver .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('.cver .csay')?.textContent === ${JSON.stringify(words)}`);
const foot = () => page.run(`document.querySelector('.cparty .cfoot .csay')?.textContent ?? ''`);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const working = () => page.run(`[...document.querySelectorAll('.cparty .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
const boxes = async (...names) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await value(name)])));
/** A GST No into the box, however it is written, and Enter (Step 1: Verify). */
const verify = async (gstin) => {
  await mouse('#p-verify');
  await page.run(`document.querySelector('#p-verify').select()`);
  await type(gstin);
  await enter();
};
/** Verify, then press Add once the check is Active. */
const verifyAndAdd = async (gstin) => {
  await verify(gstin);
  await until(`document.querySelector('.cver [data-alt="a"]') && document.activeElement?.dataset.alt === 'a'`);
  await alt('a');
};
const START = ['New', 'Find', 'Cancel', 'Exit'];
const NEW = ['Save', 'New', 'Find', 'Cancel', 'Exit'];
const FOUND = ['New', 'Find', 'Edit', 'Delete', 'Print', 'Cancel', 'Exit'];
const KAVERI = '33AAAFK0000A1ZP';
const SAVED = 'Party Code Successfully Saved. And the Party Code is : ';

/** Every box and word of the line at the top inside it, the line over the whole screen, nothing wider than the page. */
const spills = () => page.run(`(() => {
  const bad = [];
  const bar = document.querySelector('.cver').getBoundingClientRect();
  for (const el of document.querySelectorAll('.cver > *')) {
    const r = el.getBoundingClientRect();
    if (r.left < bar.left - 0.5 || r.right > bar.right + 0.5 || r.top < bar.top - 0.5 || r.bottom > bar.bottom + 0.5) bad.push((el.id || el.textContent.trim().slice(0, 20)) + ' leaves its line');
    if (el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'SPAN' && el.tagName !== 'LABEL') bad.push((el.id || el.textContent.trim()) + ' cuts its words');
  }
  const left = document.querySelector('.cparty .cinv-left').getBoundingClientRect();
  const list = document.querySelector('.cparty .cpm-list').getBoundingClientRect();
  if (Math.abs(bar.left - left.left) > 1 || Math.abs(bar.right - list.right) > 1) bad.push('the line is not as wide as the screen under it');
  if (bar.bottom > Math.min(left.top, list.top)) bad.push('the line lies over what is under it');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);
const spareBelow = () => page.run(`(() => { scrollTo(0, 0); return Math.round(document.querySelector('.classic-status').getBoundingClientRect().top - document.querySelector('.cparty .cfoot').getBoundingClientRect().bottom); })()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await local('gst-up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP);

  // ---- The line at the top
  await page.go(`${APP}/customers`, `document.querySelector('.cparty')`);
  check(await until(`document.activeElement?.id === 'p-name'`), 'the cursor still starts on Name');
  check(eq(await working(), START), `Start, as before: ${(await working()).join(', ')}`);
  check(await page.run(`document.querySelector('.cparty').firstElementChild.classList.contains('cver')`), 'Verify & Add is the first line of the screen');
  check(await page.run(`document.querySelector('.cver').innerText.replace(/\\s+/g, ' ').trim()`) === 'GST No Verify Add Verify the GST No, then press Add to fill the form. Press Save when ready.', `it says what it is for: ${await page.run(`document.querySelector('.cver').innerText.replace(/\\s+/g, ' ').trim()`)}`);
  check(await page.run(`document.querySelectorAll('.cver button')[1].disabled`), 'Add is grey until a GST No is verified');
  await until(`document.querySelectorAll('.cpm-list tbody tr').length >= 8`);
  await picture('gst-start-1366');

  // ---- Nothing typed; a slip in one character: nobody is asked
  await alt('v');
  check((await top()) === 'Type the GST No' && (await at()) === 'p-verify', `Alt+V with nothing typed: ${await top()} (${await at()})`);
  await type('33aaafk0000a1zq');
  check((await page.run(`document.querySelector('#p-verify').value`)) === '33AAAFK0000A1ZQ', 'it writes capitals');
  await enter();
  check((await top()) === 'This GST No is not valid: check each character' && (await at()) === 'p-verify', `a slip in one character: ${await top()}`);
  check(eq(await asked(), []) && eq(await working(), START), 'nobody was asked, nothing changed');

  // ---- Step 1 (Verify) checks without saving; Step 2 (Add) fills a draft. Step 3 (Save) sends all edits, spending no second check
  await verify(' 33 AAAFK 0000 A1ZP ');
  check(await saying('GST No is Active: KAVERI PUMP INDUSTRIES (Coimbatore - 641004). Press Add to fill the form'), `Verify shows who holds it: ${await top()}`);
  check((await parties(KAVERI)).length === 0 && eq(await working(), START) && (await value('name')) === '', 'nothing saved or filled yet while deciding');
  check((await at()) === 'alt-a' && await page.run(`!document.querySelectorAll('.cver button')[1].disabled`), 'Add is ready and focused');
  await enter();
  check(await saying('Details filled. Check or edit them, then press Save.') && eq(await working(), NEW), 'Add opens the draft with Save available');
  check((await parties(KAVERI)).length === 0 && (await value('code')) === '' && (await value('gstin')) === KAVERI, 'Add creates no party and takes no party code');
  check(await page.run(`[...document.querySelectorAll('.cparty [data-box]')].every(el => !el.disabled && !el.readOnly) && document.querySelectorAll('.cver button')[1].disabled`), 'the draft is editable and Add is off');
  check((await at()) === 'postOffice' && (await value('name')) === 'KAVERI PUMP INDUSTRIES', 'focus ready for additional details');
  await mouse('#p-mobile');
  await type('9000000000');
  await mouse('#p-email');
  await type('office@example.test');
  await mouse('#p-person');
  await type('Sample Contact');
  await enter();
  check((await parties(KAVERI)).length === 0 && (await value('email')) === 'office@example.test', 'typing and Enter still leave the party unsaved');
  await picture('gst-draft-1366');
  await mouse('.cparty [data-alt="s"]');
  check(await until(`document.querySelector('.cver .csay')?.textContent.startsWith(${JSON.stringify(SAVED)})`), `Save creates the party: ${await top()}`);
  const code = (await top()).split(' : ').pop();
  check(/^K\d{3}$/.test(code), `the database gave its code: ${code}`);
  check(eq(await boxes('code', 'name', 'address', 'state', 'gstin', 'gstDate', 'opening', 'phone'), {
    code, name: 'KAVERI PUMP INDUSTRIES', address: 'SF No. 12/3, Kaveri Complex, Ground Floor\nSample Mill Road, Sample Nagar, Peelamedu\nCoimbatore - 641004',
    state: '33', gstin: KAVERI, gstDate: '2018-07-01', opening: '0.00', phone: '',
  }), `its name, address, state, GST No and GST Date stand in the boxes: ${JSON.stringify(await boxes('name', 'address', 'state', 'gstin', 'gstDate'))}`);
  check(eq(await working(), FOUND) && (await at()) === 'alt-n', `a party saved from GST, New next: ${(await working()).join(', ')} (${await at()})`);
  check((await page.run(`document.querySelector('#p-verify').value`)) === '' && (await foot()) === '', 'the box at the top is empty again; the foot says nothing else');
  check(await until(`document.querySelector('.cpm-list tr[aria-selected="true"]')?.cells[0].textContent === ${JSON.stringify(code)}`), 'the list shows it, chosen');
  const rows = await parties(KAVERI);
  const [saved] = rows;
  check(saved?.credit_days === 30 && await page.run("!document.querySelector('#p-days')"), 'GST entry keeps the default term without a Credit Days box');
  check(rows.length === 1 && saved.mobile === '9000000000' && saved.email === 'office@example.test' && saved.contact_person === 'Sample Contact', 'one party with all additional details saved');
  check(saved?.party_code === code && saved.name === 'KAVERI PUMP INDUSTRIES' && saved.is_active && !saved.is_sez, 'the cloud has it');
  check(eq(await asked(), [KAVERI]), 'one check was spent');
  await sleep(300);
  await picture('gst-added-1366');

  // ---- The same number again, by the mouse: shown, not made twice, no check spent
  await alt('c');
  check(await until(`document.querySelector('#p-name')?.value === ''`), 'Cancel: Start');
  await mouse('#p-name');
  await type('Sample different firm');
  await mouse('#p-address');
  await type('Sample Street, Pollachi');
  await mouse('#p-gstin');
  await page.cdp('Input.insertText', { text: ' 33 ' + KAVERI.slice(2).toLowerCase() + ' ' });
  check(await until(`document.querySelector('#p-gstin').value === '${KAVERI}'`), 'pasting a spaced lower-case number preserves every digit');
  await alt('s');
  const dialog = 'dialog[aria-label="Compare parties"]';
  check(await until(`document.querySelector('${dialog}')?.textContent.includes('This GST No already exists')`), 'a registered number blocks a differently named party');
  check(await page.run(`!document.querySelector('${dialog}')?.textContent.includes('save separately')`) && (await parties(KAVERI)).length === 1, 'no override or second record for the same GST No');
  await mouse(dialog + ' tfoot button');
  check(await until(`document.querySelector('dialog.cdialog[open] p')?.textContent.includes('Clear this party?')`), 'opening the existing record asks before losing typed details');
  await press('y', 'KeyY', 89);
  check(await until(`document.querySelector('#p-name').value === 'KAVERI PUMP INDUSTRIES'`) && (await value('code')) === code, 'the original record opens');
  await alt('c');
  await until(`document.querySelector('#p-name')?.value === ''`);
  await mouse('#p-verify');
  await type(KAVERI);
  await mouse('.cver-btn');
  check(await saying(`This GST No is already in the Party Master: ${code} KAVERI PUMP INDUSTRIES`), `the same GST No again: ${await top()}`);
  check((await value('name')) === 'KAVERI PUMP INDUSTRIES' && (await parties(KAVERI)).length === 1 && eq(await asked(), [KAVERI]) && await page.run(`document.querySelectorAll('.cver button')[1].disabled`), 'its party is shown; Add stays off; no check was spent');

  // ---- While a party is being changed
  await alt('e');
  await alt('v');
  check((await top()) === 'Press Update or Cancel first', `in Edit: ${await top()}`);
  await alt('c');
  check(await until(`document.querySelector('.cparty .cfoot .csay')?.textContent.startsWith('Found ')`) && (await top()) === '', 'Cancel: the screen speaks at its foot again');

  // ---- From a party shown: Verify without adding, then Verify & Add another state and an SEZ unit
  await verify('29AAACB0000C1ZP');
  check(await saying('GST No is Active: BENGALURU SAMPLE VALVES PRIVATE LIMITED (Bengaluru - 560058). Press Add to fill the form'), `Karnataka verified first: ${await top()}`);
  await page.run(`document.querySelector('#p-verify').focus()`);
  await press('Backspace', 'Backspace', 8);
  check(await page.run(`document.querySelectorAll('.cver button')[1].disabled`) && (await parties('29AAACB0000C1ZP')).length === 0, 'changing the GST No turns Add off again; nothing was added');
  await verifyAndAdd('29AAACB0000C1ZP');
  check((await parties('29AAACB0000C1ZP')).length === 0 && eq(await working(), NEW), 'Add from a saved party leaves an editable new draft');
  await alt('c');
  await press('y', 'KeyY', 89);
  check((await parties('29AAACB0000C1ZP')).length === 0 && (await value('name')) === '', 'Cancel discards the draft without writing a party');
  await verify('29AAACB0000C1ZP');
  await until(`document.querySelector('.cver [data-alt="a"]')`);
  await mouse('.cver [data-alt="a"]');
  check((await value('state')) === '29' && (await parties('29AAACB0000C1ZP')).length === 0, 'mouse Add fills only');
  await alt('s');
  check(await until(`document.querySelector('.cver .csay')?.textContent.startsWith(${JSON.stringify(SAVED)})`) && (await value('state')) === '29' && (await value('name')) === 'BENGALURU SAMPLE VALVES PRIVATE LIMITED', `from a party shown, one of Karnataka: ${await value('state')} ${await value('name')}`);
  check((await value('address')) === 'Plot 45, 2nd Cross, Sample Industrial Area\nPeenya\nBengaluru - 560058' || (await value('address')).endsWith('Bengaluru - 560058'), `its address: ${JSON.stringify(await value('address'))}`);
  await verifyAndAdd('33AAACZ0000D1ZA');
  await alt('s');
  check(await until(`document.querySelector('.cparty [data-box="name"]')?.value === 'SAMPLE ZONE EXPORTS PRIVATE LIMITED' && document.querySelector('.cver .csay')?.textContent.startsWith(${JSON.stringify(SAVED)})`) && await page.run(`document.querySelector('.cpm-check input').checked`), 'an SEZ unit: its tick is on (IGST)');

  // ---- Not added: a closed business, a number nobody has
  await alt('c');
  await verify('33AAAPC0000E1Z4');
  check(await saying('This GST No is Cancelled. It is not added'), `a closed business: ${await top()}`);
  check((await at()) === 'p-verify' && eq(await working(), START) && (await value('name')) === '' && (await parties('33AAAPC0000E1Z4')).length === 0, 'nothing is added or changed, the cursor on the number');
  await picture('gst-cancelled-1366');
  await verify('33AAAPN0000G1ZP');
  check(await saying('No business has this GST No'), `a number nobody has: ${await top()}`);

  // ---- The office gives no address: Verify checks, Add puts it in the boxes to wait for Address
  await verifyAndAdd('33AAAPA0000H1Z0');
  check(await saying('GST No is Active. Enter Street/Place Name'), `no address: ${await top()}`);
  check(await until(`document.activeElement?.dataset.box === 'address'`) && (await value('name')) === 'NO ADDRESS TRADERS' && eq(await working(), NEW), `its name is in, the cursor on Address, not saved yet: ${(await working()).join(', ')}`);
  await alt('s');
  check((await foot()) === 'Enter Street/Place Name' && (await parties('33AAAPA0000H1Z0')).length === 0, 'Save validates a missing address before writing');
  await type('12, Typed Street, Coimbatore');
  await alt('s');
  check(await until(`document.querySelector('.cver .csay')?.textContent.startsWith(${JSON.stringify(SAVED)})`), `saved after entering the missing address: ${await top()}`);
  check((await parties('33AAAPA0000H1Z0'))[0]?.address === '12, Typed Street, Coimbatore', 'the cloud has it');

  // ---- A name like another party's: asked on Save, No, then Yes
  await alt('c');
  await verifyAndAdd('33AAAFM0000J1Z4');
  check((await question()) === '' && eq(await working(), NEW), 'similar name waits for Save');
  await alt('s');
  const [kongu] = await parties('Kongu Pump Works');
  const like = 'Possible duplicate. Is this a separate party?';
  check(await until(`document.querySelector('dialog[aria-label="Compare parties"]')?.textContent.includes(${JSON.stringify(kongu.party_code)})`), 'existing code shown alongside the draft');
  check(await until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(like)}`), `a name like another's: ${await question()}`);
  await picture('gst-like-name-1366');
  await alt('v');
  check((await question()) === like, 'Alt+V waits while a question is open');
  await press('n', 'KeyN', 78);
  check(await until(`!document.querySelector('dialog.cdialog[open]')`) && (await value('name')) === 'KONGU PUMP WORKS PVT LTD' && eq(await working(), NEW) && (await parties('33AAAFM0000J1Z4')).length === 0, 'No: its details stay in the boxes, not saved');
  await verify('33AAAFM0000J1Z4');
  await until(`document.querySelector('.cver [data-alt="a"]')`);
  await alt('a');
  check((await question()) === 'Clear this party? It has not been saved.', `Add over an unsaved party asks first (${await question()})`);
  await press('y', 'KeyY', 89);
  check((await parties('33AAAFM0000J1Z4')).length === 0 && eq(await working(), NEW), 'confirming replacement still leaves a draft');
  await alt('s');
  check(await until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(like)}`), 'Save asks about a similar name again');
  await press('y', 'KeyY', 89);
  check(await until(`document.querySelector('.cver .csay')?.textContent.startsWith(${JSON.stringify(SAVED)})`) && (await parties('33AAAFM0000J1Z4')).length === 1, `Yes: added as a party of its own (${await top()})`);

  // ---- A party being typed is not dropped without asking
  await alt('c');
  await until(`document.querySelector('#p-name')?.value === ''`);
  await until(`document.activeElement?.id === 'p-name'`);
  await type('Half typed');
  await verify(KAVERI);
  await until(`document.querySelector('dialog.cdialog[open] p')`);
  check((await question()) === 'Clear this party? It has not been saved.', `a party half typed: ${await question()}`);
  await press('n', 'KeyN', 78);
  check(await until(`!document.querySelector('dialog.cdialog[open]')`) && (await value('name')) === 'Half typed', 'No: it stays');
  await alt('c');
  await press('y', 'KeyY', 89);

  // ---- The service down: said so, and the cloud is not blamed
  await local('gst-down');
  await verify('33AAAPS0000F1ZM');
  check(await saying('The GST check is not answering. Try again in a minute'), `the service down: ${await top()}`);
  check(await page.run(`document.querySelector('.classic-status').innerText.includes('Online')`), 'the status bar still says Online');
  await local('gst-up');
  // ---- The cloud down
  await local('down');
  await verify('33AAAPS0000F1ZM');
  check(await until(`document.querySelector('.cver .csay')?.textContent === 'The Party Master needs the internet'`), `the cloud down: ${await top()}`);
  await local('up');

  // ---- Every width of the PC, with the longest words it says
  await page.go(`${APP}/customers`, `document.querySelector('.cparty')`);
  await until(`document.querySelectorAll('.cpm-list tbody tr').length >= 8`);
  await verify(KAVERI);
  await saying(`This GST No is already in the Party Master: ${code} KAVERI PUMP INDUSTRIES`);
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: the line at the top whole, over the whole screen${bad.length ? `: ${bad.join('; ')}` : ''}`);
    if (width >= 1366) check((await spareBelow()) >= 0, `${width} × ${height}: the whole party still shows above the status bar (${await spareBelow()} px to spare)`);
    if (width !== 1280) await picture(`gst-line-${width}`);
  }
  await page.size(1366, 768);

  // ---- The Company page: our own GST No
  const company = (await api('/api/company')).data;
  const box = (name) => page.run(`document.querySelector('form[aria-label="Company details"] [name="${name}"]').value`);
  const told = () => page.run(`document.querySelector('section[aria-label="Verify & Add"] [role]')?.textContent ?? ''`);
  const own = async (gstin) => {
    await mouse('section[aria-label="Verify & Add"] input');
    await page.run(`document.querySelector('section[aria-label="Verify & Add"] input').select()`);
    await type(gstin);
    await enter();
  };
  await page.go(`${APP}/company`, `document.querySelector('section[aria-label="Verify & Add"]')`);
  check(await page.run(`document.querySelector('section[aria-label="Verify & Add"]').getBoundingClientRect().bottom <= document.querySelector('form[aria-label="Company details"]').getBoundingClientRect().top`), 'Company: Verify & Add stands above the boxes');
  const before = (await asked()).length;
  await own('29AAACB0000C1ZP');
  check(await until(`document.querySelector('section[aria-label="Verify & Add"] [role]')?.textContent === 'Our own GST No starts with 33 (Tamil Nadu)'`), `a number of another state: ${await told()}`);
  check((await asked()).length === before, 'and nobody was asked');
  const phone = await box('phone');
  const prevName = await box('legal_name');
  await own('33aaafo0000k1z0');
  check(await until(`document.querySelector('section[aria-label="Verify & Add"] [role]')?.textContent.startsWith('GST No is Active: SAMPLE ENGINEERING PRODUCTS')`), `Company Verify shows record first: ${await told()}`);
  check((await box('legal_name')) === prevName, 'Company boxes are untouched before Add');
  await page.run(`[...document.querySelectorAll('section[aria-label="Verify & Add"] button')].find((b) => b.textContent === 'Add').click()`);
  check(await until(`document.querySelector('section[aria-label="Verify & Add"] [role]')?.textContent === 'Added to the boxes below. Check them, then press Save company'`), `Company Add fills the boxes: ${await told()}`);
  check((await box('legal_name')) === 'SAMPLE ENGINEERING PRODUCTS' && (await box('gstin')) === '33AAAFO0000K1Z0' && (await box('address')) === '5/67, Sample Thottam, Chinnavedampatti\nCoimbatore - 641049' && (await box('phone')) === phone, `the name, the address and the GSTIN are in their boxes, the rest as it was: ${JSON.stringify([await box('legal_name'), await box('address')])}`);
  check(eq((await api('/api/company')).data, company), 'nothing is saved yet');
  await picture('gst-company-1366');
  for (const width of [1024, 1366, 1536]) {
    await page.size(width, 768);
    await sleep(300);
    check(await page.run(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('section[aria-label="Verify & Add"] *')].every((el) => el.getBoundingClientRect().right <= document.querySelector('section[aria-label="Verify & Add"]').getBoundingClientRect().right + 0.5)`), `${width} px: nothing of it leaves its box`);
  }
  await page.size(1366, 768);
  await page.run(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Save company').click()`);
  check(await until(`document.body.innerText.includes('Saved. New bills will show these details.')`), 'Save company saves it');
  check((await api('/api/company')).data.legal_name === 'SAMPLE ENGINEERING PRODUCTS', 'the cloud has it');

  const expected = /favicon|Failed to load resource/;
  const errors = page.logs.filter((line) => !expected.test(line));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('gst-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  await local('gst-up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
