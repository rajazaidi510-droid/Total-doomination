import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
await loadMap();
const state = await import('../src/core/state.js');
const { act, can } = await import('../src/core/game.js');
const eco = await import('../src/sim/economy.js');
const newGame = (player = 'PAK') => state.newGame({ seed: 3, player, chaos: 'calm' });

test('a free trade pact cannot take the other side\'s treasury (or give yours)', () => {
  const S = newGame(), mine = S.nat.PAK.res.gold, theirs = S.nat.CHN.res.gold;
  assert.ok(act(S, 'PAK', 'propose', { to: 'CHN', kind: 'free', give: { gold: 5 }, get: { gold: Math.floor(theirs) } }).accepted);
  assert.equal(S.nat.PAK.res.gold, mine);
  assert.equal(S.nat.CHN.res.gold, theirs);
  assert.ok(can(S, 'PAK', 'propose', { to: 'CHN', kind: 'transit', get: { gold: 5 } }));
});

test('relief cannot be cancelled and sent again for more goodwill', () => {
  const S = newGame();
  act(S, 'PAK', 'propose', { to: 'CHN', kind: 'relief', give: { gold: 1 } });
  assert.ok(can(S, 'PAK', 'cancelDeal', { id: S.deals.find(d => d.kind === 'relief').id }));
});

test('garbage arguments give a reason, never a throw or a broken state', () => {
  const S = newGame(), pid = S.nat.PAK.cap;
  assert.equal(typeof can(S, 'PAK', 'build', { pid: { toString: 1 }, b: 'farm' }), 'string');
  for (const [name, args] of [['research', { id: '__proto__' }], ['research', { id: 'constructor' }], ['setSpec', { id: '__proto__' }],
    ['foundCompany', { name: 'x', kind: 'constructor' }], ['propose', { to: 'CHN', kind: 'toString', give: { gold: 1 } }],
    ['propose', { to: 'CHN', kind: 'goods', give: { toString: 1 } }]]) assert.ok(!act(S, 'PAK', name, args).ok, name + JSON.stringify(args));
  assert.equal(S.nat.PAK.rs, null);
  assert.ok(pid);
});

test('made-up specialisations and company kinds are refused even when everything else allows them', () => {
  const S = newGame('USA'), n = S.nat.USA;
  S.prov[n.cap].b.research = 5; n.res.gold = 1e5;
  for (const id of ['__proto__', 'constructor']) assert.ok(!act(S, 'USA', 'setSpec', { id }).ok, id);
  for (const kind of ['__proto__', 'constructor']) assert.ok(!act(S, 'USA', 'foundCompany', { name: 'x', kind }).ok, kind);
  assert.equal(n.spec, null);
});

test('switching a policy on and off does not farm the interest groups', () => {
  const S = newGame(), n = S.nat.PAK;
  n.res.influence = 500;
  const before = { ...n.groups };
  for (let i = 0; i < 5; i++) { act(S, 'PAK', 'policy', { id: 'lowtax', on: true }); act(S, 'PAK', 'policy', { id: 'lowtax', on: false }); }
  assert.deepEqual(n.groups, before);
});

test('company money up front arrives in full even when stores are full', () => {
  const S = newGame('COD'), n = S.nat.COD;
  let bid;
  for (const pid of state.provsOf(S, 'COD')) for (const res of ['steel', 'gold', 'food', 'oil'])
    if (!bid && act(S, 'COD', 'tender', { pid, res }).ok) bid = S.bids.find(b => b.nid === 'COD');
  n.res.gold = eco.caps(S, 'COD').gold;
  const had = n.res.gold;
  assert.ok(act(S, 'COD', 'acceptBid', { bid: bid.id }).ok);
  assert.equal(n.res.gold, had + bid.upfront);
});

test('a batch the stores can never hold is refused instead of blocking the queue', () => {
  const S = newGame('NRU'), n = S.nat.NRU, pid = n.cap;
  S.prov[pid].b.barracks = 10; S.prov[pid].b.factory = 5; n.techs.push('armour');
  assert.match(can(S, 'NRU', 'recruit', { pid, u: 'tank', n: 300 }) || '', /stores/);
  n.res.gold = n.res.food = 1500; n.res.manpower = 800;
  assert.equal(can(S, 'NRU', 'recruit', { pid, u: 'inf', n: 10 }), null);
});

test('lifting and re-imposing full sanctions does not drain the target again', () => {
  const S = newGame(), usa = S.nat.USA;
  act(S, 'PAK', 'sanction', { on: 'USA', lvl: 3 });
  const after = usa.res.gold;
  for (let i = 0; i < 5; i++) { act(S, 'PAK', 'liftSanction', { on: 'USA' }); act(S, 'PAK', 'sanction', { on: 'USA', lvl: 3 }); }
  assert.equal(usa.res.gold, after);
});

test('goods deals move exactly what one side sends to the other, also when one side runs out', async () => {
  const trade = await import('../src/sim/trade.js');
  const S = newGame(), A = S.nat.PAK, B = S.nat.CHN;
  A.res.food = B.res.steel = 1e6; S.t = 37;
  const had = { food: B.res.food, steel: A.res.steel };
  trade.addDeal(S, 'PAK', 'CHN', 'goods', { food: 60 }, { steel: 30 });
  let sent = 0;
  for (let t = 1; t <= 3000; t++) {
    S.t++;
    if (t === 1003) { sent = 1e6 - A.res.food; A.res.food = 0; }
    trade.tick(S);
  }
  assert.equal(sent, 1000);
  assert.equal(B.res.food - had.food, sent);
  assert.equal(A.res.steel - had.steel, 500);
  A.res.food = 100;
  assert.equal(eco.income(S, 'PAK').direct.food, -60);
});

test('renegotiating again and again does not walk a company share down to the minimum', async () => {
  const invest = await import('../src/sim/invest.js');
  const S = newGame('COD');
  let bid;
  for (const pid of state.provsOf(S, 'COD')) for (const res of ['steel', 'gold', 'food', 'oil'])
    if (!bid && act(S, 'COD', 'tender', { pid, res }).ok) bid = invest.bidsFor(S, 'COD')[0];
  act(S, 'COD', 'acceptBid', { bid: bid.id });
  const site = S.sites.at(-1);
  site.share = site.offer = 0.35;
  for (let i = 0; i < 40 && S.sites.includes(site); i++) {
    S.t = site.renT;
    act(S, 'COD', 'renegotiate', { site: site.id, share: Math.round((site.share - 0.01) * 100) / 100 });
  }
  assert.ok(site.share >= 0.35 - 0.141, 'share ' + site.share);
});
