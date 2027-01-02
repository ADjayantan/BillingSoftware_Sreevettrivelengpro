// Durga's Sales Invoice (specs/durga-order-plan.md, task 6) in a real Edge against the practice copy:
// Alt+T, I opens it; a DIRECT bill typed with the keyboard alone, its tax box, saved, its question about
// printing; a bill from the party's challan (DC) and from its orders (ORDER), never more than is pending;
// Rate Generation; the grid's keys; a bill kept on this PC across a reload; the last bill's date; the
// cloud away; Find, Edit, Update, Print and Delete; a LABOUR bill with its party's material; a party in
// another state; seven lines and 14 lakh; every box whole from 1024 to 1536 px; a phone; Durga's own
// file missing. Pictures in pictures-classic/. Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-invoice-check.mjs
import { APP, dayAfter, dmy, EDIT, eq, goodsKit, NEW, START } from './goods-kit.mjs';

const k = await goodsKit(9401, 'invoice');
const { page, check, until, alt, ctrlEnter, yes, no, del, down, tab, press, enter, type, typeOver, put, mouse, setBox, api, box, PARTY, ITEM, at, cursorOn, value, text, output, number, said, saying, question, asked, working, works, grid, list, pending, heads, options, find, party, picture, local, sleep } = k;

const FOUND = ['New', 'Find', 'Edit', 'Delete', 'Print', 'Cancel', 'Exit'];
const GONE = ['New', 'Find', 'Print', 'Cancel', 'Exit'];
const PRINT = 'Do You want to Print This Report';
const J = JSON.stringify;
const total = () => output('Bill total');
const saved = (count) => `Sales Invoice Saved successfully. Invoice No. ${count}`;
const printAsked = () => until(`document.querySelector('dialog.cdialog[open] p')?.textContent === '${PRINT}'`, 30000);
const save = async () => {
  await alt('s');
  await asked('Are you Sure To Save');
  await yes();
  return printAsked();
};
const opened = (count) => until(`document.querySelector('.cord output#g-no')?.textContent === ${J(count)}`);
const pendingOpen = () => page.run(`!!document.querySelector('.cord .cpend')`);
const pendingIs = (n) => until(`document.querySelectorAll('.cord .cpend tbody tr').length === ${n}`);
const pendingSays = (words) => until(`document.querySelector('.cord .cpend .cnote')?.textContent === ${J(words)}`, 20000);
const gridIs = (n) => until(`document.querySelectorAll('.cord .cord-scroll tbody tr').length === ${n}`);
const row = (n) => `.cord .cord-scroll tbody tr:nth-child(${n})`;
const name = () => text('.cord .cdrop-name input');
const main = () => page.run(`document.querySelector('main')?.innerText ?? ''`);
const billing = () => page.go(`${APP}/billing`, `document.querySelector('.cord.csi')`);
const figures = async () => [await output('Grand Total'), await output('Discount'), await output('Taxable Amt'), await output('CGST Tax'), await output('SGST Tax'), await output('Rounded Off'), await total()];
const gone = (counts) => until(`[...document.querySelectorAll('.cord-list tr.cgone')].map((r) => r.cells[1].textContent).join() === '${counts}'`);

await k.walk(async () => {
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const [year, month] = today.split('-').map(Number);
  const first = month >= 4 ? year : year - 1;
  const fy = `${String(first).slice(2)}-${String(first + 1).slice(2)}`;
  const INV = (n) => `INV/${fy}/${String(n).padStart(4, '0')}`;
  const back = (days) => dmy(dayAfter(today, -days));
  const product = async (what) => (await api(`/api/stud-items?q=${encodeURIComponent(what)}`)).data.rows.find((item) => (item.name ?? '').startsWith(what));
  const [a, b, c, d] = [await product('SS 304 Stud M12'), await product('SS 410 Pump Shaft'), await product('MS Stud M10'), await product('Plastic Bush')];
  const kongu = (await api('/api/customers?q=Kongu')).data.rows.find((one) => one.name === 'Kongu Pump Works');
  const left = async (mode) => (await api(`/api/pending?party=${kongu.id}&mode=${mode}`)).data.rows.map((one) => [one.item_code, one.pending]);
  const bill = async (n) => (await api(`/api/invoices/${(await api(`/api/invoices?q=${encodeURIComponent(INV(n))}`)).data.rows.find((one) => one.invoice_no === INV(n)).id}`)).data;

  // ---- From the menu: Start
  await page.go(`${APP}/home`, `document.querySelector('.classic-bar')`);
  await alt('t');
  await press('i', 'KeyI', 73);
  check(await until(`location.pathname === '/billing' && document.querySelector('.cord.csi')`, 15000), 'Alt+T, I: the Sales Invoice');
  check(await cursorOn('party'), `the cursor starts in Party Code (${await at()})`);
  check(eq(await working(), START) && (await number()) === 'On Save' && (await value('date')) === today, `Start: ${(await working()).join(', ')}; No. "${await number()}", Date today`);
  check(await until(`document.querySelectorAll('.cord-list tbody tr').length > 10`) && eq((await list())[0], ['REGULAR', '0016', dmy(today), 'N001', 'NOYYAL CASTINGS', '7,125.00', '8,408.00']), `the saved bills, the newest first: ${(await list())[0]?.join(' | ')}`);
  check((await heads('.cord-list th')) === 'Type|Inv No|Date|Code|Party Name|Grand Total|Net Amount' && (await heads('.cord-scroll th')) === 'Item Code|Description|Qty|Rate|Value|Unit|Ref No|Ref Date|Or Mode|HSN No|DC No|DC Date|DC Qty|Order No|Order Date', "Durga's columns");
  check(await gone('0012'), 'a cancelled bill is struck through');
  check((await value('mode')) === 'DIRECT' && !(await pendingOpen()), 'Order Mode DIRECT, no Pending Details');
  await k.widths('start', { sideways: true });

  // ---- A DIRECT bill with the keyboard alone
  await type('m002');
  await enter();
  check(await cursorOn('mode') && (await name()) === 'Marudham Valves', `m002, Enter: ${await name()}; the cursor in Order Mode`);
  check(await works(NEW) && (await page.run(`!!document.querySelector('.csi-tax') && !document.querySelector('.cord-list')`)), `New: ${(await working()).join(', ')}; the tax box in the place of the list`);
  await enter();
  check(await cursorOn('refNo'), 'then Ref No');
  await put('mv/21');
  await enter();
  check(await cursorOn('item'), 'its date, then Item Code');
  await put(b.sku_code.toLowerCase());
  check(await cursorOn('quantity') && (await text('.csi-unit select')) === 'pcs' && (await text('.csi-hsn input')) === b.hsn_sac && (await value('rate')) === '118.75', `${b.sku_code}: NOS, HSN No. ${await text('.csi-hsn input')}, rate ${await value('rate')}`);
  await put('200');
  check(await cursorOn('rate'), 'Quantity, then Rate');
  await enter();
  check(eq(await grid(), [[b.sku_code, b.name + ' · Full thread', '200', '118.75', '23,750.00', 'NOS', 'MV/21', dmy(today), 'DIRECT', b.hsn_sac, '', '', '', '', '']]), `in the grid: ${(await grid())[0]?.join(' | ')}`);
  check(await cursorOn('item') && (await value('refNo')).toUpperCase() === 'MV/21', `the cursor back in Item Code, the Ref No for the next line (${await value('refNo')})`);
  await tab();
  await type('Special washer 3 mm');
  await enter();
  check(await cursorOn('quantity'), 'an item typed by hand: Enter in Item Description goes on to Quantity');
  await put('100');
  await put('2.5');
  check(eq((await grid())[1]?.slice(0, 6), ['', 'Special washer 3 mm', '100', '2.50', '250.00', 'NOS']), `line 2 in the grid: ${(await grid())[1]?.join(' | ')}`);
  check((await value('cgst')) === '' && (await page.run(`document.querySelector('${box('cgst')}').classList.contains('cdue')`)), 'no GST % for the second line yet: the tax boxes are empty, and marked');
  await alt('s');
  check(await saying('Check Tax Details Before Update this Entry') && (await cursorOn('cgst')) && (await question()) === '', `Alt+S: "${await said()}", the cursor in CGST`);
  await put('9');
  check((await value('sgst')) === '9' && (await cursorOn('sgst')), '9 in CGST is 9 in SGST too');
  await enter();
  check(await cursorOn('alt-s') && (await total()) === '₹28,320.00', `Enter: the cursor on Save; 24,000 and 18% make ${await total()}`);

  // ---- The tax box
  await mouse(ITEM);
  check(await until(`document.querySelector('${ITEM}')?.getAttribute('aria-expanded') === 'true' && !document.querySelector('${ITEM}').hasAttribute('aria-activedescendant')`), 'empty Item Code opens a list without picking the first product');
  await enter();
  check(await cursorOn('discount'), `Enter on the empty Item Code: no more items, the cursor in Discount (${await at()})`);
  await put('2');
  check(await cursorOn('c-freight'), `then Freight (${await at()})`);
  await put('250');
  await put('KMB Transport');
  check(await cursorOn('Prepared'), `Transport, then Prepared (${await at()})`);
  await enter();
  await enter();
  check(await page.run(`document.querySelectorAll('.csi-tax .cgst input').length === 3 && document.querySelector('[data-box="igst"]').disabled && !document.querySelector('[data-box="sgst"]').disabled`), 'three tax boxes, only the two local rates enabled');
  check(await output('IGST Tax') === '0.00', 'no IGST added to local totals');
  check(await cursorOn('cgst'), `Dispatched, then CGST (${await at()})`);
  await enter();
  await enter();
  check(await cursorOn('alt-s'), 'SGST, then Save');
  // By hand: 24,000 less 2% is 23,520, and freight 250: 23,770; 9% is 2,139.30, twice; 28,048.60, rounded 28,049.
  const first17 = ['24,000.00', '480.00', '23,770.00', '2,139.30', '2,139.30', '0.40', '₹28,049.00'];
  check(eq(await figures(), first17), `the figures: ${(await figures()).join(' | ')}`);
  await k.widths('full', { sideways: true });
  await page.run(`document.querySelector('.cbtn[data-alt="s"]').focus()`);
  await enter();
  check(await asked('Are you Sure To Save'), `Enter on Save: "${await question()}"`);
  await page.key('Escape');
  check(await saying('Sales Invoice Not Saved') && (await grid()).length === 2, `Escape is No: "${await said()}"`);
  await ctrlEnter();
  await asked('Are you Sure To Save');
  await yes();
  check(await printAsked(), `Ctrl+Enter, Yes: saved, and "${await question()}"`);
  await picture('invoice-saved-1366');
  check((await main()).includes(INV(17)), `its number: ${INV(17)}`);
  await no();
  check(await works(START) && (await saying(saved('0017'))) && (await cursorOn('alt-n')), `No: Start again, "${await said()}"`);
  check(await until(`document.querySelector('.cord-list tbody tr')?.cells[1].textContent === '0017'`) && eq((await list())[0], ['REGULAR', '0017', dmy(today), 'M002', 'MARUDHAM VALVES', '24,000.00', '28,049.00']), `the list has it: ${(await list())[0]?.join(' | ')}`);
  const kept = await bill(17);
  check(eq([kept.invoice.discount_amount, kept.invoice.transport, kept.invoice.po_no, kept.delivery?.dc_no ?? null, kept.items[0]?.order_mode, kept.items[1]?.ref_no], ['480.00', 'KMB Transport', 'MV/21', null, 'DIRECT', 'MV/21']) && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(kept.invoice.prepared_time),
    `the cloud keeps the discount, Transport, Prepared and Ref No, and gives no DC No: ${J([kept.invoice.discount_amount, kept.invoice.transport, kept.invoice.po_no, kept.delivery?.dc_no ?? null, kept.invoice.prepared_time])}`);

  // ---- DC: what the party's challan sent
  await party('K001');
  await cursorOn('mode');
  await down();
  check((await value('mode')) === 'DC' && (await pendingIs(1)), 'the arrow chooses DC: Pending Details over the grid');
  check((await heads('.cord .cpend th')) === 'No|Date|Item Code|Description|Qty|Pending|Rate|Unit|DC No|Mode' && eq(await pending(), [['PO/1187', back(9), a.sku_code, a.name, '150', '150', '42.00', 'NOS', '0001', 'DC']]), `what is pending: ${(await pending()).map((r) => r.join(' | ')).join(' // ')}`);
  await k.widths('dc', { sideways: true });
  await mouse('.cord .cpend tbody tr:nth-child(1)', 2);
  check(await cursorOn('quantity') && eq([await text(ITEM), await value('quantity'), await value('rate'), await value('refNo'), await value('refDate')], [a.sku_code, '150', '42.00', 'PO/1187', dayAfter(today, -9)]), `a double-click takes it: ${await text(ITEM)}, ${await value('quantity')} at ${await value('rate')}, ${await value('refNo')}`);
  check(await page.run(`document.querySelector('.csi-unit select').disabled`), "its unit is the challan's");
  await put('151');
  await enter();
  check(await saying('Quantity is Higher than Pending Quantity') && (await cursorOn('quantity')), `151: "${await said()}"`);
  await put('100');
  await enter();
  check(eq(await grid(), [[a.sku_code, a.name, '100', '42.00', '4,200.00', 'NOS', 'PO/1187', back(9), 'DC', a.hsn_sac, '0001', back(6), '150', '0001', back(8)]]), `100 of them: ${(await grid())[0]?.join(' | ')}`);
  check(await cursorOn('discount') && !(await pendingOpen()), 'none left: the cursor in the tax box, Pending Details gone');
  check((await value('cgst')) === '9' && (await total()) === '₹4,956.00', `the item's own GST: ${await total()}`);
  check(await save(), 'saved');
  await yes();
  check(await until(`/^.invoices.[0-9a-f-]{36}.print$/.test(location.pathname) && location.search === '?paper=a4&copies=all&docs=invoice' && /TRIPLICATE FOR SUPPLIER/i.test(document.body.textContent)`, 15000), `Yes: its three copies, no challan (${await page.run('location.search')})`);
  check(await page.run(`['PO/1187', 'DC/${fy}/0001', 'INV/${fy}/0018'].every((words) => document.body.textContent.includes(words))`), 'on the paper: its D.C. No. and its P.O. No.');
  await picture('invoice-print-dc');
  check(eq(await left('DC'), [[a.sku_code, '50']]), `the challan has 50 left to bill: ${J(await left('DC'))}`);
  await billing();

  // ---- ORDER, with the keyboard: its Ref No and its item; then DIRECT beside it
  await party('K001');
  await cursorOn('mode');
  await down();
  await down();
  check((await value('mode')) === 'ORDER' && (await pendingIs(3)) && (await heads('.cord .cpend th')).endsWith('|Order No|Mode'), `the arrow again: ORDER, ${(await pending()).length} lines pending`);
  await enter();
  check(await cursorOn('refNo') && eq(await page.run(`[...document.querySelectorAll('#g-refs option')].map((o) => o.value)`), ['PO/1187', 'PO/1203']), 'Ref No offers the two pending');
  await put('po/1203');
  await enter();
  check(await cursorOn('item'), 'its date, then Item Code');
  await mouse(ITEM);
  check(await until(`document.querySelectorAll('.cord [role="option"]').length === 1`) && (await options())[0] === d.sku_code, `Item Code offers only that order's items: ${(await options()).join(', ')}`);
  await put(d.sku_code.toLowerCase());
  check(await cursorOn('quantity') && eq([await text(ITEM), await value('quantity'), await value('rate')], [d.sku_code, '1000', '6.00']), `taken: ${await text(ITEM)}, ${await value('quantity')} at ${await value('rate')}`);
  await put('400');
  await enter();
  check(await gridIs(1) && (await cursorOn('pending-1')), `in the grid; the cursor on the next pending (${await at()})`);
  await enter();
  check(await cursorOn('quantity') && (await text(ITEM)) === a.sku_code && (await value('quantity')) === '350', `Enter takes that one: ${await text(ITEM)}, ${await value('quantity')}`);
  await page.key('Escape');
  await sleep(300);
  check(!(await pendingOpen()), 'Escape: Pending Details shut');
  await mouse(box('rate'));
  await enter();
  check(eq((await grid()).map((r) => [r[0], r[2], r[8], r[10], r[13]]), [[d.sku_code, '400', 'ORDER', '', '0002'], [a.sku_code, '350', 'ORDER', '', '0001']]), `two lines of two orders: ${(await grid()).map((r) => r.join(' | ')).join(' // ')}`);
  await setBox(box('mode'), 'DIRECT');
  check(!(await pendingOpen()) && (await value('refNo')) === 'PO/1187', 'DIRECT: the Ref No kept');
  await mouse(ITEM);
  await put(a.sku_code);
  await put('40');
  check(await cursorOn('rate') && (await value('rate')) === '42.5', `the same item DIRECT beside its order, at its own rate ${await value('rate')}`);

  // ---- Rate Generation
  const rateBox = () => page.run(`document.querySelector('.crategen')?.innerText.replace(/\\s+/g, ' ') ?? ''`);
  await alt('r');
  check(await cursorOn('rateSize') && /Old Rate 42\.50 Size 12 Rate Length 150 Disc/.test(await rateBox()), `Alt+R: Rate Generation (${await rateBox()})`);
  await put('0.30');
  await put('5');
  check(await cursorOn('alt-m') && (await rateBox()).includes('42.75'), '0.30 a mm, 150 mm, less 5%: 42.75');
  await k.widths('rate', { sideways: true });
  await page.run(`document.querySelector('.crategen-modify').focus()`);
  await enter();
  check(await cursorOn('rate') && (await value('rate')) === '42.75' && (await rateBox()) === '', `Modify: the rate ${await value('rate')}`);
  await alt('r');
  await cursorOn('rateSize');
  await alt('m');
  check(await saying('Enter Rate') && (await cursorOn('rateSize')), `Modify with nothing typed: "${await said()}"`);
  await page.key('Escape');
  check(await cursorOn('rate') && (await value('rate')) === '42.75', 'Escape leaves it');
  await enter();
  check(await gridIs(3) && (await grid())[2][4] === '1,710.00', `DIRECT beside the two: ${(await grid())[2]?.join(' | ')}`);
  await put(d.sku_code);
  await alt('r');
  check(await saying('This item has no length'), `an item without a length: "${await said()}"`);
  await alt('d');
  check((await text(ITEM)) === '' && (await grid()).length === 3 && (await cursorOn('item')), 'Alt+D: the entry row empty again, the cursor in Item Code');

  // ---- What Durga refuses
  await put(a.sku_code);
  await put('1');
  await enter();
  check(await saying('Selected Item Already added') && (await cursorOn('item')), `the same item on the same Ref No: "${await said()}"`);
  await alt('d');
  await mouse(box('refNo'));
  await typeOver('');
  await mouse(ITEM);
  await put(b.sku_code);
  await put('10');
  await enter();
  check(await saying('Enter Reference Details') && (await cursorOn('refNo')), `no Ref No: "${await said()}"`);
  await put('by phone');
  await mouse(box('quantity'));
  await typeOver('1.5');
  await mouse(box('rate'));
  await enter();
  check(await saying('Pieces must be whole') && (await cursorOn('quantity')), `one and a half pieces: "${await said()}"`);
  await put('10');
  await put('0');
  check(await saying('Enter Rate') && (await cursorOn('rate')), `no rate: "${await said()}"`);
  await alt('s');
  check(await saying('Enter Rate') && (await question()) === '', 'and Save does not go past it');
  await put('118.75');
  check(await gridIs(4), 'then it goes to the grid');

  // ---- The grid's keys
  await mouse(row(4));
  await del();
  check(await gridIs(3) && (await cursorOn('item')), 'the Delete key takes the chosen row out');
  await mouse(row(1), 2);
  check(await cursorOn('quantity') && eq([await value('mode'), await text(ITEM), await value('quantity')], ['ORDER', d.sku_code, '400']) && (await grid()).length === 2, 'a double-clicked row comes back to the entry row');
  await typeOver('450');
  await alt('u');
  check((await grid())[0][2] === '450' && (await page.run(`!document.querySelector('.classic-bar > details[open]')`)), `Alt+U: changed in its place, ${(await grid())[0][2]}, and the Utilities menu stays shut`);
  await alt('t');
  check(await cursorOn('discount'), 'Alt+T: the tax box');
  // By hand: 450 at 6.00 = 2,700; 350 at 42.00 = 14,700; 40 at 42.75 = 1,710: 19,110; 9% is 1,719.90, twice; 22,549.80, rounded 22,550.
  check((await total()) === '₹22,550.00', `the three lines: ${await total()}`);

  // ---- The bill stays on this PC
  await sleep(800);
  const before = [await grid(), await total()];
  await page.run(`localStorage.setItem('studflow-look', 'new')`);
  await billing();
  check(await gridIs(3) && eq([await grid(), await total()], before) && (await name()) === 'Kongu Pump Works', 'after a reload the bill comes back, its orders with it');
  check((await page.run(`localStorage.getItem('studflow-look')`)) === null, 'a look chosen before 8 Dec 2026 is forgotten');
  // The walk answers every browser box No.
  const out = /^browser confirm box: \d+ bills? (is|are) still on this device\. They stay here and go out when you sign in again\. Sign out\?$/;
  await mouse('.classic-status .cs-out');
  for (let i = 0; i < 40 && !page.logs.some((line) => out.test(line)); i += 1) await sleep(200);
  await sleep(500); // what a Yes would have done would have started by now
  check(page.logs.some((line) => out.test(line)) && (await grid()).length === 3 && (await page.run(`fetch('/api/ping').then((r) => r.status)`)) === 200, `Sign out asks about it, and No keeps it: ${page.logs.find((line) => out.test(line))?.slice(21, 60) ?? 'no question'}`);
  page.logs.splice(0, page.logs.length, ...page.logs.filter((line) => !out.test(line)));
  for (const [letter, what] of [['n', 'Alt+N'], ['c', 'Alt+C']]) {
    await alt(letter);
    check(await asked('Clear this bill? It has not been saved.'), `${what} asks: "${await question()}"`);
    await page.key('Escape');
    await sleep(300);
    check((await question()) === '' && (await grid()).length === 3, `${what}, Escape: the bill stays`);
  }
  await setBox(box('date'), dayAfter(today, -1));
  await alt('s');
  check(await saying('Check Last Invoice Date') && (await cursorOn('date')) && (await question()) === '', `dated before the last bill: "${await said()}"`);
  await setBox(box('date'), dayAfter(today, 1));
  await alt('s');
  check(await saying('The Invoice Date cannot be after today'), `tomorrow: "${await said()}"`);
  await setBox(box('date'), dayAfter(today, -32));
  await alt('s');
  check(await saying('A bill is dated today or up to 31 days back'), `32 days back: "${await said()}"`);
  await setBox(box('date'), today);

  // ---- Another party: its challan's and order's lines go
  await party('B001');
  check(await gridIs(1) && (await saying('The items of the other party’s challan or order are taken off')), `another party: "${await said()}"`);
  await party('K001');
  await cursorOn('mode');
  await setBox(box('mode'), 'ORDER');
  await pendingIs(3);
  await mouse('.cord .cpend tbody tr:nth-child(1)', 2);
  await put('350');
  await enter();
  check(await gridIs(2) && (await save()), 'the rest of the first order with it: saved');
  await no();
  check(await saying(saved('0019')) && eq(await left('ORDER'), [[b.sku_code, '200'], [d.sku_code, '1000']]), `the orders wait for the rest: ${J(await left('ORDER'))}`);

  // ---- A party with nothing pending
  await party('M001');
  await cursorOn('mode');
  await setBox(box('mode'), 'ORDER');
  check(await pendingSays('No Order for this Entry'), 'a party with no order: "No Order for this Entry"');
  await mouse(box('rate'));
  await enter();
  check(await saying('No Order for this Entry') && (await cursorOn('mode')), `and Enter says so too: "${await said()}"`);
  await setBox(box('mode'), 'DC');
  check(await pendingSays('No Pending Details For this Party'), 'and no challan: "No Pending Details For this Party"');
  await party('B001');
  await cursorOn('mode');
  await setBox(box('mode'), 'ORDER');
  await pendingIs(1);
  await mouse(box('refNo'));
  await typeOver('PO/9');
  await mouse(box('rate'));
  await enter();
  check(await saying('Ref No not found in Pending Order list') && (await cursorOn('refNo')), `nobody's Ref No: "${await said()}"`);
  await typeOver('by phone');
  await mouse(ITEM);
  await type(b.sku_code);
  await sleep(300);
  await mouse(box('rate'));
  await enter();
  check(await saying('Check Item Code for this Order') && (await cursorOn('item')), `an item of no order: "${await said()}"`);

  // ---- The cloud away
  await local('down');
  await party('A001');
  await setBox(box('mode'), 'DC');
  check(await pendingSays('DC and ORDER need the internet'), 'the cloud is down, DC: "DC and ORDER need the internet"');
  await setBox(box('mode'), 'DIRECT');
  await mouse(box('refNo'));
  await typeOver('at/4');
  await mouse(ITEM);
  await put(d.sku_code);
  await put('300');
  await enter();
  check(await gridIs(1), 'DIRECT goes on, from this PC');
  await alt('s');
  await asked('Are you Sure To Save');
  await yes();
  check(await until(`/Saved on this device/.test(document.querySelector('main').innerText)`, 20000), 'saved on this device');
  await picture('invoice-cloud-down-1366');
  await alt('n');
  check(await works(START), 'Alt+N: the next bill, with that one waiting');
  await alt('f');
  await sleep(600);
  if ((await at()) === 'Find a bill: its number or party') {
    await type('17');
    await enter();
  }
  check(await saying('Find, Edit, Delete and Print need the internet'), `Find: "${await said()}"`);
  await local('up');
  check(await until(`/all saved/.test(document.querySelector('.classic-status').innerText)`, 60000) && (await bill(20)).invoice.grand_total === '2213.00', 'the cloud is back: it gets its number by itself');
  await billing();

  // ---- Find
  await find('');
  check(await saying('Enter Invoice No'), `Find, Enter with nothing typed: "${await said()}"`);
  await type('99');
  await enter();
  check(await saying('No bill has this number'), `"99": "${await said()}"`);
  await find('annai');
  check(await until(`document.activeElement?.closest('.cord-list tbody') && [...document.querySelectorAll('.cord-list tbody tr')].every((r) => r.cells[4].textContent === 'ANNAI TOOLS')`), `"annai": ${(await list()).map((r) => r[1]).join(' ')}`);
  await enter();
  check(await opened('0020') && (await saying(`Found ${INV(20)}. Press Edit to change it`)), `Enter opens it: "${await said()}"`);
  await find('17');
  check(await opened('0017') && eq(await working(), FOUND) && (await cursorOn('alt-e')), `"17": ${(await working()).join(', ')}`);
  check(await page.run(`[${J(box('quantity'))}, ${J(box('discount'))}, ${J(box('cgst'))}, ${J(PARTY)}, ${J(box('date'))}, '#c-type'].every((s) => document.querySelector(s).disabled)`), 'a bill found is only shown');
  check(eq(await figures(), first17) && (await text('#c-carrier')) === 'KMB Transport' && (await value('discount')) === '2', `as it was saved: ${(await figures()).join(' | ')}`);
  await k.widths('found', { sideways: true });
  await mouse(row(1), 2);
  check(await saying('Edit is not Activated. Click Edit Option before Double Click the Item'), `a double-click before Edit: "${await said()}"`);

  // ---- Edit and Update
  await alt('e');
  check(eq(await working(), EDIT) && (await cursorOn('item')) && (await page.run(`document.querySelector(${J(PARTY)}).disabled && document.querySelector(${J(box('date'))}).disabled && !document.querySelector(${J(box('quantity'))}).disabled`)), `Alt+E: ${(await working()).join(', ')}; the party and the date stay`);
  await alt('n');
  check(await saying('Press Update or Cancel first') && (await grid()).length === 2, `Alt+N: "${await said()}"`);
  await mouse(row(1), 2);
  await put('240');
  await enter();
  check((await grid())[0][2] === '240', 'a row changed in its place');
  await k.widths('edit', { sideways: true });
  await alt('u');
  check(await asked('Are you Sure To Update'), `Alt+U, the entry row empty: "${await question()}"`);
  await no();
  check(await saying('Sales Invoice Not Modified'), `No: "${await said()}"`);
  await alt('u');
  await yes();
  // By hand: 28,500 and 250: 28,750; less 2%: 28,175; freight 250: 28,425; 9% is 2,558.25, twice; 33,541.50, rounded 33,542.
  check(await saying('Sales Invoice Modified successfully') && eq(await working(), FOUND) && (await total()) === '₹33,542.00', `Yes: "${await said()}", ${await total()}`);
  check((await bill(17)).invoice.grand_total === '33542.00', 'the cloud has it, the number kept');

  // ---- A bill with a challan's line
  await find('18');
  await opened('0018');
  check(eq((await grid()).map((r) => [r[2], r[8], r[10], r[12], r[13]]), [['100', 'DC', '0001', '150', '0001']]), `its line, with its challan: ${(await grid())[0]?.join(' | ')}`);
  await alt('e');
  await mouse(row(1), 2);
  check((await value('mode')) === 'DC', 'in the entry row: DC');
  await mouse(box('mode'));
  await page.key('Escape');
  check(await pendingIs(1) && (await pending())[0][5] === '150', `its own 100 count as pending: ${(await pending())[0]?.join(' | ')}`);
  await mouse(box('quantity'));
  await put('151');
  await enter();
  check(await saying('Quantity is Higher than Pending Quantity'), `151: "${await said()}"`);
  await put('120');
  await alt('u');
  await alt('u');
  check(await asked('Are you Sure To Update'), 'Alt+U puts the line back, Alt+U again asks');
  await yes();
  check(await saying('Sales Invoice Modified successfully') && eq(await left('DC'), [[a.sku_code, '30']]), `"${await said()}", the challan has 30 left`);
  await alt('e');
  await mouse(row(1), 2);
  await put('10');
  await alt('c');
  check(await saying(`Found ${INV(18)}. Press Edit to change it`) && (await grid())[0][2] === '120', 'Cancel in Edit: as it was');

  // ---- Print
  await alt('p');
  check(await asked(PRINT), `Alt+P: "${await question()}"`);
  await yes();
  check(await until(`/^.invoices.[0-9a-f-]{36}.print$/.test(location.pathname) && location.search.includes('copies=all')`, 15000), 'Yes: its paper');
  await billing();

  // ---- Delete
  await find('18');
  await opened('0018');
  await alt('d');
  check(await asked('Are you Sure To Cancel This Bill. The number stays') && (await cursorOn('Why is it cancelled?')), `Alt+D: "${await question()}", the cursor in "${await at()}"`);
  await type('no');
  await enter();
  check((await question()) !== '', 'two letters are no reason');
  await page.key('Escape');
  check(await saying('Sales Invoice Not Cancelled'), `Escape: "${await said()}"`);
  await alt('d');
  await type('Typed for the wrong party');
  await enter();
  check(await saying('Sales Invoice Cancelled successfully') && eq(await working(), GONE), `"${await said()}": ${(await working()).join(', ')}`);
  check(await page.run(`document.querySelector('.chead').innerText.includes('✕ Cancelled: Typed for the wrong party')`) && eq(await left('DC'), [[a.sku_code, '150']]), 'it says why, and the challan waits for its bill again');
  await alt('c');
  check(await gone('0018,0012'), 'the list strikes it through');

  // ---- LABOUR: the party's material goes back with it
  await setBox('#c-type', 'job_work');
  await party('M001');
  check(await until(`/KF.8812/.test(document.querySelector('.cord-foot').innerText)`), 'LABOUR: the material of this party that is here');
  await mouse(box('refNo'));
  await put('kf/8812');
  await mouse('.cord .cge-desc input');
  await type('Threading charges');
  await enter();
  await setBox('.csi-unit select', 'kg');
  await mouse(box('quantity'));
  await put('98');
  await put('12');
  check(await gridIs(1) && eq((await grid())[0].slice(1, 6), ['Threading charges', '98', '12.00', '1,176.00', 'KGS']), `the charge: ${(await grid())[0]?.join(' | ')}`);
  for (const [label, words] of [['Return kg for KF/8812', '98'], ['Scrap kg for KF/8812', '2'], ['Pieces for KF/8812', '400'], ['Goods value for KF/8812', '9000']]) {
    await mouse(`[aria-label="${label}"]`);
    await typeOver(words);
  }
  await mouse(box('cgst'));
  await put('9');
  await k.widths('labour', { sideways: true, tall: true });
  check((await total()) === '₹1,388.00' && (await save()), `with 9% and 9%: ${await total()}, saved`);
  await yes();
  check(await until(`location.search === '?paper=a4&copies=all' && /Threading charges/i.test(document.body.textContent)`, 15000), 'its paper, with its challan');
  await billing();
  check(await until(`document.querySelector('.cord-list tbody tr')?.cells[0].textContent === 'LABOUR'`), `the list calls it ${(await list())[0]?.[0]}`);

  // ---- Another state
  const far = (await api('/api/customers', 'POST', { name: 'Mysore Test Pumps', gstin: '', phone: '', state_code: '29', is_sez: false, credit_days: 30, address: 'Mysuru', opening_balance: '0', is_active: true })).data;
  await party(far.party_code);
  check(await page.run(`document.querySelector('.cstate').innerText.replace(/\\s+/g, ' ').includes('○ TN Sales ◉ Other State Sales')`), 'a party in Karnataka: Other State Sales');
  await mouse(box('refNo'));
  await put('my/5');
  await mouse(ITEM);
  await put(a.sku_code);
  await put('10');
  await enter();
  check((await value('igst')) === '18' && (await output('IGST Tax')) === '76.50' && (await page.run(`document.querySelector(${J(box('cgst'))}).disabled && document.querySelector(${J(box('sgst'))}).disabled && !document.querySelector(${J(box('igst'))}).disabled`)), `IGST ${await value('igst')}%: ${await output('IGST Tax')}`);
  check(await output('CGST Tax') === '0.00' && await output('SGST Tax') === '0.00', 'no local tax added to IGST');
  await alt('c');
  await asked('Clear this bill? It has not been saved.');
  await yes();
  await works(START);

  // ---- Seven lines, then 14 lakh
  await party('S001');
  for (let kg = 1; kg <= 7; kg += 1) {
    await mouse(box('refNo'));
    await typeOver(`s/${kg}`);
    await mouse(ITEM);
    await put(c.sku_code);
    await put(String(kg));
    await enter();
  }
  check(await gridIs(7) && (await page.run(`(() => { const seen = document.querySelector('.cord-scroll').getBoundingClientRect(); const last = document.querySelector('.cord-scroll tbody tr:last-child').getBoundingClientRect(); return last.top >= seen.top - 1 && last.bottom <= seen.bottom + 1; })()`)), 'seven lines: the grid scrolls to its newest');
  await put(b.sku_code);
  await put('10000');
  await enter();
  // By hand: 1 to 7 kg at 96 = 2,688 (GST 241.92, twice); 10,000 at 118.75 = 11,87,500 (GST 1,06,875, twice); 14,04,421.84, rounded.
  check((await total()) === '₹14,04,422.00', `₹14,04,422.00: ${await total()}`);
  await k.widths('lakhs', { sideways: true });

  // ---- StudFlow's own, behind the small button
  await mouse('.csi-more');
  check(await cursorOn('c-due') && (await page.run(`document.querySelector('.csi-extras').getBoundingClientRect().bottom <= document.querySelector('.classic-status').getBoundingClientRect().top + 1`)), 'Due date, packing, received, note: its boxes, in sight');
  await k.widths('extras', { sideways: true, tall: true });
  await mouse('#c-pack');
  await typeOver('150');
  check((await total()) === '₹14,04,599.00', `packing 150 and its GST: ${await total()}`);
  await mouse('.csi-more');
  check(await page.run(`!!document.querySelector('.csi-extras')`), 'it stays open while something is typed in it');
  await mouse('#c-pack');
  await typeOver('');
  check(await until(`!document.querySelector('.csi-extras')`), 'and goes when nothing is');

  // ---- Exit
  await sleep(800);
  await alt('x');
  check(await until(`location.pathname === '/home'`), 'Alt+X goes Home');
  await billing();
  check(await gridIs(8) && (await name()) === 'Siruvani Motors', 'and the bill being typed is still there');

  await k.phone('/billing');
  await k.fallback('/billing', 'Sales Invoice Entry');
});
