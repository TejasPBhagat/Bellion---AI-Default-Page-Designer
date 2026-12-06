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
    await page.evaluate(`(() => {
      const s = BellionCore.load().state;
      BellionCore.addTask(s, { title: "Ship it", due: "18:00" });
      BellionCore.save(s);
    })()`);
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
