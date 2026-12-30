import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import { newGame, provsOf, setOwner } from '../src/core/state.js';
import { act, can, step } from '../src/core/game.js';
import { rel, opinion, atWar, conflicts } from '../src/sim/diplomacy.js';
import { view } from '../src/sim/intel.js';
import * as victory from '../src/sim/victory.js';

await loadMap();
const game = () => {
  const S = newGame({ seed: 7, player: 'PAK' });
  for (const n of S.order) { S.nat[n].protUntil = 0; S.nat[n].res.influence = 100; }
  return S;
};

test('16: an ally\'s war never breaks a pact', () => {
  const S = game();
  // USA and GBR share a defence bloc; CUB holds a pact with GBR, then attacks the USA
  S.pacts.push({ a: 'CUB', b: 'GBR', t: 0, endT: null });
  const rep = S.nat.GBR.rep;
  assert.equal(act(S, 'CUB', 'declareWar', { nid: 'USA' }).ok, true);
  assert.equal(rel(S, 'CUB', 'GBR'), 'pact');
  assert.equal(S.nat.GBR.rep, rep);
  assert.ok(!atWar(S, 'CUB', 'GBR'));
  assert.equal(conflicts(S), new Set(S.wars.map(w => w.root || w.id)).size);
});

test('peace between the two who started it ends the whole conflict, with a truce', () => {
  const S = game();
  const before = S.wars.length;
  act(S, 'PRK', 'declareWar', { nid: 'KOR' });
  assert.ok(S.wars.length >= before + 1);
  S.nat.KOR.ai = false; // the offer waits for an answer
  const o = act(S, 'PRK', 'offerPeace', { nid: 'KOR', terms: {} });
  assert.equal(act(S, 'KOR', 'answerOffer', { id: o.offer, yes: true }).ok, true);
  assert.equal(S.wars.length, before);
  assert.equal(rel(S, 'PRK', 'KOR'), 'truce');
  assert.ok(can(S, 'PRK', 'declareWar', { nid: 'KOR' }));
});

test('a wiped out nation leaves no dangling references, even mid offer', () => {
  const S = game();
  act(S, 'BTN', 'offerPact', { nid: 'PAK' });
  S.pacts.push({ a: 'BTN', b: 'NPL', t: 0, endT: null });
  for (const p of [...provsOf(S, 'BTN')]) setOwner(S, p, 'IND');
  step(S);
  for (const x of [...S.offers]) assert.ok(x.from !== 'BTN' && x.to !== 'BTN');
  assert.ok(!S.pacts.some(p => p.a === 'BTN' || p.b === 'BTN'));
});

test('opinion gives reasons that add up', () => {
  const o = opinion(game(), 'IND', 'PAK');
  assert.ok(o.reasons.length);
  assert.equal(o.score, o.reasons.reduce((s, r) => s + r.v, 0));
});

test('estimates do not flicker or touch the dice', () => {
  const S = game(), rng = S.rng, pid = provsOf(S, 'BRA')[0];
  assert.deepEqual(view(S, 'PAK', pid), view(S, 'PAK', pid));
  assert.equal(S.rng, rng);
  assert.equal(view(S, 'PAK', provsOf(S, 'PAK')[0]).exact, true);
});

test('16: a win counts only if held without a break', () => {
  const S = game();
  S.t = 4 * 1440;
  const all = Object.keys(S.prov);
  for (const p of all.slice(0, Math.ceil(all.length * 0.55))) setOwner(S, p, 'PAK');
  victory.tick(S);
  assert.equal(S.race?.who, 'PAK');
  S.t += 12 * 60;
  for (const p of all.slice(0, 200)) setOwner(S, p, 'IND');
  victory.tick(S);
  assert.notEqual(S.race?.who, 'PAK');
  for (const p of all.slice(0, Math.ceil(all.length * 0.55))) setOwner(S, p, 'PAK');
  S.t += 60; victory.tick(S);
  S.t += 23 * 60; victory.tick(S);
  assert.equal(S.over, null);
  S.t += 60; victory.tick(S);
  assert.equal(S.over?.winner, 'PAK');
});

test('16: achievements are awarded once', () => {
  const S = game();
  S.nat.PAK.st.captured = 1;
  S.t = 67; victory.tick(S); S.t = 127; victory.tick(S);
  assert.ok(S.nat.PAK.ach.first_land);
  assert.equal(S.nat.PAK.inbox.filter(m => m.text.includes('New Ground')).length, 1);
});

test('achievements: nothing a country starts with counts, for any of them', () => {
  const ids = game().order;
  for (const player of ids) {
    const S = newGame({ seed: 7, player });
    for (const t of [1, 7, 67, 367]) { S.t = t; victory.tick(S); }
    assert.deepEqual(Object.keys(S.nat[player].ach), [], player);
  }
});
