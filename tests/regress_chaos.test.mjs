import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
await loadMap();
const { newGame } = await import('../src/core/state.js');
const U = await import('../src/sim/unrest.js');
const E = await import('../src/sim/events.js');

const game = () => newGame({ seed: 5, player: 'PAK' });

test('a province cannot be handed over in the middle of a battle', () => {
  const S = game();
  S.battles.b1 = { id: 'b1', pid: 'PAK_PJ' };
  assert.match(U.checks.cede(S, 'PAK', { pid: 'PAK_PJ', to: 'IND' }), /fighting/);
});

test('ceding sends our garrison home and leaves no guest behind as owner', () => {
  const S = game(), cap = S.nat.PAK.cap, p = S.prov.PAK_PJ;
  p.units.inf = 50; p.guests.IND = { inf: 7 };
  const home = S.prov[cap].units.inf;
  U.actions.cede(S, 'PAK', { pid: 'PAK_PJ', to: 'IND' });
  assert.equal(p.units.inf, 7);
  assert.equal(p.guests.IND, undefined);
  assert.equal(S.prov[cap].units.inf, home + 50);
});

test('a question about a lost province goes away instead of taking money for nothing', () => {
  const S = game();
  const ev = E.fire(S, 'quake', { pid: 'PAK_PJ' });
  assert.equal(E.pendingFor(S, 'PAK').length, 1);
  S.prov.PAK_PJ.own = 'IND';
  assert.equal(E.pendingFor(S, 'PAK').length, 0);
  assert.notEqual(E.checks.eventChoice(S, 'PAK', { id: ev.id, choice: 'self' }), null);
});

test('a story with a named victim is told only once', async () => {
  const { EVENTS } = await import('../src/sim/chaos_config.js');
  assert.equal(EVENTS.find(e => e.key === 'assassin').once, true);
});

test('a world-shaking story is not repeated within days', () => {
  const S = newGame({ seed: 7, player: 'FJI', chaos: 'wild' }), told = {};
  for (let i = 0; i < 40 * 1440; i += 60) {
    S.t += 60; E.tick(S);
    for (const ev of S.ev.open) if (ev.sev === 3 && ev.t === S.t) { assert.ok(S.t - (told[ev.key] ?? -1e9) >= 10 * 1440, ev.key); told[ev.key] = S.t; }
  }
});

test('inciting a weak country is a real option, a strong one is not', async () => {
  const { provsOf } = await import('../src/core/state.js');
  const S = newGame({ seed: 7, player: 'USA' });
  const odds = n => U.covertOdds(S, 'USA', n, 'protests');
  assert.ok(odds('COD').success >= 0.45 && odds('COD').success <= 0.7 && odds('COD').caught >= 0.25 && odds('COD').caught <= 0.45, JSON.stringify(odds('COD')));
  assert.ok(odds('JPN').success < 0.1 && odds('NOR').success < 0.1);
  // wins leave a government visibly weaker, and being caught does not wipe that away
  for (const q of provsOf(S, 'COD')) S.prov[q].mood = 55;
  const q = provsOf(S, 'COD')[0];
  for (let i = 0; i < 60 && (S.nat.COD.wobble || 0) < 8; i++) U.subvert(S, 'USA', 'COD', 'protests');
  assert.ok(U.unrestMod(S, q).def <= 0.93);
});
