import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function fileUrl(relPath) {
  return pathToFileURL(resolve(ROOT, relPath)).href;
}

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForTarget(port, timeout) {
  const deadline = Date.now() + timeout;
  let lastErr = 'no target';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page;
      lastErr = 'no page target';
    } catch (err) {
      lastErr = err.message;
    }
    await sleep(100);
  }
  throw new Error(`CDP target not available: ${lastErr}`);
}

function connect(wsUrl) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => res(ws);
    ws.onerror = (e) => rej(new Error(`WebSocket failed: ${e.message || 'unknown'}`));
  });
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } catch {
    try { proc.kill(); } catch {}
  }
}

function removeWithRetries(dir) {
  for (let i = 0; i < 5; i++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      spawnSync('cmd', ['/c', 'ping', '-n', '1', '-w', '150', '127.0.0.1'], { stdio: 'ignore', windowsHide: true });
    }
  }
}

export async function withPage(url, run, opts = {}) {
  const {
    width = 1280,
    height = 720,
    initScript,
    network = [],
    timeout = 20000,
  } = opts;

  const profile = mkdtempSync(join(tmpdir(), 'bellion-cdp-'));
  const port = await freePort();
  const errors = [];
  const requests = [];
  let proc;
  let ws;

  const noteError = (text) => {
    if (text) errors.push(String(text));
  };

  try {
    proc = spawn(BRAVE, [
      '--headless=new',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--no-first-run',
      '--no-default-browser-check',
      '--metrics-recording-only',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      'about:blank',
    ], { stdio: 'ignore', windowsHide: true });

    const target = await waitForTarget(port, timeout);
    ws = await connect(target.webSocketDebuggerUrl);

    const pending = new Map();
    let nextId = 0;
    let handlers = () => {};

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else p.resolve(msg.result ?? {});
        return;
      }
      try { handlers(msg); } catch (err) { noteError(err.message); }
    };

    const send = (method, params = {}) => new Promise((resolvePromise, rejectPromise) => {
      const id = ++nextId;
      pending.set(id, { resolve: resolvePromise, reject: rejectPromise });
      ws.send(JSON.stringify({ id, method, params }));
    });

    handlers = (msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails || {};
        noteError(d.exception?.description || d.text || 'page exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        noteError(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry?.level === 'error') {
        noteError(msg.params.entry.text);
      } else if (msg.method === 'Fetch.requestPaused') {
        const { requestId, request } = msg.params;
        if (request.method === 'OPTIONS') {
          send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 204,
            responseHeaders: [
              { name: 'Access-Control-Allow-Origin', value: '*' },
              { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
              { name: 'Access-Control-Allow-Headers', value: 'content-type' },
              { name: 'Access-Control-Max-Age', value: '86400' },
            ],
          }).catch(() => {});
          return;
        }
        requests.push({ url: request.url, method: request.method, body: request.postData ?? '' });
        const mock = network.find((n) => request.url.includes(n.match));
        if (request.url.includes('google.com/s2/favicons')) {
          send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [] }).catch(() => {});
        } else if (mock) {
          const body = Buffer.from(JSON.stringify(mock.json)).toString('base64');
          send('Fetch.fulfillRequest', {
            requestId,
            responseCode: mock.status ?? 200,
            responseHeaders: [
              { name: 'Content-Type', value: 'application/json' },
              { name: 'Access-Control-Allow-Origin', value: '*' },
              { name: 'Access-Control-Allow-Headers', value: 'content-type' },
            ],
            body,
          }).catch(() => {});
        } else {
          send('Fetch.continueRequest', { requestId }).catch(() => {});
        }
      }
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: false,
    });
    if (initScript) {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
    }
    await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await send('Page.navigate', { url });

    const page = {
      errors,
      requests,
      async evaluate(expression) {
        const out = await send('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: true,
          userGesture: true,
        });
        if (out.exceptionDetails) {
          const d = out.exceptionDetails;
          throw new Error(d.exception?.description || d.text || 'evaluate failed');
        }
        return out.result?.value;
      },
      async waitFor(expression, waitMs = timeout) {
        const deadline = Date.now() + waitMs;
        let last;
        while (Date.now() < deadline) {
          try {
            last = await this.evaluate(expression);
            if (last) return;
          } catch {
            last = undefined;
          }
          await sleep(100);
        }
        throw new Error(`waitFor timed out: ${expression} (last: ${JSON.stringify(last)})`);
      },
      async screenshot(relPath) {
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const out = resolve(ROOT, relPath);
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, Buffer.from(shot.data, 'base64'));
        return relPath;
      },
    };

    await page.waitFor('location.href !== "about:blank" && document.readyState === "complete"', timeout);
    await run(page);
  } finally {
    try { ws?.close(); } catch {}
    killTree(proc);
    await sleep(250);
    removeWithRetries(profile);
  }
}
