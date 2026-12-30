// Interface bugs found by the touch tester.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, serve, open, newGame } from './ui_helpers.mjs';

test('a double tap does not reach what turns up underneath', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui);
    const sheets = () => page.evaluate(() => [...document.querySelectorAll('.sheet.in h2')].map(e => e.textContent).join(' > '));
    const twice = async loc => {
      await page.waitForTimeout(400);
      const r = await loc.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      await page.touchscreen.tap(x, y); await page.waitForTimeout(90); await page.touchscreen.tap(x, y);
      await page.waitForTimeout(400);
    };
    const closeBtn = page.locator(`${ui.sheet} [aria-label=Close]`);
    await twice(page.locator('.nav button').first());
    assert.equal(await sheets(), 'War', 'nav button shut what it opened');
    await ui.close();
    await ui.button('Economy', true); await ui.row(/^Market/);
    await twice(closeBtn);
    assert.equal(await sheets(), 'Economy', 'close went through to the sheet under it');
    await ui.close();
    await ui.button('World', true);
    await twice(closeBtn);
    assert.equal(await sheets(), '', 'close went through to the buttons or map underneath');
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('wide buttons answer: landscape phone and laptop', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    for (const opts of [{ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, { viewport: { width: 1366, height: 768 } }]) {
      const page = await (await browser.newContext(opts)).newPage();
      await page.goto(server.url);
      const b = page.getByRole('button', { name: 'New game' });
      await b.waitFor();
      await page.waitForTimeout(400);
      const r = await b.boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2];
      if (opts.hasTouch) await page.touchscreen.tap(...at); else { await page.mouse.move(...at); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); }
      await page.locator('.picktop').waitFor({ timeout: 3000 });
    }
  } finally { await browser.close(); await server.close(); }
});

test('made minus upkeep shows as net', async () => {
  const { flow } = await import('../src/ui/fmt.js');
  assert.deepEqual(flow(1006.9, 253.95), [1007, 254, 753]);
  assert.deepEqual(flow(7.14, 0.05), [7.1, 0.1, 7]);
});

test('back with nothing open stays in the game; leaving and returning reopens it', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await page.goto(server.url.replace('/sub/', '/elsewhere'));
    await page.goto(server.url);
    await newGame(ui);
    const back = async () => { await page.evaluate(() => { setTimeout(() => history.back(), 30); }); await page.waitForTimeout(500); };
    const inGame = () => page.locator('.res').count();
    await back();
    assert.equal(await inGame(), 1, 'first back left the game');
    assert.match(await page.locator('#toast').innerText(), /Go back again to leave/);
    await ui.button('War', true);
    await back();
    assert.equal(await page.locator('.sheet.in').count(), 0, 'back closes the sheet');
    assert.equal(await inGame(), 1);
    await ui.button('War', true); await page.reload(); await page.locator('.res').waitFor(); await page.waitForTimeout(500);
    await ui.button('War', true); await back();
    assert.equal(await page.locator('.sheet.in').count(), 0, 'back after a reload with a sheet open');
    await back();
    assert.equal(await inGame(), 1, 'the guard survives a reload');
    await back();
    assert.ok(page.url().endsWith('/elsewhere'), 'second back leaves');
    await page.goForward();
    await page.locator('.res').waitFor({ timeout: 5000 });
  } finally { await browser.close(); await server.close(); }
});

test('War panel with an enemy marching; paused game runs no frame loop', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui);
    await page.evaluate(async u => {
      const { G } = await import(u), S = G.S, to = S.nat[G.me].cap;
      S.armies.t = { id: 't', own: 'IND', from: S.nat.IND.cap, to, path: [to], kind: 'attack', arr: S.t + 500, units: { inf: 5 } };
    }, server.url + 'src/ui/game.js');
    await ui.button('War', true);
    assert.match(await page.locator(ui.sheet).innerText(), /1 enemy army marching on you/);
    assert.match(await page.locator(ui.sheet).innerText(), /Incoming: India/);
    await ui.close();
    const frames = () => page.evaluate(async () => { const real = window.requestAnimationFrame; let n = 0; window.requestAnimationFrame = f => { n++; return real(f); }; await new Promise(r => setTimeout(r, 500)); window.requestAnimationFrame = real; return n; });
    assert.equal(await frames(), 0, 'paused still asks for frames');
    // an incoming army pauses the game by design, so it goes before the clock starts
    await page.evaluate(async u => { delete (await import(u)).G.S.armies.t; }, server.url + 'src/ui/game.js');
    await ui.button('Play', true);
    assert.ok(await frames() > 5, 'the clock does not run');
    await ui.button('Pause', true);
    await page.waitForTimeout(300);
    assert.equal(await frames(), 0);
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('a peace offer shows every term and asks twice before you give anything up', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui);
    await page.evaluate(async u => {
      const { G, refresh } = await import(u), S = G.S, pid = Object.keys(S.prov).find(p => S.prov[p].own === 'PAK' && p !== S.nat.PAK.cap);
      S.wars.push({ id: 'W9', a: 'IND', b: 'PAK', t: S.t });
      S.offers.push({ id: 'o9', from: 'IND', to: 'PAK', kind: 'peace', until: S.t + 999, data: { amt: -50, puppet: 'PAK', disarm: 'PAK', pid } });
      refresh();
    }, server.url + 'src/ui/game.js');
    await ui.button('World', true);
    await ui.row(/offers peace/);
    const said = await page.locator(ui.sheet).innerText();
    for (const want of [/You pay them 50 gold/, /You become the puppet of India/, /You give up half your troops/, /You give them /]) assert.match(said, want);
    await ui.row(/^Accept/);
    assert.match(await page.locator(ui.sheet).innerText(), /Give this up/);
    const puppet = () => page.evaluate(async u => (await import(u)).G.S.puppets.PAK || null, server.url + 'src/ui/game.js');
    assert.equal(await puppet(), null, 'one tap was enough');
    await ui.inSheet('Accept');
    assert.equal(await puppet(), 'IND');
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('Pakistan can hold back and release the Indus', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui, 'Pakistan');
    const food = () => page.evaluate(async u => { const { G } = await import(new URL('game.js', u)), e = await import(new URL('../sim/economy.js', u)); return e.income(G.S, 'IND').prod.food; }, server.url + 'src/ui/');
    const before = await food();
    await ui.button('World', true); await ui.row(/^Disputes/); await ui.row(/^Indus/);
    await ui.row(/^Water to India/); await ui.row(/^Hold it back/);
    assert.match(await page.locator(ui.sheet).innerText(), /20% less food/);
    assert.equal(await food(), before, 'done before the consequences were accepted');
    await ui.inSheet('Do it');
    assert.ok(await food() < before * 0.9, 'India did not feel it');
    assert.match(await page.locator(ui.sheet).innerText(), /Held back/);
    await ui.row(/^Water to India/); await ui.row(/^Let it flow/); await ui.inSheet('Let it flow');
    assert.ok(await food() > before * 0.95);
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});

test('a project offers only the action that applies', { timeout: 60000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const ui = await open(browser, server.url), { page } = ui;
    await newGame(ui);
    await ui.button('World', true); await ui.row(/^Great projects/);
    await ui.press(page.locator(`${ui.sheet} .row`).first());
    const rows = () => page.locator(`${ui.sheet} .row:visible`).allInnerTexts();
    let text = (await rows()).join();
    assert.match(text, /Begin project/); assert.doesNotMatch(text, /Cancel project|Tap to order/);
    await page.evaluate(async u => { const { G, refresh } = await import(u); const n = G.S.nat[G.me]; for (const r in n.res) n.res[r] = 1e6; G.S.proj ||= { run: [], done: {} }; const { projectList } = await import(u.replace('ui/game.js', 'sim/projects.js')); const title = document.querySelector('.sheet.in:not(.under) h2').textContent; const id = projectList(G.S, G.me).find(p => p.name === title).id; G.S.proj.run.push({ id, nid: G.me, partners: [], paid: {}, t: G.S.t, done: G.S.t + 600 }); refresh(); }, server.url + 'src/ui/game.js');
    await page.waitForTimeout(400);
    text = (await rows()).join();
    assert.match(text, /Cancel project/); assert.doesNotMatch(text, /Begin project/);
    assert.deepEqual(ui.errors, []);
  } finally { await browser.close(); await server.close(); }
});
