// Durga's Password Change (specs/durga-password-plan.md, task 4) in a real Edge against the practice copy:
// Alt+U, P opens it, and so does More's "Change password"; her two boxes, User Details and three buttons;
// every refusal in her words (nothing typed, too short with the keyboard alone, not matched, the same
// password, a weak one); a change, a double Enter on Update sending it once; Clear; a slow cloud (the
// buttons grey, the menu bar shut, a second Alt+U sending nothing); the cloud down; User Details not
// loaded; Exit; every box inside her window from 1024 to 1536 px; a phone; her own file missing; the
// staff, with and without a user name. Pictures in pictures-classic/.
// Run on fresh data:
//   node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-password-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, filesHolding, SCREEN_NOT_LOADED, signIn, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const local = (what) => fetch(`http://127.0.0.1:54321/local/${what}`).then((r) => r.status);
const sql = (query) => fetch('http://127.0.0.1:54321/local/sql', { method: 'POST', body: query }).then((r) => r.json());
const page = await browser(9452);
let failed = 0;
let passed = 0;
const check = (ok, what) => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const picture = async (name) => writeFileSync(join(out, `${name}.png`), await page.shot());
const until = async (expression, ms = 8000) => {
  for (let left = ms; left > 0; left -= 150) {
    if (await page.run(`!!(${expression})`).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};
// By the key's place, as a keyboard sends it: modifiers 1 = Alt, 2 = Ctrl.
const press = async (key, code, vk, modifiers = 0) => {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(250);
};
const alt = (letter) => press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 1);
const ctrlEnter = () => press('Enter', 'Enter', 13, 2);
const enter = async () => {
  await page.key('Enter');
  await sleep(300);
};
/** Two presses of Enter 50 ms apart, as a hand that presses twice. */
const enterTwice = async () => {
  const base = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' };
  for (const pause of [50, 0]) {
    await page.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
    await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(pause);
  }
};
const type = async (text) => {
  await page.type(text);
  await sleep(200);
};
/** Every request of the page waits this long; 0 gives the network back. */
const latency = async (ms) => {
  await page.cdp('Network.enable');
  await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: ms, downloadThroughput: -1, uploadThroughput: -1 });
};
/** From now on, count what the page sends to /api/password (the page's own fetch, counted on its way out). */
const countSends = () => page.run(`(() => {
  if (!window.__passwordSends) {
    const send = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (String(input instanceof Request ? input.url : input).includes('/api/password')) window.__passwordSends.n += 1;
      return send(input, init);
    };
  }
  window.__passwordSends = { n: 0 };
})()`);
const sends = () => page.run('window.__passwordSends?.n ?? -1');

const P = '.cpass';
const UPDATE = `${P} [data-alt="u"]`;
const box = (name) => `${P} [data-box="${name}"]`;
const value = (name) => page.run(`document.querySelector('${box(name)}')?.value ?? null`);
const cursorOn = (selector) => until(`document.activeElement?.matches(${JSON.stringify(selector)})`);
const at = () => page.run(`(() => { const el = document.activeElement; return el?.dataset.box ?? (el?.dataset.alt ? 'alt-' + el.dataset.alt : el?.tagName.toLowerCase() ?? ''); })()`);
const said = () => page.run(`document.querySelector('${P} .csay')?.textContent ?? ''`);
const saying = (words) => until(`(document.querySelector('${P} .csay')?.textContent ?? '') === ${JSON.stringify(words)}`);
const noted = () => page.run(`document.querySelector('${P} .cnote')?.textContent ?? ''`);
const details = () => page.run(`[...document.querySelectorAll('${P} .cpass-who b')].map((b) => b.textContent).join('|')`);
const showing = (text) => until(`[...document.querySelectorAll('${P} .cpass-who b')].map((b) => b.textContent).join('|') === ${JSON.stringify(text)}`);
const userBox = () => page.run(`(() => { const el = document.querySelector('${P} input[autocomplete="username"]'); return el ? [el.hidden, el.value].join(' ') : 'none'; })()`);
/** Each button: its words, the underlined letter, its Alt letter, grey or not. */
const buttons = () => page.run(`[...document.querySelectorAll('${P} .cbtns button')].map((b) => [b.textContent, b.querySelector('u')?.textContent ?? '', b.dataset.alt ?? '', b.disabled].join(':')).join('|')`);
const openMenu = () => page.run(`document.querySelector('.classic-bar > details[open]')?.dataset.key ?? ''`);
const open = async () => {
  await page.go(`${APP}/password`, `document.querySelector('${P}')`);
  await until(`document.activeElement?.matches('${box('password')}')`);
};
/** A new password in both boxes and Update, with the keyboard alone. */
const change = async (password) => {
  await type(password);
  await enter();
  await type(password);
  await enter();
  await enter();
};
const SAY = {
  changed: 'User Password Changed Successfully',
  notMatched: 'New Password and Confirm Password Not Matched',
  empty: 'Type the New Password',
  tooShort: 'The password needs 8 or more letters, digits or signs',
  same: 'That is already the password. Nothing changed.',
  weak: 'The cloud finds this password too easy. Use a longer one, with letters and digits.',
  needsInternet: 'Password change needs the internet. If you are not sure it changed, press Update again: it will say.',
  hint: '8 or more letters, digits or signs',
  othersOut: (who) => `Every other phone, PC or browser signed in as ${who} is now signed out. Sign in there with the new password.`,
};
const STAFF = `(select id from auth.users where email = 'staff@studflow.test')`;

// Every box, button and line keeps inside her window and shows all its words, none lies over another,
// and the window keeps inside the page.
const spills = () => page.run(`(() => {
  const bad = [];
  const frame = document.querySelector('${P}').getBoundingClientRect();
  const main = document.querySelector('main').getBoundingClientRect();
  if (frame.left < main.left - 0.5 || frame.right > main.right + 0.5 || frame.top < main.top - 0.5) bad.push('her window leaves the page');
  const nameOf = (el) => el.dataset.box || el.textContent.trim().slice(0, 24) || el.className;
  const parts = [...document.querySelectorAll('${P} label, ${P} input:not([hidden]), ${P} .cbtns button, ${P} .cpass-who > *, ${P} .cdelhint, ${P} .csay, ${P} .cnote')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  for (const el of parts) {
    const r = el.getBoundingClientRect();
    if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) bad.push(nameOf(el) + ' leaves her window');
    if (el.tagName !== 'INPUT' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) bad.push(nameOf(el) + ' cuts its words');
  }
  for (let i = 0; i < parts.length; i += 1) for (let j = i + 1; j < parts.length; j += 1) {
    const a = parts[i], b = parts[j];
    if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (ra.left < rb.right - 0.5 && rb.left < ra.right - 0.5 && ra.top < rb.bottom - 0.5 && rb.top < ra.bottom - 0.5) bad.push(nameOf(a) + ' lies over ' + nameOf(b));
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  return bad;
})()`);

try {
  await page.scheme('light');
  await page.size(1366, 768);
  await local('up');
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP);

  // ---- Alt+U, P
  await page.go(`${APP}/home`, `document.querySelector('.classic-bar')`);
  await alt('u');
  check((await openMenu()) === 'u', 'Alt+U opens Utilities');
  const utilities = await page.run(`[...document.querySelectorAll('.classic-bar [data-key="u"] .cm-item')].map((a) => a.innerText).join('|')`);
  check(utilities === 'Find|More|Password Change', `Utilities: ${utilities}`);
  const letter = await page.run(`document.querySelector('.classic-bar .cm-item[href="/password"] u')?.textContent ?? ''`);
  check(letter === 'P', `Password Change, its P underlined (${letter})`);
  await press('p', 'KeyP', 80);
  const opened = await until(`location.pathname === '/password' && document.querySelector('${P}')`, 10000);
  check(opened, 'P opens Password Change');
  if (!opened) throw new Error('no Password Change');
  check((await openMenu()) === '', 'the menu closes after choosing');

  // ---- More
  await page.go(`${APP}/more`, `document.querySelector('main a')`);
  const more = await page.run(`[...document.querySelectorAll('main a')].find((a) => a.textContent.includes('Change password'))?.getAttribute('href') ?? ''`);
  check(more === '/password', `More has Change password, leading to ${more}`);
  await page.run(`[...document.querySelectorAll('main a')].find((a) => a.textContent.includes('Change password')).click()`);
  check(await until(`location.pathname === '/password' && document.querySelector('${P}')`, 10000), 'More, Change password: it opens');

  // ---- The screen as it opens
  check(await cursorOn(box('password')), 'the cursor starts in New Password');
  const boxes = await page.run(`[...document.querySelectorAll('${P} label.clabel')].map((label) => { const el = document.getElementById(label.htmlFor); return [label.textContent, el?.type, el?.autocomplete].join(' '); }).join('|')`);
  check(boxes === 'New Password password new-password|Confirm Password password new-password', `the two boxes: ${boxes}`);
  check(await showing('OWNER|OWNER|owner@studflow.test'), `User Details: ${await details()}`);
  const heads = await page.run(`[...document.querySelectorAll('${P} .cpass-who > span')].map((s) => s.textContent).join('|')`);
  check(heads === 'User Details|User Name :|User Group :|E-mail :', `User Details, its caption and labels: ${heads}`);
  check((await userBox()) === 'true OWNER', `a hidden user name box, for a password manager: ${await userBox()}`);
  check((await buttons()) === 'Update:U:u:false|Clear:C:c:false|Exit:x:x:false', `the buttons: ${await buttons()}`);
  const band = await page.run(`document.querySelector('${P} .cdelhint')?.textContent ?? ''`);
  check(band === SAY.hint, `the blue band: ${band}`);
  check((await said()) === '' && (await noted()) === '', 'nothing said yet');
  await picture('password-1366');

  // ---- Update with nothing typed
  await alt('u');
  check(await saying(SAY.empty), `Update with nothing typed: ${await said()}`);
  check((await cursorOn(box('password'))) && (await openMenu()) === '', `the cursor in New Password, no menu opened (${await at()})`);

  // ---- Too short, with the keyboard alone
  await type('Durga26');
  await enter();
  check(await cursorOn(box('confirm')), `Enter in New Password: on to Confirm (${await at()})`);
  await type('Durga26');
  await enter();
  check(await cursorOn(UPDATE), `Enter in Confirm: on to Update (${await at()})`);
  await enter();
  check(await saying(SAY.tooShort), `Enter on Update, 7 letters: ${await said()}`);
  check((await cursorOn(box('password'))) && (await value('password')) === 'Durga26' && (await value('confirm')) === 'Durga26', 'both boxes kept, the cursor in New Password');

  // ---- Not matched
  await type('Durga 2026');
  await enter();
  await type('Durga 2027');
  check((await value('password')) === 'Durga 2026' && (await value('confirm')) === 'Durga 2027', 'what a box held is typed over: the cursor comes with its words selected');
  await ctrlEnter();
  check(await saying(SAY.notMatched), `Ctrl+Enter, two passwords: ${await said()}`);
  check((await cursorOn(box('confirm'))) && (await value('confirm')) === '' && (await value('password')) === 'Durga 2026', 'Confirm emptied, the cursor there, New Password kept');

  // ---- A change; a double Enter on Update sends it once (review focus 3)
  await page.run(`(() => { const el = document.querySelector('${box('password')}'); el.focus(); el.select(); })()`);
  await type('Durga 2026');
  await enter();
  await type('Durga 2026');
  await enter();
  check(await cursorOn(UPDATE), 'both typed, the cursor on Update');
  await countSends();
  await latency(300);
  await enterTwice();
  check(await saying(SAY.changed), `a double Enter on Update: ${await said()}`);
  await latency(0);
  check((await sends()) === 1, `sent once (${await sends()})`);
  check((await noted()) === SAY.othersOut('OWNER'), `the note names OWNER: ${await noted()}`);
  check((await cursorOn(box('password'))) && (await value('password')) === '' && (await value('confirm')) === '', 'both boxes emptied, the cursor in New Password');
  await picture('password-done-1366');

  // ---- The same password again
  await change('Durga 2026');
  check(await saying(SAY.same), `the same password again: ${await said()}`);
  check((await cursorOn(box('password'))) && (await value('password')) === '' && (await value('confirm')) === '' && (await noted()) === '', 'both boxes emptied, the note gone');

  // ---- A weak one
  await change('password123');
  check(await saying(SAY.weak), `password123: ${await said()}`);
  check((await cursorOn(box('password'))) && (await value('password')) === 'password123' && (await value('confirm')) === 'password123', 'both boxes kept, the cursor in New Password');

  // ---- Clear
  await alt('c');
  check(await until(`document.querySelector('${box('password')}').value === '' && document.querySelector('${box('confirm')}').value === ''`) && (await said()) === '' && (await noted()) === '' && (await cursorOn(box('password'))),
    'Alt+C: both boxes and both lines empty, the cursor in New Password');
  check((await openMenu()) === '', 'Alt+C opens no menu');

  // ---- A slow cloud (review focus 5): the buttons grey but keeping their letters, so the menu bar stays shut
  await type('Durga 2027');
  await enter();
  await type('Durga 2027');
  await countSends();
  await latency(1500);
  await alt('u');
  check((await buttons()) === 'Update:U:u:true|Clear:C:c:true|Exit:x:x:true', `while it waits, the buttons are grey and keep their letters: ${await buttons()}`);
  check(await page.run(`document.querySelector('${box('password')}').readOnly && document.querySelector('${box('confirm')}').readOnly`), 'while it waits, the boxes take no typing');
  await alt('u');
  check((await openMenu()) === '', 'Alt+U while it waits opens no menu');
  check((await sends()) === 1, `a second Alt+U while it waits sends nothing (${await sends()} sent)`);
  check(await saying(SAY.changed), `then: ${await said()}`);
  await latency(0);

  // ---- The cloud down: both boxes kept, the cursor on Update, to press again
  await local('down');
  await type('Durga 2028');
  await enter();
  await type('Durga 2028');
  await alt('u');
  check(await saying(SAY.needsInternet), `the cloud down: ${await said()}`);
  check((await cursorOn(UPDATE)) && (await value('password')) === 'Durga 2028' && (await value('confirm')) === 'Durga 2028', `both boxes kept, the cursor on Update (${await at()})`);
  await local('up');
  await alt('u');
  check(await saying(SAY.changed), `the cloud back, Update again: ${await said()}`);

  // ---- User Details not loaded (the connection lost as the screen opens): its words, the values empty.
  // A page opened while the cloud is down is the proxy's own "The cloud is not answering" page.
  await page.cdp('Network.enable');
  await page.cdp('Network.setBlockedURLs', { urls: ['*/api/signed-in*'] });
  await page.go(`${APP}/password`, `document.querySelector('${P}')`);
  check(await saying(SAY.needsInternet), `User Details not loaded: ${await said()}`);
  check((await details()) === '||' && (await userBox()) === 'true ', `the values stay empty: "${await details()}"`);
  await page.cdp('Network.setBlockedURLs', { urls: [] });

  // ---- Exit
  await open();
  await alt('x');
  check(await until(`location.pathname === '/home'`), 'Alt+X: Home');

  // ---- Every width: her window whole, as it opens and with her line and the note
  for (const width of [1024, 1366, 1536]) {
    const height = width === 1536 ? 864 : 768; // 1536 × 864: the owner's PC, 1920 × 1080 at 125%
    await page.size(width, height);
    await open();
    let bad = await spills();
    check(bad.length === 0, `${width} px as it opens: every box, button and line inside her window, none over another${bad.length ? `: ${bad.join('; ')}` : ''}`);
    await change(`Size ${width}`);
    check(await saying(SAY.changed), `${width} px: a change`);
    bad = await spills();
    check(bad.length === 0, `${width} px with her line and the note: all inside, none over another${bad.length ? `: ${bad.join('; ')}` : ''}`);
    if (width === 1024) await picture('password-1024');
    if (width === 1536) await picture('password-done-1536');
  }
  await page.size(1366, 768);

  // ---- A phone gets her screen, laid out 1024 px wide (specs/durga-everywhere-plan.md)
  await page.size(390, 844, true);
  await page.go(`${APP}/password`, `document.querySelector('${P}')`);
  check(await page.run(`document.documentElement.clientWidth === 1024`), "at 390 px /password is Durga's Password Change, 1024 px wide");
  await page.size(1366, 768);

  // ---- Her own file cannot load: her one line instead. Only her file is held back.
  const held = await filesHolding(page, 'cpass-top');
  await page.cdp('Network.enable');
  await page.cdp('Network.setBypassServiceWorker', { bypass: true });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.cdp('Network.setBlockedURLs', { urls: held });
  await page.go(`${APP}/password`, `document.querySelector('main')`);
  check(held.length > 0 && await until(`!document.querySelector('${P}') && document.querySelector('main').innerText.includes(${JSON.stringify(SCREEN_NOT_LOADED)})`, 15000),
    `her file cannot load: "${SCREEN_NOT_LOADED}" (${held.length} file held back)`);
  await page.cdp('Network.setBlockedURLs', { urls: [] });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Network.setBypassServiceWorker', { bypass: false });
  const fallbackLogs = page.logs.length;

  // ---- The staff: their own details, their own name in the note; without a user name, the e-mail
  await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
  await signIn(page, APP, 'staff@studflow.test');
  await open();
  check(await showing('OFFICE|STAFF|staff@studflow.test'), `the staff's User Details: ${await details()}`);
  await change('Office 2026');
  check((await saying(SAY.changed)) && (await noted()) === SAY.othersOut('OFFICE'), `the staff's change names OFFICE: ${await noted()}`);
  await sql(`update private.app_users set user_name = null where user_id = ${STAFF}`);
  try {
    await open();
    check(await showing('—|STAFF|staff@studflow.test'), `without a user name: ${await details()}`);
    check((await userBox()) === 'true staff@studflow.test', `the user name box holds the e-mail: ${await userBox()}`);
    await change('Office 2027');
    check((await saying(SAY.changed)) && (await noted()) === SAY.othersOut('staff@studflow.test'), `the note names the e-mail: ${await noted()}`);
  } finally {
    await sql(`update private.app_users set user_name = 'OFFICE' where user_id = ${STAFF}`);
  }

  const expected = /favicon|Failed to load resource|ERR_BLOCKED|ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/;
  const errors = page.logs.filter((line, i) => !(expected.test(line) || (i < fallbackLogs && /chunk|import/i.test(line))));
  check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failed += 1;
  await picture('password-stopped').catch(() => undefined);
  console.log('STOPPED', error.message);
} finally {
  await local('up');
  console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
  page.close();
  process.exit(failed ? 1 : 0);
}
