import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import { newGame } from '../src/core/state.js';
import { act } from '../src/core/game.js';
import { think } from '../src/sim/ai.js';

await loadMap();

test('a nuclear power that is nuked answers in kind', () => {
  const S = newGame({ seed: 1, player: 'PAK' });
  S.t = 2000;
  for (const n of S.order) S.nat[n].protUntil = 0;
  S.nat.PAK.res.influence = 100;
  S.nat.PAK.nuke = S.nat.IND.nuke = 2;
  if (!S.wars.some(w => [w.a, w.b].sort().join() === 'IND,PAK')) assert.ok(act(S, 'PAK', 'declareWar', { nid: 'IND' }).ok);
  assert.ok(act(S, 'PAK', 'nuke', { pid: S.nat.IND.cap }).ok);
  for (let i = 0; i < 12; i++) think(S, 'IND');
  assert.ok(S.news.some(x => x.kind === 'nuke' && x.nids[0] === 'IND' && x.nids[1] === 'PAK'));
});

test('the world does not unite over two captured provinces', async () => {
  const { menace } = await import('../src/sim/diplomacy.js');
  const S = newGame({ seed: 1, player: 'PAK' });
  Object.assign(S.nat.PAK, { threat: 77 });
  S.nat.PAK.st.captured = 2;
  assert.equal(menace(S), null);
  S.nat.PAK.st.captured = 6;
  assert.equal(menace(S), 'PAK');
});
