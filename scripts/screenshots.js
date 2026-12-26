import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch, sleep } from './lib/cdp.js';
import { serve } from './serve.js';

const out = path.resolve(import.meta.dirname, '../docs/screenshots');
await mkdir(out, { recursive: true });
const [browser, site] = await Promise.all([launch(), serve()]);
try {
  const page = await browser.newPage({ width: 1440, height: 900, scale: 1.5 });
  const shot = async (name) => {
    await page.evaluate('document.fonts.ready.then(() => true)');
    await sleep(350);
    await writeFile(path.join(out, `${name}.png`), await page.screenshot());
  };
  await page.goto(site.url);
  await page.waitFor("document.querySelector('.icon')");
  await page.click('#sample');
  await page.waitFor("document.querySelector('#foot').textContent.includes(' of ')");
  await page.click('#next');
  await page.hover(5, 5);
  await shot('overview');
  await page.click('#patterns li:nth-child(1) button');
  await sleep(300);
  const r = await page.evaluate(() => {
    const b = document.querySelector('#chart').getBoundingClientRect();
    return { x: b.x + b.width * 0.52, y: b.y + 40 };
  });
  await page.hover(r.x, r.y);
  await shot('pattern');
} finally {
  await browser.close();
  await site.close();
}
