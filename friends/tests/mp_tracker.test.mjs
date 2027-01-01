// PeerJS is dead for both players: the room must still open through a tracker (a stand-in here, same protocol).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serve, chromium } from './ui_helpers.mjs';

test('with PeerJS blocked a guest still joins, a wrong code says so, and nothing readable passes the tracker', { timeout: 110000 }, async () => {
  const server = await serve(), browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const swarm = new Map(), seen = [];
  const phone = async () => {
    const context = await browser.newContext();
    await context.route(/peerjs\.com/, r => r.abort());
    await context.routeWebSocket(/tracker\.test/, ws => ws.onMessage(text => {
      const m = JSON.parse(text);
      seen.push(text);
      const room = swarm.get(m.info_hash) || swarm.set(m.info_hash, new Map()).get(m.info_hash);
      room.set(m.peer_id, ws);
      if (m.answer) return room.get(m.to_peer_id)?.send(JSON.stringify({ action: 'announce', info_hash: m.info_hash, peer_id: m.peer_id, offer_id: m.offer_id, answer: m.answer }));
      ws.send(JSON.stringify({ action: 'announce', info_hash: m.info_hash, interval: 120 }));
      const others = [...room].filter(([id]) => id !== m.peer_id);
      (m.offers || []).slice(0, others.length).forEach((o, i) => others[i][1].send(JSON.stringify({ action: 'announce', info_hash: m.info_hash, peer_id: m.peer_id, ...o })));
    }));
    const page = await context.newPage();
    await page.goto(server.url);
    await page.evaluate(() => { window.__services = ['wss://dead.invalid', 'wss://tracker.test']; window.__patience = 25000; });
    return page;
  };
  try {
    const host = await phone(), guest = await phone();
    await host.evaluate(async () => {
      // what a phone in a pocket does: lines that stay "open" but carry nothing, and no closing event
      const Real = window.WebSocket; window.lines = [];
      window.WebSocket = class extends Real {
        constructor(...a) { super(...a); lines.push(this); const send = this.send.bind(this); this.send = d => this.dead || send(d); this.addEventListener('message', e => this.dead && e.stopImmediatePropagation()); }
      };
    });
    await host.evaluate(async () => { const { transport } = await import('./src/net/transport.js'); window.room = await transport().listen('ABCDE', c => c.on('data', d => c.send('back ' + d.length))); });
    const join = (code, size) => guest.evaluate(async ([code, size]) => {
      const { transport } = await import('./src/net/transport.js');
      try { const c = await transport().connect(code); const r = new Promise(ok => c.on('data', ok)); c.send('x'.repeat(size)); return await r; } catch (e) { return e.message; }
    }, [code, size]);
    assert.equal(await join('ABCDE', 300000), 'back 300000');
    await host.evaluate(() => { lines.forEach(w => { w.dead = true; }); setTimeout(() => room.wake(), 15000); });
    assert.equal(await join('ABCDE', 5), 'back 5', 'joins once the host wakes up');
    assert.match(await join('WRONG', 1), /Nobody answered under that code/);
    assert.ok(!seen.some(t => /candidate|ABCDE|ufrag/.test(t)), 'addresses and the code stay locked');
  } finally { await browser.close(); await server.close(); }
});
