import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';

test('evaluates JS, screenshots, collects no errors', async () => {
  await withPage('data:text/html,<title>t</title><h1>ok</h1>', async (page) => {
    assert.equal(await page.evaluate('1 + 1'), 2);
    const png = await page.screenshot('artifacts/harness.png');
    assert.ok(png.endsWith('harness.png'));
    assert.deepEqual(page.errors, []);
  });
});

test('mocks a cross-origin fetch', async () => {
  const html = `data:text/html,<script>
    fetch('https://api.open-meteo.com/v1/forecast').then(r => r.json())
      .then(j => { document.title = j.k; });
  </script>`;
  await withPage(html, async (page) => {
    await page.waitFor('document.title === "mocked"');
    assert.equal(page.requests[0].url, 'https://api.open-meteo.com/v1/forecast');
  }, { network: [{ match: 'api.open-meteo.com', json: { k: 'mocked' } }] });
});

test('fileUrl encodes the space in the project path', () => {
  const url = fileUrl('index.html');
  assert.match(url, /^file:\/\/\/C:\/Codes\/Home%20Page\/index\.html$/);
});
