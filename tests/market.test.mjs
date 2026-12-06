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
    const quoteReq = page.requests.find((r) => r.url.includes('scanner.tradingview.com'));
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
