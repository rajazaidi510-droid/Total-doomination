// Resources, upkeep, storage, famine, supply, stability and the settlement clock.
//
// HOOKS for other modules (all read at each settlement, so income() always matches what is applied):
//   nat.tradeInc = {gold?, food?, steel?, oil?, ...}  per hour, may be negative (trade.js owns it)
//   nat.mods.push({name, k, v, until})  adds v to fx key k (gold, food, steel, oil, manpower, influence,
//        prod, stab, att, def, fee, recruitCost, upkeep ...). until = game minute, 0 = until you remove it
//   nat.weary 0..100  already lowers stability and happiness here, do not add it twice
//   prov.dmg 0..100   lowers output, repairs 1 point an hour while the owner can pay (charged as upkeep)
//   prov.mood 0..100  (unrest.js) output uses unrestMod(S,pid).output; mood under 70 costs a little stability
//   prov.smog 0..100  lowers manpower and, less, everything else
//   disputes.waterFactor(S, nid)  food multiplier from who controls the water upstream
//   passages.tollIncome / tradeFactor  explain the toll part of trade on the income screen
//   invest.siteFactor(S, pid) -> {res, mult, share}  foreign-run sites; the company's share leaves as upkeep
//   prov.edu 0..100 raises gold here and speeds research (invest.js grows it)
//   nat.contracts = {food?, oil?, gold?}  standing imports of a resource-poor country (stops under full sanctions)
//   prov.rich {food,steel,oil,gold} 0..5 and prov.geo 1..5  set at newGame, they stay with the land
//   prov.stab / prov.occUntil  push stab down to stir trouble
//   S.links = [{a, b, kind: 'land'|'sea', km}]  extra connections (canals, tunnels) that carry supply
import { RES, ECON, BASE_CAP, DEV_BONUS, UNITS, ADMIN, DIFFICULTY, MARKET } from '../core/config.js';
import { P } from '../map/data.js';
import { provsOf, ownVer, emptyUnits, pidsOf } from '../core/state.js';
import { round1, richMult, eduGold } from '../core/util.js';
import { fx, effects } from './research.js';
import { nationHour } from './nation.js';
import { unrestMod } from './unrest.js';
import * as disputes from './disputes.js';
import * as passages from './passages.js';
import * as trade from './trade.js';
import * as invest from './invest.js';
import { interest, marketTick } from './market.js';

export const stabMult = s => (s >= 70 ? 1 + (s - 70) * 0.003 : 1 - (70 - s) * 0.008);

// valuable land: [resource, bonus per point of w]; every tagged province also gives influence
const VAL = {
  water: [['food', 0.03]], oil: [['oil', 0.15]], gas: [['oil', 0.08], ['gold', 0.01]], strait: [['gold', 0.06]], transit: [['gold', 0.03]],
  port: [['gold', 0.03]], chips: [['gold', 0.05], ['steel', 0.02]], minerals: [['steel', 0.1]], lithium: [['steel', 0.06], ['gold', 0.02]],
  uranium: [['influence', 0.06]], gold: [['gold', 0.06]], grain: [['food', 0.12]], gems: [['gold', 0.04]], heritage: [['influence', 0.1]],
};
const TAG_NAME = { water: 'Headwaters', oil: 'Oil fields', gas: 'Gas fields', strait: 'Strait tolls', transit: 'Transit route', port: 'Great port', chips: 'Chip plants',
  minerals: 'Minerals', lithium: 'Lithium', uranium: 'Uranium', gold: 'Gold mines', grain: 'Breadbasket', gems: 'Gems', heritage: 'Holy and historic sites' };

const RATED = [['food', 'Farmland'], ['steel', 'Ores'], ['oil', 'Oil reserves'], ['gold', 'Precious metals']];

export function adminPenalty(S, nid) {
  const n = S.nat[nid], ids = provsOf(S, nid);
  let infra = 0;
  for (const id of ids) infra += S.prov[id].b.infra;
  const limit = n.home + ADMIN.base + ADMIN.perInfra * Math.max(0, infra - n.homeInfra) + fx(S, nid, 'admin');
  return Math.min(ADMIN.max, Math.max(0, ids.length - limit) * ADMIN.penalty);
}

// everything about the owner that every one of its provinces shares
function context(S, nid) {
  const n = S.nat[nid];
  if (!n) return null;
  const e = effects(S, nid);
  return {
    e, admin: adminPenalty(S, nid), happy: 1 + (n.happy - 60) * 0.002,
    ai: n.ai ? DIFFICULTY[S.difficulty].aiOut : 1, water: disputes.waterFactor?.(S, nid) ?? 1,
  };
}

function yields(S, pid, c, factors, abroad) {
  const p = S.prov[pid], b = p.b, base = ECON[P[pid].eco] || ECON.balanced;
  const note = (name, mult) => { if (factors && mult !== 1) factors.push({ name, mult }); return mult; };
  const all = note('Infrastructure', 1 + 0.06 * b.infra) * note('Development', 1 + DEV_BONUS[p.dev - 1]) *
    note('War damage', 1 - p.dmg * 0.007) * note('Smog', 1 - p.smog * 0.001) *
    (c ? note('Public mood', unrestMod(S, pid).output) * note('Stability', stabMult(p.stab)) * note('Happiness', c.happy) *
      note('Policies and events', Math.max(0, 1 + (c.e.prod || 0))) * note('Occupation', S.t < p.occUntil ? 0.5 : 1) *
      note('Cut off from supply', p.supplied ? 1 : 0.5) * note('Too much to govern', 1 - c.admin) * note('Difficulty', c.ai) : 1);
  const f = k => (c && c.e[k]) || 0;
  const res = {
    gold: note('Trade Centre, Factory, Port (gold)', 1 + 0.2 * b.market + 0.1 * b.factory + 0.1 * b.port) * note('Gold effects', 1 + f('gold') + (P[pid].coast ? f('coastGold') : 0)),
    food: note('Farm (food)', 1 + 0.25 * b.farm) * note('Food effects', 1 + f('food')) * note('Water supply (food)', c ? c.water : 1),
    steel: note('Mine and Factory (steel)', 1 + 0.25 * b.mine + 0.1 * b.factory) * note('Steel effects', 1 + f('steel')),
    oil: note('Refinery (oil)', 1 + 0.25 * b.refinery) * note('Oil effects', 1 + f('oil')),
    manpower: note('Barracks (manpower)', 1 + 0.15 * b.barracks) * note('Manpower effects', 1 + f('manpower')) * note('Smog (manpower)', 1 - p.smog * 0.003),
    influence: note('Influence effects', 1 + f('influence')),
  };
  const val = P[pid].val, bonus = {};
  if (factors) for (const [r, what] of RATED) note(`${what} (${r})`, richMult(p.rich[r]));
  res.food *= richMult(p.rich.food);
  res.steel *= richMult(p.rich.steel);
  res.oil *= richMult(p.rich.oil);
  res.gold *= richMult(p.rich.gold);
  res.gold *= note('Education (gold)', eduGold(p.edu));
  res.gold *= note('Geography (gold)', 1 + 0.04 * (p.geo - 3));
  res.influence *= note('Geography (influence)', 1 + 0.1 * (p.geo - 3));
  if (val) for (const tag of val.tags) for (const [r, per] of VAL[tag] || []) {
    bonus[r] = (bonus[r] || 1) * (factors ? note(`${TAG_NAME[tag]} (${r})`, 1 + per * val.w) : 1 + per * val.w);
  }
  for (const r in res) {
    // influence grows slower than size, or a superpower would buy the whole world's opinion every hour
    const v = r === 'influence' ? base[r] * Math.sqrt(p.size) + b.research + (val ? 0.2 * val.w : 0) : base[r] * p.size;
    res[r] = Math.max(0, v * res[r] * all * (bonus[r] || 1));
  }
  const site = invest.siteFactor?.(S, pid);
  if (site && res[site.res] !== undefined) {
    res[site.res] *= factors ? note(`Foreign-run sites (${site.res})`, site.mult) : site.mult;
    // the company takes its cut of what it added
    if (abroad && site.mult > 1) abroad[site.res] = (abroad[site.res] || 0) + res[site.res] * (1 - 1 / site.mult) * site.share;
  }
  if (factors && b.research) factors.push({ name: 'Research Centre (influence)', add: b.research });
  if (factors && val) factors.push({ name: 'Valuable land (influence)', add: round1(0.2 * val.w) });
  return res;
}

export function output(S, pid) {
  const factors = [], nid = S.prov[pid].own;
  return { res: yields(S, pid, nid && context(S, nid), factors), factors };
}

// every unit a nation pays for, wherever it is: {nid: units}
function fielded(S, want) {
  const out = new Map();
  for (const nid of want) out.set(nid, emptyUnits());
  const add = (nid, units) => {
    const t = out.get(nid);
    if (t && units) for (const k in units) t[k] += units[k];
  };
  for (const nid of want) for (const id of provsOf(S, nid)) add(nid, S.prov[id].units);
  for (const id of pidsOf(S)) { const g = S.prov[id].guests; for (const nid in g) add(nid, g[nid]); }
  for (const id in S.armies) add(S.armies[id].own, S.armies[id].units);
  for (const id in S.battles) {
    const b = S.battles[id];
    add(b.att, b.sides.att);
    for (const e of b.extra || []) add(e.nid, e.units);
  }
  for (const id in S.holds) add(S.holds[id].by, S.holds[id].units);
  return out;
}
export const armyOf = (S, nid) => fielded(S, [nid]).get(nid);

function flows(S, nid, units) {
  const n = S.nat[nid], c = context(S, nid);
  const zero = () => ({ gold: 0, food: 0, steel: 0, oil: 0, manpower: 0, influence: 0 });
  const prod = zero(), upkeep = zero(), abroad = {};
  let landGold = 0, landFood = 0; // what the land itself makes, for storage
  for (const id of provsOf(S, nid)) {
    const y = yields(S, id, c, null, abroad), p = S.prov[id];
    for (const r of RES) prod[r] += y[r];
    landGold += y.gold; landFood += y.food;
    if (p.dmg > 0) { // rebuilding bill, scaled to the province
      const base = ECON[P[id].eco] || ECON.balanced;
      upkeep.gold += 0.1 * base.gold * p.size;
      upkeep.steel += 0.1 * base.steel * p.size;
    }
  }
  const um = Math.max(0, 1 + (c.e.upkeep || 0));
  let heads = 0;
  const army = zero();
  for (const u in units) if (units[u]) {
    heads += units[u];
    for (const r in UNITS[u].upkeep) army[r] += UNITS[u].upkeep[r] * units[u] * um;
  }
  // the army a country starts with eats cheaper; the discount covers that many heads and no more
  const cheap = n.ration && heads ? n.ration.off * Math.min(1, n.ration.heads / heads) : 0;
  const rations = [];
  for (const r of RES) {
    upkeep[r] += army[r] * (1 - cheap);
    if (army[r] * cheap >= 0.05) rations.push({ name: 'Standing army on home rations', res: r, v: round1(army[r] * cheap) });
  }
  for (const r in n.tradeInc) {
    const v = n.tradeInc[r];
    if (v > 0) prod[r] += v; else upkeep[r] -= v;
  }
  // goods and aid deals: trade.js hands these over itself, so settle() leaves `direct` out
  const direct = trade.dealFlow?.(S, nid) || {};
  for (const r in direct) if (direct[r] > 0) prod[r] += direct[r]; else upkeep[r] -= direct[r];
  upkeep.gold += interest(S, nid);
  // things worth naming on the income screen
  const lines = rations; // already taken off the upkeep above
  const line = (name, r, v) => {
    if (!v) return;
    v = round1(v);
    lines.push({ name, res: r, v });
    if (v > 0) prod[r] += v; else upkeep[r] -= v;
  };
  for (const r in abroad) line('Foreign companies\u2019 share', r, -abroad[r]);
  if (!S.sanctions.some(s => s.on === nid && s.lvl >= 3)) for (const r in n.contracts) line('Import contracts', r, n.contracts[r]);
  // Tolls are already inside trade.js's figure, so these two lines explain it rather than add to it.
  const earned = passages.tollIncome?.(S, nid) || 0, f = passages.tradeFactor?.(S, nid) ?? 1;
  if (earned) lines.push({ name: 'Tolls earned (in trade)', res: 'gold', v: round1(earned) });
  const lost = f < 1 ? round1(Math.max(0, (n.tradeInc.gold || 0) - earned) * (1 - f) / f) : 0;
  if (lost) lines.push({ name: 'Trade lost to tolls and closures', res: 'gold', v: -lost, forgone: true });
  const net = zero();
  for (const r of RES) {
    prod[r] = round1(prod[r]);
    upkeep[r] = round1(upkeep[r]);
    net[r] = round1(prod[r] - upkeep[r]);
  }
  return { prod, upkeep, net, lines, direct, land: { gold: landGold, food: landFood } };
}
export const income = (S, nid) => flows(S, nid, armyOf(S, nid)); // per hour

// `land` is flows().land when the caller has it already
export function caps(S, nid, land) {
  let z = 0;
  for (const id of provsOf(S, nid)) z += S.prov[id].size * (1 + 0.08 * S.prov[id].b.infra);
  const out = Object.fromEntries(RES.map(r => [r, Math.round(BASE_CAP[r] * (0.5 + z / 5))]));
  // big economies must be able to hold at least half a day of what their land makes
  if (!land) {
    const c = context(S, nid);
    land = { gold: 0, food: 0 };
    for (const id of provsOf(S, nid)) { const y = yields(S, id, c); land.gold += y.gold; land.food += y.food; }
  }
  out.gold = Math.max(out.gold, Math.ceil(12 * land.gold));
  out.food = Math.max(out.food, Math.ceil(12 * land.food));
  return out;
}

// hourly output valued at list prices, so market swings do not move it
const value = y => y.gold + y.food * MARKET.base.food + y.steel * MARKET.base.steel + y.oil * MARKET.base.oil;
export function gdp(S, nid) {
  const c = context(S, nid);
  let v = 0;
  for (const id of provsOf(S, nid)) v += value(yields(S, id, c));
  return Math.round(v);
}
export function worldGdp(S) {
  const cs = new Map();
  let v = 0;
  for (const id of pidsOf(S)) {
    const o = S.prov[id].own;
    if (o && !cs.has(o)) cs.set(o, context(S, o));
    v += value(yields(S, id, o && cs.get(o)));
  }
  return Math.round(v);
}

const ARMS = Object.fromEntries(Object.entries(UNITS).map(([k, u]) => [k, u.cost.gold + (u.cost.steel || 0) * 2 + (u.cost.oil || 0) * 4]));
// nat.pow: 0..100, output plus army, measured against the strongest nation. Each nation remeasures itself on its
// own minute of the hour, so no single step ever walks the whole world.
const might = (S, nid, army) => {
  let a = 0;
  for (const u in army) a += army[u] * ARMS[u];
  return S.nat[nid].alive ? Math.round(gdp(S, nid) + a * 0.05) : 0;
};
function rank(S, nids) {
  let top = 1;
  for (const nid of S.order) top = Math.max(top, S.nat[nid].might);
  for (const nid of nids) S.nat[nid].pow = round1(Math.min(100, 100 * S.nat[nid].might / top));
}
export function power(S) {
  const army = fielded(S, S.order);
  for (const nid of S.order) S.nat[nid].might = might(S, nid, army.get(nid));
  rank(S, S.order);
}

// ---- supply: flood from the capital over own and allied land ----
const supplyState = new WeakMap(); // S -> {nid: signature it was last computed for}
function allies(S, nid) {
  const out = new Set([nid]);
  for (const id in S.blocs) { const b = S.blocs[id]; if (b.type === 'defence' && b.members.includes(nid)) for (const m of b.members) out.add(m); }
  if (S.puppets[nid]) out.add(S.puppets[nid]);
  for (const k in S.puppets) if (S.puppets[k] === nid) out.add(k);
  return out;
}
function supplySig(S) {
  let ports = 0, naval = 0, sig = `${ownVer(S)}|`;
  for (const id of pidsOf(S)) ports += S.prov[id].b.port ? 1 : 0;
  for (const nid of S.order) naval += S.nat[nid].techs.includes('naval') ? 1 : 0;
  for (const id in S.blocs) if (S.blocs[id].type === 'defence') sig += S.blocs[id].members.join() + ';';
  return `${sig}${ports}|${naval}|${Object.entries(S.puppets).join()}|${S.links.length}`;
}
export function supply(S, nid) {
  const n = S.nat[nid], ids = provsOf(S, nid);
  if (!ids.length) return;
  const friends = allies(S, nid), naval = n.techs.includes('naval');
  const seen = new Set(ids.filter(id => id === n.cap || (S.prov[id].detached && S.prov[id].core === nid)));
  const todo = [...seen];
  let missing = ids.length - seen.size;
  while (todo.length && missing > 0) {
    const at = todo.pop(), p = P[at];
    const visit = (to, sea) => {
      const q = S.prov[to];
      if (!q || seen.has(to) || !friends.has(q.own)) return;
      if (sea && !naval && !(S.prov[at].b.port && q.b.port)) return;
      seen.add(to);
      todo.push(to);
      if (q.own === nid) missing--;
    };
    for (const to of p.land) visit(to, false);
    for (const [to] of p.sea || []) visit(to, true);
    for (const [to] of p.ocean || []) visit(to, true);
    for (const { a, b } of S.links) if (a === at || b === at) visit(a === at ? b : a, false);
  }
  for (const id of ids) S.prov[id].supplied = seen.has(id);
}

function settle(S, nid, units) {
  const n = S.nat[nid], { net, upkeep, land, direct } = flows(S, nid, units), cap = caps(S, nid, land);
  const short = {};
  for (const r of RES) {
    const have = n.res[r], d = (net[r] - (direct[r] || 0)) / 6; // ten minutes
    let v = have + d;
    if (d > 0) v = Math.min(v, Math.max(cap[r], have)); // full stores stop production, they never destroy stock
    if (v < 0) { short[r] = -v; v = 0; }
    n.res[r] = v;
  }
  if (n.debt && short.gold) n.debt.due += Math.min(short.gold, interest(S, nid) / 6); // unpaid interest is owed, not forgiven
  n.famine = !!short.food || (n.famine && n.res.food <= 0 && net.food < 0);
  n.broke = !!(short.gold || short.oil) || (n.broke && n.res.gold <= 0 && net.gold < 0);
  if (upkeep.gold && !short.gold && !short.steel)
    for (const id of provsOf(S, nid)) { const p = S.prov[id]; if (p.dmg > 0) p.dmg = Math.max(0, Math.round((p.dmg - 1 / 6) * 1000) / 1000); }
}

export function tick(S) {
  // each nation settles every 10 minutes and has its hourly round on its own minute, so no step does everyone
  const due = [];
  for (let i = S.t % 10; i < S.order.length; i += 10) if (S.nat[S.order[i]].alive) due.push(i);
  if (due.length) {
    let st = supplyState.get(S);
    if (!st) supplyState.set(S, st = {});
    const sig = supplySig(S), ids = due.map(i => S.order[i]);
    for (const nid of ids) { const key = `${S.nat[nid].cap}|${sig}`; if (st[nid] !== key) { st[nid] = key; supply(S, nid); } }
    const units = fielded(S, ids);
    for (const nid of ids) settle(S, nid, units.get(nid));
    for (const i of due) if ((S.t - i) % 60 === 0) {
      const nid = S.order[i];
      nationHour(S, nid);
      S.nat[nid].might = might(S, nid, units.get(nid));
      rank(S, [nid]);
    }
  }
  marketTick(S);
}
