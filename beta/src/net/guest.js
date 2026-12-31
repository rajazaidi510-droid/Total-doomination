// A guest's side of a room: keeps the mirrored state, sends orders, reconnects. No screens in here.
import { apply } from './patch.js';
import { wrap } from './codec.js';
import { transport } from './transport.js';
import { forgetOwners } from '../core/state.js';
import { PROTO } from './host.js';

// on: {lobby(m), full(S, you), changed(), result(name, r), chat(m), status(text|null), ended(why)}
export function createGuest({ code, name, token }, on) {
  let c = null, S = null, dead = false, joining = false, heard = Date.now(), nextOrder = 1, tried = 0, everIn = false;
  const g = {
    clock: { speed: 0, waiting: [], players: [] }, you: null, pending: new Map(), chat: [], seat: null,
    get S() { return S; },
    send(m) { c?.send(m); },
    order(order, args) { const o = nextOrder++; g.pending.set(o, order); c?.send({ t: 'order', o, name: order, args }); },
    close() { dead = true; clearInterval(timer); const old = c; old?.send({ t: 'bye' }).then(() => setTimeout(() => old.close(), 300)); },
    retry: () => connect(),
  };
  function receive(m) {
    heard = Date.now();
    if (m.t === 'full') { S = m.S; g.you = m.you; g.clock = m.clock; on.status(null); on.full(S, m.you); }
    else if (m.t === 'patch' && S) {
      g.clock = m.clock;
      if (m.p) { Object.assign(S, apply(S, m.p)); for (const k of m.p[2] || []) delete S[k]; forgetOwners(S); }
      on.status(null);
      on.changed();
    } else if (m.t === 'lobby') { g.seat = m.you; g.clock.players = m.players; on.status(null); on.lobby(m); }
    else if (m.t === 'res') { g.pending.delete(m.o); on.result(m.name, m.r); }
    else if (m.t === 'chat') { g.chat.push(m); on.chat(m); }
    else if (m.t === 'away') on.status('Waiting for the host. Their game is in the background.');
    else if (m.t === 'end') { g.close(); on.ended('The host closed the room.'); }
    else if (m.t === 'err') { g.close(); on.ended(m.why, !S); }
    else if (m.t === 'no') on.refused?.(m.why);
  }
  // a one-time invite cannot be redialled, so the visit ends and the host sends a new one
  function lost() {
    if (!transport().once) return on.status('Connection lost. Reconnecting.');
    g.close();
    on.ended('Connection lost. Ask the host for a new invite.');
  }
  async function connect() {
    if (dead || joining || c) return;
    joining = true;
    tried = Date.now();
    try {
      const conn = await transport().connect(code, on.reply);
      if (dead) return conn.close();
      const mine = wrap(conn, receive, () => { if (c === mine) { c = null; g.pending.clear(); if (!dead) lost(); } });
      c = mine;
      everIn = true;
      heard = Date.now();
      c.send({ t: 'hello', v: PROTO, name, token });
    } catch (e) {
      if (!everIn) { g.close(); on.ended(e.message, true); }
      else on.status('Waiting for the host. ' + e.message);
    } finally { joining = false; }
  }
  const timer = setInterval(() => {
    if (globalThis.document?.hidden) return;
    const quiet = Date.now() - heard;
    if (c) {
      c.send({ t: 'ping' });
      if (quiet > 6000) on.status('Waiting for the host.');
      if (quiet > 20000) { const old = c; c = null; old.close(); lost(); }
    } else if (Date.now() - tried > 2000) connect();
  }, 1500);
  connect();
  return g;
}
