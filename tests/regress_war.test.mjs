import test from 'node:test';
import assert from 'node:assert/strict';
import { armies, battle, air, world, units, act, run } from './war_world.mjs';

const attack = (S, u) => act(S, 'A', armies, 'attack', { from: 'L1', to: 'L2', units: u });

test('a takeover force bombed to nothing does not capture', () => {
  const S = world();
  S.holds.L2 = { pid: 'L2', by: 'A', from: 'L1', units: units({}), until: S.t + 1 };
  run(S, 5);
  assert.equal(S.holds.L2, undefined);
  assert.equal(S.prov.L2.own, 'B');
});

test('a province guest also gets the battle report, in correct English', () => {
  const S = world(undefined, { wars: ['A|B', 'A|C'], allies: ['B|C'] });
  S.prov.L1.units = units({ inf: 400 });
  S.prov.L2.guests.C = units({ inf: 1 });
  attack(S, { inf: 400 });
  run(S, 600);
  assert.ok(S.nat.C.reports.length, 'guest was told how the fight went');
  for (const n of ['A', 'B', 'C']) for (const r of S.nat[n].reports) assert.doesNotMatch(r.text, /\b1 (units|rounds)\b/);
});

test('troop names are checked against real units only', () => {
  const S = world();
  S.prov.L1.units = units({ inf: 5 });
  assert.equal(attack(S, { inf: 1, constructor: 1 }).ok, false);
});
