// Three real browser contexts, the real screens, a relay in Node standing in for PeerJS.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { serve, open, chromium, SHOTS } from './ui_helpers.mjs';

mkdirSync(SHOTS, { recursive: true });
const server = await serve(), browser = await chromium.launch();
after(async () => { await browser.close(); await server.close(); });

const rooms = new Map(), lines = new Map(), bytes = new Map();
let nextLine = 1;
const INIT = () => {
  const conns = new Map();
  const enc = d => (typeof d === 'string' ? { s: d } : { b: btoa(Array.from(new Uint8Array(d.buffer || d), c => String.fromCharCode(c)).join('')) });
  const make = id => {
    const h = {}, c = { on: (e, f) => (h[e] ||= []).push(f), emit: (e, d) => (h[e] || []).forEach(f => f(d)), send: d => window.__net('data', id, enc(d)), close: () => window.__net('close', id) };
    conns.set(id, c);
    return c;
  };
  let accept = null;
  window.__deliver = (id, kind, d) => {
    if (kind === 'open') return accept?.(make(id));
    conns.get(id)?.emit(kind, d && (d.s ?? Uint8Array.from(atob(d.b), c => c.charCodeAt(0))));
  };
  window.__transport = {
    async listen(code, onConn) { accept = onConn; await window.__net('listen', code); return { close: () => window.__net('unlisten', code) }; },
    async connect(code) { const id = await window.__net('connect', code); if (!id) throw new Error('There is no room with that code right now.'); return make(id); },
  };
};
function deliver(end, id, kind, d) {
  end.q = end.q.then(() => end.page.evaluate(([id, kind, d]) => window.__deliver(id, kind, d), [id, kind, d])).catch(() => {});
}
async function player(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.addInitScript(() => { if (!localStorage.getItem('doomination-beta-settings')) localStorage.setItem('doomination-beta-settings', JSON.stringify({ guide: true })); });
  await context.exposeBinding('__net', ({ page }, op, a, d) => {
    if (op === 'listen') return void rooms.set(a, { page, q: Promise.resolve() });
    if (op === 'unlisten') { if (rooms.get(a)?.page === page) rooms.delete(a); return; }
    if (op === 'connect') {
      const host = rooms.get(a);
      if (!host) return null;
      const id = nextLine++;
      lines.set(id, { host, guest: { page, q: Promise.resolve() } });
      deliver(host, id, 'open');
      return id;
    }
    const line = lines.get(a);
    if (!line) return;
    const to = line.host.page === page ? line.guest : line.host;
    if (op === 'data') {
      if (to === line.guest) bytes.set(a, (bytes.get(a) || 0) + (d.s ? d.s.length : d.b.length * 3 / 4));
      deliver(to, a, 'data', d);
    } else { lines.delete(a); deliver(line.host, a, 'close'); deliver(line.guest, a, 'close'); }
  });
  await context.addInitScript(INIT);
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
  const code = await host.page.locator('.roomcode').textContent();
  const country = async (p, n) => { await p.button(/Choose your country/); await p.press(p.page.locator('.sheet.in .row').filter({ hasText: n }).first()); };
  await country(host, 'Pakistan');
  for (const [p, n] of [[ali, 'India'], [bea, 'China']]) {
    await p.page.getByPlaceholder('Room code').fill(code);
    await p.button('Join', true);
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
  const t0 = (await game(host)).t, b0 = [...bytes.values()], start = Date.now();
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
  const rate = [...bytes.values()].map((v, i) => Math.round((v - (b0[i] || 0)) / secs));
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

  // Bea's phone reloads (locked and killed): same code, same country
  await bea.page.reload();
  await bea.button('Play with friends');
  assert.equal(await bea.page.getByPlaceholder('Room code').inputValue(), code);
  await bea.button('Join', true);
  await bea.page.locator('.res').waitFor();
  assert.equal((await game(bea)).me, 'CHN');

  // the host's app is closed and opened again: it reopens the game, friends find their way back
  await host.page.reload();
  await host.page.locator('.res').waitFor();
  await host.page.waitForTimeout(9000);
  const h = await game(host), a = await game(ali), c = await game(bea);
  assert.deepEqual(h.humans, ['PAK', 'IND', 'CHN']);
  assert.equal(a.t, h.t); assert.equal(c.t, h.t); assert.equal(a.me, 'IND');
  await ali.shot('after-host-reload');
  for (const p of all) assert.deepEqual(p.errors, [], p.name);
});
