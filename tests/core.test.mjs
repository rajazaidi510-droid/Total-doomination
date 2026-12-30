import test from 'node:test';
import assert from 'node:assert/strict';
import { state, game, save, newGame, run, rich, config, P } from './core_fix.mjs';

const script = S => {
  const { act } = game;
  for (let i = 0; i < 3000; i++) {
    if (i === 5) act(S, 'MID', 'build', { pid: 'MID_A', b: 'farm' });
    if (i === 30) act(S, 'MID', 'recruit', { pid: 'MID_A', u: 'inf', n: 20 });
    if (i === 90) act(S, 'MID', 'trade', { res: 'food', n: 100, side: 'sell' });
    if (i === 400) act(S, 'MID', 'loan', { amt: 500 });
    if (i === 900 && S.nat.MID.decision) act(S, 'MID', 'decide', { choice: 0 });
    game.step(S);
  }
  return S;
};

test('same seed and actions give the same state, and S is plain JSON', () => {
  const a = script(newGame()), b = script(newGame());
  assert.deepEqual(a, b);
  assert.deepEqual(a, JSON.parse(JSON.stringify(a)));
});

test('a saved and reloaded game continues exactly like the original', () => {
  const a = newGame();
  run(a, 500);
  const b = save.importText(save.exportText(a));
  run(a, 700); run(b, 700);
  assert.deepEqual(a, b);
});

test('a failed order changes nothing', () => {
  const S = newGame();
  run(S, 100);
  S.nat.MID.res.gold = 5;
  const before = structuredClone(S);
  const bad = [
    ['build', { pid: 'SUP_A', b: 'farm' }], ['build', { pid: 'MID_A', b: 'constructor' }], ['cancelBuild', { pid: 'MID_A', i: 0 }],
    ['recruit', { pid: 'MID_A', u: 'inf', n: -5 }], ['recruit', { pid: 'MID_A', u: 'inf', n: 1.5 }], ['recruit', { pid: 'MID_A', u: 'nope', n: 1 }],
    ['cancelRecruit', { pid: 'MID_A', i: '0' }], ['disband', { pid: 'MID_A', units: { inf: 1e9 } }], ['disband', { pid: 'MID_A', units: {} }],
    ['research', { id: 'project' }], ['cancelResearch', {}], ['speedResearch', {}], ['setSpec', { id: 'air' }],
    ['trade', { res: 'gold', n: 1, side: 'buy' }], ['trade', { res: 'food', n: 100, side: 'buy' }], ['trade', { res: 'food', n: 1e12, side: 'sell' }],
    ['loan', { amt: 1e12 }], ['loan', { amt: NaN }], ['repay', { amt: 5 }], ['policy', { id: 'nope', on: true }], ['policy', { id: 'lowtax', on: false }],
    ['campaign', { pid: 'SUP_A' }], ['moveCapital', { pid: 'MID_A' }], ['abandon', { pid: 'MID_A' }], ['decide', { choice: 7 }], ['toString', {}],
  ];
  for (const [name, args] of bad) {
    const r = game.act(S, 'MID', name, args);
    assert.equal(r.ok, false, `${name} ${JSON.stringify(args)}`);
    assert.ok(r.why.length > 3);
  }
  assert.deepEqual(S, before);
});

test('newGame: everyone owns their country, size differences are realistic and nobody starts insolvent', async () => {
  const { economy } = await import('./core_fix.mjs');
  const S = newGame();
  assert.equal(S.order.length, 14);
  assert.equal(S.player, 'MID');
  assert.equal(S.nat.MID.ai, false);
  assert.ok(Object.values(S.prov).every(p => p.own === p.core));
  assert.ok(S.prov.SUP_I.detached);
  const gross = nid => { const i = economy.income(S, nid); return i.prod.gold + i.prod.food + i.prod.steel * 2 + i.prod.oil * 4; };
  const ratio = gross('SUP') / gross('S05');
  assert.ok(ratio > 30 && ratio < 140, `superpower / small state = ${ratio}`);
  assert.equal(S.nat.SUP.pow, 100);
  run(S, 3 * config.DAY);
  for (const nid of S.order) {
    const n = S.nat[nid], inc = economy.income(S, nid);
    assert.ok(!n.famine && !n.broke, `${nid} insolvent`);
    for (const r of ['food', 'gold', 'oil']) assert.ok(inc.net[r] >= 0, `${nid} ${r} ${inc.net[r]}`);
  }
  for (const id in S.prov) assert.ok(S.prov[id].stab > 50 && S.prov[id].supplied, id);
});

test('createNation and removeNation leave no dangling reference and lose no troops', () => {
  const S = newGame();
  const troops = () => Object.values(S.prov).reduce((a, p) => a + p.units.inf, 0);
  const inf = troops(), gold = S.nat.SUP.res.gold;
  const id = state.createNation(S, { name: 'Free <C>', from: 'SUP', provs: ['SUP_C'] });
  assert.equal(S.nat[id].name, 'Free C');
  assert.equal(S.prov.SUP_C.own, id);
  assert.equal(S.prov.SUP_C.core, id);
  assert.equal(troops(), inf);
  assert.equal(S.nat[id].res.gold + S.nat.SUP.res.gold, gold);
  assert.ok(S.order.includes(id));

  S.wars.push({ id: 'W1', a: id, b: 'MID', t: 0 });
  S.pacts.push({ a: 'S01', b: id, t: 0, endT: null });
  S.rel[[id, 'MID'].sort().join('|')] = { v: -50, g: [] };
  S.blocs.B1 = { id: 'B1', name: 'B', type: 'defence', members: [id, 'S01'], lead: id };
  S.nat.S01.blocs.push('B1');
  S.puppets.S02 = id;
  S.votes.push({ id: 'V', by: 'MID', on: 'S01', yes: [id], no: [] });
  S.sanctions.push({ id: 'X', by: 'MID', on: id, lvl: 1 });
  S.deals.push({ id: 'D', a: id, b: 'MID' });
  S.demands.push({ id: 'Q', from: id, to: 'MID' });
  S.offers.push({ id: 'O', from: 'MID', to: id });
  S.spies.s = { id: 's', own: 'MID', target: id, at: 'SUP_C', state: 'ready', until: 0 };
  S.holds.MID_B = { pid: 'MID_B', by: id, from: 'SUP_C', units: state.emptyUnits(), until: 9 };
  S.prov.MID_A.guests[id] = { ...state.emptyUnits(), inf: 3 };
  S.coalition = { target: id, members: ['MID'], t: 0 };
  assert.equal(state.removeNation(S, id), true);
  const rest = JSON.stringify({ ...S, news: [] });
  assert.ok(!rest.includes(`"${id}"`) && !rest.includes(`${id}|`) && !rest.includes(`|${id}`), 'reference left behind');
  assert.equal(S.prov.SUP_C.own, null);
  assert.equal(state.removeNation(S, S.player), false);
  run(S, 200);
  save.importText(save.exportText(S));
});

test('setOwner moves the capital, clears queues without charge, and marks a nation dead', () => {
  const S = newGame();
  rich(S, 'MID', 2000);
  assert.ok(game.act(S, 'MID', 'build', { pid: 'MID_A', b: 'farm' }).ok);
  const after = { ...S.nat.MID.res };
  assert.deepEqual(state.provsOf(S, 'MID'), ['MID_A', 'MID_B']);
  state.setOwner(S, 'MID_A', 'SUP');
  assert.equal(S.nat.MID.cap, 'MID_B');
  assert.equal(S.prov.MID_A.q.length, 0);
  assert.ok(S.prov.MID_A.occUntil > S.t);
  assert.deepEqual(S.nat.MID.res, after);
  state.setOwner(S, 'MID_B', 'SUP');
  assert.equal(S.nat.MID.alive, false);
  assert.equal(S.nat.MID.cap, null);
  assert.equal(game.can(S, 'MID', 'loan', { amt: 1 }), 'That nation no longer exists.');
  run(S, 100);
});

// ---- save.js ----
const fakeLS = (quota = Infinity) => {
  const m = new Map();
  return {
    get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k),
    setItem(k, v) { if (v.length > this.quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); }, quota,
  };
};
const fakeIDB = () => {
  const rows = new Map(), ctl = { broken: false };
  const db = {
    createObjectStore() {}, close() {},
    transaction() {
      const tx = {};
      const req = result => { const r = { result }; queueMicrotask(() => r.onsuccess?.()); return r; };
      const store = {
        get: k => req(rows.get(k)), getAll: () => req([...rows.values()]), delete: k => req(rows.delete(k)),
        put: v => { if (ctl.broken) queueMicrotask(() => tx.onabort?.()); else rows.set(v.slot, structuredClone(v)); return req(); },
      };
      tx.objectStore = () => store;
      setTimeout(() => tx.oncomplete?.(), 1);
      return tx;
    },
  };
  return { rows, ctl, open() { const r = { result: db }; queueMicrotask(() => r.onsuccess()); return r; } };
};

for (const [label, idb] of [['localStorage', null], ['IndexedDB', fakeIDB()]]) {
  test(`save slots on ${label}: round trip, and a failed save keeps the last good one`, async () => {
    globalThis.localStorage = fakeLS();
    globalThis.indexedDB = idb || undefined;
    const S = newGame();
    run(S, 50);
    await save.save('a', S);
    assert.equal((await save.listSaves())[0].t, 50);
    assert.equal(save.lastSave().slot, 'a');
    assert.deepEqual(await save.load('a'), S);

    run(S, 10);
    S.nat.MID.res.gold = NaN;
    await assert.rejects(save.save('a', S), /untouched/);
    assert.equal((await save.load('a')).t, 50);

    S.nat.MID.res.gold = 10;
    if (idb) idb.ctl.broken = true;
    localStorage.quota = 100;
    await assert.rejects(save.save('a', S), /untouched/);
    assert.equal((await save.load('a')).t, 50);
    if (idb) {
      localStorage.quota = Infinity;
      await save.save('a', S); // IndexedDB refuses, localStorage takes it, and the newer copy wins
      assert.equal((await save.load('a')).t, 60);
      idb.ctl.broken = false;
      await save.save('a', S);
      idb.rows.get('a').data = 'garbage';
      assert.equal((await save.load('a')).t, 50, 'falls back to the previous copy');
    }
    await save.remove('a');
    assert.deepEqual(await save.listSaves(), []);
    assert.equal(save.lastSave(), null);
    assert.equal(await save.load('a'), null);
  });
}

test('import rejects junk with a plain message', () => {
  const S = newGame(), text = save.exportText(S);
  const bent = f => { const d = JSON.parse(text); f(d.S); return JSON.stringify(d); };
  const bad = ['', 'hello', '{}', 'null', '[1]', text.slice(0, 500),
    bent(s => { s.v = 9; }), bent(s => { delete s.nat.MID; }), bent(s => { s.prov.MID_A.units.inf = -1; }), bent(s => { s.prov.MID_A.own = 'ZZZ'; }),
    bent(s => { s.nat.MID.name = '<img src=x onerror=1>'; }), bent(s => { s.nat.MID.color = 'url(x)'; }), bent(s => { s.prov.NEW = s.prov.MID_A; }),
    text.replace('"seed":7', '"seed":1e999'), text.replace('"seed":7', '"__proto__":{"a":1},"seed":7')];
  for (const b of bad) assert.throws(() => save.importText(b), e => e.constructor === Error && /^[A-Z].{10,}\.$/.test(e.message), b.slice(0, 60));
  assert.deepEqual(save.importText(text), S);
});
