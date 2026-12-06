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
    const before = page.requests.filter((r) => r.url.includes('/v1/forecast')).length;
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
    assert.ok(page.requests.filter((r) => r.url.includes('/v1/forecast')).length > before);
    assert.match(page.requests.filter((r) => r.url.includes('/v1/forecast')).at(-1).url, /latitude=18.52/);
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
