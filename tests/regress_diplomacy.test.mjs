import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
import { newGame, provsOf } from '../src/core/state.js';
import { act, can, step } from '../src/core/game.js';
import { opinion, atWar, isAlly } from '../src/sim/diplomacy.js';
import { addMember, willJoin } from '../src/sim/blocs.js';
import * as disputes from '../src/sim/disputes.js';

await loadMap();
const game = (player = 'PAK') => {
  const S = newGame({ seed: 3, player });
  for (const n of S.order) { S.nat[n].protUntil = 0; Object.assign(S.nat[n].res, { influence: 1e4, gold: 1e5 }); }
  return S;
};
const minute = S => { for (let i = 0; i < 61; i++) step(S); };

test('an opinion stays within -100..100 and its reasons still add up', () => {
  const S = game();
  Object.assign(S.nat.PAK, { rep: 0, threat: 100 });
  S.rel['IND|PAK'] = { v: -100, g: [] };
  const o = opinion(S, 'IND', 'PAK');
  assert.equal(o.score, -100);
  assert.equal(o.reasons.reduce((s, r) => s + r.v, 0), -100);
});

test('an old invitation cannot make allies of two countries at war', () => {
  const S = game('NPL');
  const bloc = act(S, 'IND', 'foundBloc', { name: 'Test Bloc', type: 'defence' }).id;
  act(S, 'IND', 'inviteBloc', { bloc, nid: 'NPL' });
  act(S, 'NPL', 'declareWar', { nid: 'IND' });
  const d = S.demands.at(-1);
  assert.equal(act(S, 'NPL', 'answerDemand', { id: d.id, how: 'accept' }).ok, false);
  addMember(S, bloc, 'NPL');
  assert.ok(atWar(S, 'NPL', 'IND') && !isAlly(S, 'NPL', 'IND'));
  assert.ok(can(S, 'IND', 'proposeVote', { body: bloc, kind: 'admit', on: 'NPL' }));
  d.until = S.t; // run out the clock
  minute(S);
  assert.equal(d.state, 'dropped');
});

test('a stop-the-war demand survives the war target vanishing', () => {
  const S = game('USA');
  S.demands.push({ id: 999, from: 'USA', to: 'IND', want: { type: 'stopWar', on: 'BTN' }, until: S.t, state: 'open', heat: 0 });
  delete S.nat.BTN; S.order = S.order.filter(n => n !== 'BTN');
  minute(S);
  assert.ok(!S.demands.some(d => d.id === 999 && d.state === 'open'));
});

test('a river tap goes with the lost land, and a quarrel without claimants closes', () => {
  const S = game();
  (S.water ||= {})['BRA|IND'] = 'restrict'; // no river of theirs runs through this land
  const d = S.disputes[0];
  d.claimants = [];
  minute(S);
  assert.equal(S.water['BRA|IND'], undefined);
  assert.ok(!S.disputes.includes(d));
});

test('peace terms reject a sum that is not a number', () => {
  const S = game();
  act(S, 'PAK', 'declareWar', { nid: 'NPL' });
  assert.ok(can(S, 'PAK', 'offerPeace', { nid: 'NPL', terms: { amt: NaN } }));
});

test('a reloaded game stays identical to one left running', () => {
  let A = game(), B = game();
  const poke = (S, i) => {
    if (i === 100) act(S, 'USA', 'declareWar', { nid: 'CUB' });
    // capitals and cores move without any land changing owner
    if (i % 97 === 50) {
      const n = ['BRA', 'IND', 'CHN', 'DEU', 'EGY', 'NGA'][Math.floor(i / 97) % 6];
      assert.ok(act(S, n, 'moveCapital', { pid: provsOf(S, n).find(p => p !== S.nat[n].cap) }).ok !== undefined);
    }
    if (i === 300) S.prov[provsOf(S, 'RUS')[2]].core = 'UKR';
  };
  for (let i = 1; i <= 1500; i++) {
    poke(A, i); step(A); poke(B, i); step(B);
    if (i % 37 === 0) B = JSON.parse(JSON.stringify(B));
    if (i % 37 === 36 || i === 1500) assert.ok(JSON.stringify(A) === JSON.stringify(B), 'drift by step ' + i);
  }
});

test('every order on the dispute screen has a name and can be given with only the dispute', () => {
  const S = game();
  for (const a of Object.keys(disputes.actions)) assert.ok(disputes.INFO[a] || a === 'water', a);
  for (const d of S.disputes) for (const c of d.claimants) {
    const why = can(S, c, 'buyLand', { id: d.id });
    assert.notEqual(why, 'Name a price.');
  }
});

test('the world approaches the player, without repeating itself, and words are complete', () => {
  const S = game();
  const got = [];
  for (let i = 0; i < 3 * 1440; i++) {
    step(S);
    for (const m of S.nat.PAK.inbox) if (!got.includes(m)) got.push(m);
    if (S.t % 240 === 0) for (const d of S.demands.filter(d => d.to === 'PAK' && d.state === 'open')) act(S, 'PAK', 'answerDemand', { id: d.id, how: 'refuse' });
  }
  const spoken = got.filter(m => /^[^:]{3,70}: "/.test(m.text) && m.kind !== 'peace');
  assert.ok(spoken.length >= 3, 'only ' + spoken.length);
  assert.ok(!spoken.some(m => / {2}|\{|undefined|""/.test(m.text)), spoken.map(m => m.text).join('\n'));
  assert.ok(Object.values(S.nat.PAK.mind.court.done).length);
});

test('a company does not ask about the same place again within five days', () => {
  const S = game();
  const co = act(S, 'USA', 'foundCompany', { name: 'Acme Mining', kind: 'mining' });
  const pid = provsOf(S, 'PAK').find(p => !can(S, 'USA', 'offerSite', { co: co.co, pid: p, res: 'steel', share: 0.3 }));
  assert.ok(pid);
  act(S, 'USA', 'offerSite', { co: co.co, pid, res: 'steel', share: 0.3 });
  S.bids = [];
  assert.ok(can(S, 'USA', 'offerSite', { co: co.co, pid, res: 'steel', share: 0.3 }));
});

test('a seeded bloc takes only countries that make sense; a founded one takes anyone', () => {
  const S = game('NLD');
  for (const [bloc, by, x] of [['usmca', 'USA', 'NLD'], ['oic', 'SAU', 'NLD'], ['csto', 'RUS', 'PAK'], ['eu', 'DEU', 'BRA']]) {
    assert.ok(can(S, by, 'inviteBloc', { bloc, nid: x }), bloc);
    assert.ok(can(S, x, 'joinBloc', { bloc }), bloc);
    assert.ok(can(S, by, 'proposeVote', { body: bloc, kind: 'admit', on: x }), bloc);
  }
  assert.equal(can(S, 'DEU', 'inviteBloc', { bloc: 'eu', nid: 'NOR' }), null);
  assert.deepEqual(['nato', 'eu', 'au'].map(id => S.blocs[id].lead), ['USA', 'DEU', 'ZAF']);
  const own = act(S, 'NLD', 'foundBloc', { name: 'Tulip League', type: 'forum' }).id;
  assert.equal(can(S, 'NLD', 'inviteBloc', { bloc: own, nid: 'BRA' }), null);
});

test('a bloc founded in play grows among countries with ties, not across the globe', async () => {
  const S = newGame({ seed: 5, player: 'PAK', difficulty: 'normal', maxDays: 90, chaos: 'normal' });
  S.nat.PAK.res.gold = 1e5; S.nat.PAK.res.influence = 1e4;
  const r = act(S, 'PAK', 'foundBloc', { name: 'Indus Forum', type: 'forum' });
  assert.ok(r.ok, r.why);
  const id = Object.keys(S.blocs).find(k => S.blocs[k].name === 'Indus Forum');
  assert.ok(willJoin(S, 'AZE', id).yes, 'a friend joins');
  assert.equal(willJoin(S, 'PNG', id).yes, false, 'a stranger from afar does not');
});
