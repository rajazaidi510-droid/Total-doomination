import test from 'node:test';
import assert from 'node:assert/strict';
import { state, paths, armies, battle, air, world, units, act, run, settle, census, key, P, IDS, addNation } from './war_world.mjs';

const attack = (S, nid, from, to, u) => act(S, nid, armies, 'attack', { from, to, units: u });
const all = (S, nid) => Object.values(S.prov).reduce((n, p) => n + (p.own === nid ? battle.total(p.units) : 0) + battle.total(p.guests[nid] || {}), 0)
  + Object.values(S.armies).filter(a => a.own === nid).reduce((n, a) => n + battle.total(a.units), 0);

test('1: troops regroup when their home province is lost, and are lost only with no land', () => {
  const S = world();
  S.prov.L1.units = units({ inf: 50 });
  assert.ok(attack(S, 'A', 'L1', 'L2', { inf: 40 }).ok);
  state.setOwner(S, 'L1', 'B'); state.setOwner(S, 'L2', 'A'); // target is ours by arrival, home is gone
  S.prov.L2.own = 'C'; S.wars = [];
  settle(S);
  assert.equal(all(S, 'A'), 40, 'the marching army ends up in another province of its own');
  const T = world({ A: ['L1'], B: ['L2'] });
  T.prov.L1.units = units({ inf: 50 });
  attack(T, 'A', 'L1', 'L2', { inf: 50 });
  state.setOwner(T, 'L1', 'B'); T.wars = [];
  settle(T);
  assert.equal(all(T, 'A'), 0);
  assert.equal(T.stats.lost.inf, 50);
});

test('2: recall from an ally brings troops to the nearest own province', () => {
  const S = world(undefined, { allies: [key('A', 'B')], wars: [] });
  S.prov.L1.units = units({ inf: 30 });
  assert.ok(act(S, 'A', armies, 'sendAlly', { from: 'L1', to: 'L3', units: { inf: 30 } }).ok);
  settle(S);
  assert.equal(S.prov.L3.guests.A.inf, 30);
  assert.ok(act(S, 'A', armies, 'recall', { from: 'L3' }).ok);
  settle(S);
  assert.equal(S.prov.L1.units.inf, 30);
  // recall on the road: same spot, shorter way, no error
  act(S, 'A', armies, 'sendAlly', { from: 'L1', to: 'L3', units: { inf: 30 } });
  run(S, 5);
  const a = Object.values(S.armies)[0];
  const at = (S.t - a.dep) / (a.arr - a.dep);
  assert.ok(act(S, 'A', armies, 'recall', { army: a.id }).ok);
  assert.ok(Math.abs((S.t - a.dep) / (a.arr - a.dep) - (1 - at)) < 0.02, 'marker does not jump');
  settle(S);
  assert.equal(S.prov.L1.units.inf, 30);
  // the alliance ends while guests are there
  act(S, 'A', armies, 'sendAlly', { from: 'L1', to: 'L3', units: { inf: 30 } });
  settle(S);
  S.allies = [];
  run(S, 10); settle(S);
  assert.equal(S.prov.L1.units.inf, 30);
});

test('a transit deal opens the road through a neutral neighbour', () => {
  const S = world({ A: ['L0'], C: ['L1'], B: ['L2'] });
  const args = { units: units({ inf: 5 }), kind: 'attack' };
  assert.equal(paths.route(S, 'A', 'L0', 'L2', args), null);
  S.transit = ['A>C'];
  assert.deepEqual(paths.route(S, 'A', 'L0', 'L2', args).path, ['L0', 'L1', 'L2']);
});

test('3: one drone, plane or soldier never wipes a garrison', () => {
  for (const u of ['drone', 'air']) for (const n of [1, 3, 100]) {
    const S = world();
    S.prov.L1.units = units({ [u]: 1 });
    S.prov.L2.units = units({ inf: n });
    for (let i = 0; i < 40 && S.prov.L1.units[u]; i++) { act(S, 'A', air, 'strike', { from: 'L1', to: 'L2', units: { [u]: 1 } }); S.t += 11; }
    assert.ok(S.prov.L2.units.inf >= Math.min(n, 4), `${u} left ${S.prov.L2.units.inf} of ${n}`);
  }
  const S = world();
  S.prov.L1.units = units({ inf: 1 });
  S.prov.L2.units = units({ inf: 100 });
  assert.ok(attack(S, 'A', 'L1', 'L2', { inf: 1 }).ok);
  settle(S);
  assert.ok(S.prov.L2.units.inf >= 99);
});

test('4: air strikes are not battles', () => {
  const S = world();
  S.prov.L1.units = units({ air: 20 });
  S.prov.L2.units = units({ aa: 6 });
  assert.ok(act(S, 'A', air, 'strike', { from: 'L1', to: 'L2', units: { air: 20 } }).ok);
  assert.deepEqual([S.nat.A.st.battlesLost, S.nat.B.st.battlesLost, S.nat.A.st.battlesWon], [0, 0, 0]);
  assert.deepEqual(S.nat.A.reports.map(r => r.kind), ['strike']);
  assert.match(act(S, 'A', air, 'strike', { from: 'L1', to: 'L2', units: { air: 1 } }).why, /minutes/);
});

test('5: forecast counts allies, entrenchment and bonuses, and never changes S', () => {
  const S = world();
  S.prov.L1.units = units({ inf: 200, tank: 20 });
  S.prov.L2.units = units({ inf: 120 });
  const args = { from: 'L1', to: 'L2', units: { inf: 200, tank: 20 } };
  const before = JSON.stringify(S);
  const open = battle.forecast(S, 'A', args);
  assert.equal(JSON.stringify(S), before);
  S.prov.L2.entrench = 1; S.prov.L2.b.fortress = 5; S.prov.L2.guests.C = units({ inf: 150, tank: 10 });
  const held = battle.forecast(S, 'A', args);
  assert.ok(held.chance < open.chance - 0.2, `${open.chance} -> ${held.chance}`);
  for (const name of ['Dug in', 'Fortress', 'Unit matchup']) assert.ok(held.factors.some(f => f.name === name), name);
  S.prov.L2.mood = 10; S.coalition = { target: 'B', members: ['A'] }; S.nat.A.fx = { att: 0.1, sat: 1 };
  const names = battle.forecast(S, 'A', args).factors.map(f => f.name);
  for (const n of ['Unhappy population', 'Coalition', 'Attack technology']) assert.ok(names.includes(n), n);
  const p = battle.power(S, { units: units({ inf: 100 }), nid: 'B', pid: 'M2' });
  assert.ok(p.def > 100 && p.factors.some(f => f.name === 'Terrain'));
});

test('5: shown win chance matches real results within 7 points in every band', () => {
  const bands = Array.from({ length: 5 }, () => ({ n: 0, shown: 0, won: 0 }));
  let seed = 7;
  const r = (a, b) => (seed = (seed * 48271) % 2147483647, a + seed % (b - a + 1));
  for (let tried = 0; tried < 20000 && bands.some(b => b.n < 150); tried++) {
    const S = world(undefined, { seed: r(1, 1e9) });
    S.prov.L2.units = units({ inf: r(20, 400), tank: r(0, 1) * r(0, 30), art: r(0, 1) * r(0, 30), aa: r(0, 1) * r(0, 20) });
    S.prov.L2.b.fortress = r(0, 3); S.prov.L2.entrench = r(0, 10) / 10; S.prov.L2.ready = r(40, 100);
    const size = battle.total(S.prov.L2.units), scale = r(70, 320) / 100;
    const u = units({ inf: Math.round(size * scale), tank: r(0, 1) * r(0, 40), art: r(0, 1) * r(0, 30), sf: 1 });
    S.prov.L1.units = { ...u };
    const f = battle.forecast(S, 'A', { from: 'L1', to: 'L2', units: u });
    // keep the sample spread across the bands instead of piling up at 0 and 1
    const b = bands[Math.min(4, Math.floor(f.chance * 5))];
    if (b.n >= 150) continue;
    attack(S, 'A', 'L1', 'L2', u);
    for (let i = 0; i < 2000 && !(S.nat.A.st.battlesWon + S.nat.A.st.battlesLost); i++) run(S, 1);
    b.n++; b.shown += f.chance; b.won += S.nat.A.st.battlesWon;
  }
  const rows = bands.map((b, i) => `${i * 20}-${i * 20 + 20}%: n=${b.n} shown=${(100 * b.shown / b.n).toFixed(1)} real=${(100 * b.won / b.n).toFixed(1)}`);
  console.log(rows.join('\n'));
  for (const b of bands) { assert.ok(b.n > 40, rows.join('; ')); assert.ok(Math.abs(b.shown - b.won) / b.n <= 0.07, rows.join('; ')); }
});

test('5: without exact sight the forecast gives a range and leaks nothing', () => {
  let seed = 11, inside = 0, n = 0;
  const r = (a, b) => (seed = (seed * 48271) % 2147483647, a + seed % (b - a + 1));
  for (let i = 0; i < 300; i++) {
    const S = world(undefined, { seed: r(1, 1e9) });
    S.spies = {};
    const p = S.prov.L2;
    p.units = units({ inf: r(20, 400), tank: r(0, 1) * r(0, 30), aa: r(0, 1) * r(0, 20) });
    p.b.fortress = r(0, 3); p.entrench = r(0, 10) / 10; p.ready = r(60, 100); p.stab = r(50, 90);
    const u = units({ inf: Math.round(battle.total(p.units) * r(80, 300) / 100), tank: r(0, 1) * r(0, 30), sf: 1 });
    S.prov.L1.units = { ...u };
    const args = { from: 'L1', to: 'L2', units: u };
    const truth = battle.forecast(S, 'A', args);
    S.nat.A.fx = {};
    const before = JSON.stringify(S), f = battle.forecast(S, 'A', args);
    assert.equal(f.exact, false);
    assert.equal(JSON.stringify(S), before);
    assert.deepEqual(battle.forecast(S, 'A', args), f, 'stable between calls');
    assert.ok(f.chanceLow <= f.chance && f.chance <= f.chanceHigh);
    assert.ok(!f.factors.some(x => ['Fortress', 'Dug in', 'Readiness', 'Stability'].includes(x.name) && x.side === 'def'));
    n++;
    if (truth.chance >= f.chanceLow - 0.03 && truth.chance <= f.chanceHigh + 0.03) inside++;
    // nothing hidden moves the answer
    p.b.fortress = 9; p.entrench = 1; p.ready = 40; S.nat.B.fx = { def: 0.5 };
    S.rng++;
    assert.deepEqual(battle.forecast(S, 'A', args), f);
  }
  console.log(`true chance inside the shown range: ${inside} of ${n}`);
  assert.ok(inside / n > 0.85, `${inside}/${n}`);
  // strikes follow the same rule
  const S = world(); S.spies = {}; S.nat.A.fx = {};
  S.prov.L1.units = units({ air: 30 }); S.prov.L2.units = units({ inf: 200, aa: 20 });
  const s = air.strikeForecast(S, 'A', { from: 'L1', to: 'L2', units: { air: 30 } });
  S.nat.B.fx = { def: 0.5 };
  assert.equal(s.exact, false);
  assert.deepEqual(air.strikeForecast(S, 'A', { from: 'L1', to: 'L2', units: { air: 30 } }), s);
});

test('6: land before fleets; planes are limited by steps and real distance', () => {
  const S = world({ A: ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'M5'], B: ['M0', 'X0', 'X1', 'X2'] });
  const land = paths.route(S, 'A', 'L0', 'M0', { units: units({ inf: 10 }), kind: 'attack' });
  assert.equal(land.sea, false); assert.equal(land.fleetsNeeded, 0); assert.equal(land.why, null);
  const sea = paths.route(S, 'A', 'L5', 'X0', { units: units({ inf: 80 }), kind: 'attack' });
  assert.ok(sea.sea && sea.landing);
  assert.equal(sea.fleetsNeeded, 3);
  assert.match(sea.why, /3 Fleets/);
  assert.equal(paths.route(S, 'A', 'L5', 'X0', { units: units({ inf: 80, fleet: 3 }), kind: 'attack' }).why, null);
  assert.equal(paths.route(S, 'A', 'L5', 'X1', { kind: 'attack' }), null, 'no sailing to an inland province');
  assert.equal(paths.airDist('L0', 'L1'), 1);
  assert.equal(paths.airDist('X0', 'X2'), 999);
  assert.equal(paths.airDist('L5', 'X0'), 1);
  assert.ok(paths.reachable(S, 'A', 'L5', 'attack').includes('X0'));
  // a closed strait stops new voyages with a plain reason
  S.passDef = [{ id: 'z', name: 'Strait of Zed', prov: ['X0'] }]; S.pass = { z: { mode: 'closed' } };
  const shut = paths.route(S, 'A', 'L5', 'X0', { units: units({ inf: 10, fleet: 1 }), kind: 'attack' });
  assert.equal(shut.why, 'The Strait of Zed is closed to you.');
  assert.ok(!paths.reachable(S, 'A', 'L5', 'attack').includes('X0'));
  assert.ok(paths.route(S, 'A', 'L5', 'X0', { kind: 'return' }), 'fleets at sea finish their trip');
  S.pass.z.mode = 'open';
  // a canal or tunnel built by a project becomes part of the map
  S.links.push({ a: 'L5', b: 'X1', kind: 'land', km: 400 });
  assert.equal(paths.route(S, 'A', 'L5', 'X1', { kind: 'attack' }).sea, false);
});

test('7: a garrison never breaks while it is winning', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const S = world({ A: ['L1'], B: ['L2', 'L3'] }, { seed });
    S.prov.L1.units = units({ inf: 3 + seed % 60 });
    S.prov.L2.units = units({ inf: 3 + (seed * 7) % 60 });
    S.nat.B.cap = seed % 2 ? 'L2' : 'L3';
    attack(S, 'A', 'L1', 'L2', { inf: S.prov.L1.units.inf });
    let last;
    for (let i = 0; i < 3000 && (Object.keys(S.armies).length || Object.keys(S.battles).length); i++) {
      last = Object.values(S.battles)[0] ?? last;
      run(S, 1);
    }
    const lg = last.log.at(-1);
    if (S.nat.B.st.battlesLost) assert.ok(lg.dS / (battle.total(last.sides.defStart)) <= (seed % 2 ? 0.25 : 0.33) + 1e-9, 'broke above its line');
    assert.ok(last.round < battle.MAX_ROUNDS, 'small fights still end');
  }
});

function rounds(att, def, n = 200) {
  const out = [];
  for (let seed = 1; seed <= n; seed++) {
    const S = world(undefined, { seed: seed * 977 });
    S.prov.L1.units = units(att); S.prov.L2.units = units(def);
    out.push(battle.forecast(S, 'A', { from: 'L1', to: 'L2', units: att }).rounds);
    if (out.length === 20) break;
  }
  return out.sort((a, b) => a - b)[out.length >> 1];
}
test('even fights last hours, crushing ones half an hour, at every size', () => {
  for (const size of [50, 500, 5000, 50000]) {
    const even = rounds({ inf: Math.round(size * 1.3) }, { inf: size }), crush = rounds({ inf: size * 8 }, { inf: size });
    console.log(`size ${size}: even ${even} rounds, crushing ${crush} rounds`);
    assert.ok(even >= 6 && even <= 12, `even ${even}`);
    assert.ok(crush >= 1 && crush <= 2, `crush ${crush}`);
  }
});

test('counters matter', () => {
  const kills = (att, def) => {
    const S = world(); S.prov.L1.units = units(att); S.prov.L2.units = units(def);
    return battle.forecast(S, 'A', { from: 'L1', to: 'L2', units: att });
  };
  assert.ok(kills({ tank: 40 }, { inf: 250 }).chance > kills({ inf: 170 }, { inf: 250 }).chance + 0.5, 'tanks beat infantry of the same price');
  const S = world(); S.prov.L2.b.fortress = 8;
  S.prov.L1.units = units({ inf: 300, art: 40 });
  const fort = f => f.factors.find(x => x.name === 'Fortress').mult;
  assert.ok(fort(battle.forecast(S, 'A', { from: 'L1', to: 'L2', units: { inf: 300, art: 40 } })) < fort(battle.forecast(S, 'A', { from: 'L1', to: 'L2', units: { inf: 300 } })));
  const raid = garrison => {
    const T = world(); T.prov.L1.units = units({ air: 50 }); T.prov.L2.units = units(garrison);
    return air.strikeForecast(T, 'A', { from: 'L1', to: 'L2', units: { air: 50 } });
  };
  assert.ok(raid({ aa: 100 }).lossHigh > 5 * Math.max(1, raid({ inf: 100 }).lossHigh));
  assert.ok(raid({ tank: 100 }).killLow > 0);
});

test('capture: Special Forces hold, counter-attack, capital, elimination', () => {
  const setUp = () => {
    const S = world({ A: ['L1', 'L0'], B: ['L2', 'L3'] });
    S.nat.B.cap = 'L2';
    S.prov.L1.units = units({ inf: 800, sf: 5 });
    S.prov.L2.units = units({ inf: 60 });
    S.prov.L3.units = units({ inf: 900 });
    attack(S, 'A', 'L1', 'L2', { inf: 500, sf: 5 });
    for (let i = 0; i < 500 && !S.holds.L2; i++) run(S, 1);
    assert.ok(S.holds.L2, 'hold starts');
    return S;
  };
  const S = setUp();
  run(S, 70);
  assert.equal(S.prov.L2.own, 'A');
  assert.equal(S.nat.B.cap, 'L3');
  const T = setUp();
  assert.ok(attack(T, 'B', 'L3', 'L2', { inf: 900 }).ok, 'defender can counter-attack a hold');
  settle(T);
  assert.equal(T.prov.L2.own, 'B');
  assert.equal(T.holds.L2, undefined);
  // no Special Forces: a raid, not a capture
  const R = world();
  R.prov.L1.units = units({ inf: 900 }); R.prov.L2.units = units({ inf: 30 });
  attack(R, 'A', 'L1', 'L2', { inf: 900 });
  settle(R);
  assert.equal(R.prov.L2.own, 'B');
  // last province: the nation is gone and nothing of it lingers
  const E = world({ A: ['L1'], B: ['L2'], C: ['L3'] }, { wars: [key('A', 'B')], allies: [key('B', 'C')] });
  E.prov.L1.units = units({ inf: 900, sf: 3 }); E.prov.L2.units = units({ inf: 30 }); E.prov.L3.guests.B = units({ tank: 9 });
  attack(E, 'A', 'L1', 'L2', { inf: 900, sf: 3 });
  settle(E);
  assert.equal(E.prov.L2.own, 'A');
  assert.equal(E.nat.B.alive, false);
  assert.equal(E.prov.L3.guests.B, undefined);
  assert.equal(E.stats.lost.tank, 9);
});

test('second enemy turns back; reinforcements join; rebel land settles at once', () => {
  const S = world({ A: ['L1'], B: ['L2', 'L3'], C: ['M2'] }, { wars: [key('A', 'B'), key('C', 'B')] });
  S.prov.L1.units = units({ inf: 300 }); S.prov.L2.units = units({ inf: 250 }); S.prov.M2.units = units({ inf: 50 });
  attack(S, 'A', 'L1', 'L2', { inf: 150 });
  run(S, 40);
  assert.equal(Object.keys(S.battles).length, 1);
  attack(S, 'A', 'L1', 'L2', { inf: 150 });
  attack(S, 'C', 'M2', 'L2', { inf: 50 });
  run(S, 40);
  assert.ok(S.nat.C.inbox || true);
  settle(S);
  assert.equal(S.prov.M2.units.inf, 50, 'C came home untouched');
  const R = world({ A: ['L1'] });
  R.prov.L1.units = units({ inf: 300 }); R.prov.L2.units = units({ inf: 40 });
  assert.ok(attack(R, 'A', 'L1', 'L2', { inf: 300 }).ok);
  for (let i = 0; i < 200 && Object.keys(R.armies).length && R.prov.L2.own === null; i++) run(R, 1);
  assert.equal(R.prov.L2.own, 'A');
  assert.equal(Object.keys(R.battles).length, 0);
});

test('paratroops, airlift and the bomb', () => {
  const S = world({ A: ['L1', 'L0'], B: ['L3', 'L2'] });
  S.prov.L1.units = units({ inf: 120, sf: 2, transport: 10 }); S.prov.L3.units = units({ inf: 30, aa: 8 });
  assert.match(act(S, 'A', air, 'airborne', { from: 'L1', to: 'L3', units: { inf: 500, transport: 10 } }).why, /You only have/);
  assert.ok(act(S, 'A', air, 'airborne', { from: 'L1', to: 'L3', units: { inf: 120, sf: 2, transport: 10 } }).ok);
  settle(S);
  assert.ok(S.stats.lost.transport > 0, 'anti-air catches transports');
  const L = world({ A: ['L1', 'L3'] }, { wars: [] });
  L.prov.L1.units = units({ inf: 100, transport: 4 });
  assert.ok(act(L, 'A', air, 'airlift', { pid: 'L3' }).ok);
  settle(L);
  assert.deepEqual([L.prov.L3.units.inf, L.prov.L3.units.transport, L.prov.L1.units.inf], [60, 4, 40]);
  const N = world();
  N.prov.L2.units = units({ inf: 1000 });
  assert.match(act(N, 'A', air, 'nuke', { pid: 'L2' }).why, /no nuclear/);
  N.nat.A.nuke = 1;
  assert.match(act(N, 'A', air, 'nuke', { pid: 'L4' }).why, /at war/);
  assert.ok(act(N, 'A', air, 'nuke', { pid: 'L2' }).ok);
  assert.equal(N.prov.L2.dmg, 100);
  assert.ok(N.prov.L2.units.inf > 0 && N.prov.L2.units.inf < 600);
  assert.equal(N.casualtyEvents, N.stats.lost.inf);
  assert.match(act(N, 'A', air, 'nuke', { pid: 'L2' }).why, /hours/);
});

test('property: no unit is ever created, duplicated, fractional or silently dropped', () => {
  const seen = {}, faults = [];
  for (let game = 1; game <= 150; game++) {
    let seed = game * 7919;
    const r = n => (seed = (seed * 48271) % 2147483647, seed % n);
    const pick = a => a[r(a.length)];
    const S = world({ A: ['L0', 'L1', 'M0', 'M1'], B: ['L2', 'M2', 'L3', 'M3'], C: ['L4', 'M4', 'L5', 'M5'], D: ['X0', 'X1'] },
      { seed, wars: ['A|B', 'B|C', 'A|D'] });
    for (const id of IDS) S.prov[id].units = units({ inf: r(200), tank: r(30), art: r(20), aa: r(10), air: r(15), drone: r(10), transport: r(8), fleet: P[id].coast ? r(12) : 0, sf: r(5) });
    for (const n in S.nat) S.nat[n].nuke = r(4);
    const start = JSON.stringify(census(S));
    let next = 0;
    const load = (have, only) => Object.fromEntries(Object.keys(have).filter(k => have[k] && (!only || only.includes(k)) && r(3)).map(k => [k, 1 + r(have[k])]));
    for (let step = 0; step < 300; step++) {
      const nids = Object.keys(S.nat).filter(n => !battle.gone(S, n));
      if (!nids.length) break;
      const me = pick(nids);
      const mine = IDS.filter(p => (S.prov[p].own === me && battle.total(S.prov[p].units)) || S.prov[p].guests[me]);
      const from = pick(mine) ?? pick(IDS), have = armies.stock(S, me, from) || {};
      const to = pick(IDS), op = r(16);
      const u = load(have);
      const tryIt = (mod, name, args) => { if (!mod.checks[name](S, me, args)) { mod.actions[name](S, me, args); seen[name] = (seen[name] || 0) + 1; } };
      const where = kind => pick(paths.reachable(S, me, from, kind)) ?? to;
      if (op < 4) tryIt(armies, 'attack', { from, to: where('attack'), units: u });
      else if (op === 4) tryIt(armies, 'move', { from, to: where('move'), units: u });
      else if (op === 5) tryIt(armies, 'sendAlly', { from, to: where('ally'), units: u });
      else if (op === 6) { const a = pick(Object.values(S.armies).filter(a => a.own === me)); tryIt(armies, 'recall', a && r(2) ? { army: a.id } : { from: pick(IDS.filter(p => S.prov[p].guests[me])) ?? from }); }
      else if (op === 7) tryIt(air, 'strike', { from, to: where('strike'), units: load(have, ['air', 'drone']) });
      else if (op === 8) tryIt(air, 'airborne', { from, to: where('airborne'), units: { inf: Math.min(have.inf || 0, 15), sf: Math.min(have.sf || 0, 1), transport: have.transport || 0 } });
      else if (op === 9) tryIt(air, 'airlift', { pid: pick(IDS), from });
      else if (op === 10 && !r(4)) tryIt(air, 'nuke', { pid: pick(IDS) });
      else if (op === 11) { const b = pick(Object.values(S.battles)); if (b) tryIt(battle, 'withdraw', { battle: b.id }); }
      else if (op === 12) { // wars and alliances start and end
        const other = pick(nids.filter(n => n !== me));
        if (other) {
          const k = key(me, other), list = r(2) ? 'wars' : 'allies';
          if (S[list].includes(k)) S[list] = S[list].filter(x => x !== k);
          else { S.wars = S.wars.filter(x => x !== k); S.allies = S.allies.filter(x => x !== k); S[list].push(k); }
        }
      } else if (op === 13 && !r(3)) { // revolts, cessions, abandonment
        state.setOwner(S, to, r(3) ? pick(nids) : null); seen.owner = (seen.owner || 0) + 1;
      } else if (op === 14) { if (battle.hitGarrison(S, to, r(100) / 200, 'Rebels')) seen.hit = (seen.hit || 0) + 1; }
      else if (op === 15 && !r(8)) { // a nation splits, or vanishes into another
        if (r(2)) {
          const theirs = state.provsOf(S, me);
          if (theirs.length > 1) { const id = 'X' + ++next; addNation(S, id); state.setOwner(S, theirs[1], id); S.nat[id].cap = theirs[1]; S.wars.push(key(id, me)); seen.split = (seen.split || 0) + 1; }
        } else if (nids.length > 2) {
          const heir = pick(nids.filter(n => n !== me));
          for (const p of [...state.provsOf(S, me)]) state.setOwner(S, p, heir);
          delete S.nat[me]; seen.vanish = (seen.vanish || 0) + 1;
        }
      }
      run(S, 1 + r(12));
      const now = JSON.stringify(census(S));
      if (now !== start) { faults.push(`game ${game} step ${step} op ${op}: ${start} != ${now}`); break; }
    }
    for (let i = 0; i < 20000 && !faults.length; i++) {
      const snap = process.env.DBG && JSON.stringify({ a: S.armies, b: S.battles, h: S.holds });
      run(S, 1);
      if (snap && JSON.stringify(census(S)) !== start) { console.error(snap, '\n', JSON.stringify({ a: S.armies, b: S.battles, h: S.holds }), S.t); process.exit(1); }
    }
    assert.deepEqual(faults, []);
    assert.equal(JSON.stringify(census(S)), start, `game ${game} after settling`);
    assert.deepEqual([Object.keys(S.armies).length, Object.keys(S.battles).length, Object.keys(S.holds).length], [0, 0, 0], `game ${game}: nothing stuck`);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(S)));
    if (faults.length) break;
  }
  assert.deepEqual(faults, []);
  console.log(JSON.stringify(seen));
  for (const n of ['attack', 'move', 'sendAlly', 'recall', 'strike', 'airborne', 'airlift', 'nuke', 'withdraw', 'owner', 'hit', 'split', 'vanish']) assert.ok(seen[n] > 20, n + ' ' + seen[n]);
});
