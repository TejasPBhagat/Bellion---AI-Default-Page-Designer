# Bellion

Bellion is a self-contained Brave startup dashboard for weather, market levels, daily websites, and tasks. It runs from `index.html` with no build step, framework, account, or API key.

![Bellion dashboard](artifacts/final-1280.png)

## Quick start

Open:

```text
file:///C:/Codes/Home%20Page/index.html
```

To configure Brave automatically, close Brave and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\set-startup.ps1
```

The script backs up `Preferences`, preserves existing startup URLs, and adds Bellion. Verify at `brave://settings/onStartup`.

If Brave ignores the local file startup URL, manually add the file URL under **Open a specific page or pages**. A shortcut fallback is:

```text
brave.exe --app="file:///C:/Codes/Home%20Page/index.html"
```

## Using Bellion

- Click a website card to open it in a new tab.
- Use **New** to add a website; edit or delete cards. Deleted sites can be restored with **Undo**.
- Add tasks from the dark checklist panel. Checkboxes update both task views.
- Use **Clear completed**; removals can be undone.
- Settings controls city, 12/24-hour clock, JSON export/import, and reset.
- Weather and market values refresh automatically and show cached/offline states when endpoints fail.
- The market tiles refresh every two minutes.
- Trending Tech and Stock Market headlines appear below the task row when the news feed is available.

All data is stored in localStorage under `bellion.home.v1`. There is no midnight reset.

## Troubleshooting

- **Quotes offline:** TradingView data may be unavailable or outside market hours; cached values remain visible when available.
- **Weather offline:** Open-Meteo is unavailable; the weather bar marks itself offline.
- **News unavailable:** headline feeds are fetched through RSS2JSON; the dashboard keeps a compact unavailable state if the feed or network is blocked.
- **Startup setting ignored:** verify `brave://settings/onStartup`, close Brave, and use the manual URL or app shortcut fallback.
- **Setup script refuses to run:** close Brave, or explicitly use `-Force`. The script requires a valid `Preferences` file.

## Tests

Run the complete suite from this directory:

```powershell
node --test --test-concurrency=1 tests/*.test.mjs
```

The browser harness uses temporary Brave profiles and mocked weather/market requests. Startup tests use throwaway preference directories; no live Brave profile is modified by tests.

## Privacy

Bellion has no analytics or account system. Outbound requests are limited to Open-Meteo weather/geocoding, TradingView scanner quotes, and Google’s favicon service. Site names and task data remain local.
