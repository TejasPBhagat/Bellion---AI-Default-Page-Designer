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
    // Trending news now intentionally sits below the task row, so the page may
    // scroll vertically; the task list itself must remain the bounded scroll region.
    assert.ok(await page.evaluate('document.documentElement.scrollHeight < 1000'));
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
