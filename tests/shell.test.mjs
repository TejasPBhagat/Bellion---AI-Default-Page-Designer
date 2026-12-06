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
    assert.ok(await page.evaluate('document.documentElement.scrollHeight < 1000'));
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
