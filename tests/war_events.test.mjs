// Every event, forced on every awkward kind of nation: nothing may throw, and lost soldiers stay counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import * as state from '../src/core/state.js';
import * as events from '../src/sim/events.js';
import * as geo from '../src/sim/geo.js';
import { loadWorld } from '../src/sim/world.js';

await loadMap();
await loadWorld?.();

const units = S => {
  let n = 0;
  const add = u => { for (const k in u) n += u[k]; };
  for (const p of Object.values(S.prov)) { add(p.units); Object.values(p.guests).forEach(add); }
  for (const a of Object.values(S.armies)) add(a.units);
  add(S.stats.lost || {});
  return n;
};

test('every event can be forced on any nation', () => {
  const S = state.newGame({ seed: 8, player: 'PAK' });
  const born = state.createNation(S, { name: 'Newland', provs: [state.provsOf(S, 'BRA').at(-1)], from: 'BRA' });
  for (const p of [...state.provsOf(S, 'PRT')]) state.setOwner(S, p, 'ESP'); // landless
  const bad = [];
  for (const key of Object.keys(events.BY_KEY)) for (const nid of ['PAK', 'USA', 'NRU', 'VAT', born, 'PRT', 'NOPE']) {
    const pid = state.provsOf(S, nid)[0], d = S.disputes[0];
    for (const at of [undefined, { nid }, { pid }, { nid, other: 'IND' }, { nid, other: nid, pid, did: d?.id }]) {
      const before = units(S);
      try { events.fire(S, key, at); } catch (e) { bad.push(`${key} ${nid} ${JSON.stringify(at)}: ${e.message}`); }
      if (units(S) !== before) bad.push(`${key} ${nid}: units vanished`);
    }
    S.t += 7;
  }
  for (let i = 0; i < 3000; i++) { S.t++; events.tick(S); }
  assert.deepEqual([...new Set(bad.map(b => b.split(' {')[0]))].slice(0, 12), []);
});

test('nations already at war at the start have no new-nation protection', () => {
  const S = state.newGame({ seed: 8, player: 'PAK' });
  assert.ok(S.wars.length);
  for (const w of S.wars) assert.ok(S.nat[w.a].protUntil <= S.t && S.nat[w.b].protUntil <= S.t, `${w.a} ${w.b}`);
  assert.ok(S.nat.FJI.protUntil > S.t);
});

test('a closure does not tell a neighbour of the target that it is on its own border', () => {
  const S = state.newGame({ seed: 8, player: 'IRN' });
  const why = geo.plan(S, 'IRN', 'passage', 'USA').map(x => `${x.nid}: ${x.why}`);
  assert.ok(!why.some(w => /on our border/.test(w)), why.join('; '));
});
