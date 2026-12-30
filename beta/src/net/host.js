// The host's side of a room. The host's device runs the only simulation: guests send orders, we check that
// they play that country, run them and send each guest what changed in what they may see. No screens in here.
import { act } from '../core/game.js';
import { viewFor } from './view.js';
import { diff, apply } from './patch.js';
import { wrap } from './codec.js';

export const PROTO = 1, MAX_PLAYERS = 4, AWAY_MS = 8000, AI_MS = 60000;
const clean = (s, n) => String(s ?? '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, n);
// orders are small: anything long, deep or oddly typed is not one of ours
function scrub(v, depth = 0) {
  if (typeof v === 'string') return clean(v, 60);
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v === null || typeof v === 'boolean') return v;
  if (depth > 3 || typeof v !== 'object') return null;
  if (Array.isArray(v)) return v.slice(0, 250).map(x => scrub(x, depth + 1));
  const out = {};
  for (const k of Object.keys(v).slice(0, 40)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') out[k] = scrub(v[k], depth + 1);
  return out;
}

// room: {code, list:[{token,name,nid,ready}]} (list[0] is the host). hooks: state(), clock(), pause(on, name),
// nations() -> {nid: name}, changed()
export function createHost(room, hooks, now = () => Date.now()) {
  const seats = new Map(); // token -> {c, seen, gone, ai, shadow, busy}
  const seat = token => seats.get(token) || seats.set(token, { c: null, seen: 0, gone: now(), ai: false, shadow: null, busy: false }).get(token);
  const guests = () => room.list.slice(1);
  const player = c => guests().find(p => seats.get(p.token)?.c === c);
  const chat = [];
  let turn = 0;
  let last = now();

  const roster = () => room.list.map((p, i) => ({ name: p.name, nid: p.nid, ready: i === 0 || !!p.ready, online: i === 0 || !!seats.get(p.token)?.c, ai: !!seats.get(p.token)?.ai }));
  const waiting = () => (hooks.state() ? guests().filter(p => p.nid && !seats.get(p.token)?.c && !seat(p.token).ai).map(p => ({ name: p.name, s: Math.max(0, Math.ceil((AI_MS - (now() - seat(p.token).gone)) / 1000)) })) : []);
  const info = () => ({ ...hooks.clock(), waiting: waiting(), players: roster() });

  function lobby() {
    for (const p of guests()) seats.get(p.token)?.c?.send({ t: 'lobby', players: roster(), you: room.list.indexOf(p), started: !!hooks.state() });
    hooks.changed();
  }
  // one guest: the whole view the first time, then only the difference from what they already have
  function sync(p) {
    const s = seats.get(p.token), S = hooks.state();
    if (!S || !s?.c || !p.nid || s.busy) return;
    const view = viewFor(S, p.nid);
    let msg;
    if (!s.shadow) { const text = JSON.stringify(view); s.shadow = JSON.parse(text); msg = { t: 'full', S: s.shadow, you: p.nid, clock: info() }; }
    else {
      const d = diff(s.shadow, view);
      // the copy goes through JSON, so the shadow is exactly what arrives over there
      const patch = d && JSON.parse(JSON.stringify(d));
      s.shadow = apply(s.shadow, patch);
      msg = { t: 'patch', p: patch, clock: info() };
    }
    s.busy = true; // never queue faster than the line drains
    s.c.send(msg).finally(() => { s.busy = false; });
  }

  // a country nobody holds goes to the computer; its owner gets it back on return
  function setHuman(nid, on) {
    const S = hooks.state();
    if (!S?.nat[nid]) return;
    S.nat[nid].ai = !on;
    S.humans = on ? [...new Set([...S.humans, nid])] : S.humans.filter(x => x !== nid);
  }

  function say(from, to, text) {
    text = clean(text, 140);
    if (!text) return;
    const m = { t: 'chat', from: from.name, to: to == null ? null : room.list[to]?.name, text };
    for (const [i, p] of room.list.entries()) {
      if (to != null && i !== to && p !== from) continue;
      if (i === 0) { chat.push(m); hooks.chat?.(m); } else seats.get(p.token)?.c?.send(m);
    }
  }

  function order(p, m) {
    const S = hooks.state();
    if (!S) return 'The game has not started.';
    if (!p.nid || (m.nid !== undefined && m.nid !== p.nid)) return 'That is not your country.';
    if (typeof m.name !== 'string' || JSON.stringify(m.args ?? {}).length > 4000) return 'That order makes no sense.';
    try { return act(S, p.nid, m.name, scrub(m.args || {})); } catch (e) { console.warn('order failed', m.name, e.message); return 'That order makes no sense.'; }
  }

  function receive(m, c) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      const token = clean(m.token, 40), name = clean(m.name, 16) || 'Friend';
      if (m.v !== PROTO) return void c.send({ t: 'err', why: 'You and the host have different versions. Reload both.' });
      if (token.length < 8) return void c.send({ t: 'err', why: 'That did not work. Reload and try again.' });
      let p = guests().find(q => q.token === token);
      if (!p) {
        if (room.list.length >= MAX_PLAYERS) return void c.send({ t: 'err', why: 'The room is full.' });
        p = { token, name, nid: null, ready: false };
        room.list.push(p);
      }
      const s = seat(token);
      if (s.c && s.c !== c) { const old = s.c; old.send({ t: 'err', why: 'You opened this room somewhere else.' }).then(() => setTimeout(() => old.close(), 300)); }
      Object.assign(s, { c, seen: now(), shadow: null, busy: false });
      if (p.nid) { s.ai = false; setHuman(p.nid, true); }
      lobby();
      return sync(p);
    }
    const p = player(c);
    if (!p) return;
    const s = seats.get(p.token);
    s.seen = now();
    // shortcut: a crude flood guard, enough for friends; a real one would count per second
    s.count = (s.count || 0) + 1;
    if (s.count > 60) return;
    const S = hooks.state();
    if (m.t === 'pick') {
      const nid = String(m.nid);
      if (S && p.nid) return;
      if (!Object.hasOwn(hooks.nations(), nid) || (S && !S.nat[nid]?.alive) || room.list.some(q => q !== p && q.nid === nid)) return void c.send({ t: 'no', why: 'That country is taken.' });
      p.nid = nid;
      if (S) { setHuman(nid, true); S.nat[nid].leader = p.name; s.shadow = null; }
      lobby();
      sync(p);
    } else if (m.t === 'ready') { p.ready = !!m.on; lobby(); }
    else if (m.t === 'order') {
      const r = order(p, m);
      // the change goes first, so the answer arrives to a screen that already shows it
      s.busy = false;
      sync(p);
      c.send({ t: 'res', o: m.o, name: String(m.name), r: typeof r === 'string' ? { ok: false, why: r } : r });
      if (r.ok) hooks.changed();
    } else if (m.t === 'pause') hooks.pause(!!m.on, p.name);
    else if (m.t === 'read' && S?.nat[p.nid]) for (const x of S.nat[p.nid].inbox) x.read = true;
    else if (m.t === 'chat') say(p, Number.isInteger(m.to) ? m.to : null, m.text);
    else if (m.t === 'bye') gone(c);
  }

  function gone(c) {
    const p = player(c);
    if (!p) return;
    Object.assign(seats.get(p.token), { c: null, gone: now(), shadow: null });
    if (!hooks.state() && !p.nid) room.list.splice(room.list.indexOf(p), 1);
    c.close();
    lobby();
  }

  return {
    room, roster, info, waiting, chat,
    accept(conn) { wrap(conn, receive, gone); },
    say: (to, text) => say(room.list[0], to, text),
    lobby,
    // called a few times a second while the host's app is on screen
    tick() {
      const t = now(), frozen = t - last > 3000; // our own phone slept: that is nobody else's absence
      last = t;
      for (const p of guests()) {
        const s = seat(p.token);
        s.count = 0;
        if (frozen) { s.seen = t; s.gone = t; }
        if (s.c && t - s.seen > AWAY_MS) gone(s.c);
        if (!s.c && !s.ai && p.nid && hooks.state() && t - s.gone >= AI_MS) { s.ai = true; setHuman(p.nid, false); lobby(); }
      }
      // one guest per tick, so the host's phone never does everyone's sums in one frame
      const up = guests().filter(p => seats.get(p.token)?.c);
      if (up.length) sync(up[turn++ % up.length]);
    },
    // the host's app is going away: tell everyone why the world stopped
    hidden() { for (const p of guests()) seats.get(p.token)?.c?.send({ t: 'away' }); },
    bytes: () => Object.fromEntries(guests().map(p => [p.name, seats.get(p.token)?.c?.bytes || 0])),
    close() { for (const p of guests()) { const s = seats.get(p.token); const c = s?.c; c?.send({ t: 'end' }).then(() => setTimeout(() => c.close(), 300)); } },
  };
}
