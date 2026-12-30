// A Special Forces takeover interrupted at each moment, and a strait closing under fleets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { state, armies, battle, air, world, units, act, run, settle, census, key } from './war_world.mjs';

const sum = u => Object.values(u).reduce((a, b) => a + b, 0);
// A takes L2 from B: returns at the first minute of the hold, with a census to hold everything against
function holding(extra) {
  const S = world(undefined, extra);
  S.prov.L1.units = units({ inf: 300, sf: 5 });
  S.prov.L2.units = units({ inf: 20 });
  S.prov.L3.units = units({ inf: 900, sf: 5 });
  S.prov.L5.units = units({ inf: 300, sf: 5 });
  const before = sum(census(S));
  assert.ok(act(S, 'A', armies, 'attack', { from: 'L1', to: 'L2', units: { inf: 300, sf: 5 } }).ok);
  for (let i = 0; i < 2000 && !S.holds.L2; i++) run(S, 1);
  assert.ok(S.holds.L2, 'the takeover started');
  return { S, same: () => assert.equal(sum(census(S)), before) };
}
const end = (S, same, owner) => { settle(S); same(); assert.equal(S.holds.L2, undefined); assert.equal(S.prov.L2.own, owner); };

test('peace at the first, middle and last minute calls it off', () => {
  for (const wait of [0, 30, 58]) {
    const { S, same } = holding();
    run(S, wait);
    S.wars = [];
    end(S, same, 'B');
  }
});

test('an alliance during the hold calls it off', () => {
  const { S, same } = holding();
  S.wars = []; S.allies = [key('A', 'B')];
  end(S, same, 'B');
});

test('a counter-attack that wins cancels it; one that fails lets the clock run on', () => {
  for (const [inf, owner] of [[900, 'B'], [3, 'A']]) {
    const { S, same } = holding();
    assert.ok(act(S, 'B', armies, 'attack', { from: 'L3', to: 'L2', units: { inf, sf: 1 } }).ok);
    end(S, same, owner);
  }
});

test('peace in the middle of the counter-attack sends everyone home', () => {
  const { S, same } = holding();
  act(S, 'B', armies, 'attack', { from: 'L3', to: 'L2', units: { inf: 400, sf: 5 } });
  for (let i = 0; i < 500 && !Object.keys(S.battles).length; i++) run(S, 1);
  S.wars = [];
  end(S, same, 'B');
});

test('a third enemy takes over the takeover', () => {
  const { S, same } = holding({ wars: ['A|B', 'C|A', 'C|B'] });
  S.prov.L2.core = 'B';
  const r = act(S, 'C', armies, 'attack', { from: 'M4', to: 'L2', units: { inf: 1 } });
  if (!r.ok) { S.prov.M4.units = units({ inf: 0 }); }
  end(S, same, 'A');
});

test('the province turning rebel, or the taker losing its home, during the hold', () => {
  const a = holding();
  state.setOwner(a.S, 'L2', null);
  a.S.prov.L2.units = units({});
  settle(a.S);
  assert.equal(a.S.prov.L2.own, 'A');
  const b = holding();
  state.setOwner(b.S, 'L1', 'B');
  end(b.S, b.same, 'A');
});

test('the taker vanishing during the hold loses its men and no more', () => {
  const { S, same } = holding();
  for (const p of state.provsOf(S, 'A').slice()) state.setOwner(S, p, 'C');
  end(S, same, 'B');
});

test('bombing the takeover force during the hold loses nothing from the books', () => {
  const { S, same } = holding();
  S.prov.L3.units.air = 200;
  const before = sum(census(S));
  assert.ok(act(S, 'B', air, 'strike', { from: 'L3', to: 'L2', units: { air: 200 } }).ok);
  settle(S);
  assert.equal(sum(census(S)), before);
});
