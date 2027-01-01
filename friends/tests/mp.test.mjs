import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { loadMap } from '../src/map/data.js';
import { loadWorld, W } from '../src/sim/world.js';
import { newGame, provsOf } from '../src/core/state.js';
import { step, ACTIONS } from '../src/core/game.js';
import { importText, exportText } from '../src/core/save.js';
import { createHost } from '../src/net/host.js';
import { createGuest } from '../src/net/guest.js';
import { viewFor } from '../src/net/view.js';
import { diff, apply } from '../src/net/patch.js';
import { network } from './mp_relay.mjs';

await loadMap(); await loadWorld();
const net = network();
globalThis.__transport = net;
const wait = (ms = 80) => new Promise(r => setTimeout(r, ms));

let clockNow = 1000, S = null, speed = 0;
const room = { code: 'TEST1', list: [{ token: 'host', name: 'Hana', nid: 'PAK', ready: true }] };
const hooks = { state: () => S, clock: () => ({ speed, by: null }), nations: () => W.nations, pause: on => { speed = on ? 0 : 3; }, changed: () => {} };
let host = createHost(room, hooks, () => clockNow);
let listener = await net.listen(room.code, c => host.accept(c));
const guests = [];
function friend(name, token) {
  const g = { results: [], ended: [], chat: [] };
  g.api = createGuest({ code: 'TEST1', name, token }, { lobby: m => { g.lobby = m; }, full: (s, you) => { g.you = you; }, changed() {}, result: (n, r) => g.results.push({ name: n, ...r }), chat: m => g.chat.push(m), status: s => { g.status = s; }, ended: why => g.ended.push(why) });
  guests.push(g);
  return g;
}
after(() => { for (const g of guests) g.api.close(); listener.close(); });

// run the game for n minutes, syncing like the real host does
async function run(minutes, every = 3) {
  for (let i = 0; i < minutes; i++) {
    step(S);
    if (i % every === every - 1) { clockNow += 300; host.tick(); for (const g of guests) g.api.send({ t: 'ping' }); await wait(2); }
  }
  await settle();
}
async function settle() { for (let i = 0; i < 3; i++) { await wait(40); clockNow += 100; host.tick(); } await wait(60); }
const where = (x, y, p = '') => { if (isDeepStrictEqual(x, y)) return null; if (x && y && typeof x === 'object' && typeof y === 'object') for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { const r = where(x[k], y[k], p + '.' + k); if (r) return r; } return x === y ? null : p + ': ' + String(JSON.stringify(x)).slice(0, 80) + ' want ' + String(JSON.stringify(y)).slice(0, 80); };
const inSync = (g, nid) => assert.equal(where(g.api.S, JSON.parse(JSON.stringify(viewFor(S, nid)))), null);
async function order(g, name, args, extra) {
  const n = g.results.length;
  if (extra) g.api.send({ t: 'order', o: 999, name, args, ...extra });
  else g.api.order(name, args);
  for (let i = 0; i < 50 && g.results.length === n; i++) await wait(20);
  return g.results.at(-1);
}

let a, b;
test('patches rebuild the same value, logs included', () => {
  const one = { x: [{ id: 1, v: 1 }, { id: 2, v: 2 }], y: { z: 1, gone: 2 }, n: [1, 2, 3] };
  const two = { x: [{ id: 2, v: 5 }, { id: 3, v: 3 }], y: { z: 1, neu: [] }, n: [1, 2] };
  assert.deepEqual(apply(one, diff(one, two)), two);
  assert.equal(diff(two, structuredClone(two)), undefined);
});

test('two friends join, pick, and get the game', async () => {
  a = friend('Ali', 'token-aaaaaaaa'); b = friend('Bea', 'token-bbbbbbbb');
  await wait();
  a.api.send({ t: 'pick', nid: 'PAK' }); await wait();
  assert.equal(room.list[1].nid, null, 'the host country is taken');
  a.api.send({ t: 'pick', nid: 'IND' }); b.api.send({ t: 'pick', nid: 'CHN' });
  a.api.send({ t: 'ready', on: true }); b.api.send({ t: 'ready', on: true });
  await wait();
  S = newGame({ seed: 11, player: 'PAK', maxDays: 0 });
  S.humans = ['PAK', 'IND', 'CHN']; S.mp = room;
  for (const n of S.humans) S.nat[n].ai = false;
  host.lobby(); host.tick(); host.tick();
  await wait(400);
  assert.equal(a.you, 'IND'); assert.equal(b.you, 'CHN');
  inSync(a, 'IND'); inSync(b, 'CHN');
});

test('guests do not get the secrets', () => {
  S.nat.PAK.inbox.push({ id: 9999, t: 0, kind: 'info', text: 'secret', read: false });
  const v = viewFor(S, 'IND');
  assert.equal(v.seed, 0); assert.equal(v.rng, 0); assert.equal(v.mp, undefined);
  assert.equal(v.nat.PAK.inbox.length, 0);
  assert.deepEqual(v.nat.PAK.mind, {});
  const usa = provsOf(S, 'USA')[0];
  assert.ok(v.prov[usa].fog, 'far away troops are an estimate');
  assert.notDeepEqual(v.prov[usa].units, S.prov[usa].units);
  assert.ok(!JSON.stringify(v).includes('token-'), 'no room tokens');
});

test('orders from everyone, and pausing', async () => {
  const r1 = await order(a, 'policy', { id: 'nope', on: true });
  assert.equal(r1.ok, false);
  for (const g of [a, b]) {
    const pid = provsOf(S, g.you)[0];
    const r = await order(g, 'build', { pid, b: 'farm' });
    assert.equal(r.ok, true, r.why);
    await settle();
    assert.equal(S.prov[pid].q.length, 1);
    assert.equal(g.api.S.prov[pid].q.length, 1);
  }
  speed = 3;
  a.api.send({ t: 'pause', on: true }); await wait();
  assert.equal(speed, 0);
  speed = 3;
});

test('ten hours of play stays in step, and costs little', { timeout: 60000 }, async () => {
  const before = host.bytes();
  await run(600);
  inSync(a, 'IND'); inSync(b, 'CHN');
  const after_ = host.bytes();
  console.log('bytes per guest for 600 game minutes in 200 patches:', Object.fromEntries(Object.keys(after_).map(k => [k, after_[k] - before[k]])));
});

test('war and peace between two people go to the other person', async () => {
  S.nat.IND.protUntil = S.nat.CHN.protUntil = 0;
  S.wars = S.wars.filter(w => !['IND', 'CHN'].includes(w.a) || !['IND', 'CHN'].includes(w.b));
  S.pacts = []; S.truces = []; S.nat.IND.res.influence = 500;
  for (const id in S.blocs) { const m = S.blocs[id].members; if (m.includes('IND') && m.includes('CHN') && S.blocs[id].type === 'defence') S.blocs[id].members = m.filter(x => x !== 'CHN'); }
  const r = await order(a, 'declareWar', { nid: 'CHN' });
  assert.equal(r.ok, true, r.why);
  await settle();
  assert.ok(b.api.S.nat.CHN.inbox.some(m => /declared war on you/.test(m.text)));
  const p = await order(a, 'offerPeace', { nid: 'CHN', terms: {} });
  assert.equal(p.ok, true, p.why);
  assert.ok(!p.accepted, 'no machine answers for a person');
  await settle();
  const offer = b.api.S.offers.find(o => o.from === 'IND' && o.kind === 'peace');
  assert.ok(offer, 'the offer reached them');
  assert.ok(S.wars.some(w => [w.a, w.b].includes('IND') && [w.a, w.b].includes('CHN')));
  const y = await order(b, 'answerOffer', { id: offer.id, yes: true });
  assert.equal(y.ok, true, y.why);
  assert.ok(!S.wars.some(w => [w.a, w.b].includes('IND') && [w.a, w.b].includes('CHN')));
  await settle();
  assert.ok(a.api.S.nat.IND.inbox.some(m => /accepted your offer/.test(m.text)));
});

test('a cheating guest is refused', async () => {
  const host0 = provsOf(S, 'PAK')[0];
  S.prov[host0].units.inf += 50;
  S.nat.PAK.res.gold = 5000;
  const mine = () => JSON.stringify([S.nat.PAK.res, S.nat.PAK.techs, S.nat.PAK.policies, provsOf(S, 'PAK').map(p => [S.prov[p].units, S.prov[p].q, S.prov[p].rq, S.prov[p].own])]);
  const before = mine();
  assert.equal((await order(a, 'build', { pid: host0, b: 'farm' }, { nid: 'PAK' })).why, 'That is not your country.');
  for (const [name, args] of [['build', { pid: host0, b: 'farm' }], ['recruit', { pid: host0, u: 'inf', n: 5 }], ['disband', { pid: host0, units: { inf: 5 } }],
    ['move', { from: host0, to: provsOf(S, 'IND')[0], units: { inf: 5 } }], ['cancelBuild', { pid: host0, i: 0 }], ['abandon', { pid: host0 }], ['moveCapital', { pid: host0 }], ['campaign', { pid: host0 }],
    ['setChaos', { level: 'wild' }], ['constructor', {}], ['__proto__', {}], ['nope', {}]]) assert.equal((await order(a, name, args)).ok, false, name);
  // every order there is, with rubbish: nothing throws, nothing of the host's moves
  for (const name in ACTIONS) for (const args of [null, 'x', { pid: host0, nid: 'PAK', units: { inf: -5 }, n: -1e9, amt: -5, id: {}, army: 'A1', spy: 'Y1', res: { gold: -999 } }]) {
    a.api.send({ t: 'order', o: 1, name, args });
  }
  for (const junk of [null, 5, 'hi', {}, { t: 'order' }, { t: 'order', name: 'build', args: 'x'.repeat(9000) }, { t: 'pick', nid: '__proto__' }, { t: 'chat', text: '<img src=x>' }]) a.api.send(junk);
  await wait(500); clockNow += 100; host.tick();
  assert.equal(mine(), before);
  assert.doesNotThrow(() => importText(exportText(S)), 'the save is still good');
  await run(60);
  inSync(a, 'IND');
});

test('a dropped friend is played by the computer after a minute and gets the country back', async () => {
  b.api.close(); await wait(600);
  host.tick();
  assert.equal(host.waiting()[0]?.name, 'Bea');
  for (let i = 0; i < 70; i++) { clockNow += 1000; a.api.send({ t: 'ping' }); await wait(5); host.tick(); }
  assert.equal(S.nat.CHN.ai, true);
  assert.deepEqual([...S.humans].sort(), ['IND', 'PAK']);
  assert.equal(host.waiting().length, 0);
  await run(120);
  b = friend('Bea', 'token-bbbbbbbb'); await wait(500);
  assert.equal(b.you, 'CHN');
  assert.equal(S.nat.CHN.ai, false);
  await settle();
  inSync(b, 'CHN');
});

test('a friend can arrive in a game that is already running', async () => {
  const c = friend('Cy', 'token-cccccccc'); await wait(200);
  c.api.send({ t: 'pick', nid: 'BRA' }); await wait(200);
  await settle();
  assert.equal(c.you, 'BRA');
  assert.equal(S.nat.BRA.ai, false);
  inSync(c, 'BRA');
  c.api.close(); await wait(600);
  host.tick();
  room.list.pop(); S.humans = S.humans.filter(n => n !== 'BRA'); S.nat.BRA.ai = true;
});

test('the host closes and reopens from the save; friends find their countries', { timeout: 60000 }, async () => {
  const text = exportText(S);
  listener.close();
  host.close(); await wait(600);
  assert.ok(a.ended.length, 'told the room closed');
  S = importText(text);
  Object.assign(room, S.mp);
  host = createHost(S.mp, hooks, () => clockNow);
  listener = await net.listen('TEST1', c => host.accept(c));
  a = friend('Ali', 'token-aaaaaaaa'); await wait(500);
  assert.equal(a.you, 'IND');
  const stranger = friend('Zed', 'token-zzzzzzzz'); await wait(200);
  stranger.api.send({ t: 'pick', nid: 'IND' }); await wait(200);
  assert.notEqual(stranger.you, 'IND');
  await run(30);
  inSync(a, 'IND');
});
