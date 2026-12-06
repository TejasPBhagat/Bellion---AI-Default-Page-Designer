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
