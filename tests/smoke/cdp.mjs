// Minimal Chrome DevTools Protocol driver using only Node built-ins (Node >= 22).
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const BASE_URL = process.env.BASE_URL || 'http://localhost:8888/weng/app/dailyhomepage/';

// Browser tests use their own file-storage folder (data/ns-<name>, localhost only) so they never touch real data.
// Returns the app URL for that namespace after emptying its folder.
export function testUrl(name) {
  rmSync(new URL('../../data/ns-' + name + '/', import.meta.url), { recursive: true, force: true });
  return BASE_URL + (BASE_URL.includes('?') ? '&' : '?') + 'ns=' + name;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The Status Checkers seed endpoint serves the gitignored private/status-checkers.json. Tests and
// screenshots must never see it, so by default the browser gets the committed example instead.
const EXAMPLE_SEED = new URL('../../private/status-checkers.example.json', import.meta.url);
function exampleSeedBody() {
  const raw = readFileSync(EXAMPLE_SEED, 'utf8');
  const data = JSON.parse(raw);
  return JSON.stringify({ ok: true, hash: 'example-' + createHash('sha1').update(raw).digest('hex'), seed: { categories: data.categories || [], items: data.items } });
}

export async function launch({ width = 1440, height = 900, privateSeed = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dh-chrome-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('Chrome did not start');
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = list.find((t) => t.type === 'page');
    if (!target) await sleep(100);
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
    } else if (msg.method) {
      listeners.forEach((fn) => fn(msg));
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const errors = [];
  listeners.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push('exception: ' + ((d.exception && d.exception.description) || d.text));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    }
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  if (!privateSeed) {
    const body = Buffer.from(exampleSeedBody()).toString('base64');
    listeners.push((m) => {
      if (m.method !== 'Fetch.requestPaused') return;
      send('Fetch.fulfillRequest', {
        requestId: m.params.requestId, responseCode: 200, body,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }],
      }).catch(() => {});
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*api/status-checkers-seed.php*', requestStage: 'Request' }] });
  }

  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  }
  async function waitFor(expression, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try { if (await evaluate(expression)) return true; } catch (e) { /* page navigating */ }
      await sleep(100);
    }
    throw new Error('timeout waiting for: ' + expression);
  }
  async function goto(url) {
    await send('Page.navigate', { url });
    await waitFor('document.readyState === "complete" && !!(window.dh && window.dh.ready)');
  }
  async function reload() {
    await evaluate('window.dh && (window.dh.ready = false), true');
    await send('Page.reload', { ignoreCache: true });
    await waitFor('document.readyState === "complete" && !!(window.dh && window.dh.ready)');
  }
  async function screenshot() {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    return Buffer.from(r.data, 'base64');
  }
  async function close() {
    try { ws.close(); } catch (e) {}
    proc.kill('SIGTERM');
    await sleep(300);
    try { rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
  return { send, evaluate, waitFor, goto, reload, screenshot, close, errors };
}
