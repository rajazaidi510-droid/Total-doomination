import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import { newGame } from '../src/core/state.js';
import { act, can, step } from '../src/core/game.js';
import { route } from '../src/sim/paths.js';

await loadMap();
const sum = u => Object.values(u).reduce((a, b) => a + b, 0);

test('a strait closed under a fleet on its way: it arrives, can be recalled, and no new one may sail', () => {
  const S = newGame({ seed: 1, player: 'IND' });
  for (const n of S.order) S.nat[n].protUntil = 0;
  S.nat.IND.res.influence = 100;
  const mine = Object.keys(S.prov).filter(p => S.prov[p].own === 'IND');
  const gulf = ['KWT', 'IRQ_BS', 'QAT', 'BHR'];
  let home, target;
  for (const t of gulf) home ||= mine.find(p => route(S, 'IND', p, t, { units: { inf: 10, sf: 1, fleet: 6 }, kind: 'attack' })?.why === null && (target = t));
  assert.ok(target, 'a sea route into the Gulf exists');
  Object.assign(S.prov[home].units, { inf: 100, sf: 2, fleet: 20 });
  if (!S.wars.some(w => [w.a, w.b].includes('IND') && [w.a, w.b].includes(S.prov[target].own))) assert.ok(act(S, 'IND', 'declareWar', { nid: S.prov[target].own }).ok);
  const order = { from: home, to: target, units: { inf: 50, sf: 1, fleet: 6 } };
  const sent = act(S, 'IND', 'attack', order);
  assert.ok(sent.ok, sent.why);
  S.pass.hormuz = { ...S.pass.hormuz, mode: 'closed', banned: ['IND'], toll: 0 };
  assert.match(can(S, 'IND', 'attack', order) || '', /closed to you/);
  const back = act(S, 'IND', 'recall', { army: sent.army });
  assert.ok(back.ok, back.why);
  for (let i = 0; i < 3000 && Object.values(S.armies).some(a => a.own === 'IND'); i++) step(S);
  assert.ok(!Object.values(S.armies).some(a => a.own === 'IND'), 'nothing is stuck at sea');
  assert.ok(S.prov[home].units.fleet >= 20, 'the fleets are home');
});
