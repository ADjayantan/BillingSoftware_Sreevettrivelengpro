// Durga's Delivery Challan (specs/durga-order-plan.md, task 5) in a real Edge against the practice copy:
// Alt+T, D opens it; a DIRECT challan typed with the keyboard alone, saved, its question about printing;
// an ORDER challan from the party's Pending Details (double-click, Enter, or the item's code), never more
// than is pending; Find and Update; a challan that a bill has taken from; Delete with its reason; the three
// copies on paper; the vehicle; a job-work bill's own challan; the cloud away; every box whole from 1024 to
// 1536 px; a phone; Durga's own file missing; Exit asking. Pictures in pictures-classic/.
// Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-dc-check.mjs
import { APP, dayAfter, dmy, EDIT, eq, goodsKit, LINE_EDIT, NEW, START } from './goods-kit.mjs';

const k = await goodsKit(9461, 'dc');
const { page, check, until, alt, ctrlEnter, yes, no, del, down, up, press, enter, type, typeOver, put, mouse, setBox, api, box, PARTY, ITEM, at, cursorOn, value, text, output, number, said, saying, question, asked, working, works, grid, list, pending, heads, listed, options, find, party, picture, local, sleep } = k;

const FOUND = ['New', 'Find', 'Edit', 'Delete', 'Print', 'Cancel', 'Exit'];
const GONE = ['New', 'Find', 'Print', 'Cancel', 'Exit'];
const BILLS_OWN = ['New', 'Find', 'Delete', 'Print', 'Cancel', 'Exit'];
const saved = (words, no) => `Delivery Challan ${words} successfully. DC No. ${no}`;
const pendingOpen = () => page.run(`!!document.querySelector('.cord .cpend')`);
const opened = (no) => until(`document.querySelector('.cord output#g-no')?.textContent === ${JSON.stringify(no)}`);

await k.walk(async () => {
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const [year, month] = today.split('-').map(Number);
  const first = month >= 4 ? year : year - 1;
  const fy = `${String(first).slice(2)}-${String(first + 1).slice(2)}`;
  const DC = (n) => `DC/${fy}/${String(n).padStart(4, '0')}`;
  const product = async (name) => (await api(`/api/stud-items?q=${encodeURIComponent(name)}`)).data.rows.find((row) => (row.name ?? '').startsWith(name));
  const [a, b, d] = [await product('SS 304 Stud M12'), await product('SS 410 Pump Shaft'), await product('Plastic Bush')];
  const partyNamed = async (name) => (await api(`/api/customers?q=${encodeURIComponent(name)}`)).data.rows.find((row) => row.name === name);
  const kongu = await partyNamed('Kongu Pump Works');
  const murugan = await partyNamed('Murugan Engineering Works');
  const left = async (mode, who = kongu) => (await api(`/api/pending?party=${who.id}&mode=${mode}`)).data.rows;
  const kept = async () => (await api('/api/deliveries')).data.rows;
  const challan = async (n) => (await api(`/api/deliveries/${(await kept()).find((row) => row.dc_no === DC(n)).id}`)).data;
  /** A bill, as the Invoice sends it; the server says the total the first time. */
  const issue = async (over) => {
    const draft = { client_temp_id: `OFFLINE-${crypto.randomUUID()}`, bill_type: 'supply', invoice_date: today, due_date: dayAfter(today, 30), delivery: {}, expected_total_paise: 0, ...over };
    const refused = await api('/api/invoices/sync', 'POST', draft);
    const [, rupees, paise] = /₹([\d,]+)\.(\d\d)/.exec(refused.error?.message ?? '') ?? [];
    if (!rupees) throw new Error(JSON.stringify(refused));
    const made = await api('/api/invoices/sync', 'POST', { ...draft, expected_total_paise: Number(rupees.replace(/,/g, '')) * 100 + Number(paise) });
    if (made.error) throw new Error(JSON.stringify(made.error));
    return made.data;
  };
  const nine = dmy(dayAfter(today, -9));
  const eight = dmy(dayAfter(today, -8));
  const three = dmy(dayAfter(today, -3));

  // ---- From the menu: Start
  await page.go(`${APP}/home`, `document.querySelector('.classic-bar')`);
  await alt('t');
  await press('d', 'KeyD', 68);
  check(await until(`location.pathname === '/dispatch' && document.querySelector('.cord.cdc')`, 15000), 'Alt+T, D: the Delivery Challan');
  check(await cursorOn('party'), `the cursor starts in Party Code (${await at()})`);
  check(eq(await working(), START) && (await number()) === 'On Save' && (await value('date')) === today, `Start: ${(await working()).join(', ')}; No. "${await number()}", Date today`);
  check(await listed(['0003', '0002', '0001']), `the saved challans, the newest first: ${(await list()).map((r) => r[0]).join(' ')}`);
  check(eq((await list())[2], ['0001', dmy(dayAfter(today, -6)), 'K001', 'KONGU PUMP WORKS']), `a row: ${(await list())[2].join(' | ')}`);
  check((await heads('.cord-list th')) === 'DC No|Date|Code|Party Name' && (await heads('.cord-scroll th')) === 'Item Code|Item Description|Qty|Rate|Value|Unit|Ref.No|Ref. Date|Order Mode|HSN No|Order No|Order Date|Order Qty', "Durga's columns");
  check((await value('mode')) === 'DIRECT' && !(await pendingOpen()), 'Order Mode DIRECT, no Pending Details');

  // ---- A DIRECT challan with the keyboard alone
  await type('n001');
  await enter();
  check(await cursorOn('mode') && (await text('.cord .cdrop-name input')) === 'Noyyal Castings', `n001, Enter: ${await text('.cord .cdrop-name input')}; the cursor in Order Mode`);
  check(await works(NEW), `New: ${(await working()).join(', ')}`);
  await enter();
  check(await cursorOn('refNo'), 'then Ref No');
  await put('nc/77');
  await enter();
  check(await cursorOn('item') && (await value('refNo')) === 'NC/77', 'its date, then Item Code; the Ref No in capitals');
  await put(b.sku_code.toLowerCase());
  check(await cursorOn('quantity') && (await output('Unit')) === 'NOS' && (await output('HSN No')) === b.hsn_sac && (await value('rate')) === '118.75', `${b.sku_code}: Unit ${await output('Unit')}, HSN No. ${await output('HSN No')}, rate ${await value('rate')}`);
  await put('12');
  await enter();
  check(eq(await grid(), [[b.sku_code, b.name + ' · Full thread', '12', '118.75', '1,425.00', 'NOS', 'NC/77', dmy(today), 'DIRECT', b.hsn_sac, '', '', '']]), `in the grid: ${(await grid())[0]?.join(' | ')}`);
  check(await cursorOn('item'), 'the cursor back in Item Code');
  await enter();
  check(await cursorOn('alt-s'), `Enter on the empty Item Code is Finish: the cursor on Save (${await at()})`);
  await enter();
  check(await asked('Are you Sure To Save'), `"${await question()}"`);
  await yes();
  check(await asked('Do You want to Print This Report') && (await saying(saved('Saved', '0004'))), `saved, and: "${await question()}"`);
  await no();
  check(await works(START) && (await cursorOn('alt-n')) && (await said()) === saved('Saved', '0004'), `No: Start again, "${await said()}"`);
  check(await listed(['0004', '0003', '0002', '0001']), 'the list has it');
  const direct = await challan(4);
  check(direct.delivery.dc_no === DC(4) && direct.lines[0].order_item_id === null && direct.bill === null, `the cloud keeps ${direct.delivery.dc_no}, no bill`);

  // ---- ORDER: the party's Pending Details
  await party('K001');
  await cursorOn('mode');
  await down();
  check((await value('mode')) === 'ORDER' && (await until(`document.querySelectorAll('.cord .cpend tbody tr').length === 3`)), 'the arrow chooses ORDER: Pending Details over the grid');
  check((await heads('.cord .cpend th')) === 'No|Date|Item Code|Description|Qty|Pending|Rate|Unit|Order No', "Durga's columns");
  check(eq(await pending(), [
    ['PO/1187', nine, a.sku_code, a.name, '500', '350', '42.00', 'NOS', '0001'],
    ['PO/1187', nine, b.sku_code, b.name, '200', '200', '118.00', 'NOS', '0001'],
    ['PO/1203', dmy(dayAfter(today, -4)), d.sku_code, d.name, '1000', '1000', '6.00', 'NOS', '0002'],
  ]), `what is pending (150 of the 500 went on ${DC(1)}): ${(await pending()).map((r) => r.join(' | ')).join(' // ')}`);
  await picture('dc-pending-1366');
  await mouse('.cord .cpend tbody tr:nth-child(1)', 2);
  check(await cursorOn('quantity') && eq([await text(ITEM), await value('quantity'), await value('rate'), await value('refNo'), await value('refDate')], [a.sku_code, '350', '42.00', 'PO/1187', dayAfter(today, -9)]), `a double-click takes it: ${await text(ITEM)}, ${await value('quantity')} at ${await value('rate')}, ${await value('refNo')}`);
  await put('351');
  await enter();
  check(await saying('Quantity is Higher than Pending Quantity') && (await cursorOn('quantity')), `351: "${await said()}"`);
  await put('100');
  await enter();
  check(eq(await grid(), [[a.sku_code, a.name, '100', '42.00', '4,200.00', 'NOS', 'PO/1187', nine, 'ORDER', a.hsn_sac, '0001', eight, '500']]), `100 of them: ${(await grid())[0]?.join(' | ')}`);
  check((await pending()).length === 2 && (await cursorOn('pending-1')), `Pending Details has the rest, the cursor on the next (${await at()})`);
  await enter();
  check(await cursorOn('quantity') && (await text(ITEM)) === b.sku_code && (await value('quantity')) === '200', `Enter takes that one: ${await text(ITEM)}, ${await value('quantity')}`);
  await enter();
  await enter();
  check((await grid()).length === 2 && (await cursorOn('pending-1')), 'Enter, Enter: in the grid');
  await alt('h');
  check(!(await pendingOpen()) && (await cursorOn('alt-s')), `Alt+H, Finish: Pending Details shut, the cursor on Save (${await at()})`);
  await k.widths('order', { sideways: true });
  await ctrlEnter();
  await asked('Are you Sure To Save');
  await yes();
  check(await asked('Do You want to Print This Report') && (await said()) === saved('Saved', '0005'), `saved: "${await said()}"`);
  await no();
  check(eq((await left('ORDER')).map((row) => [row.item_code, row.pending]), [[a.sku_code, '250'], [d.sku_code, '1000']]), `the order waits for the rest: ${(await left('ORDER')).map((row) => `${row.item_code} ${row.pending}`).join(', ')}`);
  check(eq((await left('DC')).filter((row) => row.doc_no === DC(5)).map((row) => [row.item_code, row.pending]), [[a.sku_code, '100'], [b.sku_code, '200']]), 'and the bill for what went');

  // ---- An order's item by its Ref No and code; what Durga refuses
  await party('K001');
  await down();
  await until(`document.querySelectorAll('.cord .cpend tbody tr').length === 2`);
  await enter();
  check(eq(await page.run(`[...document.querySelectorAll('#g-refs option')].map((o) => o.value)`), ['PO/1187', 'PO/1203']), 'Ref No offers the two pending');
  await put('po/1203');
  await enter();
  await mouse(ITEM);
  check(await until(`document.querySelectorAll('.cord [role="option"]').length === 1`) && (await options())[0] === d.sku_code, `Item Code offers only that order's items: ${(await options()).join(', ')}`);
  await put(d.sku_code.toLowerCase());
  check(await cursorOn('quantity') && (await value('quantity')) === '1000' && (await value('rate')) === '6.00', `taken: ${await value('quantity')} at ${await value('rate')}`);
  await mouse(box('refNo'));
  await typeOver('PO/1');
  check((await text(ITEM)) === '' && (await value('quantity')) === '', 'another Ref No: that line goes');
  await mouse(box('rate'));
  await enter();
  check(await saying('Ref No not found in Pending Purchase Order list') && (await cursorOn('refNo')), `nobody's Ref No: "${await said()}"`);
  await typeOver('');
  await mouse(box('rate'));
  await enter();
  check(await saying('Enter Ref Number for this Entry') && (await cursorOn('refNo')), `none: "${await said()}"`);
  await put('PO/1203');
  await mouse(ITEM);
  await type(a.sku_code);
  await sleep(300);
  await mouse(box('rate'));
  await enter();
  check(await saying('Check Item Code for this Order') && (await cursorOn('item')), `an item of another order: "${await said()}"`);

  // ---- DIRECT and ORDER on one challan; another party
  await mouse('.cord .cpend tbody tr:nth-child(1)', 2);
  await put('10');
  await enter();
  await mouse(box('mode'));
  await page.key('Escape');
  await setBox(box('mode'), 'DIRECT');
  check(!(await pendingOpen()) && (await text(ITEM)) === '' && (await value('refNo')) === 'PO/1187', 'DIRECT again: Pending Details shut, the Ref No kept');
  await mouse(ITEM);
  await put(a.sku_code);
  await put('7');
  await enter();
  check(eq((await grid()).map((r) => [r[0], r[2], r[8]]), [[a.sku_code, '10', 'ORDER'], [a.sku_code, '7', 'DIRECT']]), 'the same item DIRECT beside its order');
  await party('A001');
  check(eq((await grid()).map((r) => r[8]), ['DIRECT']) && (await said()) === 'The items of the other party’s order are taken off', `another party: "${await said()}"`);
  await cursorOn('mode');
  await down();
  check(await until(`document.querySelector('.cord .cpend .cnote')?.textContent === 'No Pending Purchase Orders'`), 'a party with no order: "No Pending Purchase Orders"');
  await mouse(box('rate'));
  await enter();
  check(await saying('No Pending Purchase Orders') && (await cursorOn('mode')), `and Enter says so too: "${await said()}"`);
  await alt('c');
  check(await asked('Clear this challan? It has not been saved.'), `Cancel asks: "${await question()}"`);
  await yes();
  check(await works(START), 'Yes: Start');

  // ---- Find, Edit, Update
  await find('');
  check(await saying('Enter DC No'), `Find, Enter with nothing typed: "${await said()}"`);
  await type('99');
  await enter();
  check(await saying('No challan has this number'), `"99": "${await said()}"`);
  await find('noyyal');
  check(await listed(['0004', '0002']) && (await cursorOn('row-0004')), `"noyyal": ${(await list()).map((r) => r[0]).join(' ')}`);
  await find('5');
  check(await opened('0005') && (await saying(`Found ${DC(5)}. Press Edit to change it`)), `"5": "${await said()}"`);
  check(eq(await working(), FOUND) && (await cursorOn('alt-e')), `Found: ${(await working()).join(', ')}`);
  check(eq((await grid()).map((r) => [r[0], r[2], r[8], r[10], r[12]]), [[a.sku_code, '100', 'ORDER', '0001', '500'], [b.sku_code, '200', 'ORDER', '0001', '200']]), 'its lines, with their order');
  await mouse('.cord-scroll tbody tr:nth-child(1)', 2);
  check(await saying('Item Modification only in Edit Mode. Click Edit'), `a double-click on an item: "${await said()}"`);
  await alt('e');
  check(eq(await working(), EDIT) && (await cursorOn('item')) && (await page.run(`document.querySelector('${PARTY}').disabled && document.querySelector('${box('date')}').disabled`)), `Alt+E: ${(await working()).join(', ')}; the party and the date stay`);
  await mouse('.cord-scroll tbody tr:nth-child(1)', 2);
  check(eq(await working(), LINE_EDIT) && (await value('mode')) === 'ORDER', `a line in the entry row: ${(await working()).join(', ')}`);
  check(await until(`document.querySelectorAll('.cord .cpend tbody tr').length === 2`) && (await pending())[0][5] === '350', `its own 100 count as pending: ${(await pending())[0]?.join(' | ')}`);
  await put('351');
  await enter();
  check(await saying('Quantity is Higher than Pending Quantity'), `351: "${await said()}"`);
  await put('120');
  await alt('u');
  check((await grid())[0][2] === '120', 'Alt+U: 120, in its place');
  await alt('h');
  await alt('u');
  check(await asked('Are you Sure To Update'), `Alt+U: "${await question()}"`);
  await yes();
  check(await saying(saved('Modified', '0005')) && (await works(START)) && (await question()) === '', `"${await said()}", no question about printing`);
  check((await challan(5)).lines[0].quantity.startsWith('120') && (await left('ORDER'))[0].pending === '230', 'the cloud has it, and the order 230 pending');

  // ---- A challan a bill has taken from
  const [line] = (await left('DC')).filter((row) => row.doc_no === DC(5));
  const bill = await issue({
    customer_id: kongu.id,
    lines: [{ stud_item_id: a.id, description: a.name, hsn_sac: a.hsn_sac, billing_unit: 'pcs', quantity: '50', rate: '42.00', gst_rate: '18', order_mode: 'DC', source_id: line.source_id, ref_no: 'PO/1187', ref_date: dayAfter(today, -9) }],
  });
  await find('5');
  await opened('0005');
  await alt('e');
  await mouse('.cord-scroll tbody tr:nth-child(1)', 2);
  await put('40');
  await alt('u');
  await alt('h');
  await alt('u');
  await yes();
  check(await saying('Delivery Challan Not Modified. A bill has more of this challan already'), `fewer than its bill has: "${await said()}"`);
  await mouse('.cord-scroll tbody tr:nth-child(1)');
  await del();
  await alt('u');
  await yes();
  check(await saying('Delivery Challan Not Modified. A line that is on a bill stays on its challan'), `that line taken away: "${await said()}"`);
  await alt('c');
  await yes();
  await works(FOUND);
  await alt('d');
  check(await asked('Are you Sure To Cancel This Challan. The number stays') && (await at()) === 'Why is it cancelled?', `Alt+D: "${await question()}", the cursor in "${await at()}"`);
  await type('no');
  await enter();
  check((await question()) !== '', 'two letters are no reason');
  await type('t needed');
  await enter();
  check(await saying(`Delivery Challan Not Deleted. ${bill.invoice_no} bills this challan: cancel that bill first`), `"${await said()}"`);

  // ---- Delete
  await find('4');
  await opened('0004');
  await alt('d');
  await asked('Are you Sure To Cancel This Challan. The number stays');
  await page.key('Escape');
  check(await saying('Delivery Challan Not Deleted') && (await question()) === '', `Escape: "${await said()}"`);
  await alt('d');
  await type('Typed for the wrong party');
  await picture('dc-delete-1366');
  await enter();
  check(await saying('Delivery Challan Cancelled successfully') && (await works(START)), `"${await said()}"`);
  check(await until(`[...document.querySelectorAll('.cord-list tr.cgone')].map((r) => r.cells[0].textContent).join() === '0004'`), 'the list strikes it through');
  await find('4');
  check(await opened('0004') && (await saying(`Found ${DC(4)}. It is cancelled: Typed for the wrong party`)), `found again: "${await said()}"`);
  check(eq(await working(), GONE) && (await cursorOn('alt-p')), `it only prints: ${(await working()).join(', ')}`);

  // ---- Print: three copies on A4
  await alt('p');
  check(await until(`/^.invoices.[0-9a-f-]{36}.print$/.test(location.pathname) && location.search === '?challan=1&paper=a4&copies=all' && /cancelled/i.test(document.body.textContent)`, 15000), 'Alt+P: its paper, CANCELLED on it');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cord.cdc')`);
  await find('5');
  await opened('0005');
  await alt('p');
  const copies = `(() => { const t = document.body.textContent.toLowerCase(); return ['original for consignee', 'duplicate for transporter', 'triplicate for consigner', ${JSON.stringify(DC(5).toLowerCase())}].every((w) => t.includes(w)) && !t.includes('original for recipient'); })()`;
  check(await until(copies, 15000), 'Original for Consignee, Duplicate for Transporter, Triplicate for Consigner; no bill');
  await picture('dc-print-a4');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cord.cdc')`);

  // ---- The vehicle, and where the goods are: StudFlow's own, behind a small button
  await find('5');
  await opened('0005');
  await mouse('.cord .csmall');
  check(await until(`document.querySelector('.cdd')`) && (await value('status')) === 'pending', 'Vehicle, where it is: the boxes, in the place of the list');
  await setBox(box('vehicle'), 'tn');
  await mouse('.cdd .csmall');
  check((await said()) === 'Vehicle number looks like TN38AB1234' && (await cursorOn('vehicle')), `a short vehicle number: "${await said()}"`);
  await typeOver('tn 38 ab 1234');
  await enter();
  check(await cursorOn('driver'), `Enter: the next box (${await at()})`);
  await put('Selvam');
  await enter();
  await enter();
  check(await cursorOn('step-pending'), `and where it is (${await at()})`);
  await down();
  await down();
  await k.widths('vehicle', { sideways: true });
  await page.run(`document.querySelector('.cdd input[name="dd-step"]:checked').focus()`);
  await enter();
  check(await saying('Dispatch Details saved'), `Enter saves: "${await said()}"`);
  const sent = (await challan(5)).delivery;
  check(sent.vehicle_no === 'TN38AB1234' && sent.driver_name === 'Selvam' && sent.status === 'dispatched' && sent.dc_no === DC(5), `the cloud: ${sent.vehicle_no}, ${sent.driver_name}, ${sent.status}`);
  await mouse('.cdd .csmall');
  check(await saying('Nothing was changed'), `again: "${await said()}"`);

  // ---- A job-work bill's own challan is only shown
  const [lot] = (await api(`/api/job-work?customer_id=${murugan.id}&open=true`)).data.rows;
  const job = await issue({
    bill_type: 'job_work', customer_id: murugan.id,
    lines: [{ stud_item_id: null, description: 'Threading charges', hsn_sac: '998873', billing_unit: 'kg', quantity: '100', rate: '12.00', gst_rate: '18' }],
    returns: [{ lot_id: lot.id, pieces: 400, returned_weight_kg: '98', scrap_weight_kg: '2', declared_value: '9000.00', goods_description: 'Threaded studs' }],
  });
  await find('6');
  check(await opened('0006') && (await saying(`Found ${DC(6)}. Its items are changed in bill ${job.invoice_no}`)), `"${await said()}"`);
  check(eq(await working(), BILLS_OWN), `Edit is grey: ${(await working()).join(', ')}`);
  await alt('d');
  check(await asked(`A challan is cancelled with its bill. Open bill ${job.invoice_no} to cancel it?`), `Alt+D: "${await question()}"`);
  await no();
  await alt('d');
  await yes();
  check(await until(`location.pathname === ${JSON.stringify(`/invoices/${job.invoice_id}`)}`, 15000), 'Yes: its bill');
  await page.go(`${APP}/dispatch`, `document.querySelector('.cord.cdc')`);

  // ---- The cloud away
  await party('A001');
  await enter();
  await put('by phone');
  await enter();
  await put(d.sku_code);
  await put('5');
  await enter();
  await local('down');
  await alt('s');
  await yes();
  check(await saying('Delivery Challan Not Saved. The Delivery Challan needs the internet') && (await grid()).length === 1, `the cloud is down: "${await said()}", nothing lost`);
  await local('up');
  await setBox(box('date'), dayAfter(today, -32));
  await alt('s');
  check(await saying('A challan is dated today or up to 31 days back') && (await cursorOn('date')), `32 days back: "${await said()}"`);
  await setBox(box('date'), dayAfter(today, 1));
  await alt('s');
  check(await saying('The DC Date cannot be after today'), `tomorrow: "${await said()}"`);

  // ---- Exit asks
  await alt('x');
  check(await asked('Clear this challan? It has not been saved.'), `Alt+X asks: "${await question()}"`);
  await no();
  check((await grid()).length === 1, 'No: it stays');
  await alt('x');
  await yes();
  check(await until(`location.pathname === '/home'`), 'Yes: Home');

  await k.phone('/dispatch');
  await k.fallback('/dispatch', 'cfinish');
});
