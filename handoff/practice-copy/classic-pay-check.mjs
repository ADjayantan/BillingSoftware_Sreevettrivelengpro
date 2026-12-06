// Durga's Payment Entry (specs/durga-payment-plan.md, task 5) in a real Edge against the practice copy:
// a payment over the opening balance and a bill with money left as advance, the number every way but
// cash needs, Save asked and answered; Advance Post onto a new bill; Find by number and Delete with its
// reason; the same reference twice; another PC's payment while Save is asked; the lists beside and
// under; every box inside its frame from 1024 to 1536 px; a phone keeps "Money received" and takes money
// there, and so does a PC that cannot load Classic's file. Pictures in pictures-classic/. Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-pay-check.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { browser, signIn, sleep } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const DB = process.env.DB ?? 'http://127.0.0.1:54321';
const local = (what) => fetch(`${DB}/local/${what}`).then((r) => r.status);
const sql = async (query) => {
  const reply = await fetch(`${DB}/local/sql`, { method: 'POST', body: query });
  if (!reply.ok) throw new Error(`${query.slice(0, 60)}: ${await reply.text()}`);
  return reply.json();
};
const page = await browser(9431);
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
/** A double-click on the row of a list that holds these words. */
const openRow = async (rows, words) => {
  const point = await page.run(`(() => { const row = [...document.querySelectorAll(${JSON.stringify(rows)})].find((tr) => tr.textContent.includes(${JSON.stringify(words)}));
    row.scrollIntoView({ block: 'nearest' }); const r = row.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (let clickCount = 1; clickCount <= 2; clickCount += 1) {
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
const duesOf = async (id) => (await api(`/api/customers/${id}/dues`)).data;
const newest = async () => (await api('/api/receipts?q=')).data.rows[0];

// Money as the screen writes it: '1,46,834.00' (formatPaise), and as the cloud keeps it: '146834.00'.
const toPaise = (decimal) => {
  const [whole, fraction = ''] = decimal.replace('-', '').split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
  return decimal.startsWith('-') ? -paise : paise;
};
const inr = (paise) => {
  const whole = String(Math.floor(Math.abs(paise) / 100));
  const head = whole.slice(0, -3);
  const grouped = head ? `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${whole.slice(-3)}` : whole;
  return `${paise < 0 ? '-' : ''}${grouped}.${String(Math.abs(paise) % 100).padStart(2, '0')}`;
};
const decimal = (paise) => `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
const dmy = (iso) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** Where the cursor is: Party Name, a box of the payment, a button (alt-s), a row of the payments, else the field's own name. */
const WHERE = `(() => { const el = document.activeElement; if (!el) return '';
  if (el.closest('.cpay [data-place="party"]')) return 'party';
  if (el.dataset.box) return el.dataset.box; if (el.dataset.alt) return 'alt-' + el.dataset.alt;
  if (el.closest('.cpay-list tbody tr')) return 'row-' + el.closest('tr').cells[0].textContent;
  return el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase(); })()`;
const at = () => page.run(WHERE);
const cursorOn = (where) => until(`${WHERE} === ${JSON.stringify(where)}`);
const said = () => page.run(`document.querySelector('.cpay .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('.cpay .csay')?.textContent === ${JSON.stringify(words)}`);
const SAVED = /^Payment Entry Saved successfully\. Payment No\. (\d{4})$/;
const savedNow = () => until(`${SAVED}.test(document.querySelector('.cpay .csay')?.textContent ?? '')`, 15000);
const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
const asked = (words) => until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${JSON.stringify(words)}`);
const working = () => page.run(`[...document.querySelectorAll('.cpay .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
const number = () => page.run(`document.querySelector('output#c-find')?.textContent ?? ''`);
const grid = () => page.run(`[...document.querySelectorAll('.cpay-grid tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))`);
const gridIs = (rows) => until(`${JSON.stringify(JSON.stringify(rows))} === JSON.stringify([...document.querySelectorAll('.cpay-grid tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)))`);
const foot = () => page.run(`document.querySelector('.cpay-used .cfoot')?.textContent ?? ''`);
const footIs = (words) => until(`document.querySelector('.cpay-used .cfoot')?.textContent === ${JSON.stringify(words)}`);
const head = () => page.run(`({ code: document.querySelector('.cpay-code')?.value ?? '', party: document.querySelector('.cpay [data-place="party"] input')?.value ?? '',
  amount: document.querySelector('#pay-amount')?.value ?? '', date: document.querySelector('#pay-date')?.value ?? '',
  mode: document.querySelector('#pay-mode')?.selectedOptions[0]?.text ?? '', ref: document.querySelector('.cpay [data-box="reference"]')?.value ?? '',
  advance: document.querySelector('output.cpay-adv')?.textContent ?? '', post: !document.querySelector('.cpay-post')?.disabled })`);
const list = () => page.run(`[...document.querySelectorAll('.cpay-list tbody tr')].map((r) => ({ no: r.cells[0].textContent, date: r.cells[1].textContent,
  code: r.cells[2].textContent, party: r.cells[3].textContent, amount: r.cells[4].textContent, gone: r.classList.contains('cgone'), chosen: r.getAttribute('aria-selected') === 'true' }))`);
const chosenRow = () => page.run(`document.querySelector('.cpay-list tr[aria-selected="true"]')?.cells[0].textContent ?? ''`);
// How a row of the payments is drawn, cell by cell: the colour of its words and their line.
const rowLook = (no) => page.run(`[...([...document.querySelectorAll('.cpay-list tbody tr')].find((r) => r.cells[0].textContent.endsWith(${JSON.stringify(no)}))?.cells ?? [])]
  .map((td) => { const s = getComputedStyle(td); return s.color + ' ' + s.textDecorationLine; })`);
const START = ['New', 'Find', 'Cancel', 'Exit'];
const TYPING = ['Save', 'Cancel', 'Exit'];
const FOUND = ['New', 'Delete', 'Cancel', 'Exit'];
const DELETED = ['New', 'Cancel', 'Exit'];

/** As the owner picks a party: its letters in Party Name, the suggestion, Enter; what it owes is read, then the amount. */
const pickParty = async (letters) => {
  await page.run(`document.querySelector('.cpay [data-place="party"] input').focus()`);
  await type(letters);
  await until(`document.querySelector('.cpay [data-place="party"] [role="option"]')`);
  await enter();
  await cursorOn('amount');
};
/** As the owner finds a payment: Cancel until Start, Find, the words, Enter. */
const find = async (text) => {
  if (!eq(await working(), START)) await alt('c');
  await alt('f');
  await until(`document.activeElement?.id === 'c-find' && document.activeElement.tagName === 'INPUT'`);
  if (text) await type(text);
  await enter();
};

// Every box keeps inside its frame and shows all its words; the posting never scrolls sideways; the
// numbers, dates and amounts of the payments are whole (a party may end in "…"); the page does not
// scroll sideways.
const spills = () => page.run(`(() => {
  const bad = [];
  const pen = document.createElement('canvas').getContext('2d');
  const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 24) || el.className;
  for (const el of document.querySelectorAll('.cpay .cinv-left input, .cpay .cinv-left select, .cpay .cinv-left output, .cpay .cinv-left label, .cpay .cinv-left button, .cpay .cbtns button, .cpay .cpay-list input, .cpay .cpay-parties input')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const frame = el.closest('.cbox, .cbtns, .cparties, .cpay-list').getBoundingClientRect();
    if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves its frame');
    if (el.tagName === 'SELECT') {
      const style = getComputedStyle(el);
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20; // the arrow
      if (pen.measureText(el.selectedOptions[0]?.text ?? '').width > room) bad.push(nameOf(el) + ' cuts its words');
      continue;
    }
    const words = ['BUTTON', 'LABEL', 'OUTPUT'].includes(el.tagName);
    if (words && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  for (const el of document.querySelectorAll('.cpay .cfoot')) if (el.scrollWidth > el.clientWidth + 1) bad.push('"' + el.textContent.slice(0, 30) + '…" is cut');
  const grid = document.querySelector('.cpay-grid');
  if (grid && grid.scrollWidth > grid.clientWidth + 1) bad.push('the posting scrolls sideways (' + grid.scrollWidth + ' in ' + grid.clientWidth + ')');
  for (const cell of document.querySelectorAll('.cpay-grid th, .cpay-grid td')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('"' + cell.textContent + '" is cut');
  for (const cell of document.querySelectorAll('.cpay-list tbody td:not(.cname)')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('"' + cell.textContent + '" is cut');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);
/** Payments of the list seen whole, under its heads. */
const rowsSeen = () => page.run(`(() => { const box = document.querySelector('.cpay-list .cpm-scroll').getBoundingClientRect();
  const top = document.querySelector('.cpay-list thead').getBoundingClientRect().bottom;
  return [...document.querySelectorAll('.cpay-list tbody tr')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= top - 0.5 && b.bottom <= box.bottom + 0.5; }).length; })()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  // In every frame until the payment screen is drawn: is any of "Money received" on the screen?
  // Classic must hide it before the first paint, not a moment later.
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__newLookFrames = 0;
    const look = () => {
      const box = document.querySelector('.look-new-only');
      if (box && box.getClientRects().length > 0) window.__newLookFrames += 1;
      if (!document.querySelector('.cpay') && performance.now() < 15000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })()` });
  await signIn(page, APP);
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const later = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  const siruvani = await partyNamed('Siruvani Motors');
  // Siruvani Motors owed ₹12,000 before StudFlow, and has one bill of the practice copy.
  await sql(`update public.customers set opening_balance = 12000 where id = '${siruvani.id}'`);
  let owed = await duesOf(siruvani.id);
  const [bill9] = owed.bills;
  check(owed.opening.due === '12000.00' && owed.bills.length === 1 && owed.advance === '0.00', `Siruvani Motors owes 12000.00 from before and one bill, ${bill9?.invoice_no} (${bill9?.due}); no advance`);
  const total9 = toPaise(bill9.grand_total);
  const due9 = toPaise(bill9.due);
  const before = (await api('/api/receipts?q=')).data.rows;

  // ---- Start
  await page.go(`${APP}/money`, `document.querySelector('.cpay')`);
  check((await page.run('window.__newLookFrames')) === 0, `at 1366 px /money opens Durga's Payment Entry, "Money received" never on the screen (${await page.run('window.__newLookFrames')} frames)`);
  check(await cursorOn('party'), `the cursor starts on Party Name (${await at()})`);
  check(eq(await working(), START), `Start: ${(await working()).join(', ')}`);
  check((await number()) === 'On Save' && (await grid()).length === 0 && (await foot()) === 'Pick the party first', `nothing typed: Payment No. "${await number()}", the posting waits: "${await foot()}"`);
  check(!(await head()).post, 'Advance Post grey');
  check(await until(`document.querySelectorAll('.cpay-list tbody tr').length === ${before.length}`), `the list shows the ${before.length} payments of the practice copy`);
  let rows = await list();
  check(eq(rows.map((r) => r.no), before.map((r) => r.receipt_no.slice(-4))) && rows.every((r) => /^\d\d-\d\d-\d{4}$/.test(r.date) && r.party === r.party.toUpperCase()), `newest first, each Payment No | DD-MM-YYYY | Code | PARTY | Amount: ${rows.slice(0, 3).map((r) => `${r.no} ${r.date} ${r.party} ${r.amount}`).join(' · ')}`);
  await picture('pay-start-1366');

  // ---- The first load of /money: every script its HTML names, gzipped (CLAUDE.md: 170 KB a route).
  // The payment screen itself is loaded later, by import(), so it is not counted here.
  const html = await page.run(`fetch('/money').then((r) => r.text())`);
  const sources = new Set([...html.matchAll(/<script\b([^>]*)>/g)].map(([, attrs]) => attrs).filter((attrs) => !/\bnoModule\b/i.test(attrs))
    .map((attrs) => /\bsrc="([^"]+)"/.exec(attrs)?.[1]).filter((src) => src?.startsWith('/_next/static/')));
  let bytes = 0;
  for (const src of sources) bytes += gzipSync(readFileSync(join(here, '..', '..', '.next', decodeURIComponent(src.replace(/^\/_next\//, '').split('?')[0])))).length;
  check(sources.size > 0 && bytes / 1024 <= 170, `/money first load: ${sources.size} scripts, ${(bytes / 1024).toFixed(1)} KB gzipped of 170`);

  // ---- A payment over the opening balance and the bill, the rest kept as advance
  await pickParty('siruvani');
  check(await until(`document.querySelector('.cpay [data-place="party"] input')?.value === 'Siruvani Motors'`), 'Party Name: Enter takes the suggestion');
  check(await cursorOn('amount'), `and the cursor goes on to Transaction Amount (${await at()})`);
  check((await head()).code === siruvani.party_code, `Party Code ${(await head()).code}`);
  check(await until(`document.querySelector('.cpay-parties tr[aria-selected="true"]')?.textContent.includes('SIRUVANI')`), 'the party list marks the party');
  check(eq(await working(), TYPING), `a party picked: ${(await working()).join(', ')}`);
  check(await gridIs([
    ['OPENING', 'Opening balance', '', '12,000.00', '0.00', '', '', '12,000.00'],
    ['REGULAR', bill9.invoice_no, dmy(bill9.invoice_date), inr(total9), '0.00', '', '', inr(due9)],
  ]), `Payment Used Details, what is owed, the opening balance first: ${(await grid()).map((r) => r.join(' | ')).join(' · ')}`);
  check((await foot()) === `Siruvani Motors owes ${inr(1_200_000 + due9)}`, `"${await foot()}"`);
  check((await head()).advance === '0.00' && (await head()).post, `Available Advance ${(await head()).advance}; Advance Post open while no amount is typed`);
  await alt('a');
  check(await saying('No Advance Payment') && (await question()) === '', `Alt+A with no advance: "${await said()}", nothing asked`);

  const over = 1_200_000 + due9 + 100_000;
  await page.run(`document.querySelector('#pay-amount').focus()`);
  await type(decimal(over));
  check(await gridIs([
    ['OPENING', 'Opening balance', '', '12,000.00', '0.00', '12,000.00', '', '0.00'],
    ['REGULAR', bill9.invoice_no, dmy(bill9.invoice_date), inr(total9), '0.00', inr(due9), '', '0.00'],
    ['ADVANCE', 'For the next bills', '', '', '', '1,000.00', '', ''],
  ]), `${inr(over)} typed: the grid shows where it goes before Save: ${(await grid()).map((r) => r.join(' | ')).join(' · ')}`);
  check(await footIs(`Opening balance and 1 bill cleared · Used ${inr(1_200_000 + due9)} · Kept as advance 1,000.00 · Siruvani Motors owes 0.00`), `"${await foot()}"`);
  check(!(await head()).post, 'Advance Post grey once an amount is typed');
  await alt('n');
  check(await saying('Press Save or Cancel first') && (await head()).amount === decimal(over), `Alt+N over a payment half typed: "${await said()}", nothing lost`);
  await page.run(`document.querySelector('#pay-amount').focus()`);
  await enter();
  check(await cursorOn('mode'), `Enter: Payment Mode (${await at()})`);
  check((await head()).mode === 'CASH', 'a new payment comes in CASH');
  await page.key('ArrowDown');
  await sleep(200);
  check((await head()).mode === 'UPI', `the arrow chooses the next way: ${(await head()).mode}`);
  await enter();
  check(await cursorOn('reference'), `Enter: the reference (${await at()})`);
  await alt('s');
  check(await saying('Enter Payment Reference or Payment Type Details.'), `UPI with no number, said before asking: "${await said()}"`);
  check(await cursorOn('reference') && (await question()) === '', 'the cursor back on the reference, nothing asked');
  await type('utr 7781');
  check((await head()).ref === 'UTR 7781', `typed in capitals: ${(await head()).ref}`);
  await enter();
  check(await cursorOn('alt-s'), `Enter: Save (${await at()})`);
  await picture('pay-typed-1366');
  await enter();
  check(await asked('Are you Sure To Save'), `Enter on Save asks: "${await question()}"`);
  await no();
  check(await saying('Payment Entry Not Saved') && eq(await working(), TYPING), `No: "${await said()}", still typing`);
  check((await duesOf(siruvani.id)).opening.due === '12000.00', 'nothing was sent');
  await alt('s');
  check(await asked('Are you Sure To Save'), 'Alt+S asks again');
  await picture('pay-save-ask-1366');
  await yes();
  check(await savedNow(), `Yes: "${await said()}"`);
  const first = await newest();
  const firstNo = first.receipt_no.slice(-4);
  check(first.customer === 'Siruvani Motors' && first.amount === decimal(over) && first.mode === 'upi' && first.reference === 'UTR 7781' && first.kept === '1000.00', `the cloud keeps it: ${first.receipt_no}, ${first.amount} ${first.mode} ${first.reference}, ${first.kept} kept`);
  check((await said()).endsWith(firstNo) && (await number()) === firstNo, `the number said and shown: ${await number()}`);
  check(eq(await working(), FOUND) && (await cursorOn('alt-n')), `saved: ${(await working()).join(', ')}, the cursor on New`);
  check((await head()).advance === '1,000.00' && (await head()).amount === inr(over), `Available Advance ${(await head()).advance}, the amount as saved`);
  check(await until(`document.querySelector('.cpay-list tr[aria-selected="true"]')?.cells[0].textContent === ${JSON.stringify(firstNo)}`), 'the list shows it first, marked');
  rows = await list();
  check(eq(rows[0], { no: firstNo, date: dmy(today), code: siruvani.party_code, party: 'SIRUVANI MOTORS', amount: inr(over), gone: false, chosen: true }), `its row: ${JSON.stringify(rows[0])}`);
  owed = await duesOf(siruvani.id);
  check(owed.opening.due === '0.00' && owed.bills.every((b) => b.due === '0.00') && owed.advance === '1000.00' && owed.due === '0.00', `Siruvani Motors owes ${owed.due}, has ${owed.advance} as advance`);
  await picture('pay-saved-1366');

  // ---- Advance Post: a new bill, paid from the advance with no new money
  // A stud may have a size and no name of its own.
  const stud = (await api('/api/stud-items?q=M12')).data.rows.find((r) => r.name?.startsWith('SS 304 Stud M12'));
  const draft = { client_temp_id: `OFFLINE-${crypto.randomUUID()}`, bill_type: 'supply', customer_id: siruvani.id, invoice_date: today, due_date: later, delivery: {}, expected_total_paise: 0,
    lines: [{ stud_item_id: stud.id, description: stud.name, hsn_sac: stud.hsn_sac, billing_unit: 'pcs', quantity: '10', rate: '42.50', gst_rate: '18' }] };
  let made = await api('/api/invoices/sync', 'POST', draft);
  if (made.error?.code === 'TOTAL_CHANGED') {
    const [, rupees, paise] = /₹([\d,]+)\.(\d\d)/.exec(made.error.message);
    made = await api('/api/invoices/sync', 'POST', { ...draft, expected_total_paise: Number(rupees.replace(/,/g, '')) * 100 + Number(paise) });
  }
  owed = await duesOf(siruvani.id);
  const bill2 = owed.bills.find((b) => b.id === made.data?.invoice_id);
  const total2 = toPaise(bill2?.grand_total ?? '0');
  check(bill2 !== undefined && total2 > 0 && total2 < 100_000, `a new bill for Siruvani Motors, smaller than its advance: ${bill2?.invoice_no} ${bill2?.grand_total}`);
  const left = 100_000 - total2;
  await alt('n');
  check(await cursorOn('party') && eq(await working(), START) && (await number()) === 'On Save', 'Alt+N: a new payment, the party first');
  await pickParty('siruvani');
  check(await cursorOn('amount') && (await head()).advance === '1,000.00', `the party again: Available Advance ${(await head()).advance}`);
  check(await gridIs([['REGULAR', bill2.invoice_no, dmy(today), inr(total2), '0.00', '', '', inr(total2)]]), `only the new bill is owed, nothing moved yet: ${(await grid()).map((r) => r.join(' | ')).join(' · ')}`);
  check((await head()).post && (await page.run(`document.querySelector('.cpay-post').dataset.alt`)) === 'a', 'Advance Post open, Alt+A');
  await alt('a');
  check(await asked('Are you Sure To Save'), `Alt+A asks: "${await question()}"`);
  check(await gridIs([
    ['REGULAR', bill2.invoice_no, dmy(today), inr(total2), '0.00', '', inr(total2), '0.00'],
    ['ADVANCE', 'Left for the next bills', '', '', '', inr(left), '', ''],
  ]), `while it asks, the grid shows what it does: ${(await grid()).map((r) => r.join(' | ')).join(' · ')}`);
  check(await footIs(`1 bill paid from the advance · Advance left ${inr(left)} · Siruvani Motors owes 0.00`), `"${await foot()}"`);
  await picture('pay-post-ask-1366');
  await yes();
  check(await saying('Payment Advance Post Completed'), `Yes: "${await said()}"`);
  let shown = await head();
  check(shown.mode === 'ADVANCE' && shown.ref === `From the advance of Payment No. ${firstNo}` && shown.advance === inr(left) && shown.amount === '', `Payment Mode/Ref: ${shown.mode} "${shown.ref}", Available Advance ${shown.advance}`);
  check(eq(await working(), START) && (await cursorOn('alt-n')), `Durga's Start again (${(await working()).join(', ')}), the cursor on New`);
  owed = await duesOf(siruvani.id);
  check(owed.bills.every((b) => b.due === '0.00') && owed.advance === decimal(left), `the new bill paid, ${owed.advance} still kept`);
  await picture('pay-posted-1366');

  // ---- Find: nothing typed, a number nobody has, then the first payment by its number
  await find('');
  check(await saying('Enter Payment No'), `Enter with nothing typed: "${await said()}"`);
  await type('9999');
  await enter();
  check(await saying('No payment has this number'), `"9999": "${await said()}"`);
  check(await until(`document.querySelector('.cpay-list input').value === '9999' && document.querySelectorAll('.cpay-list tbody tr').length === 0 && document.querySelector('.cpay-list .cnote')?.textContent === 'No payment found'`), 'the list looks for it too: "No payment found"');
  await page.key('Escape');
  check(await cursorOn('party') && eq(await working(), START), 'Escape: a new payment, the party first');
  await setBox('.cpay-list input', '');
  await find(String(Number(firstNo)));
  check(await until(`document.querySelector('output#c-find')?.textContent === ${JSON.stringify(firstNo)}`) && (await saying(`Found Payment No. ${firstNo}`)), `"${Number(firstNo)}": "${await said()}"`);
  // Both read every time, so a failure says which (6 Dec 2026: the cursor was sometimes left on nothing).
  const foundOpen = await working();
  const onNew = await cursorOn('alt-n');
  check(eq(foundOpen, FOUND) && onNew, `Found: ${foundOpen.join(', ')}, the cursor on New${onNew ? '' : ` (it is on ${await at() || 'nothing'})`}`);
  shown = await head();
  check(shown.amount === inr(over) && shown.date === today && shown.mode === 'UPI' && shown.ref === 'UTR 7781' && shown.code === siruvani.party_code && shown.party === 'Siruvani Motors', `as saved: ${JSON.stringify(shown)}`);
  check(await until(`document.querySelector('output.cpay-adv')?.textContent === ${JSON.stringify(inr(left))}`), `Available Advance: the party's now, ${(await head()).advance}`);
  check(await gridIs([
    ['OPENING', 'Opening balance', '', '12,000.00', '', '12,000.00', '', '0.00'],
    ['REGULAR', bill9.invoice_no, dmy(bill9.invoice_date), inr(total9), '', inr(due9), '', '0.00'],
    ['REGULAR', bill2.invoice_no, dmy(today), inr(total2), '', '', inr(total2), '0.00'],
    ['ADVANCE', 'Left for the next bills', '', '', '', inr(left), '', ''],
  ]), `where its money went, also later from its advance: ${(await grid()).map((r) => r.join(' | ')).join(' · ')}`);
  check(await until(`document.querySelector('.cpay-list tr[aria-selected="true"]')?.cells[0].textContent === ${JSON.stringify(firstNo)}`), 'the list marks it');
  await picture('pay-found-1366');

  // ---- Delete, the owner's: the whole payment, with its reason
  await alt('d');
  check(await asked('Are you Sure Delete This Entry. Its money comes off the opening balance and 2 bills'), `Alt+D: "${await question()}"`);
  check(await until(`document.activeElement?.getAttribute('aria-label') === 'Why is it deleted?'`), 'and asks why, the cursor in the box');
  await type('ab');
  check(await page.run(`[...document.querySelectorAll('dialog.cdialog[open] button')].find((b) => b.textContent.trim() === 'Yes').disabled`), 'Yes waits for a reason of 3 letters');
  await picture('pay-delete-ask-1366');
  await type('c typed twice');
  await enter();
  check(await saying('Payment Entry Deleted successfully'), `Enter: "${await said()}"`);
  check(eq(await working(), START) && (await cursorOn('party')), 'a new payment, the party first');
  owed = await duesOf(siruvani.id);
  check(owed.opening.due === '12000.00' && owed.bills.find((b) => b.id === bill9.id)?.due === bill9.due && owed.bills.find((b) => b.id === bill2.id)?.due === bill2.grand_total && owed.advance === '0.00',
    `all it paid is owed again, the new bill too, and no advance is left (owes ${owed.due})`);
  check(await until(`[...document.querySelectorAll('.cpay-list tbody tr')].find((r) => r.cells[0].textContent.endsWith(${JSON.stringify(firstNo)}))?.classList.contains('cgone')`), 'the list strikes it through');
  await find(String(Number(firstNo)));
  check(await saying(`Payment No. ${firstNo} was deleted: abc typed twice`), `Find it: "${await said()}"`);
  check(eq(await working(), DELETED), `a deleted payment: ${(await working()).join(', ')}`);
  await setBox('.cpay-list input', '');
  check(await until(`document.querySelector('.cpay-list tr[aria-selected="true"]')?.cells[0].textContent === ${JSON.stringify(`✕ Deleted ${firstNo}`)}`), 'the list marks it, ✕ Deleted');
  const chosenLook = await rowLook(firstNo);
  check(chosenLook.length === 5 && chosenLook.every((one) => one === 'rgb(255, 255, 255) line-through'), `chosen, its words are white on the blue like every chosen row, still struck through (${[...new Set(chosenLook)].join('; ')})`);
  await picture('pay-deleted-1366');

  // ---- The same reference twice: one UPI payment, then the same number (other letters, no space)
  await alt('n');
  await pickParty('siruvani');
  await type('100');
  await enter();
  await page.key('ArrowDown');
  await enter();
  await type('utr 8001');
  await alt('s');
  await yes();
  check(await savedNow(), `100.00 by UPI, UTR 8001: "${await said()}"`);
  const second = await newest();
  check(second.reference === 'UTR 8001' && second.kept === '0.00', `${second.receipt_no} keeps UTR 8001 and went to the opening balance`);
  await alt('n');
  // This time from the party list beside: a double-click.
  await openRow('.cpay-parties tbody tr', 'SIRUVANI MOTORS');
  check(await until(`document.querySelector('.cpay [data-place="party"] input')?.value === 'Siruvani Motors'`) && (await cursorOn('amount')), 'a double-click in the party list takes the party, the cursor on the amount');
  await type('100');
  await enter();
  await page.key('ArrowDown');
  await enter();
  await type('utr8001');
  await alt('s');
  check(await asked('Are you Sure To Save'), 'Save asks');
  await yes();
  check(await saying('Payment Entry Not Saved. Payment Reference already Entered in Old Entry. Check Payment Ref.'), `refused: "${await said()}"`);
  check(await cursorOn('reference') && eq(await working(), TYPING), 'the cursor on the reference, still typing');
  check((await newest()).id === second.id, 'nothing was saved');
  await picture('pay-same-ref-1366');

  // ---- Another PC takes money from the same party while Save is asked
  await alt('c');
  check(await cursorOn('party') && eq(await working(), START), 'Cancel: an empty payment');
  await pickParty('siruvani');
  await cursorOn('amount');
  owed = await duesOf(siruvani.id);
  const opening = toPaise(owed.opening.due);
  check(opening === 1_190_000, `the opening balance still owed: ${owed.opening.due}`);
  await type(decimal(opening + 10_000));
  await alt('s');
  check(await asked('Are you Sure To Save'), `${inr(opening + 10_000)} in cash: Save asks`);
  const other = await api('/api/receipts', 'POST', {
    client_receipt_id: crypto.randomUUID(), customer_id: siruvani.id, amount: '100.00', received_on: today, mode: 'cash', reference: null,
    shown: { lines: [{ due: 'opening', from_advance: '0.00', adjusted: '100.00' }], kept: '0.00' },
  });
  check(other.status === 201 || other.status === 200, `meanwhile another PC takes 100.00 cash on the opening balance (${other.data?.receipt_no})`);
  await yes();
  check(await saying('Payment Entry Not Saved. The bills of this party changed. Look at them again'), `Yes: "${await said()}"`);
  check(eq(await working(), TYPING) && (await head()).amount === decimal(opening + 10_000), 'still typing, the amount kept');
  check(await gridIs([
    ['OPENING', 'Opening balance', '', '12,000.00', '200.00', inr(opening - 10_000), '', '0.00'],
    ['REGULAR', bill9.invoice_no, dmy(bill9.invoice_date), inr(total9), '0.00', '200.00', '', inr(due9 - 20_000)],
    ['REGULAR', bill2.invoice_no, dmy(today), inr(total2), '0.00', '', '', inr(total2)],
  ]), `what is owed read again, the posting with it: ${(await grid()).map((r) => r.join(' | ')).join(' · ')}`);
  await picture('pay-changed-1366');
  await alt('s');
  await yes();
  check(await savedNow(), `Save again: "${await said()}"`);
  owed = await duesOf(siruvani.id);
  check(owed.opening.due === '0.00' && owed.bills.find((b) => b.id === bill9.id)?.due === decimal(due9 - 20_000), `the opening balance cleared, ${bill9.invoice_no} owes ${owed.bills.find((b) => b.id === bill9.id)?.due}`);

  // ---- The payments under: found by party, Enter to the first, Enter opens it
  await alt('c');
  await page.run(`document.querySelector('.cpay-list input').focus()`);
  await type('siruvani');
  check(await until(`document.querySelectorAll('.cpay-list tbody tr').length === 4 && [...document.querySelectorAll('.cpay-list tbody tr')].every((r) => r.cells[3].textContent === 'SIRUVANI MOTORS')`), `"siruvani" in the list's box: Siruvani Motors' 4 payments (${(await list()).map((r) => r.no).join(', ')})`);
  await enter();
  const top = (await list())[0]?.no;
  check(await cursorOn(`row-${top}`), `Enter: the first payment (${await at()})`);
  await enter();
  check(await until(`document.querySelector('output#c-find')?.textContent === ${JSON.stringify(top)}`) && (await saying(`Found Payment No. ${top}`)), `Enter opens it: "${await said()}"`);
  await setBox('.cpay-list input', '');

  // ---- Every width of the PC: the longest payment, every box inside its frame
  await alt('c');
  await pickParty('siruvani');
  await cursorOn('amount');
  owed = await duesOf(siruvani.id);
  await type(decimal(toPaise(owed.due) + 1_234_567));
  await setBox('#pay-mode', 'cheque');
  await setBox('.cpay [data-box="reference"]', 'CHQ 004512 STATE BANK GANDHIPURAM');
  check(await until(`document.querySelectorAll('.cpay-grid tbody tr').length === 3`), `the posting: ${(await grid()).map((r) => r[1]).join(', ')}; "${await foot()}"`);
  for (const width of [1024, 1093, 1280, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await sleep(400);
    const bad = await spills();
    check(bad.length === 0, `${width} px: every box inside its frame, every word whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
    const seen = await rowsSeen();
    check(seen >= 3, `${width} × ${height}: ${seen} payments of the list seen whole`);
    const over = await page.run('(scrollTo(0, 0), document.documentElement.scrollHeight - innerHeight)');
    check(width < 1280 || over <= 0, `${width} × ${height}: ${over <= 0 ? 'the page fits the window' : `the page is ${over} px taller than the window`}`);
    if (width === 1024 || width === 1366 || width === 1536) await picture(`pay-long-${width}`);
  }
  await page.size(1366, 768);
  await sleep(300);

  // ---- Exit
  await alt('x');
  check(await until(`location.pathname === '/home'`), 'Exit: Home');

  // ---- A phone keeps "Money received", and takes money there
  await page.size(390, 844, true);
  await page.go(`${APP}/money`, `[...document.querySelectorAll('h1')].some((h) => h.textContent.trim() === 'Money received')`);
  check(!(await page.run(`!!document.querySelector('.cpay')`)), 'at 390 px /money is "Money received"');
  await page.run(`document.querySelector('input[aria-label="Who paid"]').focus()`);
  await type('siruvani');
  await until(`document.querySelector('form[aria-label="Write down money"] [role="option"]')`);
  await enter();
  check(await until(`document.querySelector('section[aria-label="What is owed"]')?.textContent.includes(${JSON.stringify(bill9.invoice_no)})`), 'Siruvani Motors: what is owed shows');
  check(await until(`document.activeElement?.name === 'amount'`), 'the cursor in the amount');
  await type('50');
  await page.run(`[...document.querySelectorAll('form[aria-label="Write down money"] fieldset button')].find((b) => b.textContent.trim() === 'Cash').click()`);
  await sleep(200);
  await page.run(`document.querySelector('form[aria-label="Write down money"] button[type="submit"]').click()`);
  check(await until(`/Payment REC\\/\\d\\d-\\d\\d\\/\\d{4} is saved: ₹50\\.00 from Siruvani Motors\\./.test(document.querySelector('form[aria-label="Write down money"]').textContent)`, 15000), 'Save: "Payment … is saved: ₹50.00 from Siruvani Motors."');
  await picture('pay-phone-390');
  await page.size(1366, 768);

  // ---- Classic's own file cannot load: "Money received" takes over
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.size(900, 768);
  await page.go(`${APP}/money`, `[...document.querySelectorAll('h1')].some((h) => h.textContent.trim() === 'Money received')`);
  check((await page.run('window.__newLookFrames')) > 0, `at 900 px "Money received" shows, and the frame count sees it (${await page.run('window.__newLookFrames')} frames)`);
  await page.cdp('Network.setBlockedURLs', { urls: ['*/_next/static/chunks/*'] });
  await page.size(1366, 768);
  await sleep(1500);
  check(await until(`innerWidth === 1366 && [...document.querySelectorAll('h1')].some((h) => h.textContent.trim() === 'Money received') && !document.querySelector('.cpay') && !document.querySelector('main').innerText.includes('Opening…')`, 15000), 'Classic cannot load: "Money received" instead');
  await picture('pay-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('pay-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
