// A small driver for Edge (own empty profile): open, wait, look, act. Only used against the practice copy on this PC.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Edge's own files go to a short folder (EDGE_DIR to choose another): under a deep project folder
// the paths of IndexedDB pass Windows' 260 characters, and the offline store cannot open
// ("Internal error opening backing store"), so a walk would test a browser that keeps nothing.
const profiles = process.env.EDGE_DIR || join(tmpdir(), 'studflow-practice');
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ATTACH=<port>: drive the page of a program already running with that debugging port (the PC
// app's development run, desktop-check.mjs) instead of starting Edge.
export async function browser(port = 9340) {
  const attach = Number(process.env.ATTACH) || 0;
  if (attach) port = attach;
  const edge = attach ? null : spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${join(profiles, `edge-${port}`)}`, 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i += 1) {
    await sleep(250);
    target = attach
      ? await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((list) => list.find((t) => t.type === 'page')).catch(() => undefined)
      : await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json()).catch(() => undefined);
  }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  let id = 0;
  const waiting = new Map();
  const logs = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) waiting.get(message.id)?.(message);
    if (message.method === 'Runtime.exceptionThrown') logs.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') logs.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
    // A browser's own box (confirm, alert) stops the page until it is answered, and every later
    // step of a check would wait for ever. Answer No, and say it was asked: it counts as an error.
    if (message.method === 'Page.javascriptDialogOpening') {
      logs.push(`browser ${message.params.type} box: ${message.params.message}`);
      void cdp('Page.handleJavaScriptDialog', { accept: false }).catch(() => undefined);
    }
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    waiting.set(id, (message) => (message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result)));
    socket.send(JSON.stringify({ id, method, params }));
  });
  await cdp('Page.enable');
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp('Runtime.enable');
  const run = async (expression) => {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  // Another target of this browser (a service worker), on its own socket. Its emulation lasts only as
  // long as the socket is open.
  const session = async (url) => {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', () => reject(new Error(`cannot reach ${url}`)));
    });
    let n = 0;
    const answers = new Map();
    ws.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) answers.get(message.id)?.(message);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      n += 1;
      answers.set(n, (message) => (message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    return { send, close: () => ws.close() };
  };
  const workers = [];
  return {
    cdp, run, logs,
    // No internet for the page and for its service worker, which fetches for the page from its own
    // context: emulating the page alone would leave the worker free to reach the server.
    async offline(on) {
      const conditions = { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
      await cdp('Network.enable');
      await cdp('Network.emulateNetworkConditions', conditions);
      for (const worker of workers.splice(0)) {
        await worker.send('Network.emulateNetworkConditions', conditions).catch(() => undefined);
        worker.close();
      }
      if (!on) return;
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      for (const target of list.filter((t) => t.type === 'service_worker' && t.webSocketDebuggerUrl)) {
        const worker = await session(target.webSocketDebuggerUrl);
        await worker.send('Network.enable');
        await worker.send('Network.emulateNetworkConditions', conditions);
        workers.push(worker);
      }
    },
    async go(url, until = 'true') {
      await cdp('Page.navigate', { url });
      for (let i = 0; i < 100; i += 1) {
        await sleep(120);
        // Since the loading shell (64ed469) a page shows a grey skeleton first: wait until it has gone.
        if (await run(`document.readyState === 'complete' && !document.querySelector('[aria-label="Loading page"]') && !!(${until})`).catch(() => false)) return;
      }
      throw new Error(`never ready: ${url}`);
    },
    async size(width, height, mobile = false, scale = 1) {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
    },
    async scheme(value) {
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    },
    async shot(full = false) {
      const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, ...(full ? { clip: await run(`({ x: 0, y: 0, width: document.documentElement.clientWidth, height: Math.min(6000, document.documentElement.scrollHeight), scale: 1 })`) } : {}) });
      return Buffer.from(data, 'base64');
    },
    async key(key, modifiers = 0) {
      const code = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38 }[key];
      const base = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers, ...(key === 'Enter' ? { text: '\r' } : {}) };
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    },
    async type(text) {
      await cdp('Input.insertText', { text });
    },
    close() {
      for (const worker of workers.splice(0)) worker.close();
      socket.close();
      edge?.kill();
    },
  };
}

// Through Durga's Login, the only sign-in (specs/durga-everywhere-plan.md). Its boxes are React's own:
// the cursor in User Name says the window has started, so what is typed is not drawn over.
export async function signIn(page, app = process.env.APP ?? 'http://localhost:3100', email = 'owner@studflow.test') {
  await page.go(`${app}/login`, `document.activeElement?.matches('.clogin input[name="user"]') || location.pathname !== '/login'`);
  if (await page.run(`location.pathname !== '/login'`)) return;
  await page.run(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set(document.querySelector('.clogin input[name="user"]'), ${JSON.stringify(email)}); set(document.querySelector('.clogin input[name="password"]'), 'any-password'); document.querySelector('.clogin form').requestSubmit(); })()`);
  for (let i = 0; i < 60 && !(await page.run(`location.pathname !== '/login'`).catch(() => false)); i += 1) await sleep(200);
}

// What a Durga screen says when its own file did not come (src/components/load-screen.tsx).
export const SCREEN_NOT_LOADED = 'This screen did not load. Check the internet, then press F5.';

// The script files this page has fetched whose text holds `mark`: a part loaded only when used, as
// Durga's screens are (load-screen.tsx). Held back alone, they stand for "her file did not come"
// while the page around it still runs; every script held back would stop the page from starting.
export function filesHolding(page, mark) {
  return page.run(`(async () => {
    // Turbopack loads a later part by a <script> of its own; a file from the memory cache may leave
    // no timing entry, so both are read.
    const scripts = [...new Set([...performance.getEntriesByType('resource').map((e) => e.name), ...[...document.scripts].map((s) => s.src)])]
      .filter((url) => url.includes('/_next/static/chunks/') && new URL(url).pathname.endsWith('.js'));
    const holding = [];
    for (const url of scripts) if ((await (await fetch(url)).text()).includes(${JSON.stringify(mark)})) holding.push(url);
    return holding;
  })()`);
}
