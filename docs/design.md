# Bellion — Brave Startup Dashboard

Design doc · 2026-12-05 · Status: approved

## Intent and why

A personal, single-screen home page that opens when Brave starts: the day's weather and
time, three market levels, one-click shortcuts to the sites visited daily, and today's
tasks. It recreates the layout of the supplied reference (`MainPage.webp`, a "STUDIO"
music dashboard) as a personal command centre called **Bellion**.

The point is to start the day in one glance instead of opening six tabs: know the time
and weather, see where Gold Mini MCX / Nifty 50 / Nasdaq are, click into the sites used
every morning, and see what still needs doing today.

## Goals

- A local `index.html` that Brave opens as its startup page, styled like the reference.
- Live weather + local clock in the top bar.
- Gold Mini MCX, Nifty 50 and Nasdaq Composite as the three stat tiles, with live values.
- A **Websites** grid whose cards are one-click shortcuts to daily sites, editable in place.
- **Today's Tasks** in two synced views: a task-card row (in place of Today's Sessions)
  and a compact interactive checklist in the bottom-right card (in place of Session Notes).
- Everything persisted locally; no accounts, no API keys, no build step.
- A one-click PowerShell script that makes the page Brave's startup page.

## Non-goals

- Replacing Brave's New Tab page (that needs an extension; out of scope).
- Cross-device sync, accounts, notifications, recurring tasks, calendar integration.
- Full market charts, history, or trading actions.
- A mobile app. The page must not break on a phone, but it is designed for desktop.

## Anti-goals

- Requiring the internet for basic use: tasks, links, clock and the layout work offline.
- Requiring any API key, signup, or third-party install.
- Becoming a generic bookmark manager: this is a fixed, curated daily dashboard.
- Clutter: no extra panels beyond the reference's structure.

## Constraints

- Windows 10/11 + Brave (Chromium). Brave is installed at
  `C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe`.
- Page lives at `C:\Codes\Home Page\index.html` and is opened via `file:///`.
- Browser storage only (`localStorage`), for tasks, sites, and settings.
- No build step, no framework, no external CSS/JS files. One HTML file.
- Live data sources verified from this machine on 2026-12-05:
  - Open-Meteo (weather + geocoding): `Access-Control-Allow-Origin: *`.
  - TradingView scanner (`https://scanner.tradingview.com/global/scan`): echoes
    `Access-Control-Allow-Origin: null`, so a `file://` page can POST to it.
  - Yahoo Finance returns HTTP 429 and Stooq 404s; both rejected.
- Target viewport 1280×720 and up; layout collapses gracefully below 1024.

## Approaches considered

1. **Single self-contained HTML file** — all markup, CSS and JS in `index.html`; Brave
   startup page pointed at the file. No install, works offline, data fetched directly
   from CORS-friendly endpoints.
2. **Page + tiny local helper** (Node/Python on localhost) — reliable quotes and caching,
   but the helper must run at every startup; extra moving part for little gain.
3. **Browser extension overriding New Tab** — nicer "every tab" behaviour, but requires
   loading an unpacked extension and still does not set the startup page itself.

**Chosen: 1.** It best matches "opens when Brave starts", keeps everything in one
editable file, and the verified CORS behaviour removes the usual reason for a helper.
The quote/weather code stays isolated in one section so a helper can be added later
without touching the design.

## Layout

Reference: 1280×720, warm light-grey canvas, one dark rounded top bar, floating left rail,
dark right-hand card. Same skeleton, new content.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ○   [☀ 24° · Mumbai  ·  Sat, 5 Dec]              [ 14:32:07 ]        🔔 ◯  │ dark bar
├──────┬─────────────────────────────────────────────────────────────────────┤
│ rail │  BELLION⊙   [+ New]   [130,242 ▲0.33%] [25,698 ▲0.20%] [24,186 ▼]  │
│      │                     Gold Mini MCX    Nifty 50        Nasdaq         │
│  ▣   │                                                                     │
│  ◎   │  Websites  8 sites      [search]  [All][Finance][News][Tools][AI]   │
│  ☑   │  ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐          ┌───────────────────┐  │
│  ⚙   │  └────┘ └────┘ └────┘ └────┘ └────┘          │  Today's Tasks    │  │
│  ◐   │  Today's Tasks  4 tasks  [All][Open][Done]   │  ◔ 2/4            │  │
│      │  ┌────┐ ┌────┐ ┌────┐ ┌────┐                 │  ○ Review Nifty   │  │
│      │  └────┘ └────┘ └────┘ └────┘                 │  ● Update list    │  │
│      │                                               │  [Add a task…] +  │  │
│      │                                               │  Clear completed  │  │
└──────┴───────────────────────────────────────────────┴───────────────────┘
```

- **Top bar**: inset dark rounded bar. Left: small round brand mark, weather icon, temp,
  city, separator, date. Right: live clock (seconds). Bell and avatar stay at the far
  right, outside the bar, as in the reference.
- **Left rail**: floating white rounded rail, icons with tooltips: Home (scroll top),
  Websites, Tasks, Settings. Sticky while scrolling.
- **Header row**: heavy uppercase wordmark `BELLION` with the `O` as an orange ring;
  dark `+ New` pill (adds a website); then three stat tiles separated by hairlines.
  Each tile: value (large), label (small, muted), day-change pill (green/red), and a
  small "as of HH:MM" caption on hover.
- **Websites**: heading + site count, search field, filter chips generated from the tags
  present in the data (starts as All / Finance / Markets / News / Tools / AI / Social).
  Cards: favicon tile, open-arrow button, name, domain, tag pills. Whole card opens the
  link in a new tab. The cards sit in a **single horizontally scrolling row** with
  scroll-snap, as in the reference (about 4½ cards visible at 1280); the count shows all
  sites. Rows do not wrap, so the page keeps to one screen at 1280×720.
- **Today's Tasks** (card row): heading + count + chips All / Open / Done. Cards mirror
  the reference's session cards: status accent, task title, due time, status pill, and
  a round completion checkbox. The first open task gets the orange "active" treatment.
  Also a single horizontally scrolling row with scroll-snap.
- **Today's Tasks** (right column): dark rounded card, sticky, starts level with the
  Websites heading and runs to the bottom. Progress ring + "2 of 4 done" header, rows
  with round checkboxes (strikethrough when done), inline "Add a task…" input, and a
  "Clear completed" action. The card has its own scroll region: a long list scrolls
  inside the card and the page itself does not grow.

The video-call panel from the reference is dropped; the task checklist takes the full
right column.

## Content

- **Wordmark / brand**: Bellion. Accent orange `#F4501E`; the `O` is a ring.
- **Stat tiles**: `MCX:GOLD1!` → "Gold Mini MCX" (INR, 2 dp, `en-IN`);
  `NSE:NIFTY` → "Nifty 50" (points, 2 dp, `en-IN`); `NASDAQ:IXIC` → "Nasdaq Composite"
  (points, 2 dp, `en-US`).
- **Seed websites** (editable): NSE India, TradingView, Yahoo Finance, Moneycontrol,
  Gmail, YouTube, ChatGPT, GitHub. Each has a name, URL and 1–2 tags.
- **Seed tasks** (editable/clearable): "Review Nifty opening range" (09:15),
  "Check Gold Mini levels" (10:00), "Update watchlist" (12:30), "Back up notes" (17:00).
  Statuses: Open / Done (the card row shows Open tasks by default).
- **Weather**: temperature, condition label + icon, city, date. Default location Mumbai
  (19.076, 72.877); changeable in Settings via Open-Meteo geocoding search, with an
  optional "Use my location" button.

## Behaviour

- **Clock**: updates every second from the device clock; 24-hour format.
- **Weather**: fetched on load and every 10 minutes; skeleton while loading, last value
  kept on failure with a muted "offline" dot. Weather-code → icon/label map local.
- **Indices**: POST to the TradingView scanner on load and every 60 seconds; update value
  and change pill in place. On failure keep the last values and show an "offline" dot
  with the last-updated time. Market closed is fine; the last close still shows.
- **Favicons**: `https://www.google.com/s2/favicons?domain=<host>&sz=64`; on error, fall
  back to the site's first letter on a tinted tile.
- **Websites**: click opens `target="_blank" rel="noopener"`. `+ New` and the edit
  pencil open a small dialog: name, URL, tags. Validation: http(s) URLs only, name
  required. Delete asks for confirmation only for seeded? No — one click with undo toast
  (5 s).
- **Tasks**: checkbox toggles done; both views re-render from the same array; add via
  the right-card input (Enter adds); hover reveals edit/delete; "Clear completed" removes
  done tasks with an undo toast. Tasks persist until they are completed-and-cleared or
  deleted — there is **no automatic midnight reset**; "Today's" is a label, not a
  scheduling engine. `createdAt`/`completedAt` are stored for future rollover logic.
  Due times are optional free text.
- **Settings** (rail gear): city search, 12/24-hour toggle, reset data (double confirm),
  export/import JSON (guards against browser-site-data wipes).
- **Filters/search**: client-side; chips filter by tag/status; `/` focuses site search.
- **Edit mode**: not a separate mode — add/edit controls live on the cards and in
  Settings, so the page stays one click deep.

## Persistence

Single `localStorage` key `bellion.home.v1`:

```js
{
  sites:  [{ id, name, url, tags: [], createdAt }],
  tasks:  [{ id, title, due, done, createdAt, completedAt }],
  settings: { city, lat, lon, hour24: true },
  quotes: [{ symbol, value, changePct, updatedAt }]   // cache for offline start
}
```

First run seeds the lists above. All reads/writes go through one `store` object. If
`localStorage` throws (storage disabled), the app runs in memory and shows a one-line
warning with an export reminder.

## Setup automation

`set-startup.ps1` (run once, right-click → Run with PowerShell):

1. Detect whether Brave is running; if so, stop and ask the user to close it (or rerun
   with `-Force`).
2. Back up `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\User Data\Default\Preferences` to
   `Preferences.bellion-backup-<timestamp>.json`. The script resolves the active profile
   from `User Data\Local State` (`profile.last_used`, falling back to `Default`) rather
   than assuming `Default`.
3. Parse the JSON, set `session.restore_on_startup = 4`, and **append** the page URL to
   `session.startup_urls` (deduplicated, preserving any startup pages already set), then
   write back as UTF-8 without BOM.
4. Print the result plus the manual fallback (`brave://settings/onStartup` → Open a
   specific page → paste the `file:///` URL).

Validation during build uses an isolated throwaway profile
(`brave.exe --user-data-dir=<temp>`), never the user's live profile. If Brave rejects
`file://` startup URLs on this build, fallback is a desktop shortcut that launches
`brave.exe --app="file:///C:/Codes/Home Page/index.html"`; the design and page are
unchanged either way.

## Styling

- Canvas `#EFEEEA`; surfaces `#FFFFFF`; ink `#17171A`; muted `#63636A`;
  borders `#E5E3DD`; dark card `#17181B`; accent `#F4501E`; accent-soft `#FFEDE6`.
  Accessible companions derived for text and small pills: accent-ink `#9C2E0A`,
  up-ink `#1B7A43` on `#E5F4EB`, down-ink `#A92A2A` on `#FBE9E9`. Orange fills
  (active task card, New button) carry **dark ink** (`#2A1208`) rather than white, so
  small text clears 4.5:1. The raw accent stays for decoration and large elements.
- Radii: 20 px cards/bar, 14 px inner controls, full pills for chips.
- Type: bundled system stack (`Segoe UI Variable`, `Segoe UI`, Inter, system-ui) so it
  works offline; heavy tight wordmark, 13 px labels, 15 px body, 30–34 px stat values.
- Shadows: soft one-layer on white cards; none on the dark card.
- Motion: 150–200 ms ease-out on hover/press and task completion; disabled under
  `prefers-reduced-motion`.
- Accessibility: visible focus rings, `aria-label`s on icon buttons, checkboxes as real
  `button[aria-pressed]` or `<input type=checkbox>`, 40 px minimum hit targets, and
  contrast ≥ 4.5:1 for text.
- Responsive: below 1200 px the right card moves below the task row; below 900 px the
  rail becomes a horizontal bar under the header; cards reflow 5 → 4 → 3 → 2.

## Privacy

No accounts or analytics. The page only talks to Open-Meteo (coordinates), TradingView
(symbols), and Google's favicon service (site domains). All three are outbound reads;
nothing personal is sent beyond the configured city and site list.

## What's left to the builder

Exact inline SVG icon choices, spacing rhythm inside the blocks above, empty states
(no sites / no tasks / no results), toast styling, exact card breakpoints, and the
micro-copy. None of these change the structure or the data model.
