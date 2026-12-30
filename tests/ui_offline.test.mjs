// Installed-app behaviour: offline play, a polite update, import and export, and the desktop layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, open, newGame, audit, ROOT, SHOTS } from './ui_helpers.mjs';
import { precache } from '../tools/gen_sw_list.mjs';

test('sw.js lists every shipped file and carries their hash (run node tools/gen_sw_list.mjs)', async () => {
  const sw = await readFile(ROOT + 'sw.js', 'utf8'), { files, version } = precache();
  assert.ok(sw.includes(`const VERSION = '${version}';`), 'stale version');
  for (const f of files) assert.ok(sw.includes(`"${f}"`), f);
});

test('offline: the game reloads, plays on and keeps its save; an update waits to be asked', { timeout: 90000 }, async () => {
  let next = false;
  const sw = await readFile(ROOT + 'sw.js', 'utf8');
  const server = await serve({ 'sw.js': () => (next ? sw.replace(/const VERSION = '/, "const VERSION = 'x") : sw) });
  const browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await newGame(ui);

    next = true;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    // the first worker does not claim an update button; a controller exists once claimed
    await page.locator('#update').waitFor({ timeout: 20000 });
    await page.screenshot({ path: `${SHOTS}/update.png` });
    await ui.button('Nation', true);
    assert.equal(await ui.title(), 'Your nation', 'the old version still works');
    await ui.close();
    await Promise.all([page.waitForEvent('load'), page.locator('#update').tap()]);
    await page.locator('.res').waitFor();

    await ui.context.setOffline(true);
    await page.reload();
    await page.locator('.res').waitFor();
    await ui.button('Play', true);
    await ui.button(/^Speed/); await ui.button(/^Speed/); await ui.button(/^Speed/);
    await page.waitForTimeout(2000);
    assert.notEqual(await page.locator('.clock span').innerText(), 'Day 1 00:00');
    await ui.button('Pause', true);
    await ui.button('World', true); await ui.row(/^Countries/);
    await ui.close();
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('export a save, delete it, import it back', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui);
    await ui.button('Nation', true); await ui.row(/^Game/); await ui.row(/^Export save/);
    const text = await page.locator(`${ui.sheet} textarea`).inputValue();
    assert.ok(text.length > 1000);
    await ui.close();
    await ui.button('Nation', true); await ui.row(/^Game/); await ui.inSheet('Main menu');
    assert.match(await page.locator('.menu').innerText(), /Pakistan[\s\S]*Continue/);
    await ui.button('Saved games');
    await ui.press(page.locator(`${ui.sheet} .row`).first());
    await ui.inSheet('Delete'); await ui.inSheet('Delete');
    await ui.close();
    await ui.button('Saved games');
    assert.match(await page.locator(ui.sheet).innerText(), /No saved games/);
    await ui.inSheet('Import a save');
    await page.locator(`${ui.sheet} textarea`).fill(text);
    await ui.inSheet(/^Import$/);
    await page.locator('.res').waitFor();
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('desktop: side panel, keyboard, layout', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url, { desktop: true }), { page } = ui;
    await page.getByRole('button', { name: 'New game' }).waitFor();
    await page.screenshot({ path: `${SHOTS}/desk-menu.png` });
    await newGame(ui);
    await page.keyboard.press('3');
    assert.equal(await page.locator('.clock small').innerText(), '10x speed');
    await page.locator('body').click({ position: { x: 700, y: 400 } });
    await page.keyboard.press('Escape');
    await page.keyboard.press(' ');
    assert.equal(await page.locator('.clock small').innerText(), 'Paused');
    await ui.button('World', true);
    await page.waitForTimeout(500);
    const box = await page.locator('.sheet.in').boundingBox();
    assert.equal(Math.round(box.width), 420);
    assert.ok(Math.abs(box.x + box.width - 1366) <= 1.5, 'the panel sits on the right edge');
    await page.screenshot({ path: `${SHOTS}/desk-world.png` });
    assert.deepEqual((await audit(ui, 'desktop')).filter(x => /sideways|bad text/.test(x)), []);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.sheet.in').count(), 0);
    // the browser's back button closes the panel rather than leaving the game
    await ui.button('War', true);
    await page.goBack();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.sheet.in').count(), 0);
    assert.ok(await page.locator('.res').isVisible());
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});
