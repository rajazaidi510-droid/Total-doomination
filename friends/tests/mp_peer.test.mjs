// The real PeerJS transport and WebRTC between two browser contexts, against a PeerServer on this machine.
// Needs the `peer` package: PEER=/path/to/node_modules/peer node --test tests/mp_peer.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve, chromium } from './ui_helpers.mjs';

const require = createRequire(import.meta.url);
let PeerServer = null;
try { ({ PeerServer } = require(process.env.PEER || 'peer')); } catch { /* not installed */ }

test('a room over real PeerJS: join, a full state in one go, an order, a message', { skip: !PeerServer && 'the peer package is not installed', timeout: 60000 }, async () => {
  const broker = await new Promise(resolve => { const app = PeerServer({ port: 0, host: '127.0.0.1', path: '/' }, s => resolve(s)); void app; });
  const server = await serve(), browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  after(async () => { await browser.close(); await server.close(); broker.close(); setTimeout(() => process.exit(), 500); }); // the broker keeps the process alive otherwise
  const open = async name => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await context.addInitScript(([port]) => {
      localStorage.setItem('doomination-beta-settings', JSON.stringify({ guide: true }));
      window.__services = [];
      window.__peerOptions = { host: '127.0.0.1', port, path: '/', secure: false, config: { iceServers: [] } };
    }, [broker.address().port]);
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.stack));
    page.on('console', m => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text()));
    await page.goto(server.url);
    const press = async loc => { await page.waitForTimeout(340); await loc.tap(); await page.waitForTimeout(200); };
    const button = (n, exact) => press(page.getByRole('button', { name: n, exact }).first());
    await button('Play with friends');
    await page.getByPlaceholder('Your name').fill(name);
    const country = async n => { await button(/Choose your country/); await press(page.locator('.sheet.in .row').filter({ hasText: n }).first()); };
    return { page, errors, press, button, country };
  };
  const host = await open('Hana'), ali = await open('Ali');
  await host.button('Host a game');
  await host.country('Pakistan');
  const code = await host.page.locator('.roomcode').textContent();
  await ali.page.getByPlaceholder('Room code').fill(code);
  await ali.button('Join', true);
  await ali.country('India');
  await ali.button('I am ready');
  await host.button('Start the game');
  await ali.page.locator('.res').waitFor();
  const info = await ali.page.evaluate(async () => {
    const g = await import('./src/ui/game.js'), { provsOf } = await import('./src/core/state.js');
    const r = g.order('build', { pid: provsOf(g.G.S, g.G.me)[0], b: 'farm' });
    return { me: g.G.me, provs: Object.keys(g.G.S.prov).length, r };
  });
  assert.equal(info.me, 'IND');
  assert.ok(info.provs > 350);
  await host.page.waitForTimeout(1500);
  assert.equal(await host.page.evaluate(async () => { const { G } = await import('./src/ui/game.js'), { provsOf } = await import('./src/core/state.js'); return G.S.prov[provsOf(G.S, 'IND')[0]].q.length; }), 1);
  await ali.press(ali.page.locator('#players'));
  await ali.page.getByPlaceholder('Short message').fill('hello over WebRTC');
  await ali.button('Send', true);
  await host.page.getByText('hello over WebRTC').first().waitFor();
  // the host leaves for the menu: the friend is told
  await host.page.evaluate(async () => (await import('./src/ui/app.js')).showMenu());
  await ali.page.getByText('The host closed the room.').waitFor();
  assert.deepEqual([host.errors, ali.errors], [[], []]);
});
