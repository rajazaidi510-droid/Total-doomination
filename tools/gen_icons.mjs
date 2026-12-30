// Draws the PNG icons from icons/icon.svg with the installed Playwright Chromium.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = new URL('../icons/', import.meta.url);
const svg = await readFile(new URL('icon.svg', dir), 'utf8');
const browser = await chromium.launch(), page = await browser.newPage();
for (const [name, size, scale] of [['icon-180', 180, 1], ['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable', 512, 0.78]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:#0f151d;display:grid;place-items:center;height:${size}px">${svg.replace('<svg ', `<svg width="${size * scale}" height="${size * scale}" `)}</body>`);
  await writeFile(new URL(name + '.png', dir), await page.screenshot());
}
await browser.close();
