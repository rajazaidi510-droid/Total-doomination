import test from 'node:test';
import assert from 'node:assert/strict';
import { state, game, economy, build, research, market, nation, newGame, run, rich, config, P } from './core_fix.mjs';

const { act } = game, { RES, H, DAY } = config;
const due = S => (S.t + 1 - S.order.indexOf('MID')) % 10 === 0; // the player settles on this step

test('income() is exactly what gets applied, over 24 game hours', () => {
  const S = newGame(), n = S.nat.MID;
  rich(S, 'MID', 800);
  S.prov.MID_B.dmg = 20;
  n.tradeInc = { gold: 12.3, food: -7.7 };
  act(S, 'MID', 'loan', { amt: 400 });
  act(S, 'MID', 'build', { pid: 'MID_A', b: 'farm' });
  act(S, 'MID', 'recruit', { pid: 'MID_A', u: 'inf', n: 30 });
  run(S, 120); // let the orders finish so nothing else touches the treasury
  n.decT = 1e9; n.decision = null;
  let settlements = 0;
  for (let i = 0; i < DAY; i++) {
    if (!due(S)) { const before = { ...n.res }; game.step(S); assert.deepEqual(n.res, before); continue; }
    const inc = economy.income(S, 'MID'), cap = economy.caps(S, 'MID'), before = { ...n.res };
    game.step(S);
    settlements++;
    for (const r of RES) {
      const d = inc.net[r] / 6;
      const want = Math.max(0, d > 0 ? Math.min(before[r] + d, Math.max(cap[r], before[r])) : before[r] + d);
      assert.ok(Math.abs(n.res[r] - want) < 1e-9, `t=${S.t} ${r}: ${n.res[r]} != ${want}`);
      assert.ok(Math.abs(inc.net[r] - (inc.prod[r] - inc.upkeep[r])) < 0.051);
    }
    assert.ok(inc.upkeep.gold > 0 && inc.upkeep.food > 0);
  }
  assert.equal(settlements, 144);
  assert.equal(S.prov.MID_B.dmg, 0);
});

test('full stores stop production but never destroy stock', () => {
  const S = newGame();
  rich(S, 'MID', 1e6);
  run(S, 30);
  assert.equal(S.nat.MID.res.gold, 1e6);
});

test('orders do not reset resources, and the next level shows the new price', () => {
  const S = newGame(), n = S.nat.MID;
  rich(S, 'MID', 3000);
  const c1 = build.cost(S, 'MID', 'build', 'fortress', build.nextLevel(S, 'MID_A', 'fortress'));
  assert.ok(act(S, 'MID', 'build', { pid: 'MID_A', b: 'fortress' }).ok);
  assert.equal(n.res.gold, 3000 - c1.gold);
  assert.equal(n.res.steel, 3000 - c1.steel);
  const c2 = build.cost(S, 'MID', 'build', 'fortress', build.nextLevel(S, 'MID_A', 'fortress'));
  assert.ok(c2.gold > c1.gold);
  run(S, 1);
  assert.ok(n.res.gold > 0);
});

test('strict queue: nothing jumps ahead, pay on start, exact refunds', () => {
  const S = newGame(), n = S.nat.MID, res = n.res;
  rich(S, 'MID', 0);
  const order = (pid, b) => assert.ok(act(S, 'MID', 'build', { pid, b }).ok);
  order('MID_A', 'research'); // 150 gold
  order('MID_B', 'farm');     // 75 gold, must not overtake
  res.gold = 100; res.steel = 100;
  run(S, 1);
  assert.equal(S.prov.MID_B.q[0].start, null);
  res.gold = 500; res.steel = 500;
  run(S, 1);
  assert.ok(S.prov.MID_A.q[0].start !== null && S.prov.MID_B.q[0].start !== null);

  const paid = { ...S.prov.MID_A.q[0].paid }, had = { ...res };
  assert.ok(act(S, 'MID', 'cancelBuild', { pid: 'MID_A', i: 0 }).ok);
  for (const r of RES) assert.equal(res[r], had[r] + (paid[r] || 0), r);

  // recruiting: same rule, and the refund is what was paid even if prices changed since
  rich(S, 'MID', 100);
  assert.ok(act(S, 'MID', 'recruit', { pid: 'MID_A', u: 'inf', n: 40 }).ok); // 480 gold
  assert.ok(act(S, 'MID', 'recruit', { pid: 'MID_B', u: 'inf', n: 1 }).ok);
  assert.equal(S.prov.MID_B.rq[0].start, null);
  rich(S, 'MID', 5000);
  run(S, 1);
  const p2 = { ...S.prov.MID_A.rq[0].paid }, had2 = { ...res };
  n.techs.push('warecon');
  assert.ok(act(S, 'MID', 'cancelRecruit', { pid: 'MID_A', i: 0 }).ok);
  for (const r of RES) assert.equal(res[r], had2[r] + (p2[r] || 0), r);
});

test('queue limits: slots, two buildings a province, ten orders, five batches, cancelled levels renumber', () => {
  const S = newGame();
  rich(S, 'MID');
  for (const b of ['farm', 'mine', 'infra', 'farm']) assert.ok(act(S, 'MID', 'build', { pid: 'MID_A', b }).ok);
  const active = () => build.buildQueue(S, 'MID').filter(x => x.it.start !== null).length;
  assert.equal(build.slots(S, 'MID'), 2);
  assert.equal(active(), 2);
  const [f1, , , f2] = S.prov.MID_A.q;
  assert.equal(f2.lvl, f1.lvl + 1);
  act(S, 'MID', 'cancelBuild', { pid: 'MID_A', i: 0 });
  assert.equal(f2.lvl, f1.lvl);
  for (let i = 0; i < 7; i++) assert.ok(act(S, 'MID', 'build', { pid: 'MID_B', b: 'barracks' }).ok);
  assert.match(game.can(S, 'MID', 'build', { pid: 'MID_B', b: 'farm' }), /queue is full/);
  for (let i = 0; i < 5; i++) assert.ok(act(S, 'MID', 'recruit', { pid: 'MID_A', u: 'inf', n: 1 }).ok);
  assert.match(game.can(S, 'MID', 'recruit', { pid: 'MID_A', u: 'inf', n: 1 }), /batches/);
  const inf = S.prov.MID_A.units.inf;
  run(S, 600);
  assert.equal(S.prov.MID_A.units.inf, inf + 5);
  assert.equal(S.prov.MID_A.q.length, 0);
});

test('market: no profitable round trip, splitting does not help, one order cannot crash the price', () => {
  const S = newGame(), r = S.nat.MID.res;
  for (const res of config.TRADABLE) {
    rich(S, 'MID', 0); r.gold = 1e7;
    const n = Math.min(market.maxOrder(S, res), Math.floor(economy.caps(S, 'MID')[res]));
    assert.ok(act(S, 'MID', 'trade', { res, n, side: 'buy' }).ok);
    assert.ok(act(S, 'MID', 'trade', { res, n, side: 'sell' }).ok);
    assert.ok(r.gold < 1e7, res);
    assert.ok(Math.abs(S.market.price[res] - config.MARKET.base[res]) < 1e-9);
    // sell first, then buy back
    r[res] = n; const g = r.gold;
    act(S, 'MID', 'trade', { res, n, side: 'sell' });
    act(S, 'MID', 'trade', { res, n, side: 'buy' });
    assert.ok(r.gold < g && r[res] === n, res);
    // in pieces, with recovery in between
    rich(S, 'MID', 0); r.gold = 1e7;
    for (let i = 0; i < 4; i++) { act(S, 'MID', 'trade', { res, n: Math.floor(n / 4), side: 'buy' }); run(S, 30); r.gold = Math.max(r.gold, 0); }
    const spent = 1e7;
    const mid = r.gold;
    r[res] = Math.floor(n / 4) * 4;
    run(S, 600);
    const before = r.gold;
    for (let i = 0; i < 4; i++) act(S, 'MID', 'trade', { res, n: Math.floor(n / 4), side: 'sell' });
    assert.ok(r.gold - before < spent - mid + (before - mid), res);
  }
  assert.match(game.can(S, 'MID', 'trade', { res: 'food', n: market.maxOrder(S, 'food') + 1, side: 'sell' }), /in one order/);
  assert.ok(market.maxOrder(S, 'food') <= 0.2 * market.depth(S, 'food'));
  S.market.price.food = 3;
  run(S, DAY);
  assert.ok(S.market.price.food < 1.1);
  assert.equal(S.market.hist.at(-1).t, Math.floor(S.t / 60) * 60);
  assert.ok(S.market.hist.length <= 168);
});

test('loans: a one-off spike barely moves the limit, unpaid interest is kept', () => {
  const S = newGame(), n = S.nat.MID;
  run(S, 2 * H);
  const limit = market.loanLimit(S, 'MID');
  S.prov.MID_A.size *= 20; // one very good hour
  run(S, H);
  assert.ok(market.loanLimit(S, 'MID') < limit * 2);
  S.prov.MID_A.size /= 20;
  assert.ok(act(S, 'MID', 'loan', { amt: market.loanLimit(S, 'MID') }).ok);
  assert.match(game.can(S, 'MID', 'loan', { amt: 1 }), /hours/);
  const principal = n.debt.amt;
  n.tradeInc = { gold: -1e6 };
  n.res.gold = 0;
  run(S, DAY);
  const hourly = principal * n.debt.rate / 24;
  assert.ok(n.debt.due > 23 * hourly && n.debt.due < 27 * hourly, `${n.debt.due} vs ${hourly}`);
  n.tradeInc = {};
  n.res.gold = 1e6;
  const total = market.owed(S, 'MID');
  assert.ok(act(S, 'MID', 'repay', { amt: 100 }).ok);
  assert.equal(market.owed(S, 'MID'), total - 100);
  assert.ok(act(S, 'MID', 'repay', { amt: 1e6 }).ok);
  assert.equal(n.debt, null);
});

test('research: pay on start, queued tech waits for money, caches follow changes', () => {
  const S = newGame(), n = S.nat.MID;
  rich(S, 'MID', 5000);
  n.techs = [];
  assert.ok(act(S, 'MID', 'research', { id: 'drill' }).ok);
  assert.ok(act(S, 'MID', 'research', { id: 'ballistics' }).ok);
  assert.equal(n.res.gold, 4500);
  n.res.gold = 0; n.tradeInc = { gold: -1e6 };
  run(S, 120);
  assert.ok(n.techs.includes('drill'));
  assert.equal(n.rq, 'ballistics');
  assert.equal(research.fx(S, 'MID', 'att'), 0.1);
  n.tradeInc = {};
  n.res.gold = 1000; n.res.steel = 1000;
  run(S, 1);
  assert.equal(n.rs.id, 'ballistics');
  const had = { ...n.res }, paid = n.rs.paid;
  assert.ok(act(S, 'MID', 'cancelResearch').ok);
  assert.equal(n.res.gold, had.gold + paid.gold);
  n.groups.military = 90;
  assert.ok(Math.abs(research.fx(S, 'MID', 'att') - 0.18) < 1e-9);
  n.mods.push({ name: 'x', k: 'att', v: 0.5, until: S.t + 1 });
  assert.ok(Math.abs(research.fx(S, 'MID', 'att') - 0.68) < 1e-9);
  run(S, 120);
  assert.equal(n.mods.length, 0);
  assert.ok(Math.abs(research.fx(S, 'MID', 'att') - 0.18) < 0.09);
});

test('famine thins the garrison, unhappiness lowers stability, supply cuts and recovers', () => {
  const S = newGame(), n = S.nat.MID;
  n.tradeInc = { food: -1e6 };
  n.res.food = 0;
  const inf = S.prov.MID_A.units.inf;
  run(S, 12 * H);
  assert.ok(n.famine && S.prov.MID_A.units.inf < inf && S.prov.MID_A.stab < 55);
  n.tradeInc = {};

  // SUP holds S01 with MID in between: no land route from the capital, no ports, no navy
  S.nat.SUP.techs = S.nat.SUP.techs.filter(t => t !== 'naval');
  state.setOwner(S, 'S01', 'SUP');
  S.prov.S01.b.port = 0;
  run(S, 20);
  assert.equal(S.prov.S01.supplied, false);
  assert.ok(economy.output(S, 'S01').factors.some(f => f.name === 'Cut off from supply'));
  S.blocs.B = { id: 'B', type: 'defence', members: ['SUP', 'MID'] };
  run(S, 20);
  assert.equal(S.prov.S01.supplied, true);
  delete S.blocs.B;
  S.links.push({ a: 'SUP_A', b: 'S01', kind: 'sea', km: 100 });
  run(S, 20);
  assert.equal(S.prov.S01.supplied, true);
});

test('output names damage, smog, water and valuable land', () => {
  const S = newGame(), p = S.prov.SUP_C;
  Object.assign(p, { dmg: 30, smog: 40 });
  globalThis.__water = 0.8;
  const names = economy.output(S, 'SUP_C').factors.map(f => f.name);
  globalThis.__water = 1;
  for (const x of ['War damage', 'Smog', 'Smog (manpower)', 'Water supply (food)', 'Oil fields (oil)', 'Chip plants (gold)', 'Valuable land (influence)']) assert.ok(names.includes(x), x);
  assert.ok(research.chips(S, 'SUP') > 0);
  assert.ok(build.cost(S, 'SUP', 'unit', 'tank', 100).gold < 5100);
});

test('policies cost influence, shift the groups and are capped', () => {
  const S = newGame(), n = S.nat.MID;
  rich(S, 'MID', 100);
  assert.ok(act(S, 'MID', 'policy', { id: 'subsidies', on: true }).ok);
  assert.ok(act(S, 'MID', 'policy', { id: 'lowtax', on: true }).ok);
  assert.match(game.can(S, 'MID', 'policy', { id: 'hightax', on: true }), /at once/);
  assert.equal(n.res.influence, 60);
  assert.equal(n.groups.farmers, 62);
  run(S, DAY);
  assert.ok(n.groups.farmers > 70);
  assert.ok(act(S, 'MID', 'policy', { id: 'lowtax', on: false }).ok);
});

test('decisions: 25 or more, the default is free, every choice applies and shows what it charges', () => {
  const list = nation.DECISIONS;
  assert.ok(list.length >= 25);
  assert.equal(new Set(list.map(d => d.id)).size, list.length);
  for (const d of list) {
    assert.ok(d.choices.length >= 2 && d.choices.length <= 3, d.id);
    assert.ok(!d.choices.at(-1).cost, `${d.id}: the unanswered default must be free`);
    assert.ok(!JSON.stringify(d).includes('\u2014'), d.id);
    for (let i = 0; i < d.choices.length; i++) {
      const S = newGame(), n = S.nat.MID;
      rich(S, 'MID', 2000);
      nation.offerDecision(S, 'MID', d.id);
      const view = nation.decisionView(S, 'MID');
      assert.ok(!view.text.includes('{p}') && view.choices[i].hint);
      assert.ok(act(S, 'MID', 'decide', { choice: i }).ok, d.id);
      assert.equal(n.decision, null);
      for (const [, v, r] of view.choices[i].hint.matchAll(/(?:^|, )([+-]\d+) (gold|food|steel|oil|manpower|influence)(?=,|$)/g)) assert.equal(n.res[r], 2000 + +v, `${d.id} ${r}`);
    }
  }
  const S = newGame();
  run(S, 3 * DAY);
  assert.ok(S.nat.MID.inbox.some(m => m.kind === 'decision'));
});

test('abandon and moveCapital', () => {
  const S = newGame();
  rich(S, 'MID', 2000);
  act(S, 'MID', 'build', { pid: 'MID_B', b: 'farm' });
  assert.match(game.can(S, 'MID', 'abandon', { pid: 'MID_B' }), /troops/);
  assert.ok(act(S, 'MID', 'disband', { pid: 'MID_B', units: { ...S.prov.MID_B.units } }).ok);
  assert.ok(act(S, 'MID', 'abandon', { pid: 'MID_B' }).ok);
  assert.equal(S.prov.MID_B.own, null);
  assert.ok(S.prov.MID_B.units.inf > 0);
  assert.match(game.can(S, 'MID', 'abandon', { pid: 'MID_A' }), /capital/);
  state.setOwner(S, 'MID_B', 'MID');
  S.prov.MID_B.occUntil = 0;
  assert.ok(act(S, 'MID', 'moveCapital', { pid: 'MID_B' }).ok);
  assert.equal(S.nat.MID.cap, 'MID_B');
});

test('tolls are explained on the income screen without being counted twice', () => {
  const S = newGame();
  S.nat.MID.tradeInc = { gold: 90 };
  const before = economy.income(S, 'MID');
  globalThis.__tolls = { earned: 40, factor: 0.5 };
  const after = economy.income(S, 'MID');
  globalThis.__tolls = undefined;
  assert.equal(after.net.gold, before.net.gold);
  assert.deepEqual(after.lines.filter(l => /toll/i.test(l.name)).map(l => l.v), [40, -50]);
});

test('resource and geography ratings change output, and poor land starts with imports it can pay for', async () => {
  const S = newGame(), pid = 'MID_A';
  const out = () => economy.output(S, pid).res;
  const base = out();
  S.prov[pid].rich.oil = 5;
  assert.ok(Math.abs(out().oil / base.oil - 1.5) < 1e-9);
  S.prov[pid].rich.oil = 0;
  assert.ok(Math.abs(out().oil / base.oil - 0.6) < 1e-9);
  S.prov[pid].geo = 5;
  assert.ok(out().gold > base.gold && economy.output(S, pid).factors.some(f => f.name === 'Geography (gold)'));
  S.prov[pid].rich.food = 0;
  state.scaleStart(S, 'MID', { econ: 5, mil: 40, dev: 2 });
  const inc = economy.income(S, 'MID');
  assert.ok(S.nat.MID.contracts.food > 0 && S.nat.MID.contracts.gold < 0);
  assert.ok(inc.lines.some(l => l.name === 'Import contracts' && l.res === 'food'));
  for (const r of ['gold', 'food', 'oil']) assert.ok(inc.net[r] >= 0, `${r} ${inc.net[r]}`);
});

test('education raises gold and speeds research; a foreign site lifts output and its share is listed', () => {
  const S = newGame(), p = S.prov.MID_A;
  p.edu = 0;
  const poor = economy.output(S, 'MID_A').res.gold, slow = research.researchMinutes(S, 'MID', 'armour');
  p.edu = S.prov.MID_B.edu = 100;
  assert.ok(Math.abs(economy.output(S, 'MID_A').res.gold / poor - 1.5 / 0.65) < 1e-9);
  assert.ok(research.researchMinutes(S, 'MID', 'armour') < slow);
  const before = economy.income(S, 'MID');
  globalThis.__site = { pid: 'MID_A', res: 'steel', mult: 1.5, share: 0.3 };
  const after = economy.income(S, 'MID');
  globalThis.__site = undefined;
  const line = after.lines.find(l => l.name.startsWith('Foreign'));
  const extra = after.prod.steel - before.prod.steel;
  assert.ok(Math.abs(-line.v - extra * 0.3) < 0.11, `${line.v} vs ${extra}`);
  assert.ok(after.net.steel > before.net.steel);
});
