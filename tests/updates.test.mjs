import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage, fileUrl } from '../tools/harness.mjs';
const ready='window.__bellionReady === true';

test('new site action lives beside todays tasks', async()=>{await withPage(fileUrl('index.html'),async p=>{await p.waitFor(ready);assert.equal(await p.evaluate('document.querySelector("#tasks-title").parentElement.contains(document.querySelector("#add-site-btn"))'),true);});});
test('Bellion O is a rotating disk',async()=>{await withPage(fileUrl('index.html'),async p=>{await p.waitFor(ready);assert.equal(await p.evaluate('document.querySelector(".wordmark__disk") !== null'),true);assert.equal(await p.evaluate('getComputedStyle(document.querySelector(".wordmark__disk")).animationName'),'bellion-disk-spin');});});
test('market refresh uses a two-minute interval and keeps cached symbols',async()=>{await withPage(fileUrl('index.html'),async p=>{await p.waitFor(ready);assert.equal(await p.evaluate('BellionCore.MARKET_REFRESH_MS'),120000);const map=JSON.parse(await p.evaluate('JSON.stringify(BellionCore.parseQuotes({data:[{s:"NSE:NIFTY",d:["NIFTY",123,1,1,null]}]}))'));assert.equal(map['NSE:NIFTY'].value,123);});});
test('news parser returns newest valid stories',async()=>{await withPage(fileUrl('index.html'),async p=>{await p.waitFor(ready);const xml='<rss><channel><item><title>Old</title><link>https://old.example</link><pubDate>Mon, 01 Dec 2025 00:00:00 GMT</pubDate></item><item><title>New</title><link>https://new.example</link><pubDate>Fri, 05 Dec 2025 00:00:00 GMT</pubDate></item></channel></rss>';const out=JSON.parse(await p.evaluate(`JSON.stringify(BellionCore.parseNews(${JSON.stringify(xml)}))`));assert.equal(out[0].title,'New');assert.equal(out.length,2);});});
