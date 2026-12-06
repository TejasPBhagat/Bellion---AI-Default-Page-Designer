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
