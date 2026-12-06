import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

const ready = 'window.__bellionReady === true';

test('renders tasks with one active card and filters by status', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card").length'), 4);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card.is-active").length'), 1);
    assert.equal(await page.evaluate('document.querySelector("#tasks-row .task-card.is-active").dataset.taskId'),
      await page.evaluate('BellionCore.load().state.tasks[0].id'));
    await page.evaluate(`document.querySelector('[data-task-filter="Done"]').click()`);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card").length'), 0);
  });
});

test('toggling in the row updates the panel and survives reload', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    const id = await page.evaluate('document.querySelector("#tasks-row [data-task-id]").dataset.taskId');
    await page.evaluate(`document.querySelector('[data-task-id="${id}"] [data-task-toggle]').click()`);
    assert.equal(await page.evaluate(`document.querySelector('#tasks-panel [data-task-id="${id}"]').dataset.done`), 'true');
    await page.evaluate('location.reload()');
    await page.waitFor(ready);
    assert.equal(await page.evaluate(`document.querySelector('#tasks-row [data-task-id="${id}"]')?.dataset.done ?? 'gone'`),
      'true');
  });
});

test('double-clicking a checkbox cannot create duplicates', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor(ready);
    await page.evaluate(`(() => {
      const b = document.querySelector('#tasks-row [data-task-toggle]');
      b.click(); b.click();
      const checkboxes = [...document.querySelectorAll('#tasks-row [data-task-toggle]')];
      return checkboxes.length;
    })()`);
    assert.equal(await page.evaluate('document.querySelectorAll("#tasks-row .task-card[data-done=\\"true\\"]").length'), 0);
    assert.equal(await page.evaluate('BellionCore.load().state.tasks.filter(t => t.done).length'), 0);
  });
});
