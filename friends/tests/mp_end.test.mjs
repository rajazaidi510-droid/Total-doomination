// Online games end only when a player wins or one player is left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import { newGame, provsOf, setOwner } from '../src/core/state.js';
import { can } from '../src/core/game.js';
import * as victory from '../src/sim/victory.js';
import { eliminate } from '../src/sim/battle.js';

await loadMap();
const online = () => {
  const S = newGame({ seed: 3, player: 'PAK', difficulty: 'normal', maxDays: 0 });
  S.humans = ['PAK', 'IND'];
  S.mp = { code: 'X', list: [{ nid: 'PAK' }, { nid: 'IND' }] };
  for (const n of S.humans) S.nat[n].ai = false;
  return S;
};
const halfTheMap = (S, nid) => { for (const p of Object.keys(S.prov)) if (!['PAK', 'IND', nid].includes(S.prov[p].own) && provsOf(S, nid).length < Object.keys(S.prov).length * 0.55) setOwner(S, p, nid); };
const run = (S, hours) => { for (let i = 0; i < hours && !S.over; i++) { S.t = (Math.floor(S.t / 60) + 1) * 60; victory.tick(S); } };

test('nobody wins an online game on points, neither a computer country nor a player', () => {
  for (const who of ['USA', 'PAK']) {
    const S = online();
    S.t = 40 * 1440;
    halfTheMap(S, who); run(S, 60);
    assert.equal(S.over, null, who); assert.equal(S.race, null);
    assert.match(can(S, who, 'startProject', { pid: S.nat[who].cap }), /one player is left/);
  }
  const solo = newGame({ seed: 3, player: 'PAK', difficulty: 'normal', maxDays: 0 });
  solo.t = 40 * 1440; halfTheMap(solo, 'PAK'); run(solo, 60);
  assert.deepEqual([solo.over.winner, solo.over.how], ['PAK', 'map'], 'solo keeps its victories');
});
test('the last player with a country wins, also when the other one is away', () => {
  const S = online();
  S.humans = ['PAK']; // India's player dropped out: the computer holds the country, which still counts
  S.t = 1440; run(S, 30);
  assert.equal(S.over, null);
  for (const p of [...provsOf(S, 'IND')]) setOwner(S, p, 'PAK');
  if (S.nat.IND?.alive) eliminate(S, 'IND');
  run(S, 2);
  assert.deepEqual([S.over.winner, S.over.how], ['PAK', 'rivals']);
});
test('a game that ended on points opens again, one that is really over does not', () => {
  const S = online();
  for (const winner of ['USA', 'IND', null]) {
    S.over = { winner, how: 'gdp', t: 9 };
    assert.equal(victory.reopen(S), true); assert.equal(S.over, null);
  }
  for (const p of [...provsOf(S, 'IND')]) setOwner(S, p, 'PAK');
  if (S.nat.IND?.alive) eliminate(S, 'IND');
  S.over = { winner: 'PAK', how: 'rivals', t: 9 };
  assert.equal(victory.reopen(S), false); assert.ok(S.over);
});
