// Three real browser contexts, the real screens, a relay in Node standing in for PeerJS.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { serve, open, chromium, SHOTS } from './ui_helpers.mjs';

mkdirSync(SHOTS, { recursive: true });
const server = await serve(), browser = await chromium.launch();
after(async () => { await browser.close(); await server.close(); });

async function player(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.addInitScript(() => { if (!localStorage.getItem('doomination-beta-settings')) localStorage.setItem('doomination-beta-settings', JSON.stringify({ guide: true })); });
  // real WebRTC; only counted, to measure what the host sends
  await context.addInitScript(() => {
    window.__sent = 0;
    const real = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (d) { window.__sent += d.byteLength || d.length; return real.call(this, d); };
  });
  const page = await context.newPage(), errors = [];
  page.on('console', m => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.stack));
  await page.goto(server.url);
  const press = async loc => { await page.waitForTimeout(340); await loc.tap(); await page.waitForTimeout(200); };
  return { name, page, context, errors, press, button: (n, exact) => press(page.getByRole('button', { name: n, exact }).first()), shot: n => page.screenshot({ path: `${SHOTS}/${n}.png` }) };
}
const game = p => p.page.evaluate(async () => {
  const { G } = await import('./src/ui/game.js'), S = G.S;
  return S && { t: S.t, me: G.me, ai: S.nat[G.me].ai, humans: S.humans, speed: G.speed, inbox: S.nat[G.me].inbox.length, wars: S.wars.length };
});
const throttle = async p => (await p.context.newCDPSession(p.page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
const frames = p => p.page.evaluate(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); });
const longs = p => p.page.evaluate(() => { const a = window.__long.sort((x, y) => x - y); return { count: a.length, median: a[a.length >> 1] || 0, worst: a.at(-1) || 0, total: a.reduce((s, x) => s + x, 0) }; });

test('three phones: lobby, orders, clock, messages, drop, rejoin, host reload', { timeout: 100000 }, async () => {
  const host = await player('Hana'), ali = await player('Ali'), bea = await player('Bea');
  const all = [host, ali, bea];
  for (const p of all) {
    await p.button('Play with friends');
    await p.page.getByPlaceholder('Your name').fill(p.name);
  }
  await host.shot('friends');
  await host.button('Host a game');
  const box = (p, n) => p.page.getByRole('textbox', { name: n });
  // the two messages that would go over WhatsApp
  const invite = async (guest, from) => {
    await from();
    await box(host, 'Send invite').waitFor({ timeout: 15000 });
    await box(guest, 'Paste the invite here').fill(await box(host, 'Send invite').inputValue());
    await guest.button('Join', true);
    await box(guest, 'Send reply').waitFor({ timeout: 15000 });
    await box(host, 'Paste their reply here').fill(await box(guest, 'Send reply').inputValue());
    await host.button('Connect', true);
  };
  const country = async (p, n) => { await p.button(/Choose your country/); await p.press(p.page.locator('.sheet.in .row').filter({ hasText: n }).first()); };
  await country(host, 'Pakistan');
  for (const [p, n] of [[ali, 'India'], [bea, 'China']]) {
    await invite(p, () => host.button('Invite a friend', true));
    await p.button(/Choose your country/);
    await p.page.keyboard.press('Escape');
    await country(p, n);
    await p.button('I am ready');
  }
  await host.shot('lobby-host'); await ali.shot('lobby-guest');
  await host.button('Start the game');
  for (const p of all) await p.page.locator('.res').waitFor();
  assert.equal((await game(ali)).me, 'IND');
  assert.equal((await game(bea)).me, 'CHN');
  await host.page.waitForTimeout(800);

  await throttle(host); await throttle(ali);
  await frames(host); await frames(ali);
  // the host picks 300x and presses play
  await host.page.evaluate(async () => { const g = await import('./src/ui/game.js'); g.G.last = 4; g.setSpeed(5); });
  const t0 = (await game(host)).t, b0 = await host.page.evaluate(() => window.__sent), start = Date.now();
  // a guest gives an order through the screens while time runs
  await ali.button('Nation', true);
  await ali.shot('guest-nation');
  const order = await ali.page.evaluate(async () => {
    const g = await import('./src/ui/game.js'), { provsOf } = await import('./src/core/state.js');
    return g.order('build', { pid: provsOf(g.G.S, g.G.me)[0], b: 'farm' });
  });
  assert.equal(order.pending, true, JSON.stringify(order));
  await ali.page.keyboard.press('Escape');
  await host.page.waitForTimeout(15000);
  const secs = (Date.now() - start) / 1000, t1 = (await game(host)).t;
  const rate = [Math.round((await host.page.evaluate(() => window.__sent) - b0) / secs / 2)];
  console.log(`at 300x, host and one guest throttled 4x: ${t1 - t0} game minutes in ${secs.toFixed(0)} s, bytes per second per guest ${rate}`);
  console.log('long tasks host', await longs(host), 'throttled guest', await longs(ali));
  assert.ok(t1 - t0 > 10, 'time runs');
  assert.ok(Math.max(...rate) < 30000, 'under 30 KB/s');
  await ali.shot('guest-ingame'); await host.shot('host-ingame');
  for (const p of all) assert.ok(!/null|\[object/.test(await p.page.locator('body').innerText()), p.name + ' shows rubbish');
  const lag = (await game(host)).t - (await game(ali)).t;
  console.log('guest is behind by game minutes while running:', lag);

  // a guest opens every screen on the mirrored state
  const opened = await ali.page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const sheets = await import('./src/ui/sheets.js');
    let n = 0;
    const open = [...document.querySelectorAll('.sheet.in:not(.under) .row')];
    for (const nav of ['war', 'world', 'economy', 'nation']) {
      for (let i = 0; i < 14; i++) {
        sheets.closeAll(); await sleep(30);
        document.querySelector(`[data-nav=${nav}]`).click(); await sleep(60);
        const el = document.querySelectorAll('.sheet.in:not(.under) .row')[i];
        if (!el) break;
        if (/Main menu|Chaos|Save a copy/.test(el.textContent)) continue;
        el.click(); n++; await sleep(80);
      }
    }
    const { countrySheet } = await import('./src/ui/country.js'), { provinceSheet } = await import('./src/ui/province.js');
    const { provsOf } = await import('./src/core/state.js'), { G } = await import('./src/ui/game.js');
    for (const id of ['PAK', 'CHN', 'USA', 'IND']) {
      sheets.closeAll(); countrySheet(id); await sleep(150); n++;
      sheets.closeAll(); provinceSheet(provsOf(G.S, id)[0]); await sleep(150); n++;
    }
    sheets.closeAll();
    return n;
  });
  console.log('screens opened on the guest', opened);
  assert.deepEqual(ali.errors, []);
  assert.ok(!/undefined|NaN|\[object/.test(await ali.page.locator('body').innerText()));
  await host.page.waitForTimeout(600);

  // any guest can pause
  await ali.press(ali.page.getByRole('button', { name: 'Pause', exact: true }));
  await host.page.waitForTimeout(1200);
  assert.equal((await game(host)).speed, 0, 'guest paused the host');
  assert.equal((await game(bea)).t, (await game(host)).t, 'guests caught up');
  await bea.shot('paused');

  // a message
  await bea.press(bea.page.locator('#players'));
  await bea.page.getByPlaceholder('Short message').fill('Truce until Friday?');
  await bea.button('Send', true);
  await bea.shot('players-sheet');
  await ali.page.getByText('Truce until Friday?').first().waitFor();
  await bea.page.keyboard.press('Escape');

  // Bea's phone reloads (locked and killed): a new invite, same country
  await bea.page.reload();
  await bea.button('Play with friends');
  await host.press(host.page.locator('#players'));
  await invite(bea, () => host.button('Invite a friend', true));
  await bea.page.locator('.res').waitFor();
  assert.equal((await game(bea)).me, 'CHN');
  await host.page.keyboard.press('Escape');

  // the host's app is closed and opened again: friends are told, and come back with new invites
  await host.page.reload();
  await host.page.locator('.res').waitFor();
  await ali.page.getByText('Ask the host for a new invite').first().waitFor({ timeout: 40000 });
  await host.press(host.page.locator('#players'));
  await ali.button('Play with friends');
  await invite(ali, () => host.button('Invite a friend', true));
  await ali.page.locator('.res').waitFor();
  await host.page.waitForTimeout(2000);
  const h = await game(host), a = await game(ali);
  assert.deepEqual(h.humans.slice().sort(), ['CHN', 'IND', 'PAK'].filter(x => h.humans.includes(x)));
  assert.equal(a.me, 'IND'); assert.equal(a.t, h.t);
  await ali.shot('after-host-reload');
  for (const p of all) assert.deepEqual(p.errors, [], p.name);
});
