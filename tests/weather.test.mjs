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
    assert.equal(await page.evaluate('document.querySelector("#weather").dataset.state'), 'live');
    const forecast = page.requests.filter((r) => r.url.includes('/v1/forecast')).at(-1);
    assert.equal(forecast.url,
      'https://api.open-meteo.com/v1/forecast?latitude=19.076&longitude=72.877&current=temperature_2m,weather_code,apparent_temperature,is_day');
    const t1 = await page.evaluate('document.querySelector("#clock").textContent');
    await new Promise((r) => setTimeout(r, 1100));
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
