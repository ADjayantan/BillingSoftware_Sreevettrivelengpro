// Run with fresh.mjs in the isolated practice copy after a local-only build.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, signIn, sleep } from './cdp.mjs';

const app = 'http://localhost:3100';
const out = process.env.MASTER_PICTURES || 'pictures-masters';
mkdirSync(out, { recursive: true });
const page = await browser(9418);
const at = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
async function waitFor(expression) {
  for (let i = 0; i < 60; i++) {
    if (await page.run('!!(' + expression + ')').catch(() => false)) return;
    await sleep(150);
  }
  throw new Error('Not found: ' + expression);
}
async function shot(name) {
  await sleep(300);
  writeFileSync(join(out, name + '.png'), await page.shot(true));
  console.log('ok', name);
}
async function alt(letter) {
  const key = { key: letter, code: 'Key' + letter.toUpperCase(), windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), modifiers: 1 };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await sleep(220);
}
async function set(selector, value) {
  await waitFor(at(selector) + ' && !' + at(selector) + '.disabled');
  await page.run(`(() => { const field = ${at(selector)};
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, ${JSON.stringify(value)});
    for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
  })()`);
  await sleep(55);
}
async function fill(fields, root = '') {
  for (const [name, value] of Object.entries(fields)) await set(root + '[data-box="' + name + '"]', value);
}
async function confirm(letter) {
  await alt(letter);
  await waitFor(at('dialog[aria-label="Question"][open]'));
  await page.key('Enter');
  await sleep(450);
}
async function report(name, by) {
  await alt('p');
  await waitFor(at('[data-report="' + name + '"]'));
  if (by) await set('#r-for', by);
  await waitFor(at('#r-from') + '?.value');
  await page.run(at('.crpt-screen') + '.click()');
  await waitFor(at('.crpt-pages svg'));
  await shot(name + '-report');
  // Exercise Print without sending anything to a physical printer.
  await page.run('window.print = () => { window.practicePrint = true }');
  await page.run(at('.crpt-print') + '.click()');
  await waitFor('window.practicePrint');
}
async function go(path, selector) {
  await page.go(app + path, at(selector));
  await sleep(500);
}
try {
  await page.size(1366, 768);
  await page.cdp('Storage.clearDataForOrigin', { origin: app, storageTypes: 'all' });
  await signIn(page, app);
  await go('/pin-codes', '#pin');
  await fill({ pincode: '641999', postOffice: 'Sample North', taluk: 'Model Town', district: 'Practice District' });
  await confirm('s');
  await waitFor(at('.master-grid tbody tr'));
  await alt('e');
  await fill({ taluk: 'Sample Town' });
  await confirm('u');
  await waitFor(at('.master-grid tbody') + '.innerText.includes("SAMPLE TOWN")');
  await shot('pin-master');
  await report('pin-code');
  await go('/customers', '#p-name');
  await fill({ name: 'Sample Fasteners', address: 'Practice Lane', pincode: '641999' });
  await waitFor(at('#p-postOffice') + '.value === "SAMPLE NORTH"');
  await fill({ partyType: 'SALES', website: 'sample.example' });
  await alt('s');
  await waitFor(at('.cparty [data-alt="e"]'));
  await shot('party-master');
  await report('party-master');
  await go('/stud-master', '#i-code');
  await alt('g');
  await waitFor(at('dialog[open] #group-code'));
  await fill({ code: 'ST', name: 'Sample Studs', hsn: '7318', size: '75', rate: '12.5' }, '.master-popup ');
  await confirm('s');
  await waitFor(at('.master-popup tbody tr'));
  await shot('groups');
  await alt('d');
  await waitFor(at('dialog[aria-label="Question"][open]'));
  await page.key('Escape');
  await sleep(180);
  await alt('x');
  await waitFor('!' + at('.master-popup'));
  await waitFor(at('#item-group option:nth-child(2)'));
  const group = await page.run(at('#item-group option:nth-child(2)') + '.value');
  await fill({ code: 'DEMO-01', hsn: '7318', gst: '18', name: 'Sample threaded spacer', shortDescription: 'Spacer', groupId: group,
    purchaseUnit: 'BOX', stockUnit: 'NOS', conversion: '50', location: 'Rack A', openingStock: '250', stockDate: '2026-12-01',
    minStock: '10', maxStock: '500', reorderLevel: '25', reorderQty: '100' });
  await confirm('s');
  await waitFor(at('.citem [data-alt="e"]'));
  await waitFor(at('#location') + '.value === "RACK A" && ' + at('#item-group') + '.value === ' + JSON.stringify(group));
  await shot('item-master');
  await page.run(at('.master-tabs button:last-child') + '.click()');
  await waitFor(at('.citem-list .master-grid tbody tr'));
  await page.run(at('.citem-list .master-grid tbody tr') + '.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))');
  await waitFor(at('.master-popup [data-alt="d"]'));
  await confirm('d');
  await waitFor(at('.master-popup .csay') + '.textContent.includes("use this group")');
  await alt('x');
  await report('item-master', 'LOCATION');

  await go('/pin-codes', '#pin');
  await fill({ pincode: '641999', postOffice: 'Sample South', taluk: 'Sample Town', district: 'Practice District' });
  await confirm('s');
  await waitFor('document.querySelectorAll(".master-grid tbody tr").length === 2');
  await go('/customers', '#p-name');
  await fill({ pincode: '641999' });
  await waitFor('document.querySelectorAll(".master-grid tbody tr").length === 2');
  if (await page.run(at('#p-postOffice') + '.value')) throw new Error('Shared PIN auto-selected');
  await page.run(at('.master-grid tbody tr:last-child') + '.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))');
  await waitFor(at('#p-postOffice') + '.value === "SAMPLE SOUTH"');
  await go('/pin-codes', '#pin');
  await alt('f');
  await waitFor("document.activeElement.matches('[data-find]')");
  await set('[data-find]', 'Sample South');
  await waitFor('document.querySelectorAll(".master-grid tbody tr").length === 1');
  await page.key('Enter');
  await waitFor(at('.master-directory [data-alt="d"]'));
  await confirm('d');
  await waitFor('document.querySelectorAll(".master-grid tbody tr").length === 1 && !document.querySelector(".master-grid tbody").innerText.includes("SOUTH")');
  console.log('Practice Masters passed');
} catch (error) {
  writeFileSync('masters-failure.png', await page.shot(true));
  throw error;
} finally {
  page.close();
}
