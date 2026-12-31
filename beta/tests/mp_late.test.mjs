// Two phones behind routers: the guest hears nothing until the host pastes the reply, and must wait for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serve, chromium } from './ui_helpers.mjs';

test('a reply pasted after the guest has seen "failed" still connects', { timeout: 90000 }, async () => {
  const server = await serve(), browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(server.url);
    const out = await page.evaluate(async () => {
      const { transport } = await import('./src/net/transport.js');
      let arrived, states = [];
      const listener = await transport().listen('x', c => c.on('data', d => { arrived = d; }));
      const invite = await listener.invite();
      // give the guest only addresses that lead nowhere, as a router would
      const real = RTCPeerConnection.prototype.setRemoteDescription;
      RTCPeerConnection.prototype.setRemoteDescription = function (d) {
        if (d.type !== 'offer') return real.call(this, d);
        this.addEventListener('connectionstatechange', () => states.push(this.connectionState));
        const sdp = d.sdp.replace(/a=candidate:.*\r\n/g, '').replace('a=ice-ufrag', 'a=candidate:1 1 udp 2122260223 10.255.255.1 9 typ host\r\na=candidate:2 1 udp 1686052607 192.0.2.7 3478 typ srflx raddr 0.0.0.0 rport 0\r\na=ice-ufrag');
        return real.call(this, { type: 'offer', sdp });
      };
      let reply;
      const joining = transport().connect(invite.text, r => { reply = r; });
      let error = null;
      joining.catch(e => { error = e.message; });
      await new Promise(r => setTimeout(r, 30000));
      const before = [...states];
      await invite.accept(reply);
      const conn = await joining.catch(() => null);
      conn?.send('hello');
      await new Promise(r => setTimeout(r, 1000));
      return { before, error, arrived };
    });
    assert.ok(out.before.includes('failed'), 'the guest did go through failed: ' + out.before);
    assert.equal(out.error, null);
    assert.equal(out.arrived, 'hello');
  } finally { await browser.close(); await server.close(); }
});
