import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { launch, findBrowser } from '../scripts/lib/cdp.js';
import { serve } from '../scripts/serve.js';

const skip = findBrowser() ? false : 'no Chromium based browser';
/** @type {any} */ let browser;
/** @type {any} */ let site;
/** @type {any} */ let page;
let dir = '';
const text = (/** @type {string} */ s) =>
  page.evaluate((/** @type {string} */ q) => document.querySelector(q)?.textContent, s);
const foot = (/** @type {string} */ s) =>
  page.waitFor(`document.querySelector('#foot').textContent.startsWith('${s}')`, 12000);
before(async () => {
  if (skip) return;
  dir = await mkdtemp(path.join(tmpdir(), 'dw-log-'));
  await writeFile(
    path.join(dir, 'app.log'),
    [
      '2026-01-15 10:00:00 INFO start',
      '2026-01-15 10:00:05 ERROR Payment 17 failed <b>x</b>',
      '  at pay (a.js:1:1)',
      '2026-01-15 10:00:09 ERROR Payment 18 failed <b>x</b>',
      '2026-01-15 10:01:00 WARN slow',
      `2026-01-15 10:02:00 INFO ${'a'.repeat(40)}!`,
      '',
    ].join('\n'),
  );
  [browser, site] = await Promise.all([launch(), serve()]);
  page = await browser.newPage();
  await page.goto(site.url);
  await page.waitFor("document.querySelector('.icon')");
  await page.setFiles('#file', [path.join(dir, 'app.log')]);
  await foot('6 of 6');
});
after(async () => {
  await browser?.close();
  await site?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

test('search keeps the stack trace with its entry', { skip }, async () => {
  await page.fill('#q', 'Payment 17');
  await foot('2 of 6');
  await page.fill('#q', '');
  await foot('6 of 6');
});
test('levels and patterns filter lines', { skip }, async () => {
  await page.click('#levels [data-level="3"]');
  await foot('4 of 6');
  await page.click('#levels [data-level="3"]');
  await foot('6 of 6');
  assert.match(await text('#patterns li b'), /2/);
  await page.click('#patterns li button');
  await foot('3 of 6');
  await page.click('#patterns li button');
  await foot('6 of 6');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#log b b, #patterns code b').length), 0);
});
test('dragging the timeline selects a range', { skip }, async () => {
  const r = await page.evaluate(() => {
    const b = document.querySelector('#chart canvas').getBoundingClientRect();
    return { x: b.x, y: b.y + 20, w: b.width };
  });
  for (const [type, x] of [
    ['mousePressed', r.x + 2],
    ['mouseMoved', r.x + r.w * 0.2],
    ['mouseReleased', r.x + r.w * 0.2],
  ])
    await page.send('Input.dispatchMouseEvent', { type, x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
  await foot('4 of 6');
  await page.click('#range button');
  await foot('6 of 6');
});
test('invalid and runaway expressions are handled', { skip }, async () => {
  await page.click('#regex');
  await page.fill('#q', '(');
  await page.waitFor("document.querySelector('#q').getAttribute('aria-invalid') === 'true'");
  await page.fill('#q', '(a+)+$');
  await page.waitFor("document.querySelector('#foot').textContent.includes('took too long')", 14000);
  await page.fill('#q', 'slow$');
  await foot('1 of 6');
  await page.click('#regex');
  await page.fill('#q', '');
  await foot('6 of 6');
});
test('no errors and no request leaves the page origin', { skip }, () => {
  assert.deepEqual(page.errors, []);
  assert.deepEqual(
    page.requests.filter((/** @type {string} */ u) => !u.startsWith(site.url) && !/^(data|blob):/.test(u)),
    [],
  );
});
