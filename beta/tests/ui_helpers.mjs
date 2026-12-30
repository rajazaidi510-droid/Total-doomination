// A tiny static server (under a sub-path, like GitHub Pages) and the Playwright entry point.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize } from 'node:path';

export const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SHOTS = process.env.SHOTS || '/tmp/doomination-shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

export async function serve(overrides = {}) {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(req.url.split('?')[0]);
    if (!path.startsWith('/sub/')) { res.writeHead(404).end(); return; }
    path = normalize(path.slice(5)) || '.';
    if (path === '.' || path.endsWith('/')) path = 'index.html';
    try {
      const body = overrides[path] ? overrides[path]() : await readFile(join(ROOT, path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/plain', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/sub/`, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}

// Opens a page that records errors; returns helpers that tap like a finger.
export async function open(browser, url, opts = {}) {
  const context = await browser.newContext(opts.desktop ? { viewport: { width: 1366, height: 768 } } : { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.addInitScript(() => { if (!localStorage.getItem('doomination-settings')) localStorage.setItem('doomination-settings', JSON.stringify({ guide: true })); });
  const page = await context.newPage(), errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.stack));
  page.on('response', r => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()));
  await page.goto(url);
  const sheet = '.sheet.in:not(.under)';
  const press = async loc => { await page.waitForTimeout(340); await (opts.desktop ? loc.click({ force: true }) : loc.tap({ force: true })); await page.waitForTimeout(280); };
  return {
    page, context, errors, sheet, press,
    button: (name, exact) => press(page.getByRole('button', { name, exact }).first()),
    row: text => press(page.locator(`${sheet} .row`).filter({ hasText: text }).first()),
    inSheet: text => press(page.locator(`${sheet} button`).filter({ hasText: text }).first()),
    title: () => page.evaluate(() => [...document.querySelectorAll('.sheet.in h2')].at(-1)?.textContent || ''),
    close: async () => { while (await page.locator('.sheet.in').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } },
  };
}

export async function newGame(ui, country = 'Pakistan') {
  await ui.button('New game');
  await ui.button(/Search or suggested/);
  await ui.press(ui.page.locator(`${ui.sheet} .row`).filter({ hasText: new RegExp('^' + country) }).first());
  await ui.button('Choose ' + country).catch(async e => { await ui.page.screenshot({ path: `${SHOTS}/newgame-failed.png` }); throw e; });
  await ui.button('Start', true);
  await ui.page.locator('.res').waitFor();
  await ui.page.waitForTimeout(400);
}

// layout rules for whatever is on top: no sideways scroll, big targets, space between them, small groups, clean text
export const audit = (ui, name) => ui.page.evaluate(([name, sheet]) => {
  const out = [], root = document.querySelector(sheet) || document.body;
  const wide = [document.documentElement, ...document.querySelectorAll(sheet + ' .sheet-body, .page')].find(e => e.scrollWidth > e.clientWidth + 1);
  if (wide) out.push('sideways scroll in ' + wide.className);
  const els = [...root.querySelectorAll('button, input:not(.vh), select, textarea, label.filebtn')].filter(e => e.offsetParent && !e.closest('[hidden]'));
  const boxes = els.map(e => ({ e, r: e.getBoundingClientRect() })).filter(x => x.r.width);
  const label = x => (x.e.getAttribute('aria-label') || x.e.textContent || x.e.tagName).trim().slice(0, 30);
  for (const x of boxes) if (x.r.height < 47.5 || x.r.width < 43.5) out.push(`small target "${label(x)}" ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].r, b = boxes[j].r;
    const dx = Math.max(a.left - b.right, b.left - a.right), dy = Math.max(a.top - b.bottom, b.top - a.bottom);
    if (['.sheet-head', '.foot'].some(k => !!boxes[i].e.closest(k) !== !!boxes[j].e.closest(k))) continue; // head and foot are pinned; the body scrolls under them
    if (boxes[i].e.matches('.row') && boxes[j].e.matches('.row')) continue; // list rows are parted by a hairline
    if (Math.max(dx, dy) < 11.5) out.push(`crowded "${label(boxes[i])}" and "${label(boxes[j])}" gap ${Math.round(Math.max(dx, dy))}`);
  }
  const groups = new Map();
  for (const x of boxes) if (x.e.matches('button:not(.row)')) { const g = x.e.parentElement.classList.contains('act') ? x.e.parentElement.parentElement : x.e.parentElement; groups.set(g, (groups.get(g) || 0) + 1); }
  for (const [g, n] of groups) if (n > 4) out.push(`${n} buttons in one group (${g.className})`);
  const bad = root.innerText.split('\n').filter(l => /\bundefined\b|\bNaN\b|\[object|\bnull\b|\u2014/.test(l));
  if (bad.length) out.push('bad text: ' + bad.slice(0, 2).join(' | '));
  return [...new Set(out)].slice(0, 8).map(m => `${name}: ${m}`);
}, [name, ui.sheet]);

// a hard flick up and down must neither navigate nor reload
export async function flick(ui) {
  const cdp = await ui.context.newCDPSession(ui.page);
  await ui.page.evaluate(() => { window.__here = 1; });
  const url = ui.page.url();
  for (const [from, to] of [[300, 800], [780, 150], [200, 830]]) {
    const at = y => [{ x: 195, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let k = 1; k <= 4; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + (to - from) * k / 4) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await cdp.detach();
  await ui.page.waitForTimeout(120);
  return ui.page.url() === url && (await ui.page.evaluate(() => window.__here === 1 && scrollY === 0 && document.body.getBoundingClientRect().top === 0));
}
