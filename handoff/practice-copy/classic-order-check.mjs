// Durga's Purchase Order (specs/durga-order-plan.md, task 4) in a real Edge against the practice copy:
// Alt+T, O opens it; an order typed with the keyboard alone (Ref No, item, quantity, rate, Durga's
// sentences, Tax Details, Save); a party of another state; Find, a line changed with the aqua buttons and
// with the Delete key, Update; an order that is partly on a challan keeps what the challan has; Delete;
// the cloud away; every box whole from 1024 to 1536 px; a phone; Durga's own file missing; Exit asking.
// Pictures in pictures-classic/.
// Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-order-check.mjs
import { APP, dayAfter, dmy, EDIT, eq, goodsKit, LINE_EDIT, LINE_NEW, NEW, START } from './goods-kit.mjs';

const k = await goodsKit(9471, 'order');
const { page, check, until, alt, ctrlEnter, yes, no, del, press, enter, type, typeOver, put, mouse, setBox, api, box, PARTY, ITEM, at, cursorOn, value, text, output, number, said, saying, question, asked, working, works, grid, list, heads, listed, options, find, party, picture, local } = k;

const FOUND = ['New', 'Find', 'Edit', 'Delete', 'Cancel', 'Exit'];
const saved = (words, no) => `Purchase Order ${words} successfully. Order No. ${no}`;
const taxes = async () => [await value('discount'), await value('cgst'), await value('sgst'), await value('igst'), await value('other')];
const figures = async () => ({
  gross: await output('Grand Total'), discount: await output('Discount amount'), taxable: await output('Taxable Amount'),
  cgst: await output('CGST amount'), sgst: await output('SGST amount'), igst: await output('IGST amount'), off: await output('Rounded Off'), net: await output('Net Amount'),
});
const taxOpen = () => page.run(`!!document.querySelector('.cord [aria-label="Tax Details"]')`);

await k.walk(async () => {
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const [year, month] = today.split('-').map(Number);
  const first = month >= 4 ? year : year - 1;
  const ORD = (n) => `ORD/${String(first).slice(2)}-${String(first + 1).slice(2)}/${String(n).padStart(4, '0')}`;
  const product = async (name) => (await api(`/api/stud-items?q=${encodeURIComponent(name)}`)).data.rows.find((row) => (row.name ?? '').startsWith(name));
  const [a, b, c, d] = [await product('SS 304 Stud M12'), await product('SS 410 Pump Shaft'), await product('MS Stud M10'), await product('Plastic Bush')];
  const orders = async () => (await api('/api/orders')).data.rows;

  // ---- From the menu: Start
  await page.go(`${APP}/home`, `document.querySelector('.classic-bar')`);
  await alt('t');
  await press('o', 'KeyO', 79);
  check(await until(`location.pathname === '/orders' && document.querySelector('.cord')`, 15000), 'Alt+T, O: the Purchase Order');
  check(await cursorOn('party'), `the cursor starts in Party Code (${await at()})`);
  check(eq(await working(), START) && (await number()) === 'On Save', `Start: ${(await working()).join(', ')}; Order Number "${await number()}"`);
  check((await value('date')) === today, `Order Date is today, ${await value('date')}`);
  check(await listed(['0003', '0002', '0001']), `the saved orders, the newest first: ${(await list()).map((r) => r[0]).join(' ')}`);
  check(eq((await list())[0], ['0003', dmy(dayAfter(today, -2)), 'B001', 'BHARAT FASTENERS PVT LTD', '10,625.00', '12,538.00']), `a row: ${(await list())[0].join(' | ')}`);
  check((await heads('.cord-list th')) === 'Ord No|Date|Code|Party Name|Grand Total|Net Amount' && (await heads('.cord-scroll th')) === 'Item Code|Item Description|Qty|Rate|Value|Unit|Ref.No|Ref. Date', "Durga's columns");

  // ---- An order with the keyboard alone
  await type('k001');
  await enter();
  check(await cursorOn('refNo') && (await text('.cord .cdrop-name input')) === 'Kongu Pump Works' && (await text(PARTY)) === 'K001', `k001, Enter: ${await text('.cord .cdrop-name input')}; the cursor in Ref No`);
  check(await works(NEW), `New: ${(await working()).join(', ')}`);
  await put('po/77');
  check((await value('refNo')) === 'PO/77' && (await cursorOn('refDate')), `the Ref No in capitals, ${await value('refNo')}; then its date`);
  await enter();
  check(await cursorOn('item'), 'then Item Code');
  await type('no such thing');
  await enter();
  await mouse(box('rate'));
  await put('1');
  check(await saying('Check Item Code or Item Description') && (await cursorOn('item')) && (await grid()).length === 0, `an item nobody has: "${await said()}"`);
  await put(a.sku_code.toLowerCase());
  check(await cursorOn('quantity') && (await text('.cge-desc input')) === a.name && (await value('rate')) === '42.50', `${a.sku_code}: "${await text('.cge-desc input')}" at ${await value('rate')}, the cursor in Qty`);
  await put('100');
  check(await cursorOn('rate'), 'then Rate');
  await enter();
  check(eq(await grid(), [[a.sku_code, a.name, '100', '42.50', '4,250.00', 'NOS', 'PO/77', dmy(today)]]), `Enter puts it in the grid: ${(await grid())[0]?.join(' | ')}`);
  check(await cursorOn('item') && (await value('refNo')) === 'PO/77', 'the cursor back in Item Code, the Ref No kept for the next');

  // ---- What Durga refuses
  await put(a.sku_code);
  await put('5');
  await enter();
  check(await saying('Selected Item Already added') && (await cursorOn('item')), `the same item twice: "${await said()}"`);
  await put(b.sku_code);
  check(await cursorOn('quantity') && (await value('rate')) === '118.75', 'another item over it, with its own rate');
  await put('2.5');
  await enter();
  check(await saying('Pieces must be whole') && (await cursorOn('quantity')), `half a piece: "${await said()}"`);
  await put('');
  await enter();
  check(await saying('Enter Order Quantity') && (await cursorOn('quantity')), `no quantity: "${await said()}"`);
  await put('40');
  await put('118.755');
  check(await saying('A rate has at most 2 decimals, like 42.50') && (await cursorOn('rate')), `a rate finer than a paisa: "${await said()}"`);
  await put('');
  check(await saying('Enter Rate') && (await cursorOn('rate')), `no rate: "${await said()}"`);
  await put('118.75');
  check((await grid()).length === 2 && (await said()) === '', 'the second item in the grid, nothing said');
  await put(c.sku_code);
  await put('12.5');
  await enter();
  check(eq((await grid())[2], [c.sku_code, c.name + ' · Full thread', '12.5', '96.00', '1,200.00', 'KGS', 'PO/77', dmy(today)]), `one sold by the kilo: ${(await grid())[2]?.join(' | ')}`);

  // ---- A line changed before Save: the aqua buttons, the Delete key
  await mouse('.cord-scroll tbody tr:nth-child(2)', 2);
  check(await cursorOn('quantity') && (await value('quantity')) === '40', `a double-click brings a line back: ${await value('quantity')}`);
  check(await works(LINE_NEW), `the aqua Update and Delete beside Save: ${(await working()).join(', ')}`);
  check((await page.run(`[...document.querySelectorAll('.cord .cbtn-item')].map((el) => getComputedStyle(el).backgroundColor).join('|')`)).split('|').every((colour) => colour === 'rgb(0, 255, 255)'), 'and they are aqua');
  await put('50');
  await enter();
  check((await grid())[1]?.[2] === '50' && (await grid()).length === 3, 'Enter on its Rate puts it back in its place');
  await mouse('.cord-scroll tbody tr:nth-child(2)', 2);
  await typeOver('40');
  await alt('u');
  check((await grid())[1]?.[2] === '40' && (await works(NEW)), 'Alt+U, the aqua Update, too');
  await mouse('.cord-scroll tbody tr:nth-child(3)', 2);
  await alt('d');
  check((await grid()).length === 2 && (await works(NEW)), 'Alt+D, the aqua Delete, takes it away');
  await mouse('.cord-scroll tbody tr:nth-child(2)');
  check(await cursorOn('line-2'), `a click chooses a row (${await at()})`);
  await del();
  check((await grid()).length === 1 && (await cursorOn('item')), 'the Delete key takes a row away');
  for (const [item, quantity] of [[b, '40'], [c, '12.5']]) {
    await put(item.sku_code);
    await put(quantity);
    await enter();
  }
  check((await grid()).length === 3, 'three items again');

  // ---- Tax Details
  check(!(await taxOpen()), 'the saved orders are below');
  await enter();
  check(await cursorOn('discount') && (await taxOpen()), 'Enter on the empty Item Code: Tax Details in their place, the cursor in Discount');
  check(eq(await taxes(), ['', '9', '9', '0', '']), `a Tamil Nadu party: CGST ${await value('cgst')}, SGST ${await value('sgst')}, IGST ${await value('igst')}`);
  check(eq(await figures(), { gross: '10,200.00', discount: '0.00', taxable: '10,200.00', cgst: '918.00', sgst: '918.00', igst: '0.00', off: '0.00', net: '12,036.00' }), `worked out: ${JSON.stringify(await figures())}`);
  await picture('order-tax-1366');
  await type('5');
  check(eq(await figures(), { gross: '10,200.00', discount: '510.00', taxable: '9,690.00', cgst: '872.10', sgst: '872.10', igst: '0.00', off: '-0.20', net: '11,434.00' }), `5% off: ${JSON.stringify(await figures())}`);
  await enter();
  const way = [await at()];
  for (let i = 0; i < 4; i += 1) {
    await enter();
    way.push(await at());
  }
  check(eq(way, ['cgst', 'sgst', 'igst', 'other', 'alt-s']), `Enter from box to box, then Save: ${way.join(' ')}`);
  await enter();
  check(await asked('Are you Sure To Save'), `Enter on Save: "${await question()}"`);
  await no();
  check(await saying('Purchase Order Not Saved') && (await grid()).length === 3 && (await orders()).length === 3, `No: "${await said()}", all still there`);
  await ctrlEnter();
  check(await asked('Are you Sure To Save'), 'Ctrl+Enter asks too');
  await yes();
  check(await saying(saved('Saved', '0004')), `Yes: "${await said()}"`);
  check(await works(START) && (await cursorOn('alt-n')) && (await grid()).length === 0 && (await question()) === '', 'Start again, the cursor on New; nothing to print is asked');
  check(await listed(['0004', '0003', '0002', '0001']) && eq((await list())[0], ['0004', dmy(today), 'K001', 'KONGU PUMP WORKS', '10,200.00', '11,434.00']), `the list has it: ${(await list())[0]?.join(' | ')}`);

  // ---- Save before the Tax Details were looked at; a party of another state
  await party('B001');
  await mouse(ITEM);
  await put(a.sku_code);
  await put('10');
  await enter();
  check(await saying('Enter Refno For this Entry') && (await cursorOn('refNo')), `an item without a Ref No: "${await said()}"`);
  await type('by phone');
  await alt('s');
  check(await saying('Tax Details not Entered. Click Tax Button') && (await taxOpen()) && (await cursorOn('discount')), `Save too soon: "${await said()}", and they open`);
  check((await grid())[0]?.[6] === 'BY PHONE', 'what stood in the entry row went to the grid');
  check(eq(await taxes(), ['', '0', '0', '18', '']) && (await figures()).igst === '76.50', `a party of Karnataka: IGST ${await value('igst')}%, ${(await figures()).igst}`);
  await alt('s');
  check(await asked('Are you Sure To Save'), 'and now Save asks');
  await no();

  // ---- The cloud away
  await local('down');
  await alt('s');
  await yes();
  check(await saying('Purchase Order Not Saved. Purchase Order needs the internet'), `the cloud is down: "${await said()}"`);
  check((await grid()).length === 1 && (await works(NEW)), 'nothing is lost');
  await local('up');
  await alt('s');
  await yes();
  check(await saying(saved('Saved', '0005')), `back again: "${await said()}"`);

  // ---- Find
  await find('');
  check(await saying('Enter Order No'), `Find, Enter with nothing typed: "${await said()}"`);
  await type('99');
  await enter();
  check(await saying('No order has this number') && (await listed([])), `"99": "${await said()}"`);
  await find('kongu');
  check(await listed(['0004', '0002', '0001']) && (await cursorOn('row-0004')), `"kongu": the list has that party's, the cursor on the first (${(await list()).map((r) => r[0]).join(' ')})`);
  await press('ArrowDown', 'ArrowDown', 40);
  await press('ArrowDown', 'ArrowDown', 40);
  check(await cursorOn('row-0001'), 'the arrows go down it');
  await enter();
  check(await until(`document.querySelector('.cord output#g-no')?.textContent === '0001'`) && (await saying(`Found ${ORD(1)}. Press Edit to change it`)), `Enter opens it: "${await said()}"`);
  check(eq(await working(), FOUND) && (await cursorOn('alt-e')), `Found: ${(await working()).join(', ')}; the cursor on Edit`);
  check(eq(await grid(), [
    [a.sku_code, a.name, '500', '42.00', '21,000.00', 'NOS', 'PO/1187', dmy(dayAfter(today, -9))],
    [b.sku_code, b.name, '200', '118.00', '23,600.00', 'NOS', 'PO/1187', dmy(dayAfter(today, -9))],
  ]), `its items: ${(await grid()).map((r) => r.join(' | ')).join(' // ')}`);
  check((await taxOpen()) && (await figures()).net === '52,628.00' && (await text(PARTY)) === 'K001', `its party and figures: ${await text(PARTY)}, ${(await figures()).net}`);
  check(await page.run(`[...document.querySelectorAll('.cord-left input, .cord .cinv-left input, .cord .ctax input')].every((el) => el.disabled)`), 'shown, not open for change');
  await mouse('.cord-scroll tbody tr:nth-child(1)', 2);
  check((await said()).startsWith('Edit is not Activated'), `a double-click on an item: "${await said()}"`);
  await k.widths('found');

  // ---- Edit: an order that is partly on a challan (150 of the 500)
  await alt('e');
  check(await saying(`Editing ${ORD(1)}: number, date and party stay. Double-click a row to change it`) && (await cursorOn('item')), `Alt+E: "${await said()}"`);
  check(eq(await working(), EDIT) && (await page.run(`document.querySelector('${PARTY}').disabled && document.querySelector('${box('date')}').disabled`)), `${(await working()).join(', ')}; the party and the date stay shut`);
  await mouse('.cord-scroll tbody tr:nth-child(1)', 2);
  check(eq(await working(), LINE_EDIT), `a line back in the entry row: ${(await working()).join(', ')}`);
  await typeOver('100');
  await alt('u');
  check((await grid())[0]?.[2] === '100' && eq(await working(), EDIT), 'Alt+U: the line first');
  await alt('u');
  check(await asked('Are you Sure To Update'), `Alt+U again: "${await question()}"`);
  await no();
  check(await saying('Purchase Order Not Modified'), `No: "${await said()}"`);
  await alt('u');
  await yes();
  check(await saying('Purchase Order Not Modified. This order has more on challans and bills already'), `fewer than the challan has: "${await said()}"`);
  check(eq(await working(), EDIT) && (await grid())[0]?.[2] === '100', 'still in Edit');
  await mouse('.cord-scroll tbody tr:nth-child(1)');
  await del();
  await alt('u');
  await yes();
  check(await saying('Purchase Order Not Modified. A line that is on a challan or a bill stays on its order'), `that line taken away: "${await said()}"`);
  await alt('c');
  check(await asked('Clear this order? It has not been saved.'), `Cancel asks: "${await question()}"`);
  await yes();
  check((await grid()).length === 2 && eq(await working(), FOUND), 'Yes: the order as it is kept');
  await alt('e');
  await mouse('.cord-scroll tbody tr:nth-child(1)', 2);
  await put('600');
  await enter();
  await alt('t');
  await put('2.5');
  await alt('u');
  await yes();
  check(await saying(saved('Modified', '0001')) && (await works(START)), `600, with 2.5% off: "${await said()}"`);
  check(await until(`[...document.querySelectorAll('.cord-list tbody tr')].some((r) => r.cells[0].textContent === '0001' && r.cells[4].textContent === '48,800.00' && r.cells[5].textContent === '56,144.00')`), `the list shows it: ${(await list()).find((r) => r[0] === '0001')?.join(' | ')}`);

  // ---- Delete
  await find('1');
  await cursorOn('alt-e');
  check((await value('discount')) === '2.5' && (await grid())[0]?.[2] === '600', 'found again as kept');
  await alt('d');
  check(await asked('Are you Sure Delete This Entry'), `Alt+D: "${await question()}"`);
  await yes();
  check(await saying('Purchase Order Not Deleted. This order is on a challan or a bill'), `an order in use: "${await said()}"`);
  await find('4');
  await cursorOn('alt-e');
  await alt('d');
  await no();
  check(await saying('Purchase Order Not Deleted'), `No: "${await said()}"`);
  await alt('d');
  await yes();
  check(await saying('Purchase Order Deleted successfully') && (await listed(['0005', '0003', '0002', '0001'])), `Yes: "${await said()}"; the list: ${(await list()).map((r) => r[0]).join(' ')}`);

  // ---- The party list at the right; a long order on every width
  await mouse('.cord .cparties tbody tr:nth-child(1)', 2);
  check(await cursorOn('refNo') && (await text(PARTY)) === 'A001', `a double-click there chooses the party: ${await text(PARTY)}`);
  await put('PO/26-27/ENGG/000145');
  await enter();
  for (const item of [a, b, c, d]) {
    await put(item.sku_code);
    await put(item === c ? '12345.125' : '10000');
    await enter();
  }
  check((await grid()).length === 4, 'four items with long names');
  await k.widths('typed');
  await alt('t');
  await cursorOn('discount');
  await type('12.25');
  await k.widths('tax');
  await mouse(`.cord .cdrop-name input`);
  check(await until(`document.querySelectorAll('.cord [role="option"]').length === 8`), `a click on Party Name lists every party: ${(await options()).length}`);
  await picture('order-parties-1366');
  await page.key('Escape');
  await mouse(ITEM);
  check(await until(`document.querySelectorAll('.cord [role="option"]').length === 5`), `a click on Item Code lists the items: ${(await options()).join(' / ')}`);
  await page.key('Escape');

  // ---- Alt+N, Exit: what was typed is not dropped without asking
  await alt('n');
  check(await asked('Clear this order? It has not been saved.'), `Alt+N asks: "${await question()}"`);
  await no();
  await alt('x');
  check(await asked('Clear this order? It has not been saved.'), 'Alt+X asks too');
  await no();
  check((await page.run('location.pathname')) === '/orders' && (await grid()).length === 4, 'No: it stays');
  await alt('x');
  await yes();
  check(await until(`location.pathname === '/home'`), 'Yes: Home');

  // ---- The date
  await page.go(`${APP}/orders`, `document.querySelector('.cord')`);
  await cursorOn('party');
  await party('S001');
  await setBox(box('date'), dayAfter(today, 1));
  await mouse(box('refNo'));
  await put('PO/1');
  await enter();
  await put(a.sku_code);
  await put('1');
  await enter();
  await alt('t');
  await alt('s');
  check(await saying('The Order Date cannot be after today') && (await cursorOn('date')), `tomorrow: "${await said()}"`);

  await k.phone('/orders');
  await k.fallback('/orders', 'cge-ref');
});
