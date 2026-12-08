// Durga's Login (specs/durga-login-plan.md, step 9), in a real Edge against the practice copy: the
// window on a Classic PC, its keys and words, a user name and an e-mail signing in, and the new look
// on a phone and a narrow window. Pictures in pictures-classic/. With the argument "program" it drives
// the PC app's development run instead, and checks only Exit, which closes the program.
// Run on fresh data: node handoff/practice-copy/fresh.mjs . handoff/practice-copy/classic-login-check.mjs
//               and: node handoff/practice-copy/fresh.mjs . --program 9451 handoff/practice-copy/classic-login-check.mjs program
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, sleep } from './cdp.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'pictures-classic');
mkdirSync(out, { recursive: true });
const APP = process.env.APP ?? 'http://localhost:3100';
const program = process.argv[2] === 'program';
const page = await browser(9397);
let failed = 0;
let passed = 0;
const check = (ok, what) => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const J = JSON.stringify;
const shown = (selector) => page.run(`(() => { const e = document.querySelector(${J(selector)}); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; })()`);
const picture = async (name) => writeFileSync(join(out, `${name}.png`), await page.shot());
// By the key's place (KeyX), as a keyboard sends it: modifiers 1 = Alt.
const press = async (key, code, vk, modifiers = 0) => {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(150);
};
const alt = (letter) => press(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 1);
/** Key by key, as a person types (Input.insertText is the paste or the IME). */
const typeKeys = async (text) => {
  for (const ch of text) {
    const up = ch.toUpperCase();
    const code = /[a-z]/i.test(ch) ? `Key${up}` : /\d/.test(ch) ? `Digit${ch}` : ch === ' ' ? 'Space' : '';
    const vk = /[a-z\d ]/i.test(ch) ? up.charCodeAt(0) : 0;
    const base = { key: ch, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
    await page.cdp('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, unmodifiedText: ch, ...base });
    await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }
  await sleep(100);
};
const enter = async () => {
  await page.key('Enter');
  await sleep(150);
};
const until = async (expression, tries = 60) => {
  for (let i = 0; i < tries; i += 1) {
    if (await page.run(expression).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};

const USER = '.clogin input[name="user"]';
const PASS = '.clogin input[name="password"]';
const BUTTONS = `[...document.querySelectorAll('.clogin-btns button')]`;
const value = (selector) => page.run(`document.querySelector(${J(selector)})?.value ?? null`);
const active = (selector) => page.run(`document.activeElement === document.querySelector(${J(selector)})`);
const activeButton = (i) => page.run(`document.activeElement === ${BUTTONS}[${i}]`);
const sayIs = (words) => `(document.querySelector('.clogin .csay')?.textContent ?? '') === ${J(words)}`;
const say = () => page.run(`document.querySelector('.clogin .csay')?.textContent ?? ''`);
const colour = (selector, what = 'backgroundColor') => page.run(`getComputedStyle(document.querySelector(${J(selector)}))[${J(what)}]`);
const signedOut = () => page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'cookies' });
const CHECK = 'Check Username or Password for Sign in';
const OFFLINE = 'Login needs the internet';

if (program) {
  // The PC app's development run: a page of the program cannot be told apart by the site, only by the bridge.
  await page.size(1366, 768);
  await page.go(`${APP}/login`, `!!document.querySelector('.clogin')`);
  check(await shown('.clogin'), "the PC app shows Durga's Login");
  check(await page.run(`(() => { const b = ${BUTTONS}[0]; return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.title; })()`), 'Exit is ready in the PC app, with no tip about tabs');
  const exitColours = `${await colour('.clogin-exit')} ${await colour('.clogin-exit', 'color')}`;
  check(exitColours === 'rgb(224, 0, 0) rgb(255, 255, 255)', `in Durga's red: ${exitColours}`);
  await picture('login-program-1366');
  const port = Number(process.env.ATTACH);
  // The window closes on the key going down: the program may never answer the key coming up.
  await Promise.race([alt('x'), sleep(1500)]);
  let gone = false;
  for (let i = 0; i < 40 && !gone; i += 1) {
    gone = await fetch(`http://127.0.0.1:${port}/json/version`).then(() => false, () => true);
    if (!gone) await sleep(250);
  }
  check(gone, 'Alt+X closes the program');
  console.log(`\n${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

await page.size(1366, 768);
// A device seen for the first time: no look, no session from an earlier run.
await page.cdp('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
await page.go(`${APP}/login`, `!!document.querySelector('.clogin')`);
// The width alone chooses the look (specs/sign-out-plan.md): the server's own page says Classic.
check(await page.run(`document.documentElement.dataset.look === 'classic'`)
  && await page.run(`fetch('/login').then((r) => r.text()).then((html) => html.includes('<html lang="en-IN" data-look="classic">'))`), "<html> is Durga's look from the server");
check(await shown('.clogin'), "Durga's Login window shows at 1366 px");
check(!(await shown('.look-new-only')), "the new look's sign-in stays hidden");
// The words of the strip, as a reader hears them: the gear is a picture (aria-hidden) whose own
// letters are not part of the title.
const title = await page.run(`(() => {
  const strip = document.querySelector('.clogin h1')?.cloneNode(true);
  strip?.querySelectorAll('[aria-hidden="true"]').forEach((picture) => picture.remove());
  return strip?.textContent.trim() ?? '';
})()`);
check(title === 'Login', `the title strip says Login: ${title}`);
const band = await page.run(`document.querySelector('.clogin-band')?.textContent.trim() ?? ''`);
check(band === 'STUDFLOW', `the band says STUDFLOW: ${band}`);
const labels = await page.run(`[...document.querySelectorAll('.clogin label')].map((l) => l.textContent.trim()).join('|')`);
check(labels === 'User Name|Password', `the boxes: ${labels}`);
const buttons = await page.run(`${BUTTONS}.map((b) => b.textContent.trim()).join('|')`);
check(buttons === 'Exit|Clear|Login', `the buttons in Durga's order: ${buttons}`);
const letters = await page.run(`${BUTTONS}.map((b) => b.querySelector('u')?.textContent ?? '').join('|')`);
check(letters === 'x|C|L', `their letters underlined: ${letters}`);
const words = await page.run('document.body.innerText');
check(!/\d{5}\s?\d{5}|ER SOFTWARE|Last Modification/i.test(words), 'no phone number, maker or "Last Modification" of the old program');
check(await active(USER), 'the cursor starts in User Name');
const colours = {
  desk: await colour('.clogin-desk'),
  window: await colour('.clogin'),
  band: await colour('.clogin-band', 'color'),
  box: await colour('.clogin-box'),
  label: await colour('.clogin label', 'color'),
  exit: `${await colour('.clogin-exit')} ${await colour('.clogin-exit', 'color')}`,
  clear: `${await colour('.clogin-clear')} ${await colour('.clogin-clear', 'color')}`,
  login: `${await colour('.clogin-login')} ${await colour('.clogin-login', 'color')}`,
};
check(J(colours) === J({
  desk: 'rgb(171, 171, 171)',
  window: 'rgb(255, 224, 192)',
  band: 'rgb(168, 0, 168)',
  box: 'rgb(192, 255, 192)',
  label: 'rgb(0, 0, 255)',
  exit: 'rgb(207, 207, 207) rgb(68, 68, 68)', // grey in a browser: it cannot close a tab
  clear: 'rgb(255, 192, 128) rgb(0, 0, 255)',
  login: 'rgb(0, 128, 0) rgb(255, 255, 255)',
}), `Durga's colours: ${J(colours)}`);
await picture('login-classic-1366');

await typeKeys('office');
check(await value(USER) === 'office' && await colour(USER, 'textTransform') === 'uppercase', 'typed letters are drawn as capitals');
await enter();
check(await active(PASS), 'Enter in User Name goes to Password');
await page.type('wrong-password');
await enter();
check(await until(sayIs(CHECK)), "a wrong password gets Durga's sentence");
check(await value(PASS) === '' && await active(PASS), 'the Password box is emptied, the cursor in it');
check(await page.run('location.pathname') === '/login', 'still on /login');
await picture('login-refused-1366');

await alt('c');
check(await value(USER) === '' && await value(PASS) === '' && await say() === '' && await active(USER), 'Alt+C empties both boxes and the sentence, the cursor in User Name');
await typeKeys('nobody');
await enter();
await page.type('any-password');
await enter();
check(await until(sayIs(CHECK)) && await value(PASS) === '' && await active(PASS), 'an unknown name: the same sentence, the cursor in Password too');

const exitButton = `${BUTTONS}[0]`;
check(await page.run(`${exitButton}.getAttribute('aria-disabled') === 'true' && ${exitButton}.title === 'Close the browser tab to leave'`), 'Exit is grey in a browser, its tip says to close the tab');
await alt('x');
await sleep(300);
check(await page.run('location.pathname') === '/login' && await shown('.clogin'), 'Alt+X leaves the page as it was');

await alt('c');
await typeKeys('office');
await enter();
await page.type('any-password');
await page.cdp('Network.enable');
await page.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await alt('l');
check(await until(sayIs(OFFLINE)), 'offline, Login says it needs the internet');
check(await value(PASS) === 'any-password' && await activeButton(2), 'it keeps the password, and the cursor waits on Login');
await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
// Online, but the press never reaches the server: the sentence again, never an error page.
await alt('c');
await typeKeys('office');
await enter();
await page.type('any-password');
await page.cdp('Network.setBlockedURLs', { urls: ['*/login*'] });
await alt('l');
check(await until(sayIs(OFFLINE)) && await shown('.clogin'), 'a press that never reaches the server says the same, on the same page');
await page.cdp('Network.setBlockedURLs', { urls: [] });

await alt('c');
await page.run(`document.querySelector(${J(USER)}).focus()`);
await page.type('office ');
await page.run(`document.querySelector(${J(PASS)}).focus()`);
await page.type('any-password');
await alt('l');
check(await until(`location.pathname === '/home'`, 120), 'a pasted name and Alt+L sign in: /home');

await signedOut();
await page.go(`${APP}/login`, `!!document.querySelector('.clogin')`);
await typeKeys('owner@studflow.test');
await enter();
await page.type('any-password');
await enter();
check(await until(`location.pathname === '/home'`, 120), 'an e-mail in User Name signs in too');

await signedOut();
await page.go(`${APP}/login?next=/billing`, `!!document.querySelector('.clogin')`);
await typeKeys('OWNER');
await enter();
await page.type('any-password');
await enter();
check(await until(`location.pathname === '/billing'`, 120), 'and goes on to the page it was asked for: /billing');

await signedOut();
await page.size(1536, 864);
await page.go(`${APP}/login`, `!!document.querySelector('.clogin')`);
check(await shown('.clogin'), "Durga's window at 1536 px, the office PC");
await typeKeys('owner');
await picture('login-classic-1536');

await page.size(1023, 768);
await page.go(`${APP}/login`, `!!document.querySelector('input[type=password]')`);
check(!(await shown('.clogin')) && await shown('.look-new-only form'), "at 1023 px: the new look's sign-in, not Durga's window");
// The hidden window holds a name and a password; its keys must not send them.
await page.run(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  set(document.querySelector(${J(USER)}), 'office'); set(document.querySelector(${J(PASS)}), 'any-password'); document.body.focus(); })()`);
await alt('l');
await sleep(1500);
check(await page.run('location.pathname') === '/login', 'there Alt+L sends nothing');

await page.size(390, 844, true);
await page.go(`${APP}/login`, `!!document.querySelector('input[type=password]')`);
check(!(await shown('.clogin')) && await shown('.look-new-only form'), "a phone gets the new look's sign-in");
await picture('login-new-390');

// A PC that chose the new look before 8 Dec 2026: Durga's window all the same, and the choice goes.
await page.size(1366, 768);
await page.run(`localStorage.setItem('studflow-look', 'new')`);
await page.go(`${APP}/login`, `!!document.querySelector('.clogin')`);
check(await shown('.clogin') && !(await shown('.look-new-only form')) && (await page.run(`localStorage.getItem('studflow-look')`)) === null,
  "a PC with the old choice stored gets Durga's window, and the choice is cleared");

const errors = page.logs.filter((line) => !/favicon|Failed to load resource/.test(line));
check(errors.length === 0, `no errors in the browser${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);

console.log(`\n${passed} passed, ${failed} failed. Pictures: ${out}`);
page.close();
process.exit(failed ? 1 : 0);
