// Phone run (390x844, touch): a real game from menu to war, save and reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, open, newGame, audit, flick, SHOTS } from './ui_helpers.mjs';
import { flagSvg } from '../src/ui/flags.js';

test('every flag in the data draws its own layout and emblem', async () => {
  const world = JSON.parse(await readFile(new URL('../data/world.json', import.meta.url), 'utf8'));
  const layouts = ['hoist', 'h2', 'h3', 'v2', 'v3', 'plain', 'cross', 'nordic', 'canton', 'diag', 'triangle', 'border', 'saltire'];
  const emblems = ['none', 'disc', 'star', 'stars', 'crescent', 'cross', 'sun', 'emblem', 'leaf', 'wheel', 'eagle', 'diamond'];
  const fallback = flagSvg(undefined);
  for (const [id, n] of Object.entries(world.nations)) {
    assert.ok(layouts.includes(n.flag.layout), `${id} layout ${n.flag.layout}`);
    assert.ok(emblems.includes(n.flag.emblem), `${id} emblem ${n.flag.emblem}`);
    const svg = flagSvg(n.flag, 'flag', id);
    assert.notEqual(svg, fallback, id);
    assert.doesNotMatch(svg, /undefined|NaN/, id);
  }
});

test('phone: menu, new game, orders, war, save, reload', { timeout: 90000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui, faults = [];
    const look = async name => { faults.push(...await audit(ui, name)); await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
    await page.getByRole('button', { name: 'New game' }).waitFor();
    await look('menu');
    await newGame(ui);
    await look('game');
    assert.ok(await flick(ui), 'flicking the map reloaded or moved the page');

    await ui.button('Go to my capital');
    await page.touchscreen.tap(195, 432);
    await page.waitForTimeout(500);
    assert.notEqual(await ui.title(), '', 'tapping the map opens a province');
    await look('province');
    await ui.row(/^Build/);
    await look('build');
    await ui.row(/^Farm/);
    await ui.inSheet(/^Build level/);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.match(await page.locator(`${ui.sheet} .rows`).first().innerText(), /Farm/, 'the farm is queued');
    await page.keyboard.press('Escape');
    await ui.row(/^Recruit/);
    await ui.row(/^Infantry/);
    await look('recruit');
    await ui.inSheet('Recruit');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.match(await page.locator(`${ui.sheet} .rows`).first().innerText(), /Infantry/, 'the recruits are queued');
    await ui.close();

    // the first day is protected; the test ends that early so it can attack
    await page.evaluate(async u => { const { G } = await import(u); for (const n of Object.values(G.S.nat)) n.protUntil = 0; }, server.url + 'src/ui/game.js');
    await page.touchscreen.tap(195, 432);
    await page.waitForTimeout(500);
    await ui.inSheet('Move or attack from here');
    await look('targets');
    await ui.button('Show a list');
    await look('target-list');
    await ui.press(page.locator(`${ui.sheet} .row`).filter({ hasText: 'Afghanistan' }).first()); // at war from the start
    await look('planner');
    const declare = page.locator(`${ui.sheet} button`).filter({ hasText: 'Declare war first' });
    if (await declare.isVisible()) { await ui.press(declare); await look('consequences'); await ui.inSheet('Do it'); }
    await ui.press(page.locator(`${ui.sheet} button`).filter({ hasText: /^(Attack|March)$/ }).first());
    if (await page.locator(`${ui.sheet} button`).filter({ hasText: 'Do it' }).count()) await ui.inSheet('Do it');
    await ui.close();
    await ui.button('War', true);
    await look('war');
    assert.doesNotMatch(await page.locator(ui.sheet).innerText(), /No armies are moving/, 'the attack marched');
    await ui.close();

    await ui.button('Play', true);
    for (let i = 0; i < 4; i++) await ui.button(/^Speed/);
    await page.waitForTimeout(2500);
    await ui.button('Pause', true);
    const clock = await page.locator('.clock span').innerText();
    assert.notEqual(clock, 'Day 1 00:00', 'time passed');
    await page.reload();
    await page.locator('.res').waitFor();
    assert.equal(await page.locator('.clock small').innerText(), 'Paused');
    assert.equal(await page.locator('.clock span').innerText(), clock, 'a reload comes back to the same minute');
    assert.deepEqual(faults, []);
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});
