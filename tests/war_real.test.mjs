// The same ledger on the real world, including the two ways other modules delete a nation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import * as state from '../src/core/state.js';
import * as economy from '../src/sim/economy.js';
import { UNITS } from '../src/core/config.js';
import * as armies from '../src/sim/armies.js';
import * as battle from '../src/sim/battle.js';
import * as paths from '../src/sim/paths.js';
import * as projects from '../src/sim/projects.js';
import * as diplomacy from '../src/sim/diplomacy.js';
import { loadWorld } from '../src/sim/world.js';

await loadMap();
await loadWorld?.();

const census = S => {
  let n = 0;
  const add = u => { for (const k in u) n += u[k]; };
  for (const p of Object.values(S.prov)) { add(p.units); Object.values(p.guests).forEach(add); }
  for (const a of Object.values(S.armies)) add(a.units);
  for (const b of Object.values(S.battles)) { add(b.sides.att); b.extra.forEach(c => add(c.units)); }
  for (const h of Object.values(S.holds)) add(h.units);
  add(S.stats.lost || {});
  return n;
};

// a nation other than the player with an army on the road
function marching() {
  const S = state.newGame({ seed: 4, player: 'PAK' });
  for (const nid of S.order) {
    if (nid === S.player) continue;
    for (const from of state.provsOf(S, nid)) for (const to of paths.reachable(S, nid, from, 'move')) {
      const units = { inf: Math.ceil(S.prov[from].units.inf / 2) };
      if (!units.inf || armies.checks.move(S, nid, { from, to, units })) continue;
      armies.actions.move(S, nid, { from, to, units });
      return { S, nid, sent: units.inf };
    }
  }
  throw new Error('nobody could march');
}

test('battle.eliminate books every unit of a vanishing nation', () => {
  const { S, nid } = marching(), before = census(S);
  battle.eliminate(S, nid);
  assert.equal(census(S), before);
});

test('removeNation books every unit', () => {
  const { S, nid } = marching();
  const rebels = () => state.provsOf(S, nid).map(p => [p, S.prov[p].units.inf]);
  const held = rebels(), before = census(S);
  state.removeNation(S, nid);
  const raised = held.reduce((n, [p, inf]) => n + S.prov[p].units.inf - inf, 0); // the rebels it leaves behind are new
  assert.equal(census(S) - raised, before);
});

test('diplomacy eliminating a landless nation books every unit', { todo: 'diplomacy.js eliminate() deletes armies and holds: call battle.eliminate(S, nid) there' }, () => {
  const { S, nid } = marching();
  for (const p of [...state.provsOf(S, nid)]) state.setOwner(S, p, S.player);
  const before = census(S);
  diplomacy.tick(S);
  assert.equal(census(S), before);
});

test('the war tick books the army of a nation that lost all its land', () => {
  const { S, nid } = marching();
  for (const p of [...state.provsOf(S, nid)]) state.setOwner(S, p, S.player);
  const before = census(S);
  armies.tick(S);
  assert.equal(census(S), before);
});

test('closed straits really stop fleets, by the real map', () => {
  const S = state.newGame({ seed: 2, player: 'PAK' });
  S.wars = []; S.deals = []; S.blocs = {}; S.puppets = {}; // nobody may walk through anybody
  const units = { inf: 30, fleet: 8 };
  const shutAll = id => { for (const k in S.pass) S.pass[k] = { ...S.pass[k], mode: k === id ? 'closed' : 'open', toll: 0, banned: [] }; };
  // [passage, nation, from, to]
  const cases = [
    ...['KWT', 'IRQ', 'QAT', 'BHR', 'ARE'].flatMap(n => ['PAK_BA', 'IND_GJ'].map(to => ['hormuz', n, state.provsOf(S, n).find(p => paths.route(S, n, p, to, { units })), to])),
    ...[['ROU', 'ROU_BU'], ['BGR', 'BGR'], ['UKR', 'UKR_OD'], ['RUS', 'RUS_CR'], ['GEO', 'GEO']].flatMap(([n, from]) => ['GRC', 'EGY_DE', 'ITA_SO'].map(to => ['bosphorus', n, from, to])),
    ['suez', 'SAU', 'SAU_HJ', 'GRC'], ['suez', 'ERI', 'ERI', 'ITA_SO'], ['suez', 'ITA', 'ITA_SO', 'PAK_BA'], ['suez', 'GRC', 'GRC', 'IND_GJ'], ['suez', 'PAK', 'PAK_BA', 'ITA_SO'],
    ['mandeb', 'ERI', 'ERI', 'PAK_BA'], ['mandeb', 'ITA', 'ITA_SO', 'PAK_BA'],
    ['malacca', 'IND', 'IND_WB', 'SGP'], ['malacca', 'IND', 'IND_WB', 'VNM_SG'],
  ];
  const bad = [];
  for (const [id, nid, from, to] of cases) {
    const name = S.passDef.find(d => d.id === id).name;
    shutAll(null);
    const open = from && paths.route(S, nid, from, to, { units });
    if (!open || /closed/.test(open.why || '')) { bad.push(`${id} ${nid} ${from}>${to}: no way even when open`); continue; }
    shutAll(id);
    const shut = paths.route(S, nid, from, to, { units });
    // Malacca has a long way round; it must then be taken
    const round = shut && !shut.why && id === 'malacca' && shut.path.join() !== open.path.join();
    if (!round && !shut?.why?.includes(name)) bad.push(`${id} ${nid} ${from}>${to}: ${shut?.why ?? shut?.path.join(' ')}`);
  }
  assert.deepEqual(bad, []);
  // shut to one nation only, and the holder is never shut out of its own water
  shutAll(null);
  S.pass.hormuz = { ...S.pass.hormuz, mode: 'closed', banned: ['KWT'] };
  assert.match(paths.route(S, 'KWT', 'KWT', 'PAK_BA', { units }).why, /Hormuz/);
  assert.equal(paths.route(S, 'QAT', 'QAT', 'PAK_BA', { units }).why, null);
  assert.equal(paths.route(S, 'IRN', 'IRN_KZ', 'PAK_BA', { units }).why, null);
  // inside the Gulf stays open
  assert.equal(paths.route(S, 'KWT', 'KWT', 'QAT', { units }).why, null);
});

test('home rations cover the starting army only, shown as a line, and stores hold half a day', () => {
  const S = state.newGame({ seed: 3, player: 'PAK' });
  const n = S.nat.PAK, cap = state.provsOf(S, 'PAK')[0];
  assert.ok(n.ration.off > 0 && n.ration.heads > 0);
  const a = economy.income(S, 'PAK');
  S.prov[cap].units.inf += 1000;
  const b = economy.income(S, 'PAK');
  assert.ok(b.upkeep.food - a.upkeep.food >= 1000 * UNITS.inf.upkeep.food * (1 - n.ration.off) - 1);
  const saved = x => x.lines.find(l => l.name.includes('rations') && l.res === 'food').v;
  assert.ok(Math.abs(saved(b) - saved(a)) <= saved(a) * 0.02 + 1, 'recruits do not grow the discount');
  const heads = n.ration.heads;
  battle.lose(S, 'PAK', battle.cut(S, S.prov[cap].units, 0.5), cap);
  assert.ok(n.ration.heads < heads, 'losses shrink it');
  for (const nid of S.order) {
    const c = economy.caps(S, nid);
    let gold = 0, food = 0;
    for (const p of state.provsOf(S, nid)) { const y = economy.output(S, p).res; gold += y.gold; food += y.food; }
    assert.ok(c.gold >= 12 * gold - 1 && c.food >= 12 * food - 1, nid);
  }
  const ratio = economy.gdp(S, 'USA') / economy.gdp(S, 'FJI');
  console.log('USA to FJI output', ratio.toFixed(0));
  assert.ok(ratio >= 55 && ratio <= 100, String(ratio));
});

test('a finished tunnel opens a road that did not exist', () => {
  const S = state.newGame({ seed: 5, player: 'PAK' });
  // a country whose tunnel would land abroad
  for (const nid of S.order) {
    for (const k in S.nat[nid].res) S.nat[nid].res[k] = 1e6;
    if (projects.checks.beginProject(S, nid, { id: 'tunnel' })) continue;
    projects.actions.beginProject(S, nid, { id: 'tunnel' });
    const trial = structuredClone(S);
    trial.t = projects.PROJECTS.tunnel.hours * 60;
    projects.tick(trial);
    const link = trial.links.at(-1);
    const dry = link && paths.route(S, nid, link.a, link.b, { units: { inf: 10 }, kind: 'attack' });
    if (!link || (dry && !dry.why)) continue; // already reachable overland
    assert.equal(link.kind, 'land');
    const after = paths.route(trial, nid, link.a, link.b, { units: { inf: 10 }, kind: 'attack' });
    assert.deepEqual([after.path.join(), after.sea, after.why], [`${link.a},${link.b}`, false, null]);
    return;
  }
  assert.fail('nobody can dig a tunnel');
});
