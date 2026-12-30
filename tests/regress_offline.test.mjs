// Two tabs on one save, and the update button after a second update or with a panel open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, open, newGame, ROOT } from './ui_helpers.mjs';

test('a stale second tab does not save over the newer game; the update button survives two updates', { timeout: 60000 }, async () => {
  let v = 0;
  const sw = await readFile(ROOT + 'sw.js', 'utf8');
  const server = await serve({ 'sw.js': () => (v ? sw.replace(/const VERSION = '/, "const VERSION = 'v" + v) : sw) });
  const browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await newGame(ui);
    const other = await ui.context.newPage();
    await other.goto(server.url);
    await other.locator('.res').waitFor();
    const t = await other.evaluate(async () => {
      const { G, saveNow } = await import('./src/ui/game.js'), { step } = await import('./src/core/game.js');
      for (let i = 0; i < 30; i++) step(G.S);
      await saveNow();
      return G.S.t;
    });
    await page.evaluate(async () => { dispatchEvent(new Event('pagehide')); await (await import('./src/ui/game.js')).saveNow(); });
    assert.equal(await other.evaluate(async () => (await (await import('./src/core/save.js')).listSaves())[0].t), t);
    await other.close();

    const update = () => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    v = 1; await update();
    await page.locator('#update').waitFor();
    v = 2; await update();
    await page.waitForFunction(async () => (await caches.keys()).length === 3 && !(await navigator.serviceWorker.getRegistration()).installing);
    await ui.button('Nation', true);
    assert.equal(await page.locator('#update').isVisible(), false);
    await ui.close();
    await page.waitForTimeout(400);
    await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.locator('#update').tap()]);
    await page.locator('.res').waitFor();
  } finally { await browser.close(); await server.close(); }
});
