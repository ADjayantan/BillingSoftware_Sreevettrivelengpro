// Durga's reports (specs/durga-report-plan.md, tasks 6 and 7) in a real Edge against the practice copy.
// Durga's menus open every report by the keyboard alone (Alt+R for Master - Report, Alt+R again for
// Transaction - Reports, the submenus by their letters), and each shows its own Classic screen: its band
// or plain window, its title, its boxes and its buttons. Then each report is shown and its pages hold the
// practice database's own figures (/local/sql): the Sales Register by Enter alone, by party name, with a
// cancelled bill and with nothing to show; Durga's sentences, the cursor on the box at fault; Print as it
// prints (print media: only the sheets, A4, none of the frame; the PDF has as many pages as sheets) and
// after the boxes changed; Payment Pending for all and for ticked parties, and its PDF button; every box
// whole and none over another from 1024 to 1536 px; a phone; Durga's own file missing (her one line); Exit.
// Pictures in pictures-classic/. Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-report-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, filesHolding, SCREEN_NOT_LOADED, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const DB = process.env.DB ?? 'http://127.0.0.1:54321';
const local = (what) => fetch(`${DB}/local/${what}`).then((r) => r.status);
const sql = async (query) => {
  const reply = await fetch(`${DB}/local/sql`, { method: 'POST', body: query });
  if (!reply.ok) throw new Error(`${query.slice(0, 60)}: ${await reply.text()}`);
  const json = await reply.json();
  return Array.isArray(json) ? json : json.rows;
};
const page = await browser(9471);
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
const letter = (one) => press(one, `Key${one.toUpperCase()}`, one.toUpperCase().charCodeAt(0));
const enter = async () => {
  await page.key('Enter');
  await sleep(250);
};
const openMenu = () => page.run(`document.querySelector('.classic-bar > details[open]')?.dataset.key ?? ''`);
const openMenuName = () => page.run(`document.querySelector('.classic-bar > details[open] > summary')?.textContent.trim() ?? ''`);
/** '1234567.5' → '12,34,567.50', as the pages write money. */
const indian = (decimal) => {
  const [whole, fraction = ''] = String(decimal).split('.');
  const head = whole.slice(0, -3);
  return `${head ? `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},` : ''}${whole.slice(-3)}.${fraction.padEnd(2, '0').slice(0, 2)}`;
};
const dayBack = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

const F = '.crpt';
/** The report screens in report-words.ts, their menu keys and what each shows. */
const SCREENS = [
  { name: 'item-master', label: 'Item Master Report', alts: 1, keys: ['i'], look: 'plain', heading: '', buttons: ['Screen', 'Print'] },
  { name: 'party-master', label: 'Party Master Report', alts: 1, keys: ['p'], look: 'plain', heading: 'PARTY MASTER REPORT', buttons: ['Screen', 'Print'] },
  { name: 'sales-register', label: 'Sales Register', alts: 2, keys: ['s', 'r'], look: 'band', heading: 'SALES REGISTER REPORT (BILL STATEMENT)', buttons: ['Screen', 'Print'] },
  { name: 'sales-report', label: 'Sales Report', alts: 2, keys: ['s', 's'], look: 'band', heading: 'SALES REPORT', buttons: ['Screen', 'Print'] },
  { name: 'sales-invoice-pending', label: 'Sales Invoice Pending', alts: 2, keys: ['s', 'd'], look: 'band', heading: 'SALES INVOICE PENDING (DC) REPORT', buttons: ['Screen', 'Print'] },
  { name: 'order-register', label: 'Order Register', alts: 2, keys: ['o', 'r'], look: 'band', heading: 'PURCHASE ORDER REGISTER', buttons: ['Screen', 'Print'] },
  { name: 'order-pending', label: 'Order Pending', alts: 2, keys: ['o', 'p'], look: 'band', heading: 'PURCHASE ORDER PENDING REPORT', buttons: ['Screen', 'Print'] },
  { name: 'payment-register', label: 'Payment Register', alts: 2, keys: ['p', 'r'], look: 'band', heading: '', buttons: ['Screen', 'Print', 'Exit'] },
  { name: 'payment-pending', label: 'Payment Pending', alts: 2, keys: ['p', 'p'], look: 'band', heading: '', buttons: ['Screen', 'Print', 'PDF', 'Exit'] },
  { name: 'payment-invoice', label: 'Payment Register, Invoice Wise', alts: 2, keys: ['p', 'i'], look: 'band', heading: 'PAYMENT REGISTER INVOICE WISE REPORT', buttons: ['Screen', 'Print', 'Exit'] },
  { name: 'dc-register', label: 'DC Register', alts: 2, keys: ['d', 'r'], look: 'band', heading: 'DC REGISTER REPORT', buttons: ['Screen', 'Print'] },
];
const SAY = {
  details: 'Enter From or To Details',
  order: 'From Details is after To Details',
  party: 'Enter Party Name',
  parties: 'Select Parties',
  none: 'No Records Found',
};
const screenOf = (name) => `${F}[data-report="${name}"]`;
const buttons = () => page.run(`[...document.querySelectorAll('${F} .crpt-btns button')].map((b) => b.textContent.trim())`);
const heading = () => page.run(`document.querySelector('${F} .crpt-title')?.textContent ?? ''`);
const look = () => page.run(`document.querySelector('${F}')?.dataset.look ?? ''`);
/** Every word and figure drawn on the pages. */
const texts = () => page.run(`[...document.querySelectorAll('.crpt-pages svg text')].map((t) => t.textContent)`);
const strip = () => page.run(`document.querySelector('.crpt-strip [role="status"]')?.textContent ?? ''`);
const said = () => page.run(`document.querySelector('.crpt-strip .csay')?.textContent ?? ''`);
const saying = (words) => until(`document.querySelector('.crpt-strip .csay')?.textContent === ${JSON.stringify(words)}`);
const sheets = () => page.run(`document.querySelectorAll('.crpt-pages .sheet').length`);
/** Where the cursor is: a box (data-box), a button (alt-s), else its id. */
const at = () => page.run(`(() => { const el = document.activeElement; if (!el) return ''; if (el.dataset.box) return el.dataset.box; if (el.dataset.alt) return 'alt-' + el.dataset.alt; return el.id || el.tagName.toLowerCase(); })()`);
/** A select or a date box set as React sees a person's choice. */
const setBox = (selector, value) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
/** The entry of a drop-down whose words start so. */
const choose = (selector, start) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  const option = [...el.options].find((o) => o.textContent.startsWith(${JSON.stringify(start)})); if (!option) return false;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, option.value);
  el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const optionsOf = (selector) => page.run(`[...document.querySelector(${JSON.stringify(selector)}).options].map((o) => o.textContent)`);
const chosen = (selector) => page.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el.options[el.selectedIndex]?.textContent ?? ''; })()`);
/** The window of the report shown is marked, so a new report is known by a new window. */
const markOld = () => page.run(`(() => { const el = document.querySelector('.crpt-pages'); if (el) el.dataset.old = '1'; })()`);
const drawnNew = () => until(`(() => { const el = document.querySelector('.crpt-pages'); const s = document.querySelector('.crpt-strip [role="status"]')?.textContent ?? '';
  return el && !el.dataset.old && (s.startsWith('Page 1 of') || s === ${JSON.stringify(SAY.none)}); })()`, 20000);
/** Screen (Alt+S): true once the new report's pages are drawn. */
const screenIt = async () => {
  await markOld();
  await alt('s');
  return drawnNew();
};
const open = (name) => page.go(`${APP}/reports/${name}`, `document.querySelector('${screenOf(name)}')`);
/** Every label, box, button and the grid of the band: inside the band, none over another. */
const layout = () => page.run(`(() => {
  const band = document.querySelector('.crpt-band').getBoundingClientRect();
  const parts = [...document.querySelectorAll('.crpt-band label, .crpt-band select, .crpt-band input, .crpt-band button, .crpt-title, .crpt-grid')]
    .filter((el) => el.classList.contains('crpt-grid') || !el.closest('.crpt-grid'));
  const boxes = parts.map((el) => ({ name: (el.id || el.textContent.trim() || el.className).slice(0, 22), r: el.getBoundingClientRect() })).filter(({ r }) => r.width > 0);
  const outside = boxes.filter(({ r }) => r.left < band.left - 0.5 || r.right > band.right + 0.5).map(({ name }) => name);
  const over = [];
  for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
    const a = boxes[i].r, b = boxes[j].r;
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) over.push(boxes[i].name + ' / ' + boxes[j].name);
  }
  return { outside, over, pages: Math.round(document.querySelector('.crpt-pages').getBoundingClientRect().height) };
})()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP);
  const today = await page.run('new Date(Date.now() + 19800000).toISOString().slice(0, 10)');
  const month = dayBack(today, 30);

  // ---- Durga's menus, by the keyboard alone
  await page.go(`${APP}/home`, `document.querySelector('.classic-bar')`);
  let menuShown = false;
  for (const screen of SCREENS) {
    await alt('r');
    if (screen.alts === 2) {
      check((await openMenuName()) === 'Master - Report', `${screen.label}: Alt+R opens Master - Report`);
      await alt('r');
    }
    check((await openMenuName()) === (screen.alts === 2 ? 'Transaction - Reports' : 'Master - Report'), `${screen.label}: ${screen.alts === 2 ? 'Alt+R again opens Transaction - Reports' : 'Alt+R opens Master - Report'}`);
    for (const [i, one] of screen.keys.entries()) {
      await letter(one);
      // The first submenu opened is pictured, for the owner beside Durga's menus.
      if (i === 0 && screen.keys.length > 1 && !menuShown) {
        menuShown = true;
        await picture('report-menus-1366');
      }
    }
    const opened = await until(`location.pathname === '/reports/${screen.name}' && document.querySelector('${screenOf(screen.name)}')`, 10000);
    check(opened, `${screen.label} opens from the menus (Alt+R${screen.alts === 2 ? ', Alt+R' : ''}, ${screen.keys.map((one) => one.toUpperCase()).join(', ')})`);
    if (!opened) continue;
    check((await openMenu()) === '', `${screen.label}: the menu closes after choosing`);
    check((await page.run(`document.querySelector('${F}').getAttribute('aria-label')`)) === screen.label, `${screen.label}: the screen says which report it is`);
    check((await look()) === screen.look, `${screen.label}: Durga's ${screen.look === 'band' ? 'lavender band' : 'plain window'}`);
    check((await heading()) === screen.heading, `${screen.label}: its title ${screen.heading ? `"${screen.heading}"` : 'none, as Durga'} (${await heading()})`);
    check(eq(await buttons(), screen.buttons), `${screen.label}: buttons ${(await buttons()).join(', ')}`);
    const first = screen.name === 'sales-invoice-pending' ? ['from'] : ['for', 'mode'];
    check(await until(`${JSON.stringify(first)}.includes(document.activeElement?.dataset.box)`), `${screen.label}: the cursor starts on the first box (${await at()})`);
    await picture(`report-${screen.name}-1366`);
  }

  // ---- The Sales Register by Enter alone: Report For, From, To, Screen
  await open('sales-register');
  check((await page.run(`document.querySelector('#r-for').value`)) === 'INVOICE DATE', 'the Sales Register starts on INVOICE DATE');
  check((await page.run(`document.querySelector('#r-from').value`)) === `${today.slice(0, 8)}01` && (await page.run(`document.querySelector('#r-to').value`)) === today,
    'From the 1st of this month, To today');
  await until(`document.activeElement?.dataset.box === 'for'`);
  await setBox('#r-from', month);
  await page.run(`document.querySelector('#r-for').focus()`);
  await enter();
  check((await at()) === 'from', 'Enter: From Details');
  await enter();
  check((await at()) === 'to', 'Enter: To Details');
  await enter();
  check((await at()) === 'alt-s', 'Enter: Screen');
  await markOld();
  await enter();
  check(await drawnNew(), `Enter on Screen shows the report: ${await strip()}`);
  const [register] = await sql(`select coalesce(sum(grand_total) filter (where cancelled_at is null), 0)::text as total, count(*) filter (where cancelled_at is not null)::int as cancelled, count(*)::int as bills
    from public.invoices where invoice_date between '${month}' and '${today}'`);
  let drawn = await texts();
  check(register.bills > 5 && register.cancelled === 1, `the practice data: ${register.bills} bills of the last 30 days, ${register.cancelled} cancelled`);
  check(drawn.includes(indian(register.total)), `its Grand Total is the database's: ${indian(register.total)}`);
  check(drawn.filter((one) => one === 'CANCELLED').length >= 1, 'the cancelled bill is listed, CANCELLED');
  check(drawn.includes(`Bills: ${register.bills - register.cancelled}. Cancelled, not counted: ${register.cancelled}`), `the note: Bills: ${register.bills - register.cancelled}. Cancelled, not counted: ${register.cancelled}`);
  check(drawn.includes('Sre Vettrivel Engineering Products') && drawn.includes('SALES REGISTER REPORT (BILL STATEMENT)'), 'the head: the company and the title');
  check((await strip()) === `Page 1 of ${await sheets()}`, `the strip: ${await strip()}`);
  await picture('report-sales-register-shown-1366');

  // ---- By party name: only the parties from From to To, in Durga's name order
  await setBox('#r-for', 'PARTY NAME');
  check(await until(`document.querySelector('#r-from').options.length > 5`), 'PARTY NAME: From and To take the parties');
  const names = await optionsOf('#r-from');
  check(names[0]?.startsWith('Annai Tools') && (await chosen('#r-from')) === names[0] && (await chosen('#r-to')) === names.at(-1), `they start at the first and the last: ${names[0]} … ${names.at(-1)}`);
  await choose('#r-to', 'Kongu Pump Works');
  check(await screenIt(), 'Screen: the parties from Annai Tools to Kongu Pump Works');
  const parties = await sql(`select name, party_code from public.customers order by name`);
  const inRange = ['Annai Tools', 'Bharat Fasteners Pvt Ltd', 'Kongu Pump Works'];
  const [byName] = await sql(`select coalesce(sum(i.grand_total), 0)::text as total from public.invoices i join public.customers c on c.id = i.customer_id
    where i.cancelled_at is null and c.name in (${inRange.map((one) => `'${one}'`).join(', ')}) and i.fiscal_year = (select fiscal_year from public.invoices order by invoice_date desc limit 1)`);
  drawn = await texts();
  const party = (name) => parties.find((one) => one.name === name);
  check(inRange.every((name) => drawn.includes(`${name} (${party(name)?.party_code})`)), 'a group for each party in the range');
  check(!drawn.some((one) => /Marudham|Murugan|Noyyal|Siruvani|Sri Balaji/.test(one)), 'and none outside it');
  check(drawn.includes(indian(byName.total)), `their Grand Total is the database's: ${indian(byName.total)}`);
  await picture('report-sales-register-names-1366');

  // ---- Nothing to show, and Durga's sentences
  await setBox('#r-for', 'INVOICE DATE');
  await setBox('#r-from', `${today.slice(0, 4)}-04-01`);
  await setBox('#r-to', `${today.slice(0, 4)}-04-02`);
  check(await screenIt(), 'a day with no bills: shown');
  check((await strip()) === SAY.none && (await sheets()) === 1 && (await texts()).includes(SAY.none), `"${SAY.none}" on the strip and on its one page`);
  await setBox('#r-from', today);
  await setBox('#r-to', dayBack(today, 1));
  await alt('s');
  check(await saying(SAY.order), `From after To: "${await said()}"`);
  check((await at()) === 'from', 'the cursor on From Details');
  await setBox('#r-from', '');
  await alt('s');
  check(await saying(SAY.details), `an empty box: "${await said()}"`);

  // ---- Print: as it prints, and again after the boxes changed
  await setBox('#r-from', month);
  await setBox('#r-to', today);
  check(await screenIt(), 'the last 30 days again');
  await page.run(`window.__printed = []; window.print = () => window.__printed.push(document.querySelectorAll('.crpt-pages .sheet').length + ' ' + document.querySelector('.crpt-strip [role="status"]').textContent)`);
  await alt('p');
  check(await until(`window.__printed.length === 1`), `Alt+P prints the report shown: ${await page.run('window.__printed.join()')}`);
  await setBox('#r-from', dayBack(today, 6));
  await markOld();
  await alt('p');
  check(await until(`window.__printed.length === 2`, 15000) && (await drawnNew()), `the boxes changed: Print shows the new report first, then prints it (${await page.run('window.__printed.join(" | ")')})`);

  // Many parties, so the Party Master runs on to a second page.
  const api = (path, method = 'GET', body) =>
    page.run(`fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { 'content-type': 'application/json' }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ''} }).then((r) => r.json())`);
  for (let i = 1; i <= 60; i += 1) {
    await api('/api/customers', 'POST', { name: `Zeta Practice Works ${String(i).padStart(2, '0')}`, gstin: '', phone: '', state_code: '33', is_sez: false, credit_days: 30, address: 'SIDCO, Coimbatore', opening_balance: '0', is_active: true });
  }
  await open('party-master');
  check(await until(`document.querySelector('#r-from').options.length > 60`), 'the Party Master takes every party');
  check(await screenIt(), 'the Party Master shown');
  const [{ n: partyCount }] = await sql(`select count(*)::int as n from public.customers`);
  const pickInitial = (key) => page.run(`[...document.querySelectorAll('.master-letters button')].find(b => b.textContent === ${JSON.stringify(key)})?.click()`);
  const count = (n) => until(`document.querySelector('.master-search span')?.textContent.startsWith('${n} of ')`);
  const headings = async (expected) => {
    const words = await texts();
    return expected.every((heading, i) => words.includes(heading) && (!i || words.indexOf(expected[i - 1]) < words.indexOf(heading)));
  };
  check(await headings(['S.No', 'Party Code', 'Party Name', 'GST No', 'Address', 'Phone']), 'party report columns in shop order');
  check(await page.run("document.querySelectorAll('.master-letters button').length === 28"), 'All, A to Z, and digit or other initials');
  await picture('shop-party-directory');
  await pickInitial('Z');
  check(await count(60) && (await texts()).includes('Z001') && !(await texts()).includes('K001'), 'Z finds all 60 practice parties across pages');
  await setBox('#master-search','zeta practice works 58');
  check(await count(1) && (await texts()).includes('Z058') && await sheets() === 1, 'text search narrows the Z range and print to one party');
  await setBox('#master-search','No matching practice');
  check(await count(0) && (await strip()) === SAY.none, 'no hit leaves no stale parties');
  await page.run("document.querySelector('.master-search button').click()");
  check(await count(partyCount), 'Clear restores all parties');
  const masterSheets = await sheets();
  check((await texts()).includes(`Parties: ${partyCount}`) && masterSheets >= 2, `${partyCount} parties on ${masterSheets} pages`);
  await page.cdp('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const printed = await page.run(`(() => {
    const pages = document.querySelector('.crpt-pages');
    const shown = [...document.querySelectorAll('body *')].filter((el) => !pages.contains(el) && !el.contains(pages) && el.getClientRects().length > 0).map((el) => el.tagName.toLowerCase() + '.' + el.className);
    const sizes = [...pages.querySelectorAll('.sheet')].map((s) => { const r = s.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); });
    const plain = []; for (let el = pages; el; el = el.parentElement) { const st = getComputedStyle(el); if ([st.marginTop, st.marginLeft, st.paddingTop, st.paddingLeft, st.borderTopWidth].some((v) => v !== '0px')) plain.push(el.tagName.toLowerCase() + '.' + el.className); }
    return { shown, sizes, plain };
  })()`);
  check(printed.shown.length === 0, `in print only the pages: ${printed.shown.slice(0, 4).join(', ') || 'nothing else'}`);
  check(printed.sizes.length === masterSheets && printed.sizes.every((size) => size === '794x1119'), `each sheet A4 (210 × 296 mm): ${[...new Set(printed.sizes)].join(', ')}`);
  check(printed.plain.length === 0, `no margin, padding or border around them: ${printed.plain.join(', ') || 'none'}`);
  const { data } = await page.cdp('Page.printToPDF', { preferCSSPageSize: true, printBackground: false });
  await page.scheme('light');
  const pdf = Buffer.from(data, 'base64');
  writeFileSync(join(out, 'report-party-master.pdf'), pdf);
  const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
  check(pdfPages === masterSheets, `printed to PDF: ${pdfPages} pages for ${masterSheets} sheets`);
  await picture('report-party-master-shown-1366');

  // ---- The other reports hold the database's figures
  await api('/api/item-groups','POST',{ group_code:'SS', group_name:'Stainless Steel', product_code:'SS' });
  await api('/api/item-groups','POST',{ group_code:'PL', group_name:'Plastic', product_code:'PL' });
  await sql("update public.stud_items set group_id=(select id from public.item_groups where group_code='SS') where sku_code in ('P0002','P0003')");
  await sql("update public.stud_items set group_id=(select id from public.item_groups where group_code='PL') where sku_code='P0005'");
  await sql("update public.stud_items set opening_stock=case when sku_code='P0002' then 0 else 12.125 end, stock_unit='KGS' where sku_code in ('P0002','P0003')");
  await open('item-master');
  check(await until("document.querySelector('.master-search span')?.textContent.includes(' of ')"), 'item index opens without an extra click');
  check(await until(`document.querySelector('#r-from').options.length > 0`) && (await screenIt()), 'the Item Master shown');
  const [{ n: itemCount }] = await sql(`select count(*)::int as n from public.stud_items`);
  check((await texts()).includes(`Items: ${itemCount}`), `Items: ${itemCount}`);

  check(await headings(['Item Code', 'Description', 'Stock']), 'item code, description, stock');
  await picture('shop-item-directory');
  check(await choose('#report-group','SS -') && await count(2), 'Item Group selects both SS items');
  await pickInitial('P');
  check(await count(2) && (await texts()).includes('P0002') && !(await texts()).includes('P0005'), 'group and letter limit the same report');
  await picture('shop-item-group');
  await setBox('#master-search','p0003');
  check(await count(1) && (await texts()).includes('P0003') && !(await texts()).includes('P0002'), 'search within the SS group');
  await setBox('#r-for','DESCRIPTION');
  check(await until("document.querySelector('.master-search strong')?.textContent.includes('Description') && document.querySelector('.master-search span').textContent.includes('2 of 2')"), 'changing sort keeps the chosen group');
  await setBox('#report-group','none');
  check(await count(2) && !(await texts()).includes('P0003'), 'No group shows only unassigned items');
  await page.run("document.querySelector('.master-search button').click()");
  await setBox('#r-for','ITEM CODE');
  check(await count(itemCount), 'reset returns to all item codes');
  await pickInitial('P');
  check(await count(itemCount - 1) && !(await texts()).includes('M12X150-EN8'), 'P shows only P codes');
  await picture('shop-items-p');
  await setBox('#master-search','p0002');
  check(await count(1) && (await texts()).includes('0 KGS'), 'zero stock stays zero');
  await setBox('#master-search','P0003');
  check(await until("document.querySelector('.crpt-pages').textContent.includes('12.125 KGS')"), 'fractional stock and unit');
  await page.run("document.querySelector('.master-search button').click()");
  await setBox('#r-for','DESCRIPTION');
  check(await until("document.querySelector('.master-search strong')?.textContent.includes('Description') && document.querySelector('.master-search span').textContent.includes(' of ')"), 'description uses a name index');
  await pickInitial('S');
  const matched = await count(3);
  const descriptionCodes = await texts();
  check(matched && ['M12X150-EN8', 'P0002', 'P0003'].every((code) => descriptionCodes.includes(code)), 'S matches STUD and both SS descriptions');
  await open('sales-report');
  await setBox('#r-from', month);
  check(await screenIt(), 'the Sales Report of the last 30 days');
  const [goods] = await sql(`select coalesce(sum(l.line_total), 0)::text as total from public.invoice_items l join public.invoices i on i.id = l.invoice_id
    where i.cancelled_at is null and i.invoice_date between '${month}' and '${today}' and l.description not in ('Packing charges', 'Delivery charges', 'Delivery, recovered at cost')`);
  check((await texts()).includes(indian(goods.total)), `its amount is the database's: ${indian(goods.total)}`);

  await open('dc-register');
  await setBox('#r-from', month);
  check(await screenIt(), 'the DC Register of the last 30 days');
  const challans = (await sql(`select dc_no from public.deliveries where dc_no is not null and dc_date between '${month}' and '${today}' order by dc_seq`)).map((row) => row.dc_no);
  drawn = await texts();
  check(challans.length > 2 && challans.every((no) => drawn.includes(no)), `every challan of the dates: ${challans.length}`);

  await setBox('#r-for', 'ORDER MODE');
  check(await until("document.querySelector('#r-from').options?.length === 2"), 'From and To offer both modes');
  await setBox('#r-from', 'ORDER');
  check(await screenIt(), 'DC Register for ORDER only');
  drawn = await texts();
  check(drawn.includes('150') && !drawn.includes('320'), 'shows the order DC without the direct DC');
  await picture('report-dc-register-order-mode-1366');

  await open('order-register');
  await setBox('#r-from', month);
  check(await screenIt(), 'Order Register by date');
  const [orders] = await sql(`select sum(net_amount)::text as total from public.customer_orders where order_date between '${month}' and '${today}'`);
  check((await texts()).includes(indian(orders.total)), 'the order total agrees with the database');
  await picture('report-order-register-shown-1366');
  await setBox('#r-for', 'ORDER NO');
  check(await until("document.querySelector('#r-from').options?.length === 3"), 'ORDER NO offers all three orders');
  await setBox('#r-to', await page.run("document.querySelector('#r-from').value"));
  check(await screenIt() && (await texts()).includes('Orders: 1'), 'Order Register for just one number');

  await open('order-pending');
  await setBox('#r-from', month);
  check(await screenIt(), 'Order Pending by date');
  drawn = await texts();
  check(drawn.includes('PO/1187') && drawn.includes('350'), '500 ordered, 150 sent, 350 left');
  await picture('report-order-pending-shown-1366');

  await open('sales-invoice-pending');
  check(await page.run("!document.querySelector('#r-for')"), 'Sales Invoice Pending has dates only');
  await setBox('#r-from', month);
  check(await screenIt(), 'Sales Invoice Pending by DC date');
  drawn = await texts();
  check(drawn.includes('PO/1187') && drawn.includes('150') && drawn.includes('NC/55'), 'shows the unbilled DC goods');
  await picture('report-sales-invoice-pending-shown-1366');

  await open('payment-register');
  await setBox('#r-from', month);
  check(await screenIt(), 'the Payment Register of the last 30 days');
  const [money] = await sql(`select coalesce(sum(amount), 0)::text as total, count(*)::int as n from public.receipts where voided_at is null and received_on between '${month}' and '${today}'`);
  check(money.n > 0 && (await texts()).includes(indian(money.total)), `its receipts are the database's: ${money.n}, ${indian(money.total)}`);

  await open('payment-invoice');
  await setBox('#r-from', month);
  check(await screenIt(), 'Payment Register Invoice Wise, SALES, all parties');
  const [billed] = await sql(`select coalesce(sum(grand_total), 0)::text as total from public.invoices where bill_type = 'supply' and cancelled_at is null and invoice_date between '${month}' and '${today}'`);
  check((await texts()).includes(indian(billed.total)), `its bills are the database's: ${indian(billed.total)}`);
  await setBox('#r-selection', 'selection');
  await alt('s');
  check(await saying(SAY.party), `SELECTION without a party: "${await said()}"`);
  check((await at()) === 'party', 'the cursor on Party Name');
  await choose('#r-party', 'Kongu Pump Works');
  check(await screenIt(), 'SELECTION: one party');
  drawn = await texts();
  check(drawn.some((one) => one.startsWith('Kongu Pump Works')) && !drawn.some((one) => /Annai|Marudham|Murugan|Noyyal|Siruvani|Sri Balaji|Bharat/.test(one)), 'only that party');
  await picture('report-payment-invoice-shown-1366');

  // ---- Payment Pending: every party, then two ticked, then none
  await open('payment-pending');
  check(await until(`document.querySelectorAll('.crpt-grid tbody tr').length > 60`), 'the grid lists every party, all ticked');
  check(await screenIt(), 'Payment Pending, SALES, today, all parties');
  const [due] = await sql(`select coalesce(sum(grand_total - amount_paid), 0)::text as balance from public.invoices
    where bill_type = 'supply' and cancelled_at is null and payment_status <> 'paid' and invoice_date <= '${today}'`);
  const [{ opening }] = await sql(`select coalesce(sum(opening_balance), 0)::text as opening from public.customers`);
  check(Number(opening) === 0 && (await texts()).includes(indian(due.balance)), `the balance due is the database's: ${indian(due.balance)}`);
  await picture('report-payment-pending-shown-1366');
  await page.run(`document.querySelector('[data-box="all"]').click()`);
  const tick = (name) => page.run(`(() => { const row = [...document.querySelectorAll('.crpt-grid tbody tr')].find((r) => r.cells[2].textContent === ${JSON.stringify(name)}); row?.querySelector('input').click(); return !!row; })()`);
  check((await tick('Kongu Pump Works')) && (await tick('Noyyal Castings')), 'two parties ticked');
  check(await screenIt(), 'Payment Pending for the two');
  drawn = await texts();
  check(drawn.some((one) => one.endsWith('Selected Parties : 2')) && !drawn.some((one) => /Annai|Marudham|Murugan|Siruvani|Sri Balaji|Bharat/.test(one)), 'only those two, "Selected Parties : 2"');
  await tick('Kongu Pump Works');
  await tick('Noyyal Castings');
  await alt('s');
  check(await saying(SAY.parties), `none ticked: "${await said()}"`);
  check((await at()) === 'all', 'the cursor on All');
  await page.run(`document.querySelector('[data-box="all"]').click()`);
  // PDF (Alt+D): the same pages as a file, saved under the report's name.
  await page.run(`(() => { window.__files = []; const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (blob) => { window.__files.push(blob); return make(blob); };
    HTMLAnchorElement.prototype.click = function () { window.__names = (window.__names ?? []).concat(this.download); }; })()`);
  await alt('d');
  check(await until(`window.__files.length === 1 && window.__names?.length === 1`, 20000), 'Alt+D makes the PDF');
  const file = await page.run(`window.__files[0].slice(0, 5).text().then((head) => ({ head, type: window.__files[0].type, name: window.__names[0] }))`);
  check(file.head === '%PDF-' && file.type === 'application/pdf', `a PDF: ${file.head} ${file.type}`);
  check(file.name === `Payment Pending ${today.slice(8, 10)}-${today.slice(5, 7)}-${today.slice(0, 4)}.pdf`, `named ${file.name}`);

  // ---- Every box whole, none over another, from 1024 to 1536 px
  for (const [width, height] of [[1024, 768], [1093, 615], [1280, 720], [1366, 768], [1536, 864]]) {
    await page.size(width, height);
    for (const screen of SCREENS) {
      await open(screen.name);
      await sleep(300);
      const found = await layout();
      check(found.outside.length === 0 && found.over.length === 0 && found.pages >= 180,
        `${width} px, ${screen.label}: ${[...found.outside.map((one) => `${one} outside`), ...found.over.map((one) => `${one} over`)].join(', ') || 'every box whole'}; pages ${found.pages} px high`);
      if (width === 1024 || width === 1536) await picture(`report-${screen.name}-${width}`);
    }
  }
  await page.size(1366, 768);

  // ---- A phone gets Durga's report screens, laid out 1024 px wide (specs/durga-everywhere-plan.md)
  await page.size(390, 844, true);
  await page.go(`${APP}/reports/sales-register`, `document.querySelector('${F}')`);
  check(await page.run(`document.documentElement.clientWidth === 1024`), "at 390 px the Sales Register is Durga's screen, 1024 px wide");
  await picture('report-phone-390');
  await page.size(1366, 768);

  // A PC that chose the new look before 8 Dec 2026 still gets the Sales Register, and the choice goes.
  await page.run(`localStorage.setItem('studflow-look', 'new')`);
  await page.go(`${APP}/reports/sales-register`, `document.querySelector('main')`);
  check(await until(`document.querySelector('${F}')`) && (await page.run(`localStorage.getItem('studflow-look')`)) === null, 'with the old choice stored, a PC still shows the Sales Register');

  // ---- Durga's own file cannot load (a PC offline before its first use here): her one line instead.
  // Only her file is held back, so the page around it still runs.
  const held = await filesHolding(page, 'crpt-redbox');
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.cdp('Network.setBlockedURLs', { urls: held });
  await page.go(`${APP}/reports/sales-register`, `document.querySelector('main')`);
  check(held.length > 0 && await until(`!document.querySelector('${F}') && document.querySelector('main').innerText.includes(${JSON.stringify(SCREEN_NOT_LOADED)})`, 15000),
    `Durga's file cannot load: "${SCREEN_NOT_LOADED}" (${held.length} file held back)`);
  await picture('report-fallback-1366');
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  // ---- Exit
  await open('payment-register');
  await alt('x');
  check(await until(`location.pathname === '/home'`), 'Exit (Alt+X) goes Home');

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('report-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
