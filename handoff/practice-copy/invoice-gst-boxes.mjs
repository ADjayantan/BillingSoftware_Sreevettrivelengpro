// Sales Invoice tax display. Run only on a fresh practice copy with made-up customers.
import { APP, goodsKit } from './goods-kit.mjs';
if (APP !== 'http://localhost:3100' || process.env.DB) throw new Error('Only run against the practice database');
const k = await goodsKit(19618, 'invoice-gst');
const { page, api, check, box, mouse, party, enter, put, type, value, output, cursorOn, picture, alt, until } = k;
const show = () => page.go(APP + '/billing', "document.querySelector('.cord.csi')");
const boxes = () => page.run(`[...document.querySelectorAll('.csi-tax .cgst input')].map(el=>[el.dataset.box, el.disabled, el.getBoundingClientRect().height > 0])`);
await k.walk(async () => {
  const create = await api('/api/customers', 'POST', { name: 'Mysore Test Pumps', gstin: '', phone: '', state_code: '29', is_sez: false, credit_days: 30, address: 'Mysuru', opening_balance: '0', is_active: true });
  const away = create.data.party_code;
  for (const [local, code] of [[true, 'M002'], [false, away]]) {
    await show();
    await party(code);
    await mouse(box('refNo'));
    await put('test/01');
    await mouse('.cord .cge-desc input');
    await type('Practice washer');
    await enter();
    if (!await cursorOn('quantity')) throw new Error('Expected Quantity after typing free description: ' + await k.at());
    await put('100');
    await put('10');
    if (!await until("document.querySelector('.cord-scroll tbody tr')?.textContent.includes('1,000.00')")) throw new Error('Expected item in bill grid: ' + await k.said());
    const active = local ? 'cgst' : 'igst';
    const fields = await boxes();
    check(JSON.stringify(fields) === JSON.stringify([['cgst',!local,true],['sgst',!local,true],['igst',local,true]]), 'all three boxes visible, correct rates editable');
    check(await page.run(`!document.querySelector('.cgst input:disabled.cdue')`), 'inactive taxes never marked as missing');
    await alt('s');
    check(await cursorOn(active), 'missing GST goes to ' + active);
    await put(local ? '9' : '18');
    if (local) {
      check(await cursorOn('sgst') && await value('sgst') === '9', 'paired local rates');
      await enter();
    }
    check(await cursorOn('alt-s'), 'Enter skips inapplicable tax fields');
    check(await output('CGST Tax') === (local ? '90.00' : '0.00') && await output('SGST Tax') === (local ? '90.00' : '0.00') && await output('IGST Tax') === (local ? '0.00' : '180.00'), 'correct amount under each tax');
    check((await output('Bill total'))?.endsWith('1,180.00'), 'same total without double taxation');
    check(!(await k.said()).includes('Check Tax Details'), 'warning clears after a valid rate');
    await picture(local ? 'tax-tamil-nadu' : 'tax-other-state');
    if (local) await k.widths('tax', { sideways: true });
    await alt('c');
    if (await until("document.querySelector('dialog.cdialog[open]')")) await k.yes();
  }
});
