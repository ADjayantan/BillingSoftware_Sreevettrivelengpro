// Run through fresh.mjs in the isolated practice copy. All data and files are fictional.
import { APP, goodsKit } from './goods-kit.mjs';

if (APP !== 'http://localhost:3100' || process.env.DB) throw new Error('Use the local practice copy');
const k = await goodsKit(19410, 'stud-code');
const { page, check, until, mouse, setBox, picture, api, enter, put, type, yes, asked, sql, grid, cursorOn } = k;
const open = async () => {
  await page.go(APP + '/stud-master', "document.querySelector('.citem-build')");
  await mouse('.citem-build');
  if (!await until("document.querySelector('.stud-choice select option:nth-child(2)')")) {
    throw new Error(await page.run("document.querySelector('.stud-code-preview')?.innerText"));
  }
};
const choose = (name, value) => setBox('.stud-code select[aria-label="Saved ' + name + '"]', value);
const write = (name, value) => setBox('.stud-code input[aria-label="' + name + '"]', value);
const preview = (code) => until("document.querySelector('.stud-code-preview strong')?.textContent === " + JSON.stringify(code));
const code = 'A|150X12|001';
const full = 'Pump stud · M12 × 150 mm · MS · Both ends';

await k.walk(async () => {
  await open();
  await choose('Metal / grade', 'MS');
  await setBox('.stud-code-fields label select', '150X12');
  await write('Product name', 'Pump stud');
  await choose('Thread', 'Both ends');
  await choose('GST %', '18');
  await choose('Rate / piece', '42.5');
  check(await preview(code), 'first metal and saved size');
  check(await page.run("document.querySelector('.stud-code-preview span').textContent") === full, 'complete description');
  await picture('code-preview');
  await page.size(1024, 768);
  check(await page.run("document.querySelector('.stud-code').scrollWidth <= document.querySelector('.stud-code').clientWidth"), 'code form fits the small screen');
  await mouse('.stud-code button[type=submit]');
  check(await until("document.querySelector('#i-code')?.value === 'A|150X12|001'"), 'use suggested code');
  await picture('code-item');
  check(await page.run("document.documentElement.scrollWidth <= innerWidth"), 'saved code fits the small screen');
  await page.size(1366, 768);
  await mouse('.citem button[data-alt=s]');
  if (!await asked('Are you Sure To Save this Entry')) throw new Error(await page.run("document.querySelector('.citem .csay')?.textContent || 'item save'"));
  await yes();
  check(await until("document.querySelector('.citem .csay')?.textContent.includes('Saved')"), 'saved item');
  const saved = await api('/api/stud-items?q=' + encodeURIComponent(code));
  check(saved.data?.rows[0]?.sku_code === code, 'find by complete code');
  await open();
  await choose('Metal / grade', 'MS');
  check(await page.run("Array.from(document.querySelectorAll('.stud-choice select option')).some(o => o.textContent === 'A · MS')"), 'saved metal letter and grade');
  await choose('Product name', 'Pump stud');
  await choose('Thread', 'Both ends');
  await choose('HSN code', '7318');
  await choose('Rate / kg', '96');
  check(await page.run("document.querySelector('input[aria-label=\"Rate / kg\"]').value === '96' && document.querySelector('input[aria-label=\"HSN code\"]').value === '7318'"), 'saved HSN and kg rate');
  await choose('Length (mm)', '220');
  await choose('Diameter (mm)', '16');
  check(await preview('A|220X16|002'), 'separate dimension lists and next number');
  await write('Metal / grade','EN19');
  check(await preview('B|220X16|001'), 'new metal restarts at 001');
  await page.key('Escape');
  check(await until("!document.querySelector('.stud-code') && !document.querySelector('#i-code').value"), 'cancel leaves item blank');
  await page.go(APP + '/billing', "document.querySelector('.cord.csi')");
  await type('m002');
  await enter();
  await enter();
  await put('REF1');
  await enter();
  check(await cursorOn('item'), 'cursor at Item Code');
  await put(code.toLowerCase());
  check(await cursorOn('quantity'), 'exact code selects the item');
  check(await page.run("document.querySelector('.cge-desc input').value") === full, 'full invoice description');
  await picture('code-billing');
  await put('10');
  await enter();
  check((await grid())[0]?.[1] === full, 'grid shows full text');
  await picture('code-grid');
  await k.ctrlEnter();
  if (await cursorOn('cgst')) {
    await put('9');
    await enter();
    await k.ctrlEnter();
  }
  if (!await asked('Are you Sure To Save')) throw new Error('invoice save');
  await yes();
  check(await until("document.querySelector('dialog.cdialog[open] p')?.textContent.includes('Print')", 20000), 'invoice saved');
  const [line] = await sql("select invoice_id,description from public.invoice_items where description like 'Pump stud%'");
  check(line?.description === full, 'stored description');
  for (const paper of ['a4', 'a5']) {
    await page.go(APP + '/invoices/' + line.invoice_id + '/print?paper=' + paper, "document.querySelector('.sheet')");
    const printed = await page.run("[...document.querySelectorAll('.sheet text')].map(el => el.textContent).join(' ')");
    check(printed.replace(/\s+/g,' ').includes(full), paper + ' printed description');
    await picture('code-' + paper);
  }
});
