// Every screen: layout rules, hard flicks, long names, and taps answered quickly on a slow phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, serve, open, newGame, audit, flick, SHOTS } from './ui_helpers.mjs';

const SCREENS = {
  War: [], Economy: ['Production and upkeep', 'Market', 'Loans', 'Best next investments', 'Companies', 'Straits and canals'],
  World: ['Countries', 'Blocs', 'Trade agreements', 'United Nations', 'Sanctions', 'Demands', 'Disputes', 'Spies', 'Great projects', 'Rankings', 'News', 'Chronicle'],
  Nation: ['Choices waiting', 'Research', 'Policies', 'Specialisation', 'Country page', 'Inbox', 'Chronicle', 'Home security', 'Achievements', 'Game'],
};

for (const [nav, rows] of Object.entries(SCREENS)) test(`phone: the ${nav} screens`, { timeout: 90000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui, faults = [];
    await newGame(ui, 'Pakistan').catch(async () => { throw new Error('could not start: ' + ui.errors.join()); });
    await ui.button(nav, true);
    faults.push(...await audit(ui, nav));
    await page.screenshot({ path: `${SHOTS}/${nav}.png` });
    for (const name of rows) {
      await ui.row(new RegExp('^' + name));
      const id = `${nav}-${name.split(' ')[0]}`;
      faults.push(...await audit(ui, id));
      await page.screenshot({ path: `${SHOTS}/${id}.png` });
      if (!(await flick(ui))) faults.push(id + ': flick moved or reloaded the page');
      await ui.close();
      await ui.button(nav, true);
    }
    assert.deepEqual(faults, []);
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('phone: taps answer within 100 ms at 4x CPU throttling', { timeout: 90000 }, async t => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui);
    const cdp = await ui.context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
      window.__lat = [];
      // from the tap to the first frame after it has been painted
      addEventListener('click', e => { const from = e.timeStamp, what = e.target.closest('button')?.textContent || 'x'; requestAnimationFrame(() => setTimeout(() => window.__lat.push([what.slice(0, 30), performance.now() - from]))); }, true);
    });
    await ui.button('Play', true); await ui.button(/^Speed/); await ui.button(/^Speed/);
    for (const nav of ['War', 'World', 'Economy', 'Nation']) { await ui.button(nav, true); await page.waitForTimeout(150); }
    await ui.button('World', true); await ui.row(/^Countries/); await ui.close();
    await ui.button('Map view'); await ui.close();
    await ui.button('Inbox'); await ui.close();
    const lat = await page.evaluate(() => window.__lat), times = lat.map(x => x[1]).sort((a, b) => a - b);
    t.diagnostic(`taps: ${lat.map(([w, ms]) => `${w} ${Math.round(ms)}ms`).join(', ')}`);
    t.diagnostic(`median ${Math.round(times[times.length >> 1])} ms, worst ${Math.round(times.at(-1))} ms`);
    assert.ok(times.at(-1) < 100, `slowest tap ${Math.round(times.at(-1))} ms`);
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});
