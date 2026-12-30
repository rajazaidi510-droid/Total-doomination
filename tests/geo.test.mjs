import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from '../src/map/data.js';
await loadMap();
const { newGame, removeNation, createNation, provsOf } = await import('../src/core/state.js');
const geo = await import('../src/sim/geo.js');
const trade = await import('../src/sim/trade.js');
const blocs = await import('../src/sim/blocs.js');
const disputes = await import('../src/sim/disputes.js');
const passages = await import('../src/sim/passages.js');

const fresh = (player = 'PAK', seed = 1) => newGame({ seed, player });
const run = (S, min) => { for (let i = 0; i < min; i++) { S.t++; trade.tick(S); blocs.tick(S); geo.tick(S); disputes.tick(S); } };
const rich = (S, nid) => Object.assign(S.nat[nid].res, { gold: 100000, influence: 10000, steel: 10000 });
const MOD = { geo, trade, blocs, disputes };
const act = (S, mod, nid, name, args) => { const why = MOD[mod].checks[name](S, nid, args); assert.equal(why, null, `${name}: ${why}`); return MOD[mod].actions[name](S, nid, args); };
const HARD = ['tariff', 'sanction', 'embargo', 'join'];

test('a superpower hears noise from a small state, a small state gets punished by a superpower', () => {
  const S = fresh();
  S.t = 2000; // past new nation protection
  const down = geo.consequences(S, 'USA', 'declareWar', { nid: 'CUB' });
  assert.equal(down.leverage.level, 'high');
  assert.ok(!down.all.find(x => x.nid === 'CUB' && HARD.includes(x.reaction)), 'Cuba cannot punish the USA');
  const up = geo.consequences(S, 'CUB', 'declareWar', { nid: 'USA' });
  assert.equal(up.leverage.level, 'low');
  assert.ok(up.all.some(x => x.nid === 'USA' && ['sanction', 'embargo'].includes(x.reaction)), JSON.stringify(up.all.filter(x => x.nid === 'USA')));
  assert.ok((up.totals.join || 0) > 5, 'NATO answers');
  assert.ok((down.totals.join || 0) < (up.totals.join || 0));
  for (const x of up.list) assert.doesNotMatch(x.text + x.why, /—|undefined|NaN/);
});

test('India and Pakistan start bitter, over Kashmir, with readable reasons', () => {
  const S = fresh();
  const r = geo.relation(S, 'IND', 'PAK');
  assert.ok(r.v < -40, String(r.v));
  assert.ok(r.reasons.length && r.reasons.every(x => x.text && x.v));
  assert.ok(S.claims.some(c => c.by === 'IND' && c.on === 'PAK_JK'));
});

test('sanctions cut trade on both sides by level and lifting restores it', () => {
  const S = fresh('DEU');
  const v = [0, 1, 2, 3].map(l => trade.tradeValue(S, 'DEU', 'CHN', l));
  assert.ok(v[0] > v[1] && v[1] > v[2] && v[2] >= v[3], v.join());
  const before = [trade.tradeIncome(S, 'DEU'), trade.tradeIncome(S, 'CHN'), trade.tradeValue(S, 'DEU', 'CHN')];
  const d = trade.sanctionDamage(S, 'DEU', 'CHN', 2);
  assert.ok(d.perHour > 0 && d.targetPct >= 0 && d.senderPct >= 0, d.text);
  act(S, 'trade', 'DEU', 'sanction', { on: 'CHN', lvl: 2 });
  assert.ok(trade.tradeIncome(S, 'DEU') < before[0], 'sender pays');
  assert.ok(trade.tradeValue(S, 'DEU', 'CHN') < before[2] / 2);
  act(S, 'trade', 'DEU', 'liftSanction', { on: 'CHN' });
  assert.equal(trade.sanctionLevel(S, 'DEU', 'CHN'), 0);
  assert.ok(trade.tradeValue(S, 'DEU', 'CHN') > before[2] * 0.85);
});

test('neighbours and complementary economies trade more', () => {
  const S = fresh();
  const near = trade.grossValue(S, 'DEU', 'FRA');
  S.nat.FRA.exports = []; S.nat.FRA.imports = []; S.nat.DEU.exports = []; S.nat.DEU.imports = [];
  const plain = trade.grossValue(S, 'DEU', 'FRA');
  S.nat.FRA.exports = ['food']; S.nat.DEU.imports = ['food'];
  assert.ok(trade.grossValue(S, 'DEU', 'FRA') > plain);
  S.nat.NZL.gdp = S.nat.FRA.gdp;
  assert.ok(near > trade.grossValue(S, 'DEU', 'NZL') * 2);
});

test('far off small states do not deal with each other', () => {
  const S = fresh();
  assert.equal(geo.isRelevant(S, 'MOZ', 'PNG'), false);
  assert.match(trade.dealEval(S, 'MOZ', 'PNG', 'free').why, /too far/);
  assert.ok(geo.relevant(S, 'PAK').includes('IND') && geo.relevant(S, 'PAK').includes('USA'));
});

test('haggling: a close offer gets a counter that is then accepted', () => {
  const S = fresh();
  rich(S, 'PAK'); S.nat.CHN.res.oil = 1000;
  let e = trade.dealEval(S, 'PAK', 'CHN', 'goods', { gold: 30 }, { oil: 10 });
  assert.ok(!e.yes && e.counter, JSON.stringify(e));
  e = trade.dealEval(S, 'PAK', 'CHN', 'goods', e.counter.give, e.counter.get);
  assert.ok(e.yes, e.why);
  act(S, 'trade', 'PAK', 'propose', { to: 'CHN', kind: 'goods', give: { gold: 60 }, get: { oil: 10 } });
  run(S, 120);
  assert.ok(trade.dealFlow(S, 'PAK').oil >= 10);
  assert.ok(S.nat.CHN.res.oil < 1000, 'the oil really left');
});

test('veto, bloc votes and defence calls', () => {
  const S = fresh();
  rich(S, 'UKR');
  act(S, 'blocs', 'UKR', 'proposeVote', { body: 'UN', kind: 'sanction', on: 'RUS' });
  const t = blocs.tally(S, S.votes.at(-1));
  assert.ok(t.veto.includes('RUS') && !t.pass);
  assert.ok(t.yes.length > 20);
  const d = blocs.defenders(S, 'RUS', 'POL');
  assert.ok(d.includes('USA') && d.includes('DEU'), d.join());
  assert.ok(!d.includes('RUS') && !d.includes('CHN'));
  rich(S, 'PAK');
  const { id } = act(S, 'blocs', 'PAK', 'foundBloc', { name: 'Indus Pact', type: 'defence' });
  act(S, 'blocs', 'PAK', 'inviteBloc', { bloc: id, nid: 'TUR' });
  assert.ok(S.nat.PAK.blocs.includes(id));
  if (S.blocs[id].members.length > 1) act(S, 'blocs', 'PAK', 'leaveBloc', { bloc: id });
  assert.ok(!S.nat.TUR.blocs.includes(id) || S.blocs[id]);
});

test('a refused demand climbs the ladder no higher than leverage allows, and friends can stop it', () => {
  const S = fresh('CUB');
  rich(S, 'USA');
  act(S, 'geo', 'USA', 'demand', { to: 'CUB', want: { type: 'basing' } });
  const d = S.demands.at(-1);
  act(S, 'geo', 'CUB', 'answerDemand', { id: d.id, how: 'refuse' });
  const max = geo.maxRung(S, d);
  assert.ok(max >= 3, String(max));
  run(S, 60 * 6 * 8);
  assert.ok(d.heat <= max && d.heat >= 2, `${d.heat}/${max} ${d.state}`);
  assert.ok(trade.sanctionLevel(S, 'USA', 'CUB') >= 2);

  const T = fresh('LVA');
  rich(T, 'RUS');
  act(T, 'geo', 'RUS', 'demand', { to: 'LVA', want: { type: 'money', gold: 100 } });
  const e = T.demands.at(-1);
  act(T, 'geo', 'LVA', 'answerDemand', { id: e.id, how: 'backing' });
  assert.ok(e.backers.length > 3);
  assert.equal(e.state, 'dropped');
  assert.ok(geo.leverage(T, 'RUS', 'LVA') < 1);
});

test('the forecast is what really happens', () => {
  for (const [a, b] of [['CUB', 'USA'], ['IND', 'PAK'], ['USA', 'IRN']]) {
    const S = fresh('NZL', 7);
    const c = geo.consequences(S, a, 'declareWar', { nid: b });
    S.wars.push({ id: 'W1', a, b, t: 0 });
    geo.hostile(S, a, b, 'war');
    const queued = new Set(S.react.map(x => `${x.by}:${x.r}`));
    const told = c.all.filter(x => x.reaction !== 'join' && x.reaction !== 'complain');
    for (const x of told) if (x.certainty === 1) assert.ok(queued.has(`${x.nid}:${x.reaction}`), `${a}>${b} missing ${x.nid} ${x.reaction}`);
    const ok = new Set(told.map(x => `${x.nid}:${x.reaction}`));
    for (const q of queued) assert.ok(ok.has(q), `${a}>${b} surprise ${q}`);
    assert.deepEqual(geo.hostile(S, a, b, 'war'), [], 'never twice');
  }
});

test('a dead nation leaves no dangling references', () => {
  const S = fresh();
  rich(S, 'USA');
  act(S, 'geo', 'USA', 'demand', { to: 'CUB', want: { type: 'money', gold: 10 } });
  geo.hostile(S, 'USA', 'CUB', 'war');
  assert.ok(removeNation(S, 'CUB'));
  run(S, 120);
  run(S, 240);
  const { news, chron, nat, stats, ...rest } = S;
  for (const k of ['rel', 'deals', 'sanctions', 'demands', 'blocs', 'guar', 'react', 'rivals', 'claims', 'ties', 'disputes']) assert.doesNotMatch(JSON.stringify(rest[k]), /"CUB"|CUB\||\|CUB/, k);
});

test('a new country gets relations from its parent and needs recognition', () => {
  const S = fresh();
  const pid = provsOf(S, 'ESP').find(p => p !== S.nat.ESP.cap);
  const id = createNation(S, { name: 'Testland', provs: [pid], from: 'ESP' });
  run(S, 61);
  assert.equal(S.nat[id].from, 'ESP');
  assert.ok(geo.score(S, id, 'ESP') < -20);
  assert.equal(geo.recognises(S, 'FRA', id), false);
  act(S, 'geo', 'FRA', 'recognise', { nid: id });
  assert.equal(geo.recognises(S, 'FRA', id), true);
});

test('no settlement of a quarrel over islands or waters ever hands over a province', () => {
  const S = fresh();
  const proxies = S.disputes.filter(d => d.proxy);
  assert.ok(proxies.length > 3);
  const owners = () => JSON.stringify(Object.entries(S.prov).map(([k, p]) => [k, p.own, p.core]));
  const before = owners();
  for (const d of proxies) {
    const c = d.claimants[0], pid = d.provs[0];
    if (pid) {
      assert.equal(S.claims.some(x => x.by === c && x.on === pid && !disputes.claimable(S, c, pid)), false, d.id);
      if (!disputes.claimable(S, c, pid) && S.prov[pid].own === d.holder) assert.ok(geo.checks.demand(Object.assign(S, {}), c, { to: d.holder, want: { type: 'cede', pid } }), d.id);
    }
    rich(S, c); rich(S, d.holder);
    for (const [a, args] of [['disputeTalks', {}], ['referendum', {}], ['jointControl', {}], ['buyLand', { gold: 90000 }], ['backSeparatists', {}]]) {
      S.t += 24 * 60;
      for (const x of d.claimants) geo.adjust(S, x, d.holder, 200, 'test', 'friends now');
      if (!disputes.checks[a](S, c, { id: d.id, ...args })) disputes.actions[a](S, c, { id: d.id, ...args });
    }
  }
  disputes.tick(S);
  assert.equal(owners(), before);
});

test('sea lanes: toll with a barred country, closed to all, fleets and income', () => {
  const S = fresh('IRN');
  const at = S.t;
  assert.equal(passages.control(S, 'hormuz').nid, 'IRN');
  S.pass.hormuz = { mode: 'toll', toll: 5, banned: ['USA'], t: -999, next: null };
  assert.equal(passages.passageOpen(S, 'USA', 'hormuz'), false, 'barred under a toll');
  assert.equal(passages.passageOpen(S, 'JPN', 'hormuz'), true);
  assert.ok(passages.tollIncome(S, 'IRN') > 0);
  assert.ok(passages.tradeFactor(S, 'USA') < passages.tradeFactor(S, 'BRA') + 1e-9);
  rich(S, 'IRN');
  const args = { id: 'hormuz', mode: 'closed', banned: [] };
  assert.equal(passages.checks.setPassage(S, 'IRN', args), null);
  const c = geo.consequences(S, 'IRN', 'setPassage', args);
  assert.ok(c.all.length && c.passage.text);
  passages.actions.setPassage(S, 'IRN', args);
  assert.equal(S.pass.hormuz.mode, 'toll', 'takes an hour');
  run(S, 61);
  assert.equal(S.pass.hormuz.mode, 'closed');
  assert.equal(passages.passageOpen(S, 'JPN', 'hormuz'), false);
  assert.equal(passages.passageOpen(S, 'IRN', 'hormuz'), true);
  assert.ok(passages.checks.setPassage(S, 'IRN', { id: 'hormuz', mode: 'open' }), 'not again so soon');
  assert.ok(S.t > at);
});

test('water held back cuts the food of the country downstream', () => {
  const S = fresh('PAK');
  const down = disputes.waterTargets(S, 'PAK')[0];
  act(S, 'disputes', 'PAK', 'water', { to: down, mode: 'restrict' });
  assert.ok(disputes.waterFactor(S, down) < 1);
});

test('state stays JSON clean and the same seed gives the same world', () => {
  const play = () => {
    const S = fresh('PAK', 11);
    rich(S, 'USA');
    act(S, 'geo', 'USA', 'demand', { to: 'CUB', want: { type: 'basing' } });
    S.wars.push({ id: 'W9', a: 'IND', b: 'PAK', t: 0 });
    run(S, 60 * 30);
    return S;
  };
  const a = play(), b = play();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
});

test('coups use the shared covert odds, shown before the act, and exposure brings outrage', async () => {
  const mood = await import('../src/sim/unrest.js');
  const S = fresh('USA');
  const c = geo.consequences(S, 'USA', 'coup', { nid: 'VEN' });
  assert.deepEqual(c.odds, mood.covertOdds(S, 'USA', 'VEN', 'coup'));
  let seen = false;
  for (let i = 0; i < 12 && !seen; i++) {
    S.t += 3000; rich(S, 'USA');
    seen = act(S, 'geo', 'USA', 'coup', { nid: 'VEN' }).caught;
  }
  assert.ok(seen);
  assert.ok(S.acted[`coup|USA|VEN|${S.t}`] !== undefined);
});

test('seizing a company site or raising a company step is forecast through the real reaction', () => {
  const S = fresh('NZL', 5);
  const pid = S.nat.COD.cap;
  S.sites = [{ id: 1, co: 'x', name: 'Co', home: 'CHN', pid, res: 'steel', share: 0.3, own: true, step: 3, grip: 90, t: 0 }];
  const seize = geo.consequences(S, 'COD', 'nationalise', { site: 1 });
  geo.hostile(S, 'COD', 'CHN', 'nationalise', { pid });
  const real = new Set(S.react.map(x => `${x.by}:${x.r}`));
  assert.ok(seize.all.length);
  for (const x of seize.all) if (x.certainty === 1 && !['join', 'complain'].includes(x.reaction)) assert.ok(real.has(`${x.nid}:${x.reaction}`), x.nid + x.reaction);
  const rule = geo.consequences(S, 'CHN', 'raiseStep', { site: 1 });
  assert.ok(rule.odds.success > 0 && !rule.ifCaught && rule.all.length);
  S.react = [];
  geo.setPuppet(S, 'COD', 'CHN');
  const after = new Set(S.react.map(x => `${x.by}:${x.r}`)), told = new Set(rule.all.map(x => `${x.nid}:${x.reaction}`));
  for (const q of after) assert.ok(told.has(q), q);
  S.causes = { 'COD|CHN': S.t + 100 };
  assert.equal(geo.consequences(S, 'COD', 'nationalise', { site: 1 }).all.length, 0);
});
