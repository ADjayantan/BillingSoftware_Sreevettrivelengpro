// What the walks of Durga's Customer Order, Delivery Challan and Sales Invoice share: the keys, the mouse, and
// what stands on the screen. Only against the practice copy on this PC.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, filesHolding, SCREEN_NOT_LOADED, signIn, sleep } from './cdp.mjs';

export const APP = process.env.APP ?? 'http://localhost:3100';
export const START = ['New', 'Find', 'Cancel', 'Exit'];
export const NEW = ['Save', 'New', 'Find', 'Cancel', 'Exit'];
export const FINDING = ['New', 'Find', 'Cancel', 'Exit'];
export const EDIT = ['Update', 'Cancel', 'Exit'];
/** A line of the grid in the entry row: the aqua Update and Delete over the column's. */
export const LINE_NEW = ['Save', 'New', 'Find', 'Update', 'Delete', 'Cancel', 'Exit'];
export const LINE_EDIT = ['Update', 'Delete', 'Cancel', 'Exit'];
/** The windows of the PC; 1536 × 742 is the owner's browser window. */
const WIDTHS = (process.env.WIDTHS ?? '1024x768 1093x768 1280x720 1366x768 1536x742 1536x864').split(' ').map((size) => size.split('x').map(Number));
export const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const dmy = (iso) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
export const dayAfter = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export async function goodsKit(port, name) {
  const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
  mkdirSync(out, { recursive: true });
  const page = await browser(port);
  const J = JSON.stringify;
  let passed = 0;
  let failed = 0;
  const check = (ok, what) => {
    if (ok) passed += 1;
    else failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  };
  const local = (what, body) => fetch(`http://127.0.0.1:54321/local/${what}`, body === undefined ? {} : { method: 'POST', body });
  const sql = async (query) => (await local('sql', query)).json();
  const picture = async (what) => writeFileSync(join(out, `${what}.png`), await page.shot());
  const until = async (expression, ms = 8000) => {
    for (let left = ms; left > 0; left -= 150) {
      if (await page.run(`!!(${expression})`).catch(() => false)) return true;
      await sleep(150);
    }
    return false;
  };

  // ---- The keyboard and the mouse. By the key's place, as a keyboard sends it: modifiers 1 = Alt, 2 = Ctrl.
  const press = async (key, code, vk, modifiers = 0) => {
    const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
    await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(250);
  };
  const alt = (letter) => press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 1);
  const ctrlEnter = () => press('Enter', 'Enter', 13, 2);
  const yes = () => press('y', 'KeyY', 89);
  const no = () => press('n', 'KeyN', 78);
  const del = () => press('Delete', 'Delete', 46);
  const down = () => press('ArrowDown', 'ArrowDown', 40);
  const up = () => press('ArrowUp', 'ArrowUp', 38);
  const tab = () => press('Tab', 'Tab', 9);
  const enter = async () => {
    await page.key('Enter');
    await sleep(300);
  };
  const type = async (text) => {
    await page.type(text);
    await sleep(200);
  };
  /** Type into the box the cursor is in, over what it holds, and Enter. */
  const typeOver = async (text) => {
    await page.run('document.activeElement.select?.()');
    if (text === '') await press('Backspace', 'Backspace', 8);
    else await type(text);
  };
  const put = async (text) => {
    await typeOver(text);
    await enter();
  };
  const mouse = async (selector, clicks = 1) => {
    const point = await page.run(`(() => { const el = document.querySelector(${J(selector)}); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.x + Math.min(r.width / 2, 200), y: r.y + r.height / 2 }; })()`);
    if (!point) throw new Error(`nothing to click: ${selector}`);
    for (let clickCount = 1; clickCount <= clicks; clickCount += 1) {
      await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount });
      await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount });
    }
    await sleep(300);
  };
  /** A box's value set as React sees typing: a date, a select. */
  const setBox = (selector, text) => page.run(`(() => { const el = document.querySelector(${J(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${J(text)});
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  /** The cloud as this signed-in browser sees it; `status` beside the reply. */
  const api = (path, method = 'GET', body) => page.run(`fetch(${J(path)}, { method: ${J(method)}, headers: { 'content-type': 'application/json' }${body ? `, body: ${J(J(body))}` : ''} })
    .then(async (r) => ({ status: r.status, ...(await r.json()) }))`);

  // ---- What stands on the screen
  const W = '.cord';
  const box = (what) => `${W} [data-box="${what}"]`;
  const PARTY = `${W} [data-place="party"] input`;
  const ITEM = `${W} [data-place="item"] input`;
  const WHERE = `(() => { const el = document.activeElement; if (!el) return '';
    if (el.name === 'dd-step') return 'step-' + el.value;
    if (el.dataset.box) return el.dataset.box; const place = el.closest('[data-place]'); if (place) return place.dataset.place;
    if (el.closest('.cpend tbody')) return 'pending-' + (el.sectionRowIndex + 1);
    if (el.closest('.cord-list tbody')) return 'row-' + el.cells[0].textContent;
    if (el.closest('.cord-scroll tbody')) return 'line-' + (el.sectionRowIndex + 1);
    if (el.dataset.alt) return 'alt-' + el.dataset.alt;
    return el.getAttribute('aria-label') || el.id || el.tagName.toLowerCase(); })()`;
  const at = () => page.run(WHERE);
  const cursorOn = (where) => until(`${WHERE} === ${J(where)}`);
  const value = (what) => page.run(`document.querySelector(${J(box(what))})?.value ?? null`);
  const text = (selector) => page.run(`(() => { const el = document.querySelector(${J(selector)}); return el ? (el.value ?? el.textContent) : null; })()`);
  const output = (label) => page.run(`document.querySelector('${W} output[aria-label="${label}"]')?.textContent ?? null`);
  const number = () => page.run(`document.querySelector('${W} output#g-no')?.textContent ?? null`);
  const said = () => page.run(`document.querySelector('${W} .csay')?.textContent ?? ''`);
  const saying = (words) => until(`document.querySelector('${W} .csay')?.textContent === ${J(words)}`);
  const question = () => page.run(`document.querySelector('dialog.cdialog[open] p')?.textContent ?? ''`);
  const asked = (words) => until(`document.querySelector('dialog.cdialog[open] p')?.textContent === ${J(words)}`);
  const working = () => page.run(`[...document.querySelectorAll('${W} .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())`);
  const works = (buttons) => until(`JSON.stringify([...document.querySelectorAll('${W} .cbtns button')].filter((b) => !b.disabled).map((b) => b.textContent.trim())) === ${J(J(buttons))}`);
  const rowsOf = (selector) => page.run(`[...document.querySelectorAll(${J(selector)})].map((r) => [...r.cells].map((c) => c.textContent))`);
  const grid = () => rowsOf(`${W} .cord-scroll tbody tr`);
  const list = () => rowsOf(`${W} .cord-list tbody tr`);
  const pending = () => rowsOf(`${W} .cpend tbody tr`);
  const heads = (selector) => page.run(`[...document.querySelectorAll(${J(selector)})].map((c) => c.textContent).join('|')`);
  /** The list's numbers are these, top to bottom. */
  const listed = (numbers) => until(`JSON.stringify([...document.querySelectorAll('${W} .cord-list tbody tr')].map((r) => r.cells[0].textContent)) === ${J(J(numbers))}`);
  const options = () => page.run(`[...document.querySelectorAll('${W} [role="option"]')].map((o) => o.firstElementChild.textContent)`);
  const parties = () => page.run(`[...document.querySelectorAll('${W} .cparties tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))`);

  /** As a person finds one: Cancel until Start, Find, the words, Enter. */
  const find = async (words) => {
    // Start and an active search both offer New and Find. Close the previous query first.
    if (await page.run("!!document.querySelector('input#g-no')")) await alt('c');
    for (let i = 0; i < 3 && !eq(await working(), START); i += 1) {
      await alt('c');
      if (await question()) await yes();
    }
    await alt('f');
    await until(`document.activeElement?.id === 'g-no' && document.activeElement.tagName === 'INPUT'`);
    await type(words);
    await enter();
  };
  /** Party Code typed and taken. */
  const party = async (code) => {
    await mouse(PARTY);
    await put(code);
    await until(`document.querySelector(${J(PARTY)}).value === ${J(code)} && document.querySelector('${W} .cdrop-name input').value !== ''`);
  };

  // Every box keeps inside its frame and shows all its words; no head of a grid is cut; nothing lies over
  // another thing; the page does not scroll sideways.
  const spills = () => page.run(`(() => {
    const bad = [];
    const nameOf = (el) => el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 24) || el.className;
    const pen = document.createElement('canvas').getContext('2d');
    const parts = [...document.querySelectorAll('${W} .cbox input:not([type=radio]), ${W} .cbox select, ${W} .cbox output, ${W} .cbox button, ${W} .cbtns button, ${W} .cbox .clabel, ${W} .chead-cap, ${W} .cred')].filter((el) => {
      if (el.matches('.csi-more')) return false; // it stands on the edge of its box
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    for (const el of parts) {
      const r = el.getBoundingClientRect();
      const frame = el.closest('.cbox, .cbtns').getBoundingClientRect();
      if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves its frame');
      const style = getComputedStyle(el);
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - (el.tagName === 'SELECT' ? 20 : el.type === 'date' ? 22 : 0);
      const words = el.tagName === 'SELECT' ? (el.selectedOptions[0]?.text ?? '') : el.type === 'date' ? (el.value || el.matches('.cnodate') ? '30-11-2026' : 'dd-mm-yyyy') : el.tagName === 'INPUT' ? '' : el.textContent;
      if (['BUTTON', 'OUTPUT', 'SPAN'].includes(el.tagName) ? el.scrollWidth > el.clientWidth + 1 && style.display !== 'inline' : words && pen.measureText(words).width > room + 1) bad.push(nameOf(el) + ' cuts its words');
    }
    // Boxes of the same row keep apart.
    const solid = [...document.querySelectorAll('${W} .cord-entry input, ${W} .cord-entry select, ${W} .cord-entry button, ${W} .cord-foot input, ${W} .cord-foot output, ${W} .chead input, ${W} .chead output')];
    for (let i = 0; i < solid.length; i += 1) for (let j = i + 1; j < solid.length; j += 1) {
      const [a, b] = [solid[i].getBoundingClientRect(), solid[j].getBoundingClientRect()];
      if (a.width && b.width && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(nameOf(solid[i]) + ' lies over ' + nameOf(solid[j]));
    }
    for (const cell of document.querySelectorAll('${W} .cord-scroll th, ${W} .cord-list th')) if (cell.scrollWidth > cell.clientWidth + 1) bad.push('the head "' + cell.textContent + '" is cut');
    if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways (' + document.documentElement.scrollWidth + ')');
    return bad;
  })()`);

  /** Every width of the PC with what is on the screen now. 1536 × 742 is the owner's browser window. `tall`: more than a window is meant to hold. */
  const widths = async (what, { sideways = false, tall = false } = {}) => {
    for (const [width, height] of WIDTHS) {
      await page.size(width, height);
      await sleep(400);
      const bad = await spills();
      if (!sideways) {
        const over = await page.run(`(() => { const el = document.querySelector('${W} .cord-scroll'); return el.scrollWidth - el.clientWidth; })()`);
        if (over > 1) bad.push(`the grid scrolls sideways by ${over} px`);
      }
      check(bad.length === 0, `${width} × ${height}, ${what}: every box inside its frame, every word whole${bad.length ? `: ${bad.join('; ')}` : ''}`);
      const over = await page.run('document.documentElement.scrollHeight - innerHeight');
      check(tall || height < 742 || over <= 0, `${width} × ${height}, ${what}: the page ${over <= 0 ? 'fits the window' : `is ${over} px taller than the window`}`);
      // Measure capacity in single-line items, even for an empty grid. A fixed 30px estimate
      // loses a whole row at 768px. The middle row has the same collapsed borders as real items.
      const rows = await page.run(`(() => {
        const el = document.querySelector('${W} .cord-scroll');
        const room = el.clientHeight - el.querySelector('thead').getBoundingClientRect().height;
        const probe = el.querySelector('table').cloneNode(false);
        probe.style.cssText = 'position:absolute;top:0;visibility:hidden;pointer-events:none';
        const body = probe.createTBody();
        for (let i = 0; i < 3; i++) body.insertRow().insertCell().textContent = 'Item';
        el.append(probe);
        try {
          const line = body.rows[1].getBoundingClientRect().height;
          return line > 0 ? Math.floor(room / line) : 0;
        } finally {
          probe.remove();
        }
      })()`);
      check(rows >= (height < 768 ? 3 : 4), `${width} × ${height}, ${what}: the grid fits ${rows} single-line items`);
      await picture(`${name}-${what}-${width}x${height}`);
    }
    await page.size(1366, 768);
    await sleep(300);
  };

  /** A phone, laid out 1024 px wide (specs/durga-everywhere-plan.md). */
  const phone = async (path) => {
    await page.size(390, 844, true);
    await page.go(`${APP}${path}`, `document.querySelector('${W}')`);
    check(await page.run('document.documentElement.clientWidth === 1024'), `at 390 px ${path} is Durga's own, 1024 px wide`);
    await picture(`${name}-phone-390`);
    await page.size(1366, 768);
  };

  let fallbackLogs = 0;
  /** Durga's own file cannot load (a PC offline before its first use here): her one line instead. Only her file is held back. */
  const fallback = async (path, mark) => {
    const held = await filesHolding(page, mark);
    await page.cdp('Network.enable');
    await page.cdp('Network.setBypassServiceWorker', { bypass: true });
    await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
    await page.cdp('Network.setBlockedURLs', { urls: held });
    await page.go(`${APP}${path}`, `document.querySelector('main')`);
    check(held.length > 0 && await until(`!document.querySelector('${W}') && document.querySelector('main').innerText.includes(${J(SCREEN_NOT_LOADED)})`, 15000),
      `Durga's file cannot load: "${SCREEN_NOT_LOADED}" (${held.length} file held back)`);
    await page.cdp('Network.setBlockedURLs', { urls: [] });
    await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
    await page.cdp('Network.setBypassServiceWorker', { bypass: false });
    fallbackLogs = page.logs.length;
  };

  /** The walk itself, then the count. `expected`: the errors a step makes on purpose. */
  const walk = async (steps) => {
    try {
      await page.scheme('light');
      await page.size(1366, 768);
      await local('up');
      await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
      await signIn(page, APP);
      await steps();
      const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
      const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
      check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
    } catch (error) {
      failed += 1;
      await picture(`${name}-stopped`).catch(() => undefined);
      console.log('STOPPED', error.message, '\n  the screen said:', await said().catch(() => ''), '| asked:', await question().catch(() => ''), '| the cursor:', await at().catch(() => ''));
    } finally {
      await local('up');
      console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
      page.close();
      process.exit(failed ? 1 : 0);
    }
  };

  return {
    page, check, local, sql, picture, until, sleep, press, alt, ctrlEnter, yes, no, del, down, up, tab, enter, type, typeOver, put, mouse, setBox, api,
    W, box, PARTY, ITEM, at, cursorOn, value, text, output, number, said, saying, question, asked, working, works, grid, list, pending, heads, listed, options, parties, find, party,
    spills, widths, phone, fallback, walk,
  };
}
