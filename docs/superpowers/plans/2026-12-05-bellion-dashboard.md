# Bellion Startup Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single-file Bellion dashboard that Brave opens at startup: weather + clock, three live market tiles, one-click website shortcuts, and a synced today's task board.

**Architecture:** One self-contained `index.html` (markup + inline CSS + inline JS) that reads/writes a single `localStorage` key and fetches weather/quote JSON directly from two CORS-friendly endpoints. A dependency-free Node 26 test harness drives Brave over the DevTools Protocol (real browser, real CSS, screenshots). A PowerShell script sets Brave's startup page in the active profile.

**Tech Stack:** HTML/CSS/vanilla JS; Node 26 `node:test` + global `WebSocket`; Brave 158 headless via CDP; PowerShell 5.1 for the setup script.

**Spec:** `docs/design.md`

## Global Constraints

- The app is exactly one file: `C:\Codes\Home Page\index.html`. No frameworks, no external CSS/JS/font files, no npm dependencies.
- Page is opened as `file:///C:/Codes/Home%20Page/index.html`.
- One storage key: `bellion.home.v1`, shape exactly as in the design (`sites`, `tasks`, `settings`, `quotes`).
- Weather: Open-Meteo, no key. Quotes: `https://scanner.tradingview.com/global/scan` POST, symbols `MCX:GOLD1!`, `NSE:NIFTY`, `NASDAQ:IXIC`, no key.
- Default location Mumbai `19.076, 72.877`. Clock is 24-hour by default.
- At 1280×720 the document must not scroll vertically; horizontal scroll lives inside the Websites and Tasks rows, and the right task card scrolls internally.
- Tokens (exact): canvas `#EFEEEA`, surface `#FFFFFF`, ink `#17171A`, muted `#63636A`, border `#E5E3DD`, dark `#17181B`, accent `#F4501E`, accent-soft `#FFEDE6`, accent-ink `#9C2E0A`, up-ink `#1B7A43` on `#E5F4EB`, down-ink `#A92A2A` on `#FBE9E9`, ink-on-accent `#2A1208`.
- `prefers-reduced-motion` disables non-essential transitions. Text contrast ≥ 4.5:1.
- Setup script must be PowerShell 5.1 compatible (no `??`, no `-Parallel`, no ternary).
- Tests run with `node --test tests/<file>.test.mjs`; no test may require the internet (network is mocked).
- Commit after every task.

## Review Focus

The five failure modes most likely to bite a real user, each pinned to the task that tests it:

1. **Malformed Add-Website input** (`javascript:`, `ftp:`, blank, duplicate, 300-char name) — must be rejected with a visible reason, never saved or executed. Task 7.
2. **Storage cleared, corrupted, or disabled** — the page must still render with seeds and a warning, never a blank screen. Task 3.
3. **Offline / endpoint failure** (weather or quotes) — keep the last cached values, mark them offline; no JS error, no layout shift. Task 4 + Task 5.
4. **Overflowing content** (20 tasks, 60-char site names, long city) — page stays 1280×720, cards truncate, the right list scrolls inside its card. Task 8 + Task 9.
5. **Rapid repeated actions** (double-toggle, add spam, delete then undo) — one source of truth, no duplicate rows, no lost task. Task 8 + Task 9.

---

### Task 1: Browser test harness (Brave + CDP, dependency-free)

**Files:**
- Create: `tools/harness.mjs`
- Create: `tests/harness.test.mjs`
- Create: `.gitignore`
- Init: git repository at `C:\Codes\Home Page`

**Interfaces:**
- Produces:
  - `withPage(url, run, opts?) -> Promise<void>` — launches headless Brave with a temp profile and the free-port CDP endpoint, waits for the page target, calls `run(page)`, always closes the browser and deletes the profile.
  - `opts`: `{ width = 1280, height = 720, initScript?, network?, timeout = 20000 }`
  - `page`: `{ evaluate(expr) -> Promise<any>, waitFor(expr, timeout?) -> Promise<void>, screenshot(path) -> Promise<string>, errors: string[], requests: {url, method, body}[] }`
  - `fileUrl(relPath) -> string` — absolute `file:///` URL with spaces percent-encoded.
  - `network` entry: `{ match: string, json: object, status?: number }` — fulfilled via CDP `Fetch`; every fulfilled or continued request is recorded in `requests`.

- [ ] **Step 1: Initialise the repository and ignore artefacts**

```powershell
cd "C:\Codes\Home Page"
git init
```

`.gitignore`:

```
node_modules/
artifacts/
*.bellion-backup-*.json
```

- [ ] **Step 2: Write the failing harness test**

`tests/harness.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

test('evaluates JS, screenshots, collects no errors', async () => {
  await withPage('data:text/html,<title>t</title><h1>ok</h1>', async (page) => {
    assert.equal(await page.evaluate('1 + 1'), 2);
    const png = await page.screenshot('artifacts/harness.png');
    assert.ok(png.endsWith('harness.png'));
    assert.deepEqual(page.errors, []);
  });
});

test('mocks a cross-origin fetch', async () => {
  const html = `data:text/html,<script>
    fetch('https://api.open-meteo.com/v1/forecast').then(r => r.json())
      .then(j => { document.title = j.k; });
  </script>`;
  await withPage(html, async (page) => {
    await page.waitFor('document.title === "mocked"');
    assert.equal(page.requests[0].url, 'https://api.open-meteo.com/v1/forecast');
  }, { network: [{ match: 'api.open-meteo.com', json: { k: 'mocked' } }] });
});

test('fileUrl encodes the space in the project path', () => {
  const url = fileUrl('index.html');
  assert.match(url, /^file:\/\/\/C:\/Codes\/Home%20Page\/index\.html$/);
});
```

- [ ] **Step 3: Run it to confirm it fails**

Run: `node --test tests/harness.test.mjs`
Expected: FAIL — cannot find module `../tools/harness.mjs`.

- [ ] **Step 4: Implement `tools/harness.mjs`**

Use only `node:child_process`, `node:fs`, `node:os`, `node:path`, `node:net`, and global `fetch`/`WebSocket`. Requirements:

- Headless flags: `--headless=new --disable-gpu --disable-extensions --no-first-run --no-default-browser-check --remote-debugging-port=<freePort> --user-data-dir=<tempProfile> <url>`. Brave path is `C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe`.
- Enable `Runtime`, `Page`, `Log`; collect `Runtime.exceptionThrown`, `Log.entryAdded` with level `error`, and `Runtime.consoleAPICalled` type `error` into `page.errors`.
- `evaluate`: `Runtime.evaluate` with `returnByValue: true, awaitPromise: true`; throw on `exceptionDetails`.
- `waitFor`: poll `evaluate` every 100 ms until truthy or timeout, then throw with the expression and last value.
- `screenshot`: `Emulation.setDeviceMetricsOverride` at `opts.width/height`, `Page.captureScreenshot`, write PNG under the repo root, create `artifacts/` if needed, return the path.
- `network` mocks: `Fetch.enable` with `patterns: [{ urlPattern: '*', requestStage: 'Request' }]`; on `Fetch.requestPaused`, match `entry.match` as a substring of the URL, then `Fetch.fulfillRequest` with `200`, `content-type: application/json`, `access-control-allow-origin: *`, and the base64 body; otherwise `Fetch.continueRequest`. Favicon requests (`google.com/s2/favicons`) are always fulfilled with `204` so tests never touch the internet. Record `{url, method, postData}` for every paused request.
- Cleanup in `finally`: `proc.kill()`, then remove the temp profile with retries (Windows file locks).

- [ ] **Step 5: Run the harness tests**

Run: `node --test tests/harness.test.mjs`
Expected: 3 passing tests, `artifacts/harness.png` exists and is a valid PNG over 1 KB.

- [ ] **Step 6: Commit**

```powershell
git add .gitignore tools/harness.mjs tests/harness.test.mjs
git commit -m "test: add dependency-free Brave CDP harness"
```

---

### Task 2: Page shell — tokens, top bar, header, rail, section frames

**Files:**
- Create: `index.html`
- Create: `tests/shell.test.mjs`

**Interfaces:**
- Produces: DOM contract used by every later task — `#topbar`, `#clock`, `#date`, `#weather`, `#stat-gold`, `#stat-nifty`, `#stat-nasdaq` (each `.stat` with `[data-value]` and `.delta`), `#websites`, `#site-search`, `#site-filters`, `#sites-row`, `#tasks-row`, `#tasks-panel`, `.rail-btn` (4), `#add-site-btn`, `#settings-btn`, `#toast`, and `window.__bellionReady = true` after init.

- [ ] **Step 1: Write the failing shell test**

`tests/shell.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

test('shell renders the full frame at 1280x720 without page scroll', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor('window.__bellionReady === true');
    assert.equal(await page.evaluate('document.title'), 'Bellion');
    for (const sel of ['#topbar', '#clock', '#date', '#weather', '#websites',
      '#site-search', '#site-filters', '#sites-row', '#tasks-row', '#tasks-panel',
      '#add-site-btn', '#settings-btn', '#toast']) {
      assert.equal(await page.evaluate(`!!document.querySelector(${JSON.stringify(sel)})`), true, sel);
    }
    assert.equal(await page.evaluate('document.querySelectorAll(".stat").length'), 3);
    assert.equal(await page.evaluate('document.querySelectorAll(".rail-btn").length'), 4);
    assert.ok(await page.evaluate('document.documentElement.scrollHeight <= 721'));
    assert.deepEqual(page.errors, []);
  });
  await pageShot();
});

async function pageShot() {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor('window.__bellionReady === true');
    await page.screenshot('artifacts/02-shell-1280.png');
  });
}
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `node --test tests/shell.test.mjs`
Expected: FAIL — `index.html` missing / `ERR_FILE_NOT_FOUND`.

- [ ] **Step 3: Build the shell**

Create `index.html` with:

- `<title>Bellion</title>`, meta viewport, system font stack per the design, `color-scheme: light`.
- CSS custom properties for the exact tokens, 20 px card radii, 14 px control radii, full-round chips.
- A 24 px page padding grid: top bar (dark, 64 px, inset, rounded 20 px), then a two-zone body: 64 px floating rail + main column, with the 320 px right column reserved for `#tasks-panel`.
- Top bar: brand dot, `#weather` block (placeholder icon, `--°`, city), `#date`, and `#clock` right-aligned. Bell + avatar outside the bar on the right.
- Header: `BELLION` wordmark with the `O` as an orange ring (a styled span), `#add-site-btn` dark pill "+ New", and three `.stat` blocks with placeholder values and `.delta` pills.
- Sections: "Websites" heading with count, search, empty `#site-filters` / `#sites-row`; "Today's Tasks" heading with `#tasks-row`; dark `#tasks-panel` with placeholder heading.
- Left rail with 4 `.rail-btn` icon buttons (`aria-label`: Home, Websites, Tasks, Settings).
- `#toast` hidden by default.
- End of script: `window.__bellionReady = true;`.
- `prefers-reduced-motion` rule already in place.

- [ ] **Step 4: Run the shell test and inspect the screenshot**

Run: `node --test tests/shell.test.mjs`
Expected: PASS. Then open `artifacts/02-shell-1280.png` and check it matches the reference skeleton: dark rounded bar, wordmark + New + three stats, two section headings, dark card on the right, rail on the left.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/shell.test.mjs
git commit -m "feat: add Bellion page shell and design tokens"
```

---

### Task 3: Core store, seeds, persistence

**Files:**
- Modify: `index.html` (add `BellionCore` and boot logic)
- Create: `tests/store.test.mjs`

**Interfaces:**
- Produces `window.BellionCore` (plain object; state is mutated in place unless noted):
  - `STORAGE_KEY = 'bellion.home.v1'`
  - `seed() -> State` — 8 sites, 4 tasks, default settings, empty quotes
  - `load(storage?) -> { state: State, warning: string|null }` — merges/repairs stored state over `seed()`
  - `save(state, storage?) -> boolean`
  - `addTask(state, { title, due? }) -> Task`; `toggleTask(state, id) -> void`; `deleteTask(state, id) -> boolean`; `clearCompleted(state) -> Task[]`
  - `addSite(state, { name, url, tags }) -> { ok, site?, error? }`; `updateSite(state, id, patch) -> { ok, error? }`; `deleteSite(state, id) -> Site|undefined`; `normalizeUrl(raw) -> string|null`
  - `formatPrice(value, symbol) -> string`; `formatChange(pct) -> { text, dir }`
  - `exportJson(state) -> string`; `importJson(text) -> { ok, state?, error? }`
  - Shapes: Site `{id,name,url,tags[],createdAt}`; Task `{id,title,due,done,createdAt,completedAt}`; Settings `{city,lat,lon,hour24}`; State `{sites,tasks,settings,quotes}`.

- [ ] **Step 1: Write the failing store tests**

`tests/store.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

test('seeds 8 sites and 4 tasks on first run', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate('BellionCore.load().state.sites.length'), 8);
    assert.equal(await page.evaluate('BellionCore.load().state.tasks.length'), 4);
    assert.equal(await page.evaluate('BellionCore.load().state.settings.city'), 'Mumbai');
  });
});

test('adds a task, survives reload, and never duplicates on double save', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate('BellionCore.save(BellionCore.addTask(BellionCore.load().state, { title: "Ship it", due: "18:00" }))');
    await page.evaluate('BellionCore.save(BellionCore.load().state)');
    assert.equal(await page.evaluate('BellionCore.load().state.tasks.length'), 5);
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    assert.equal(await page.evaluate('BellionCore.load().state.tasks.at(-1).title'), 'Ship it');
    assert.equal(await page.evaluate('BellionCore.load().state.tasks.length'), 5);
  });
});

test('recovers from corrupted storage with a warning', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate('localStorage.setItem("bellion.home.v1", "{not json")');
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    const out = await page.evaluate('JSON.stringify(BellionCore.load())');
    const { state, warning } = JSON.parse(out);
    assert.equal(state.tasks.length, 4);
    assert.ok(warning);
    assert.equal(await page.evaluate('document.querySelector("#storage-warning").hidden'), false);
  });
});

test('renders with seeds and warns when storage writes are denied', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate('BellionCore.load().state.sites.length'), 8);
    assert.equal(await page.evaluate('document.querySelector("#storage-warning").hidden'), false);
  }, {
    initScript: 'Storage.prototype.setItem = function () { throw new DOMException("denied", "SecurityError"); };',
  });
});
```

- [ ] **Step 2: Run to confirm they fail**

Run: `node --test tests/store.test.mjs`
Expected: FAIL — `BellionCore` is undefined.

- [ ] **Step 3: Implement the core and boot**

- `BellionCore` as a plain object inside the inline script; all functions pure except the named mutators.
- `load`: parse `localStorage`; on missing key return `seed()`; on parse error or wrong shape return `seed()` + warning and overwrite once; repair each array item's missing fields. Repairing must **not** replace an existing empty `sites`/`tasks` array with seed data — an empty list is a valid user state. On "storage writes denied", keep the in-memory state and expose the warning.
- `save`: `JSON.stringify` + `setItem`; return `false` on throw (quota/denied) and set an in-memory flag.
- URL normalisation: trim; accept only `http:`/`https:`; if no scheme, prefix `https://`; return `null` otherwise.
- `addSite`: reject empty name, name > 60 chars, duplicate URL, invalid URL — with an `error` string.
- `formatPrice`: `Intl.NumberFormat` with `en-IN` for `MCX`/`NSE`, `en-US` for `NASDAQ`, 2 decimals. `formatChange`: sign + 2 decimals + `%`, `dir` = `up|down|flat`.
- Boot on `DOMContentLoaded`: `const { state, warning } = load()`, render seeds (cards can be minimal now), show `#storage-warning` if `warning` or saves fail, set `__bellionReady`.
- Add a hidden `#storage-warning` element to the shell markup.

- [ ] **Step 4: Run the store tests**

Run: `node --test tests/store.test.mjs`
Expected: 4 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/store.test.mjs
git commit -m "feat: add local store, seeds, and recovery"
```

---

### Task 4: Live clock and weather

**Files:**
- Modify: `index.html`
- Create: `tests/weather.test.mjs`

**Interfaces:**
- Consumes: `BellionCore` from Task 3.
- Produces: `BellionCore.weatherInfo(code) -> { label, icon }`, `buildWeatherUrl(lat, lon) -> string`, `formatClock(date, hour24) -> string`, `formatDate(date) -> string`, `geocodeUrl(q) -> string`, `parseGeocode(json) -> {name,country,lat,lon}[]`.
- DOM: `#weather` shows `#weather-temp`, `#weather-desc`, `#weather-city`; `#clock` ticks every second; `#date` = `Sat, 5 Dec`.

- [ ] **Step 1: Write the failing tests**

`tests/weather.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';
const weather = { current: { temperature_2m: 24.4, weather_code: 2, is_day: 1 } };

test('WMO codes map to labels and clock formats both ways', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.deepEqual(
      JSON.parse(await page.evaluate('JSON.stringify(BellionCore.weatherInfo(0))')),
      { label: 'Clear sky', icon: 'sun' });
    assert.equal(await page.evaluate('BellionCore.weatherInfo(61).label'), 'Rain');
    assert.equal(await page.evaluate('BellionCore.weatherInfo(999).label'), 'Unknown');
    assert.equal(await page.evaluate('BellionCore.formatClock(new Date(2026,11,5,14,3,9), true)'), '14:03:09');
    assert.equal(await page.evaluate('BellionCore.formatClock(new Date(2026,11,5,14,3,9), false)'), '02:03:09 PM');
    assert.equal(await page.evaluate('BellionCore.formatDate(new Date(2026,11,5))'), 'Sat, 5 Dec');
  });
});

test('weather renders from the live endpoint and the clock ticks', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.waitFor('document.querySelector("#weather-temp").textContent.includes("24")');
    assert.equal(await page.evaluate('document.querySelector("#weather-desc").textContent'), 'Partly cloudy');
    assert.equal(await page.evaluate('document.querySelector("#weather-city").textContent'), 'Mumbai');
    const t1 = await page.evaluate('document.querySelector("#clock").textContent');
    await new Promise(r => setTimeout(r, 1100));
    assert.notEqual(await page.evaluate('document.querySelector("#clock").textContent'), t1);
  }, { network: [{ match: 'api.open-meteo.com/v1/forecast', json: weather }] });
});

test('weather failure keeps the last value and marks it offline', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.waitFor('document.querySelector("#weather").dataset.state === "offline"');
    assert.equal(await page.evaluate('document.querySelector("#weather-temp").textContent'), '--°');
  }, { network: [{ match: 'api.open-meteo.com/v1/forecast', json: { error: true }, status: 500 }] });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/weather.test.mjs`
Expected: FAIL — helpers missing.

- [ ] **Step 3: Implement weather + clock**

- WMO map at least: 0 Clear sky/sun, 1 Mainly clear/sun, 2 Partly cloudy/cloud-sun, 3 Overcast/cloud, 45/48 Fog/fog, 51–57 Drizzle/drizzle, 61–67 Rain/rain, 71–77 Snow/snow, 80–82 Showers/rain, 95–99 Thunderstorm/storm; unknown → Unknown/cloud.
- Forecast URL: `https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lon>&current=temperature_2m,weather_code,apparent_temperature,is_day` — assert this exact string in the test.
- Geocode URL: `https://geocoding-api.open-meteo.com/v1/search?name=<encoded>&count=5&language=en&format=json`.
- Round temperature to a whole number for the bar, show city from settings, set `#weather.dataset.state = 'live'|'loading'|'offline'`.
- Refresh every 10 minutes; re-run on `visibilitychange` when the tab becomes visible; clear timers on pagehide.
- Clock: `setInterval` 1 s, padded HH:MM:SS, 12-hour adds `AM/PM`; store the interval id.
- On failure: keep last rendered temp (or `--°`), `dataset.state = 'offline'`, and set a `title` with the last-updated time.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/weather.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/weather.test.mjs
git commit -m "feat: add live clock and Open-Meteo weather"
```

---

### Task 5: Live market tiles

**Files:**
- Modify: `index.html`
- Create: `tests/market.test.mjs`

**Interfaces:**
- Produces: `BellionCore.parseQuotes(json) -> { [symbol]: { value, changePct, changeAbs } }`, `buildQuoteRequest() -> { url, body }`, `applyQuotes(state, map) -> void`.
- DOM: `#stat-gold`/`#stat-nifty`/`#stat-nasdaq` expose `[data-value]`, `.delta` (adds `is-up`/`is-down`/`is-flat`), and `dataset.state = 'live'|'offline'|'loading'`.

- [ ] **Step 1: Write the failing tests**

`tests/market.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';
const tv = { data: [
  { s: 'NSE:NIFTY', d: ['NIFTY', 25698.9, 0.1965027, 50.4, null] },
  { s: 'NASDAQ:IXIC', d: ['IXIC', 24186.7792, -2.3664462, -586.24, null] },
  { s: 'MCX:GOLD1!', d: ['GOLD1!', 130242, 0.3304753, 429, 'INR'] },
] };

test('parses and formats the three quotes', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    const map = JSON.parse(await page.evaluate(`JSON.stringify(BellionCore.parseQuotes(${JSON.stringify(tv)}))`));
    assert.equal(map['NSE:NIFTY'].value, 25698.9);
    assert.equal(await page.evaluate('BellionCore.formatPrice(130242, "MCX:GOLD1!")'), '1,30,242.00');
    assert.equal(await page.evaluate('BellionCore.formatPrice(25698.9, "NSE:NIFTY")'), '25,698.90');
    assert.equal(await page.evaluate('BellionCore.formatPrice(24186.78, "NASDAQ:IXIC")'), '24,186.78');
    assert.deepEqual(
      JSON.parse(await page.evaluate('JSON.stringify(BellionCore.formatChange(-2.3664462))')),
      { text: '-2.37%', dir: 'down' });
  });
});

test('tiles update live and colour the delta by direction', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.waitFor('document.querySelector("#stat-nifty").dataset.state === "live"');
    assert.equal(await page.evaluate('document.querySelector("#stat-nifty [data-value]").textContent'), '25,698.90');
    assert.ok(await page.evaluate('document.querySelector("#stat-nifty .delta").classList.contains("is-up")'));
    assert.ok(await page.evaluate('document.querySelector("#stat-nasdaq .delta").classList.contains("is-down")'));
    assert.ok(await page.evaluate('document.querySelector("#stat-gold .delta").classList.contains("is-up")'));
    const quoteReq = page.requests.find(r => r.url.includes('scanner.tradingview.com'));
    assert.ok(quoteReq);
    assert.match(quoteReq.body, /"MCX:GOLD1!"/);
  }, { network: [{ match: 'scanner.tradingview.com', json: tv }] });
});

test('offline start shows the cached close, not an empty tile', async () => {
  const seeded = {
    sites: [], tasks: [], settings: { city: 'Mumbai', lat: 19.076, lon: 72.877, hour24: true },
    quotes: [{ symbol: 'NSE:NIFTY', value: 25500, changePct: 0.5, updatedAt: '2026-12-05T09:30:00Z' }],
  };
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.waitFor('document.querySelector("#stat-nifty").dataset.state === "offline"');
    assert.equal(await page.evaluate('document.querySelector("#stat-nifty [data-value]").textContent'), '25,500.00');
  }, {
    initScript: `localStorage.setItem('bellion.home.v1', ${JSON.stringify(JSON.stringify(seeded))});`,
    network: [{ match: 'scanner.tradingview.com', json: { error: 'down' }, status: 503 }],
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/market.test.mjs`
Expected: FAIL — quote helpers missing.

- [ ] **Step 3: Implement quotes**

- POST JSON `{ symbols: { tickers: ['MCX:GOLD1!','NSE:NIFTY','NASDAQ:IXIC'] }, columns: ['name','close','change','change_abs','currency'] }`; parse by `d.s`.
- Render value + delta; add `is-up`/`is-down`/`is-flat`; `title` shows "as of HH:MM".
- Refresh every 60 s and on visibility; last values cached in `state.quotes` and saved after each success; on failure, hydrate from cache then set `dataset.state = 'offline'`.
- Guard all DOM writes with element-existence checks.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/market.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/market.test.mjs
git commit -m "feat: add live market tiles with offline cache"
```

---

### Task 6: Websites grid, search, filters, one-click open

**Files:**
- Modify: `index.html`
- Create: `tests/sites.test.mjs`

**Interfaces:**
- Produces: `BellionCore.filterSites(state, { q, tag }) -> Site[]`, `BellionCore.faviconUrl(url) -> string`, `renderSites()`.
- DOM: `a.site-card` with `.site-card__favicon img`, `.site-card__name`, `.site-card__domain`, `.site-card__tags`; `[data-site-filter]` chips; `#site-search`; card markup carries `data-site-id`.

- [ ] **Step 1: Write the failing tests**

`tests/sites.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

test('renders 8 seed sites, opens in a new tab, and uses a favicon', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 8);
    assert.equal(await page.evaluate('document.querySelector(".site-card__link").target'), '_blank');
    assert.equal(await page.evaluate('document.querySelector(".site-card__link").rel'), 'noopener');
    assert.match(await page.evaluate('document.querySelector(".site-card__favicon img").src'), /google\.com\/s2\/favicons/);
    assert.equal(await page.evaluate('document.querySelectorAll("#site-filters [data-site-filter]").length >= 2'), true);
  });
});

test('search and tag chips narrow the row', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      const i = document.querySelector('#site-search');
      i.value = 'mail'; i.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 1);
    await page.evaluate(`(() => {
      const i = document.querySelector('#site-search'); i.value = '';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-site-filter="Finance"]').click();
    })()`);
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 4);
  });
});

test('favicon failure falls back to an initial tile', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      const img = document.querySelector('.site-card__favicon img');
      img.dispatchEvent(new Event('error'));
      img.dispatchEvent(new Event('error'));
    })()`);
    assert.equal(await page.evaluate('document.querySelector(".site-card__fallback").textContent'), 'N');
  });
});
```

The seed tags in Step 3 make the counts exact: `mail` matches only Gmail, and the `Finance` chip matches NSE, TradingView, Yahoo Finance and Moneycontrol (4).

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/sites.test.mjs`
Expected: FAIL — `.site-card` missing.

- [ ] **Step 3: Implement the grid**

- Seed sites exactly (name, url, tags):
  `NSE India — https://www.nseindia.com — [Finance, Markets]`;
  `TradingView — https://www.tradingview.com — [Finance, Tools]`;
  `Yahoo Finance — https://finance.yahoo.com — [Finance, News]`;
  `Moneycontrol — https://www.moneycontrol.com — [Finance, News]`;
  `Gmail — https://mail.google.com — [Tools]`;
  `YouTube — https://www.youtube.com — [Social]`;
  `ChatGPT — https://chatgpt.com — [AI, Tools]`;
  `GitHub — https://github.com — [Tools]`.
- Render in the horizontal `#sites-row` (scroll-snap, `overflow-x: auto`, hidden scrollbar), 5-ish cards visible at 1280.
- Chips: `All` plus unique tags sorted with Finance first; clicking sets `aria-pressed` and filters.
- Search matches name, domain, and tags, case-insensitive; empty state "No sites match".
- Favicon: `https://www.google.com/s2/favicons?domain=<hostname>&sz=64`; `error` handler hides the img and shows a monogram from the first letter, tinted with a hash of the name.
- Card is an `<article class="site-card">` with a stretched `<a class="site-card__link" href target="_blank" rel="noopener">` overlay covering the card; edit/delete buttons sit above the overlay (no button nested inside an anchor). One click anywhere on the card opens the site.

- [ ] **Step 4: Run the tests (fix the pinned expectation to the exact seed count)**

Run: `node --test tests/sites.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/sites.test.mjs
git commit -m "feat: add one-click website grid with search and filters"
```

---

### Task 7: Add / edit / delete websites (with validation and undo)

**Files:**
- Modify: `index.html`
- Create: `tests/sites-crud.test.mjs`

**Interfaces:**
- Consumes: `addSite`, `updateSite`, `deleteSite`, `normalizeUrl` from Task 3.
- DOM: `#site-dialog` (`<dialog>`), `#site-name`, `#site-url`, `#site-tags`, `#site-save`, `#site-error`; card controls `[data-edit-site]`, `[data-delete-site]`; undo via `#toast-undo`.

- [ ] **Step 1: Write the failing tests**

`tests/sites-crud.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';
const open = `document.querySelector('#add-site-btn').click();`;

test('rejects javascript:, blank and duplicate URLs without closing the dialog', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(open);
    for (const url of ['javascript:alert(1)', '   ', 'https://www.nseindia.com']) {
      await page.evaluate(`(() => {
        document.querySelector('#site-name').value = 'Test';
        document.querySelector('#site-url').value = ${JSON.stringify(url)};
        document.querySelector('#site-save').click();
      })()`);
      assert.equal(await page.evaluate('document.querySelector("#site-dialog").open'), true);
      assert.ok((await page.evaluate('document.querySelector("#site-error").textContent')).length > 0);
    }
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 8);
  });
});

test('adds a valid site, persists it, edits it, then deletes with undo', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(open);
    await page.evaluate(`(() => {
      document.querySelector('#site-name').value = 'Economic Times';
      document.querySelector('#site-url').value = 'economictimes.indiatimes.com';
      document.querySelector('#site-tags').value = 'News, Markets';
      document.querySelector('#site-save').click();
    })()`);
    await page.waitFor('document.querySelectorAll(".site-card").length === 9');
    assert.equal(await page.evaluate('BellionCore.load().state.sites.at(-1).url'), 'https://economictimes.indiatimes.com');
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 9);

    await page.evaluate('document.querySelector("[data-delete-site]").click()');
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 8);
    await page.evaluate('document.querySelector("#toast-undo").click()');
    assert.equal(await page.evaluate('document.querySelectorAll(".site-card").length'), 9);
  });
});

test('long names are truncated, not allowed to break the row', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      const s = BellionCore.load().state;
      BellionCore.addSite(s, { name: 'A'.repeat(60), url: 'https://example.com', tags: ['Tools'] });
      BellionCore.save(s); location.reload();
    })()`);
    await page.waitFor(ready);
    const name = await page.evaluate(`(() => {
      const el = [...document.querySelectorAll('.site-card__name')].find(n => n.textContent.startsWith('AAA'));
      return { h: el.clientHeight, sh: el.scrollHeight, overflow: getComputedStyle(el).textOverflow };
    })()`);
    assert.equal(name.overflow, 'ellipsis');
    assert.ok(name.h <= 24);
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/sites-crud.test.mjs`
Expected: FAIL — dialog missing.

- [ ] **Step 3: Implement CRUD**

- `+ New` opens the dialog in add mode; edit buttons open it prefilled.
- On save: `addSite`/`updateSite`; show `error` inline, keep dialog open; on success close, re-render, save, toast.
- Tags input: comma-separated, trimmed, max 3, Title Case; unknown tags become new chips.
- Delete: immediate removal + 5 s toast "Site removed — Undo". Undo re-inserts at the original index.
- Re-render both count and cards after every change; keep the current filter/search.
- Focus the name field on open; Escape closes (`<dialog>` default); `aria-labelledby` set.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/sites-crud.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/sites-crud.test.mjs
git commit -m "feat: add editable websites with validation and undo"
```

---

### Task 8: Today's Tasks — card row

**Files:**
- Modify: `index.html`
- Create: `tests/tasks-row.test.mjs`

**Interfaces:**
- Produces: `BellionCore.filterTasks(state, { status }) -> Task[]`, `renderTasks()` shared by the row and the panel (Task 9).
- DOM: `.task-card[data-task-id]` with `[data-task-toggle]` (checkbox button), `.task-card__title`, `.task-card__due`, `.task-card__status`; chips `[data-task-filter]`; `#tasks-row`; first open card gets `is-active`.

- [ ] **Step 1: Write the failing tests**

`tests/tasks-row.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

test('renders tasks with one active card and filters by status', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card").length'), 4);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card.is-active").length'), 1);
    assert.equal(await page.evaluate('document.querySelector("#tasks-row .task-card.is-active").dataset.taskId'),
      await page.evaluate('BellionCore.load().state.tasks[0].id'));
    await page.evaluate(`document.querySelector('[data-task-filter="Done"]').click()`);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card").length'), 0);
  });
});

test('toggling in the row updates the panel and survives reload', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    const id = await page.evaluate('document.querySelector("#tasks-row [data-task-id]").dataset.taskId');
    await page.evaluate(`document.querySelector('[data-task-id="${id}"] [data-task-toggle]').click()`);
    assert.equal(await page.evaluate(`document.querySelector('#tasks-panel [data-task-id="${id}"]').dataset.done`), 'true');
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    assert.equal(await page.evaluate(`document.querySelector('#tasks-row [data-task-id="${id}"]')?.dataset.done ?? 'gone'`),
      'true');
  });
});

test('double-clicking a checkbox cannot create duplicates', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      const b = document.querySelector('#tasks-row [data-task-toggle]');
      b.click(); b.click();
      const checkboxes = [...document.querySelectorAll('#tasks-row [data-task-toggle]')];
      return checkboxes.length;
    })()`);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card[data-done=\\"true\\"]").length'), 0);
    assert.equal(await page.evaluate('BellionCore.load().state.tasks.filter(t => t.done).length'), 0);
  });
});
```

Note: the checkbox toggles a task, so clicking it twice ends at "open" and the row (Open filter) still shows it; that is the expected single-source-of-truth behaviour.

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/tasks-row.test.mjs`
Expected: FAIL — `.task-card` missing.

- [ ] **Step 3: Implement the row**

- Four seed tasks: Review Nifty opening range 09:15; Check Gold Mini levels 10:00; Update watchlist 12:30; Back up notes 17:00.
- Card: status stripe, title, due (`Today · 09:15`), status pill (Open/Done), round toggle checkbox (`aria-checked`), hover edit/delete.
- Row is a horizontal scroll-snap container; overflow hidden scrollbar. The default chip is **All**, so a task stays visible after it is ticked (needed by the double-toggle test and by undo).
- Chips All / Open / Done filter; counts reflect the filtered set in the heading (e.g. "4 tasks").
- `is-active` on the first open task only; no orange when all are done.
- Re-render row and panel from one `render()` after any mutation.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/tasks-row.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/tasks-row.test.mjs
git commit -m "feat: add today's task card row"
```

---

### Task 9: Today's Tasks — right-hand checklist panel

**Files:**
- Modify: `index.html`
- Create: `tests/tasks-panel.test.mjs`

**Interfaces:**
- Consumes: `addTask`, `toggleTask`, `deleteTask`, `clearCompleted`, `filterTasks`.
- DOM: `#tasks-panel`, `#task-progress` (text `"2 of 4 done"`), `#task-list` (internal scroll), `.task-row[data-task-id][data-done]`, `#task-add-input`, `#task-add-btn`, `#clear-completed`, `#toast-undo`.

- [ ] **Step 1: Write the failing tests**

`tests/tasks-panel.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

test('adds, completes and clears tasks with undo', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelector("#task-progress").textContent.trim()'), '0 of 4 done');
    await page.evaluate(`(() => {
      document.querySelector('#task-add-input').value = 'Reply to broker';
      document.querySelector('#task-add-btn').click();
    })()`);
    await page.waitFor('document.querySelectorAll("#task-list .task-row").length === 5');
    assert.equal(await page.evaluate('document.querySelector("#task-progress").textContent.trim()'), '0 of 5 done');

    const id = await page.evaluate(`[...document.querySelectorAll('#task-list .task-row')].at(-1).dataset.taskId`);
    await page.evaluate(`document.querySelector('[data-task-id="${id}"] [data-task-toggle]').click()`);
    assert.equal(await page.evaluate('document.querySelector("#task-progress").textContent.trim()'), '1 of 5 done');

    await page.evaluate('document.querySelector("#clear-completed").click()');
    assert.equal(await page.evaluate('document.querySelectorAll("#task-list .task-row").length'), 4);
    await page.evaluate('document.querySelector("#toast-undo").click()');
    assert.equal(await page.evaluate('document.querySelectorAll("#task-list .task-row").length'), 5);
  });
});

test('the panel scrolls internally and the page stays one screen with 20 tasks', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      const s = BellionCore.load().state;
      for (let i = 0; i < 16; i++) BellionCore.addTask(s, { title: 'Extra task ' + i });
      BellionCore.save(s);
    })()`);
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    const list = await page.evaluate(`(() => {
      const el = document.querySelector('#task-list');
      return { sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY };
    })()`);
    assert.equal(list.oy, 'auto');
    assert.ok(list.sh > list.ch);
    assert.ok(await page.evaluate('document.documentElement.scrollHeight <= 721'));
  });
});

test('long task titles truncate and empty input adds nothing', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      document.querySelector('#task-add-input').value = '   ';
      document.querySelector('#task-add-btn').click();
      const s = BellionCore.load().state;
      BellionCore.addTask(s, { title: 'X'.repeat(120) });
      BellionCore.save(s); location.reload();
    })()`);
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelectorAll("#task-list .task-row").length'), 5);
    const t = await page.evaluate(`(() => {
      const el = [...document.querySelectorAll('.task-row__title')].at(-1);
      return { o: getComputedStyle(el).textOverflow, h: el.clientHeight };
    })()`);
    assert.equal(t.o, 'ellipsis');
    assert.ok(t.h <= 24);
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/tasks-panel.test.mjs`
Expected: FAIL — `#task-list` missing.

- [ ] **Step 3: Implement the panel**

- Dark card, sticky in the right column; header "Today's Tasks", progress ring (SVG stroke-dashoffset = done/total) + `#task-progress`.
- `#task-list` is the only scroll region (`overflow-y: auto`, `min-height: 0`, max height = card height minus header/footer).
- Rows: round checkbox, title (truncate), due, hover delete; done rows struck through and muted.
- Add: Enter or the + button; ignore whitespace; clear input after add; keep focus.
- Clear completed: removes done tasks, toast "2 completed tasks cleared — Undo" restoring them with original order.
- Re-render both views after every mutation; progress text exactly `N of M done`.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/tasks-panel.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/tasks-panel.test.mjs
git commit -m "feat: add today's task checklist panel"
```

---

### Task 10: Settings — city, clock format, export/import, reset

**Files:**
- Modify: `index.html`
- Create: `tests/settings.test.mjs`

**Interfaces:**
- Consumes: settings entry in the store.
- Produces: `BellionCore.parseGeocode(json)`, `BellionCore.updateSettings(state, patch)`.
- DOM: `#settings-dialog` with `#city-search`, `#city-results`, `#hour24`, `#export-btn`, `#import-file`, `#reset-btn`, `#reset-confirm`.

- [ ] **Step 1: Write the failing tests**

`tests/settings.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';
const geo = { results: [
  { name: 'Pune', country: 'India', latitude: 18.52, longitude: 73.85, admin1: 'Maharashtra' },
  { name: 'Pune', country: 'India', latitude: 18.52, longitude: 73.85, admin1: 'Maharashtra' },
] };

test('12/24-hour toggle changes the clock immediately', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate('document.querySelector("#settings-btn").click()');
    await page.evaluate(`document.querySelector('#hour24').click()`);
    assert.match(await page.evaluate('document.querySelector("#clock").textContent'), /(AM|PM)$/);
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    assert.match(await page.evaluate('document.querySelector("#clock").textContent'), /(AM|PM)$/);
  });
});

test('city search updates the saved location and the weather request', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    const before = page.requests.filter(r => r.url.includes('/v1/forecast')).length;
    await page.evaluate('document.querySelector("#settings-btn").click()');
    await page.evaluate(`(() => {
      const i = document.querySelector('#city-search');
      i.value = 'Pune'; i.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await page.waitFor('document.querySelectorAll("#city-results button").length > 0');
    await page.evaluate('document.querySelector("#city-results button").click()');
    assert.equal(await page.evaluate('BellionCore.load().state.settings.city'), 'Pune');
    assert.equal(await page.evaluate('BellionCore.load().state.settings.lat'), 18.52);
    await page.waitFor(`document.querySelectorAll('#weather').length && document.querySelector('#weather-city').textContent === 'Pune'`);
    assert.ok(page.requests.filter(r => r.url.includes('/v1/forecast')).length > before);
    assert.match(page.requests.filter(r => r.url.includes('/v1/forecast')).at(-1).url, /latitude=18.52/);
  }, {
    network: [
      { match: 'geocoding-api.open-meteo.com', json: geo },
      { match: 'api.open-meteo.com/v1/forecast', json: { current: { temperature_2m: 28, weather_code: 0, is_day: 1 } } },
    ],
  });
});

test('export/import round-trips and reset needs confirmation', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    const json = await page.evaluate('BellionCore.exportJson(BellionCore.load().state)');
    assert.equal(JSON.parse(json).tasks.length, 4);
    assert.equal(await page.evaluate('BellionCore.importJson("{bad").ok'), false);
    assert.equal(await page.evaluate(`BellionCore.importJson(${JSON.stringify(json)}).ok`), true);
    await page.evaluate('document.querySelector("#settings-btn").click()');
    await page.evaluate('document.querySelector("#reset-btn").click()');
    assert.equal(await page.evaluate('document.querySelector("#reset-confirm").hidden'), false);
    await page.evaluate('document.querySelector("#reset-confirm").click()');
    await page.waitFor('document.querySelectorAll("#sites-row .site-card").length === 8');
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelectorAll("#sites-row .site-card").length'), 8);
  }, {
    network: [{ match: 'api.open-meteo.com/v1/forecast', json: { current: { temperature_2m: 24, weather_code: 2, is_day: 1 } } }],
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/settings.test.mjs`
Expected: FAIL — `#settings-dialog` missing.

- [ ] **Step 3: Implement settings**

- Gear opens a `<dialog>`: city search (debounced 300 ms, 5 results, "City, Region, Country"), 12/24-hour switch, export (download `bellion-backup-YYYY-MM-DD.json`), import (file input, `importJson`, error toast on bad file), reset (button reveals `#reset-confirm`, then clears the key, reseeds in memory, re-renders, and shows a toast — no navigation).
- City selection writes `{city, lat, lon}`, closes the dialog, refetches weather immediately.
- Hour toggle re-renders the clock without reload; persisted.
- Import replaces state, saves, re-renders, closes dialog.
- All controls keyboard reachable; labels tied with `for`/`id`.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/settings.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/settings.test.mjs
git commit -m "feat: add settings, city search, export/import and reset"
```

---

### Task 11: Accessibility and responsive pass

**Files:**
- Modify: `index.html`
- Create: `tests/a11y.test.mjs`
- Create: `tests/responsive.test.mjs`

**Interfaces:**
- Consumes: all previous DOM.
- Produces: no new API; fixes markup/CSS only.

- [ ] **Step 1: Write the failing tests**

`tests/a11y.test.mjs` (contrast helper defined in the test file — keep it out of the app):

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

function lum(hex) {
  const [r, g, b] = hex.match(/[a-f\d]{2}/gi).map(h => parseInt(h, 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

test('text token pairs clear 4.5:1', () => {
  assert.ok(ratio('#9C2E0A', '#FFEDE6') >= 4.5);
  assert.ok(ratio('#1B7A43', '#E5F4EB') >= 4.5);
  assert.ok(ratio('#A92A2A', '#FBE9E9') >= 4.5);
  assert.ok(ratio('#2A1208', '#F4501E') >= 4.5);
  assert.ok(ratio('#63636A', '#EFEEEA') >= 4.5);
  assert.ok(ratio('#17171A', '#FFFFFF') >= 4.5);
});

test('icon buttons are labelled and reduced motion is honoured', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate(`
      [...document.querySelectorAll('button')].filter(b => !b.textContent.trim() && !b.getAttribute('aria-label')).length
    `), 0);
    assert.ok(await page.evaluate('[...document.styleSheets].some(s => (s.cssRules[0]?.cssText || "").includes("prefers-reduced-motion"))')
      || await page.evaluate('[...document.querySelectorAll("style")].some(s => s.textContent.includes("prefers-reduced-motion"))'));
    assert.equal(await page.evaluate('document.querySelector("#storage-warning").getAttribute("aria-live")'), 'polite');
    assert.equal(await page.evaluate('document.querySelector("#toast").getAttribute("aria-live")'), 'polite');
    assert.equal(await page.evaluate('document.querySelector("#clock").getAttribute("aria-label")'), 'Current time');
  });
});
```

`tests/responsive.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

for (const width of [1440, 1280, 1100, 900, 768]) {
  test(`no horizontal page overflow at ${width}px`, async () => {
    await withPage(fileUrl('index.html'), async (page) => {
      await page.waitFor(ready);
      const m = await page.evaluate('({ w: document.documentElement.scrollWidth, i: innerWidth })');
      assert.ok(m.w <= m.i);
      await page.screenshot(`artifacts/11-responsive-${width}.png`);
    }, { width, height: width <= 900 ? 1100 : 900 });
  });
}

test('right task panel drops below the task row under 1200px', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    const b = await page.evaluate(`(() => {
      const row = document.querySelector('#tasks-row').getBoundingClientRect();
      const panel = document.querySelector('#tasks-panel').getBoundingClientRect();
      return { rowBottom: row.bottom, panelTop: panel.top };
    })()`);
    assert.ok(b.panelTop >= b.rowBottom - 8);
  }, { width: 1100, height: 1000 });
});
```

- [ ] **Step 2: Run to confirm failures**

Run: `node --test tests/a11y.test.mjs tests/responsive.test.mjs`
Expected: at least the panel-position and unlabeled-button assertions fail.

- [ ] **Step 3: Implement the pass**

- Add `aria-label` to every icon-only button; `aria-live="polite"` on `#storage-warning` and `#toast`. `#clock` gets `aria-label="Current time"` and **no** live region (announcing every second would be hostile).
- Ensure keyboard order: skip link → top bar → rail → websites → tasks → panel → settings.
- `:focus-visible` ring: 2 px `#F4501E` offset 2 px on all interactive elements.
- Wrap motion in `@media (prefers-reduced-motion: no-preference)` or disable under reduce.
- Responsive: at ≤1199 px the grid becomes one column with the panel under the task row (panel no longer sticky); at ≤900 px the rail becomes a horizontal bar under the header; cards keep horizontal scroll.
- Long city/temperature must not wrap the top bar: `max-width` + ellipsis on `#weather-city`.
- Re-run screenshots and eyeball `artifacts/11-responsive-*.png`.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/a11y.test.mjs tests/responsive.test.mjs`
Expected: all passing.

- [ ] **Step 5: Commit**

```powershell
git add index.html tests/a11y.test.mjs tests/responsive.test.mjs
git commit -m "fix: accessibility and responsive layout pass"
```

---

### Task 12: `set-startup.ps1` — make Bellion Brave's startup page

**Files:**
- Create: `set-startup.ps1`
- Create: `tests/setup.test.mjs`

**Interfaces:**
- Script params: `[string]$UserDataDir = "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data"`, `[switch]$Force`, `[switch]$NoRestart`, `[switch]$AssumeClosed`.
- Constant: `$StartupUrl = 'file:///C:/Codes/Home%20Page/index.html'`.
- Exit codes: `0` success, `1` refused or failed (message on stderr/console).

- [ ] **Step 1: Write the failing tests**

`tests/setup.test.mjs` (spawns PowerShell against throwaway profiles — never the live one):

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../set-startup.ps1', import.meta.url));
const STARTUP = 'file:///C:/Codes/Home%20Page/index.html';

function profile({ prefs = {}, localState } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bellion-prefs-'));
  mkdirSync(join(dir, 'Default'), { recursive: true });
  writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify(prefs));
  if (localState) writeFileSync(join(dir, 'Local State'), JSON.stringify(localState));
  return dir;
}
function run(dir) {
  return spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-UserDataDir', dir, '-AssumeClosed', '-NoRestart'], { encoding: 'utf8' });
}
const prefsOf = dir => JSON.parse(readFileSync(join(dir, 'Default', 'Preferences'), 'utf8'));

test('sets restore_on_startup=4, appends the URL, and backs up', () => {
  const dir = profile({ prefs: { session: { restore_on_startup: 5, startup_urls: ['https://example.com/'] } } });
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  const p = prefsOf(dir);
  assert.equal(p.session.restore_on_startup, 4);
  assert.deepEqual(p.session.startup_urls, ['https://example.com/', STARTUP]);
  assert.ok(readdirSync(join(dir, 'Default')).some(f => f.startsWith('Preferences.bellion-backup-')));
  rmSync(dir, { recursive: true, force: true });
});

test('is idempotent and targets the active profile from Local State', () => {
  const dir = profile({ localState: { profile: { last_used: 'Profile 1' } } });
  mkdirSync(join(dir, 'Profile 1'), { recursive: true });
  writeFileSync(join(dir, 'Profile 1', 'Preferences'), JSON.stringify({ session: { startup_urls: [STARTUP] } }));
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir).status, 0);
  const p = JSON.parse(readFileSync(join(dir, 'Profile 1', 'Preferences'), 'utf8'));
  assert.deepEqual(p.session.startup_urls, [STARTUP]);
  rmSync(dir, { recursive: true, force: true });
});

test('fails clearly when Preferences is missing or invalid', () => {
  const empty = mkdtempSync(join(tmpdir(), 'bellion-empty-'));
  const r1 = run(empty);
  assert.equal(r1.status, 1);
  assert.match(r1.stdout + r1.stderr, /Preferences/i);
  const bad = profile({});
  writeFileSync(join(bad, 'Default', 'Preferences'), '{broken');
  const r2 = run(bad);
  assert.equal(r2.status, 1);
  assert.equal(existsSync(join(bad, 'Default', 'Preferences.bellion-backup')), false);
  rmSync(empty, { recursive: true, force: true });
  rmSync(bad, { recursive: true, force: true });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `node --test tests/setup.test.mjs`
Expected: FAIL — script not found / status 1.

- [ ] **Step 3: Implement the script**

- Resolve the profile: read `Local State`; if `profile.last_used` names a folder containing `Preferences`, use it; else `Default`. Abort with code 1 if absent.
- Refuse to run while `Get-Process brave -ErrorAction SilentlyContinue` returns a process, unless `-AssumeClosed` or `-Force`. With `-Force`, ask the main window to close, wait up to 10 s, then stop it.
- Parse `Preferences` with `ConvertFrom-Json`; on parse error print the path and exit 1 **without writing**.
- Create `$prefs.session` when it is missing (this machine's live profile has no `session` key at all) and create `startup_urls` when absent.
- Copy to `Preferences.bellion-backup-<yyyyMMdd-HHmmss>.json` before writing.
- Set `$prefs.session.restore_on_startup = 4`; ensure `startup_urls` is `@()`; append `$StartupUrl` only if absent.
- Write with `[System.IO.File]::WriteAllText($path, ($prefs | ConvertTo-Json -Depth 100), (New-Object System.Text.UTF8Encoding($false)))`.
- Print success + the manual path (`brave://settings/onStartup`), and open that settings page with `Start-Process brave "brave://settings/onStartup"` unless `-NoRestart`.
- No PowerShell 7-only syntax.

- [ ] **Step 4: Run the tests**

Run: `node --test tests/setup.test.mjs`
Expected: 3 passing tests.

- [ ] **Step 5: Verify the startup URL in an isolated Brave profile (no live profile)**

Create a temp User Data dir, run the script against it with `-AssumeClosed -NoRestart`, then launch Brave headless with `--user-data-dir=<temp>` (no URL) and a CDP port; list targets and confirm a page target whose URL matches the Bellion file URL. If headless proves not to honour startup pages, launch a normal Brave window with that temp profile once and confirm visually; record which path was used in the README.

- [ ] **Step 6: Commit**

```powershell
git add set-startup.ps1 tests/setup.test.mjs
git commit -m "feat: add Brave startup page setup script"
```

---

### Task 13: README, final end-to-end verification

**Files:**
- Create: `README.md`
- Modify: any file needing a fix found by the full run

**Interfaces:**
- Consumes: everything.

- [ ] **Step 1: Run the whole suite**

Run: `node --test tests`
Expected: every test file passes (Tasks 1–12).

- [ ] **Step 2: Capture the final screenshots**

Use the harness page to save `artifacts/final-1280.png` and `artifacts/final-1100.png`; open both and check: wordmark, weather/time, three tiles with values and coloured deltas, five+ site cards, task row with one orange active card, right checklist with progress; nothing clipped or overlapping.

- [ ] **Step 3: Manual Brave check (real profile, read-only)**

Open `file:///C:/Codes/Home%20Page/index.html` in Brave: click three site cards (each opens a new tab), add and tick a task, refresh and confirm persistence, resize to 1100 px, disable Wi-Fi and reload to confirm cached values + offline dot. Do not run the setup script against the live profile until the user asks.

- [ ] **Step 4: Write `README.md`**

Sections: what it is + screenshot; quick start (run `set-startup.ps1`, relaunch Brave); manual setup fallback (`brave://settings/onStartup` → Open a specific page → paste the URL); editing sites/tasks; settings (city, 12/24h, export/import, reset); troubleshooting (blank page, quotes offline, startup setting ignored, Brave left running); the test harness and how to run it; privacy note.

- [ ] **Step 5: Final commit**

```powershell
git add README.md
git commit -m "docs: add setup, usage and troubleshooting guide"
```

---

## Self-review notes

- Spec coverage: every design section maps to a task — layout (2), store (3), weather/clock (4), indices (5), websites (6–7), tasks (8–9), settings (10), a11y/responsive (11), setup automation (12), privacy/docs (13).
- The design's "one screen at 1280×720" is enforced in Tasks 2 and 9; "no midnight reset" is in Task 3's seed/store behaviour.
- Names are used consistently across tasks: `BellionCore`, `bellion.home.v1`, `#tasks-panel`, `[data-task-toggle]`, `set-startup.ps1`.
- Review-focus tests live in their owning tasks: malformed site input (7), storage failure (3), offline data (4, 5), overflow (8, 9), double actions (8, 9).
- Known contingency: if this Brave build ignores `file://` startup URLs (Task 12, Step 5), the fallback is a desktop shortcut launching `brave.exe --app="file:///C:/Codes/Home%20Page/index.html"`, added to the script and README without changing the page.
