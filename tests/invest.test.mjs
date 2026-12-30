import test from 'node:test';
import assert from 'node:assert/strict';

const { step, act, can } = await import('../src/core/game.js');
const state = await import('../src/core/state.js');
const invest = await import('../src/sim/invest.js');
await (await import('../src/map/data.js')).loadMap();
const economy = await import('../src/sim/economy.js');
const { DAY, H, INVEST } = await import('../src/core/config.js');

const newGame = (player = 'COD', seed = 5) => state.newGame({ seed, player, chaos: 'calm' });
const plain = S => JSON.parse(JSON.stringify(S));
const site = (S, host = S.player, by = host) => { // a province with something worth working
  for (const pid of state.provsOf(S, host)) for (const res of ['steel', 'gold', 'oil', 'food'])
    if (S.prov[pid].rich[res] >= 2 && (by !== host || !can(S, host, 'tender', { pid, res }))) return { pid, res };
};
function deal(S) {
  const at = site(S);
  assert.ok(act(S, S.player, 'tender', at).offers >= 1);
  const bid = invest.bidsFor(S, S.player)[0];
  assert.ok(act(S, S.player, 'acceptBid', { bid: bid.id }).ok);
  return S.sites.at(-1);
}
// an own company of `by` offers on a province of the player, who accepts
function invade(S, by, cash = 0) {
  const at = site(S, S.player, by), kind = { oil: 'oil', steel: 'mining', gold: 'mining', food: 'farming' }[at.res];
  S.nat[by].res.gold = 1e6;
  const { co } = act(S, by, 'foundCompany', { name: 'Test Concern', kind });
  assert.ok(act(S, by, 'offerSite', { co, ...at, share: 0.3, cash }).pending);
  assert.ok(S.nat[S.player].inbox.some(m => m.text.includes('Test Concern')), 'warned of the offer');
  assert.ok(act(S, S.player, 'acceptBid', { bid: invest.bidsFor(S, S.player)[0].id }).ok);
  return S.sites.at(-1);
}
const hours = (S, n) => { for (let i = 0; i < n * H; i++) { S.t++; invest.tick(S); } };

test('companies are invented, unique and at home in real codes', () => {
  const S = newGame(), C = invest.COMPANIES;
  assert.ok(C.length >= 20 && new Set(C.map(c => c.id)).size === C.length);
  for (const c of C) assert.ok(S.nat[c.home], c.id);
});

test('negotiation always ends and never goes against the player', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const S = newGame('COD', seed), at = site(S);
    act(S, 'COD', 'tender', at);
    const { id } = invest.bidsFor(S, 'COD')[0];
    let turns = 0;
    for (;;) {
      const b = invest.bidsFor(S, 'COD').find(x => x.id === id);
      if (!b) break;
      const before = b.share, r = act(S, 'COD', 'counterBid', { bid: id, share: Math.max(INVEST.min, before - 0.03) });
      if (!r.ok) break;
      if (!r.walked) assert.ok(r.share <= before + 1e-9 && r.share >= INVEST.min);
      assert.ok(++turns <= INVEST.rounds);
    }
    assert.ok(can(S, 'COD', 'tender', at), 'cannot ask again straight away');
  }
});

test('hidden limits are not in the state and bad input is refused', () => {
  const S = newGame(), at = site(S);
  act(S, 'COD', 'tender', at);
  for (const b of S.bids) assert.deepEqual(Object.keys(b).filter(k => /floor|limit|reserve/i.test(k)), []);
  for (const bad of [0, 0.99, NaN, undefined]) assert.ok(can(S, 'COD', 'counterBid', { bid: S.bids[0].id, share: bad }), String(bad));
  assert.ok(can(S, 'USA', 'acceptBid', { bid: S.bids[0].id }), 'someone else cannot take the offer');
  assert.ok(can(S, 'COD', 'foundCompany', { name: '<>', kind: 'oil' }));
});

test('no money is created: company cut plus kept equals the extra output', () => {
  const S = newGame(), s = deal(S);
  const x = invest.siteExtra(S, s.pid), boosted = economy.output(S, s.pid).res[s.res];
  S.sites = [];
  const bare = economy.output(S, s.pid).res[s.res];
  assert.ok(x.extra > 0);
  assert.ok(Math.abs(boosted - bare - x.extra) < 1e-6 * boosted);
  assert.ok(Math.abs(x.cut + x.kept - x.extra) < 1e-9);
});

test('nationalising repays an early advance and drives companies off, so there is no money loop', () => {
  const S = newGame(), gold = S.nat.COD.res.gold;
  const s = deal(S), boost = s.boost;
  assert.ok(act(S, 'COD', 'nationalise', { site: s.id }).ok);
  assert.ok(S.nat.COD.res.gold <= gold + 1, 'kept nothing from the advance');
  assert.equal(s.share, 0);
  assert.ok(s.boost < boost && s.boost > 0);
  assert.ok(S.nat.COD.distrust > 20);
  assert.ok(can(S, 'COD', 'nationalise', { site: s.id }));
  assert.ok(can(S, 'COD', 'tender', { pid: s.pid, res: s.res }));

  const T = newGame();
  T.nat.COD.res.gold = 100;
  const own = invade(T, 'USA', 500), theirs = T.nat.USA.res.gold;
  assert.ok(act(T, 'COD', 'nationalise', { site: own.id }).ok);
  assert.ok(T.nat.COD.res.gold <= 101);
  assert.ok(T.nat.USA.res.gold <= theirs + 500, "gets back its own advance, no more");
});

test('war stops a site, a conqueror inherits it, rebels end it', () => {
  const S = newGame(), s = deal(S);
  S.wars.push({ id: S.nextId++, a: 'COD', b: s.home, t: S.t });
  assert.equal(invest.siteFactor(S, s.pid), null);
  S.wars.pop();
  state.setOwner(S, s.pid, 'AGO');
  assert.equal(invest.siteFactor(S, s.pid), null, 'occupied');
  S.prov[s.pid].occUntil = 0;
  assert.ok(invest.siteFactor(S, s.pid));
  assert.deepEqual(invest.sitesIn(S, 'AGO').map(x => x.id), [s.id]);
  state.setOwner(S, s.pid, null);
  S.t = 6; step(S);
  assert.equal(S.sites.length, 0);
});

test('a host accepts, counters or rejects with a reason, and a vanished one leaves no site', () => {
  const S = newGame('FRA'), at = site(S, 'COD', 'USA');
  S.nat.USA.res.gold = 1e6;
  const { co } = act(S, 'USA', 'foundCompany', { name: 'Test Concern', kind: { oil: 'oil', food: 'farming' }[at.res] || 'mining' });
  S.rel['COD|USA'] = { v: 40, g: [] };
  const greedy = act(S, 'USA', 'offerSite', { co, ...at, share: 0.6 });
  assert.equal(greedy.answer, 'reject');
  assert.ok(greedy.why);
  S.invCd = {};
  assert.equal(act(S, 'USA', 'offerSite', { co, ...at, share: 0.15 }).answer, 'accept');
  state.removeNation(S, 'COD');
  S.t = 6; step(S);
  assert.equal(S.sites.filter(x => x.home === 'USA' && x.pid === at.pid).length, 0);
});

const ruin = (S, nid) => { for (const id of state.provsOf(S, nid)) Object.assign(S.prov[id], { edu: 25, stab: 20, mood: 60 }); };
function climb(seed, host, prepare, until) {
  const S = newGame(host, seed);
  prepare?.(S);
  const s = invade(S, 'USA');
  for (let h = 0; h < 24 * 20 && s.step < until && S.sites.includes(s); h++) {
    hours(S, 1);
    S.nat.USA.res.gold = 1e6;
    if (can(S, 'USA', 'raiseStep', { site: s.id }) === null) act(S, 'USA', 'raiseStep', { site: s.id });
  }
  return { S, s, days: S.t / DAY };
}

test('a strong, schooled host cannot be taken this way', () => {
  const { S, s } = climb(5, 'JPN', null, 4);
  assert.equal(s.step, 1);
  assert.ok(!S.puppets.JPN);
});

test('a weak host can be taken, but it takes days, warns them and can be stopped', () => {
  let won = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const { S, s, days } = climb(seed, 'COD', S => ruin(S, 'COD'), 4);
    if (s.step < 4) continue;
    won++;
    assert.ok(days > 3, String(days));
    assert.equal(S.puppets.COD, 'USA');
    assert.ok(S.nat.COD.inbox.filter(m => m.kind === 'alarm').length >= 3);
    assert.ok(can(S, 'COD', 'nationalise', { site: s.id }), 'too late to expel');
  }
  assert.ok(won > 0, 'never succeeded');
  const { S, s } = climb(1, 'COD', S => ruin(S, 'COD'), 3);
  S.nat.COD.res.gold = 1e5;
  assert.ok(act(S, 'COD', 'nationalise', { site: s.id }).ok);
  assert.ok(can(S, 'USA', 'raiseStep', { site: s.id }));
});

test('education moves slowly, faster with a school, and falls with damage', () => {
  const S = newGame(), [a, b] = state.provsOf(S, 'COD');
  const start = S.prov[a].edu;
  S.prov[a].b.school = 5;
  S.prov[b].dmg = 80;
  const run = days => { for (let i = 0; i < days * DAY; i++) { S.t++; invest.eduTick(S); } };
  run(1);
  assert.ok(S.prov[a].edu - start > 0.4 && S.prov[a].edu - start <= 1.21, String(S.prov[a].edu - start));
  assert.ok(S.prov[b].edu < S.prov[b].edu0);
  run(40);
  assert.ok(S.prov[a].edu >= start + 19.9 && S.prov[a].edu <= 100);
});

test('the AI uses it, the same seed gives the same result and the state stays plain JSON', () => {
  const play = () => {
    const S = newGame('FRA', 9);
    let did = 0;
    for (let d = 0; d < 4; d++) for (const nid of S.order) { S.t += 2; if (invest.aiInvest(S, nid)) did++; invest.tick(S); }
    return { S, did };
  };
  const a = play(), b = play();
  assert.ok(a.did > 10 && a.S.sites.length > 0, `${a.did} ${a.S.sites.length}`);
  assert.ok(a.S.firms.length > 0, 'no AI company founded');
  for (const k of ['sites', 'bids', 'firms']) assert.deepEqual(a.S[k], b.S[k], k);
  for (const k of ['sites', 'bids', 'firms', 'invCd', 'prov']) assert.deepEqual(plain(a.S[k]), a.S[k], k);
});

test('average cost stays under 0.05 ms a step', () => {
  const S = newGame('FRA');
  for (let i = 0; i < 3; i++) for (const nid of S.order) invest.aiInvest(S, nid);
  const n = 3 * DAY, from = performance.now();
  for (let i = 0; i < n; i++) { S.t++; invest.tick(S); }
  const each = (performance.now() - from) / n;
  assert.ok(each < 0.05, each.toFixed(4) + ' ms');
});
