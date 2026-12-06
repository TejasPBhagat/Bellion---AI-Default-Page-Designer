import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';
const ready = 'window.__bellionReady === true';
function lum(hex) { const [r,g,b] = hex.match(/[a-f\d]{2}/gi).map(h => parseInt(h,16)/255).map(c => c <= .03928 ? c/12.92 : ((c+.055)/1.055)**2.4); return .2126*r+.7152*g+.0722*b; }
function ratio(a,b) { const [l1,l2]=[lum(a),lum(b)].sort((x,y)=>y-x); return (l1+.05)/(l2+.05); }
test('text token pairs clear 4.5:1', () => { for (const [a,b] of [['#9C2E0A','#FFEDE6'],['#1B7A43','#E5F4EB'],['#A92A2A','#FBE9E9'],['#2A1208','#F4501E'],['#63636A','#EFEEEA'],['#17171A','#FFFFFF']]) assert.ok(ratio(a,b)>=4.5); });
test('theme toggle replaces the top-left mark, persists choice, and remains available on mobile', async () => {
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor('window.__bellionReady === true');
    assert.equal(await page.evaluate('!!document.querySelector(".brand-mark")'), false);
    assert.equal(await page.evaluate('document.documentElement.dataset.theme'), 'dark');
    assert.equal(await page.evaluate('document.querySelector("#theme-toggle").getAttribute("aria-label")'), 'Switch to light mode');
    assert.equal(await page.evaluate('document.querySelector("#theme-toggle").getAttribute("aria-pressed")'), 'true');
    assert.deepEqual(page.errors, []);
  }, { width: 390, height: 844, initScript: `localStorage.setItem('bellion.theme.v1','dark')` });
  await withPage(fileUrl('index.html'), async (page) => {
    await page.waitFor('window.__bellionReady === true');
    assert.equal(await page.evaluate('document.documentElement.dataset.theme'), 'dark');
    assert.deepEqual(page.errors, []);
  }, { width: 390, height: 844, initScript: `localStorage.setItem('bellion.theme.v1','dark')` });
});
