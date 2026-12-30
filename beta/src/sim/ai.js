// The other 195 players. Every choice goes through act()/can(), and enemies are seen only through view().
// G's ticks apply effects (reactions, ladders, containment); the choosing is done here.
import { humans, isHuman } from '../core/util.js';

import { act, can } from '../core/game.js';
import { BUILDINGS, UNITS, TERRAIN, DIFFICULTY, H, DAY } from '../core/config.js';
import { provsOf, addNews, tell } from '../core/state.js';
import { rand, pick, chance } from '../core/rng.js';
import { P } from '../map/data.js';
import { persona, PERSONAS, mind, rel, relValue, enemies, conflicts, isAlly, menace } from './diplomacy.js';
import { view, worth, strength } from './intel.js';
import { income, caps } from './economy.js';
import { cost, maxBatch } from './build.js';
import { reachable, airDist } from './paths.js';
import { score, leverage as leverageOf, relevant, neighbours, demandAdvice, recognises } from './geo.js';
import { W } from './world.js';
import { covertOdds } from './unrest.js';
import { aiInvest } from './invest.js';

const FAST = 30, SLOW = 2 * H;
const GROUND = ['inf', 'tank', 'art', 'sf'];
// leverage walks every backer of both sides: remember it for the length of one think
const seen = new Map();
function leverage(S, a, b) {
  let v = seen.get(a + b);
  if (v === undefined) seen.set(a + b, v = leverageOf(S, a, b));
  return v;
}
const MIX = { // share of the army by unit count each character aims for
  conqueror:   { inf: 0.55, tank: 0.18, art: 0.12, sf: 0.07, aa: 0.04, drone: 0.04 },
  builder:     { inf: 0.7, art: 0.1, aa: 0.1, sf: 0.04, tank: 0.06 },
  trader:      { inf: 0.66, aa: 0.1, drone: 0.08, sf: 0.04, fleet: 0.04, tank: 0.08 },
  schemer:     { inf: 0.55, drone: 0.14, sf: 0.1, art: 0.08, tank: 0.08, air: 0.05 },
  defender:    { inf: 0.68, art: 0.12, aa: 0.12, sf: 0.04, tank: 0.04 },
  opportunist: { inf: 0.55, tank: 0.2, sf: 0.08, air: 0.07, art: 0.1 },
};
const TECH = {
  war:   ['ballistics', 'drill', 'armour', 'logistics', 'aviation', 'guns', 'tanks2', 'blitz', 'industry', 'fighters', 'signals', 'naval', 'paras', 'satellites', 'forts', 'warecon'],
  guard: ['ballistics', 'forts', 'drill', 'depth', 'armour', 'industry', 'signals', 'aviation', 'logistics', 'guns', 'naval', 'satellites'],
  peace: ['industry', 'freetrade', 'logistics', 'ballistics', 'armour', 'naval', 'signals', 'aviation', 'forts', 'drill', 'satellites', 'landing'],
};
const TECH_OF = { conqueror: 'war', opportunist: 'war', schemer: 'war', defender: 'guard', builder: 'peace', trader: 'peace' };
const BUILD = {
  conqueror: ['factory', 'barracks', 'research', 'infra', 'mine'], builder: ['infra', 'market', 'research', 'farm', 'mine', 'refinery'],
  trader: ['market', 'port', 'infra', 'research', 'refinery'], schemer: ['research', 'factory', 'market', 'infra'],
  defender: ['fortress', 'barracks', 'research', 'farm', 'infra'], opportunist: ['factory', 'infra', 'barracks', 'research', 'market'],
};
const NEED = { food: 'farm', gold: 'market', steel: 'mine', oil: 'refinery' };
const BIG = { super: 1, great: 1 };

const tryAct = (S, nid, name, args) => act(S, nid, name, args).ok;
const aggrOf = (S, nid) => PERSONAS[persona(S, nid)].aggr * DIFFICULTY[S.difficulty].aiAggr;
// the one the player is, or deals with, gets quicker attention
const nearPlayer = (S, nid) => humans(S).some(h => neighbours(S, h).has(nid) || S.wars.some(w => (w.a === nid && w.b === h) || (w.b === nid && w.a === h)));
// approach the player often, but never pile up on the doorstep
function mayAskPlayer(S, gap, who) {
  const m = mind(S, who);
  if ((m.asked || 0) > S.t) return false;
  m.asked = S.t + gap;
  return true;
}
// Wars have aims. Most are settled once a province or two has changed hands, and capitals are left alone;
// only about one war in twelve is fought to the finish, and never against a great power.
const warOf = (S, a, b) => S.wars.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
function toTheEnd(S, nid, foe) {
  const w = warOf(S, nid, foe);
  return !!w && w.t > 0 && !isHuman(S, foe) && !BIG[S.nat[foe].tier] && (S.seed + Number(String(w.id).replace(/\D/g, ''))) % 12 === 0;
}
const taken = (S, nid, foe) => provsOf(S, nid).reduce((k, p) => k + (S.prov[p].core === foe), 0);
const aimMet = (S, nid, foe) => !toTheEnd(S, nid, foe) && (taken(S, nid, foe) >= (S.nat[nid].tier === 'super' ? 3 : 2) || provsOf(S, foe).length <= 1);
const spared = (S, nid, q) => {
  const o = S.prov[q].own;
  return o !== nid && S.nat[o] && (aimMet(S, nid, o) || (!toTheEnd(S, nid, o) && (q === S.nat[o].cap || provsOf(S, o).length <= 1)));
};

const borderProvs = (S, nid, other) => provsOf(S, nid).filter(p => P[p].land.some(q => S.prov[q]?.own === other));

/* ---------- home ---------- */

function economy(S, nid, atWarNow) {
  const n = S.nat[nid], pa = persona(S, nid), ids = provsOf(S, nid);
  const inc = income(S, nid), res = n.res;
  const lack = ['food', 'gold', 'oil', 'steel'].find(r => inc.net[r] < 0 && res[r] < 400);

  if (!n.rs && !n.rq && mind(S, nid).k % 4 === 1) {
    const t = TECH[TECH_OF[pa]].find(id => !can(S, nid, 'research', { id }));
    if (t) act(S, nid, 'research', { id: t });
  }

  // a calm country that lags in schooling works on it, so the poor world can rise
  const stable = !atWarNow && n.cap && S.prov[n.cap]?.stab >= 55, behind = stable && (S.prov[n.cap].edu ?? 100) < 60;
  if (behind && res.gold > 800 && !n.policies.includes('schooling') && chance(S, 0.05)) tryAct(S, nid, 'policy', { id: 'schooling', on: true });

  if (!ids.some(p => S.prov[p].q.length)) {
    const turn = mind(S, nid).k || 0;
    const b = lack ? NEED[lack] : behind && turn % 3 === 0 ? 'school' : BUILD[pa][turn % BUILD[pa].length];
    let pid = b === 'research' || b === 'factory' ? n.cap : null;
    if (!pid) for (const p of ids) if ((!BUILDINGS[b].coastal || P[p].coast) && (!pid || S.prov[p].b[b] < S.prov[pid].b[b])) pid = p;
    if (pid) tryAct(S, nid, 'build', { pid, b });
  }

  // markets: buy what is running out, sell what overflows
  const cap = caps(S, nid);
  for (const r of ['food', 'steel', 'oil']) {
    if (res[r] < 80 && res.gold > 500) tryAct(S, nid, 'trade', { res: r, n: 100, side: 'buy' });
    else if (res[r] > cap[r] * 0.8 || (res.gold < 150 && res[r] > 500)) tryAct(S, nid, 'trade', { res: r, n: Math.floor(res[r] * 0.25), side: 'sell' });
  }

  if (lack && res[lack] < 50) { // cannot pay the army: send some home
    for (const p of ids) {
      const x = Math.floor(S.prov[p].units.inf * 0.15);
      if (x > 0 && tryAct(S, nid, 'disband', { pid: p, units: { inf: x } })) break;
    }
    return;
  }
  // how much of the income the army may eat
  const roof = atWarNow ? 0.75 : 0.3 + 0.15 * aggrOf(S, nid) + (n.threat > 30 || S.coalition?.target === nid ? 0.2 : 0);
  if (inc.upkeep.gold >= inc.prod.gold * roof || inc.upkeep.food >= inc.prod.food * 0.9) return;
  if (ids.some(p => S.prov[p].rq.length > (atWarNow ? 1 : 0))) return;

  // raise the troops where the danger is
  const foes = enemies(S, nid);
  const front = ids.filter(p => P[p].land.some(q => foes.includes(S.prov[q]?.own)));
  const pid = front.length && chance(S, 0.6) ? pick(S, front) : n.cap;
  if (!pid) return;
  const have = {};
  let total = 1;
  for (const p of ids) for (const u in MIX[pa]) { have[u] = (have[u] || 0) + S.prov[p].units[u]; total += S.prov[p].units[u]; }
  const order = Object.keys(MIX[pa]).sort((a, b) => (have[a] || 0) / total / MIX[pa][a] - (have[b] || 0) / total / MIX[pa][b]);
  for (const u of order) {
    const at = UNITS[u].factory || UNITS[u].coastal ? (UNITS[u].coastal ? ids.find(p => P[p].coast) : n.cap) : pid;
    if (!at) continue;
    let k = Math.min(maxBatch(S, at), Math.ceil(total * 0.15) + 5);
    const c = cost(S, nid, 'unit', u, 10);
    for (const r in c) k = Math.min(k, Math.floor(res[r] * (atWarNow ? 0.8 : 0.5) / (c[r] / 10)));
    if (k >= 1 && tryAct(S, nid, 'recruit', { pid: at, u, n: k })) return;
  }
}

/* ---------- war ---------- */

// what it would take to beat the defence, judged from what we can see
function defenceAt(S, nid, pid) {
  const p = S.prov[pid];
  return worth(view(S, nid, pid).units, 'def') * (TERRAIN[P[pid].ter] || 1) * (1 + 0.12 * p.b.fortress) * 1.15 + 1;
}
function force(S, nid, pid, share) {
  const p = S.prov[pid], have = p.own === nid ? p.units : p.guests[nid], out = {};
  if (have) for (const u of GROUND) { const k = Math.floor(have[u] * (u === 'sf' ? 1 : share)); if (k > 0) out[u] = k; }
  return out;
}

function fight(S, nid) {
  const n = S.nat[nid], foes = enemies(S, nid), ids = provsOf(S, nid);
  if (!foes.length || !ids.length) return;
  const bold = aggrOf(S, nid);
  const targets = new Map(); // enemy province -> my provinces that touch it
  for (const p of ids) for (const q of P[p].land) {
    const o = S.prov[q]?.own;
    if (o && (foes.includes(o) || (o === nid && S.holds[q]))) (targets.get(q) || targets.set(q, []).get(q)).push(p);
  }
  if (!targets.size && chance(S, 0.3)) { // over the sea, if the fleet is there
    const port = ids.find(p => S.prov[p].units.fleet > 0);
    if (port) for (const q of reachable(S, nid, port, 'attack').slice(0, 6)) if (foes.includes(S.prov[q].own)) targets.set(q, [port]);
  }

  for (const q of targets.keys()) {
    const o = S.prov[q].own;
    // a far weaker side holds its ground instead of invading (unless it is taking back its own, or marching with the coalition)
    const outclassed = o !== nid && S.prov[q].core !== nid && S.coalition?.target !== o && (S.nat[o]?.basePow ?? S.nat[o]?.pow ?? 0) > (n.basePow ?? n.pow ?? 0) * 1.8;
    // the wars the world starts with give a human a day before anything marches on them
    if (spared(S, nid, q) || outclassed || (isHuman(S, o) && S.t < DAY && warOf(S, nid, o)?.t === 0)) targets.delete(q);
  }

  // weakest first, with a pull toward land worth having
  const ranked = [...targets.keys()].map(q => [q, defenceAt(S, nid, q) / (1 + 0.15 * (P[q].val?.w || 0) + (S.prov[q].core === nid ? 0.5 : 0))])
    .sort((a, b) => a[1] - b[1]);
  let sent = 0, tried = 0; // each order costs a route search
  for (const [to] of ranked) {
    if (sent >= 3 || tried >= 4) break;
    const def = defenceAt(S, nid, to);
    const waves = targets.get(to).map(from => [from, force(S, nid, from, from === n.cap ? 0.5 : 0.8)]);
    if (waves.reduce((s, [, u]) => s + worth(u, 'att'), 0) < def * (1.6 - 0.25 * Math.min(2, bold))) continue;
    for (const [from, units] of waves) {
      if (S.prov[from].units.fleet > 0 && !P[from].land.includes(to)) units.fleet = S.prov[from].units.fleet;
      if (tried < 4 && Object.keys(units).length && ++tried && tryAct(S, nid, 'attack', { from, to, units })) sent++;
    }
  }

  // planes and drones soften the biggest garrison in reach
  const base = ids.find(p => S.prov[p].units.air + S.prov[p].units.drone > 0);
  if (base && ranked.length && mind(S, nid).k % 2) {
    const u = S.prov[base].units, units = {};
    for (const k of ['air', 'drone']) if (u[k]) units[k] = u[k];
    const to = ranked.find(([q]) => airDist(base, q) <= 3);
    if (to) tryAct(S, nid, 'strike', { from: base, to: to[0], units });
  }

  // bring the rear up to the front
  if (targets.size) {
    const front = new Set([...targets.values()].flat());
    let best = null, most = 15;
    for (const p of ids) if (!front.has(p)) { const x = S.prov[p].units.inf + S.prov[p].units.tank * 3; if (x > most) { most = x; best = p; } }
    if (best) tryAct(S, nid, 'move', { from: best, to: pick(S, [...front]), units: force(S, nid, best, 0.7) });
  }

  // a nuclear strike is answered in kind
  const hit = n.nuke > 0 && S.news.find(x => x.kind === 'nuke' && x.nids[1] === nid && S.t - x.t < DAY && foes.includes(x.nids[0]));
  if (hit && chance(S, 0.5)) {
    const to = provsOf(S, hit.nids[0]).find(q => !can(S, nid, 'nuke', { pid: q }));
    if (to) tryAct(S, nid, 'nuke', { pid: to });
  }

  // last resort: the capital is under attack and there is a warhead
  if (n.nuke > 0 && n.cap) {
    const b = Object.values(S.battles).find(x => x.pid === n.cap && x.def === nid);
    if (b && chance(S, 0.5)) tryAct(S, nid, 'nuke', { pid: P[n.cap].land.find(q => foes.includes(S.prov[q]?.own)) || n.cap });
  }
}

function peace(S, nid) {
  const m2 = mind(S, nid).k >> 1;
  for (const foe of enemies(S, nid)) {
    const w = S.wars.find(x => (x.a === nid && x.b === foe) || (x.b === nid && x.a === foe));
    const hours = (S.t - w.t) / H;
    const done = aimMet(S, nid, foe);
    if (hours < (done ? 3 : 8)) continue;
    const mine = strength(S, nid, nid), theirs = strength(S, nid, foe);
    const touching = neighbours(S, nid).has(foe);
    const losing = theirs > mine * 1.4 || provsOf(S, nid).length < (mind(S, nid).size || 0);
    // the wars the world starts with grind on for much longer than new ones
    const stale = hours > (touching ? (w.t ? 72 : 240) : 24) || (S.nat[nid].weary || 0) > 45;
    if (!losing && !stale && !done) continue;
    if (S.nat[foe].ai === false && !mayAskPlayer(S, 2 * H, foe)) continue;
    const terms = {};
    // the winner names a price first: a client government if the loser has nothing left, gold otherwise
    if (done && !losing && m2 % 2) {
      if (provsOf(S, foe).length <= 1 && mine > theirs * 4) terms.puppet = foe;
      else if (S.nat[foe].res.gold >= 200) terms.amt = -Math.floor(S.nat[foe].res.gold * 0.2);
    }
    if (losing && hours > 24) terms.amt = Math.floor(Math.max(0, S.nat[nid].res.gold) * 0.3);
    if (tryAct(S, nid, 'offerPeace', { nid: foe, terms })) return;
  }
}

/* ---------- who to fight ---------- */

const claimsOf = (S, nid) => (S.claims || []).filter(c => c.by === nid);
const hot = (S, a, b) => (S.disputes || []).find(d => !d.proxy && d.holder === b && d.claimants.includes(a));

function mayFight(S, nid, x) {
  return x !== nid && S.nat[x]?.alive && !can(S, nid, 'declareWar', { nid: x });
}

const shielded = (S, nid, x) => (S.guar || []).some(g => g.of === x && g.by !== nid && BIG[S.nat[g.by]?.tier])
  || S.order.some(y => y !== nid && y !== x && BIG[S.nat[y]?.tier] && S.nat[y].nuke > 0 && relValue(S, y, x) >= 50);

function consider(S, nid) {
  const n = S.nat[nid], bold = aggrOf(S, nid);
  // the coalition strikes together, but only against a real conqueror, and not all at once
  const c = S.coalition;
  if (c?.members.includes(nid) && (S.t >= (c.strikeT || 0) || S.t - (c.lastWar ?? -1e9) < 2 * H) && mayFight(S, nid, c.target)
    && neighbours(S, nid).has(c.target) && (S.nat[c.target].st.captured || 0) >= 12
    // the bigger the conqueror, the more of them march at once: two at 12 provinces, the whole coalition at a quarter of the map
    && enemies(S, c.target).length < 2 + Math.max(0, provsOf(S, c.target).filter(p => S.prov[p].core !== c.target).length - 12) / 8 && !(n.nuke > 0 && S.nat[c.target].nuke > 0)) {
    const pooled = c.members.reduce((s, m) => s + (S.nat[m].pow || 0), 0);
    // against a tenth of the map they march whatever the odds
    if ((pooled > (S.nat[c.target].pow || 0) * 1.3 || provsOf(S, c.target).filter(p => S.prov[p].core !== c.target).length >= 40) && chance(S, 0.3 * Math.min(1.5, bold)) && act(S, nid, 'declareWar', { nid: c.target }).ok) {
      c.lastWar = S.t;
      c.strikeT = S.t + 18 * H;
      return;
    }
  }
  // a planned war: the demand and the manoeuvres have been seen, now it happens or is called off
  const plan = mind(S, nid).plan;
  if (plan) {
    if (S.t < plan.t) return;
    delete mind(S, nid).plan;
    if (mayFight(S, nid, plan.on) && !enemies(S, nid).length && chance(S, 0.85) && act(S, nid, 'declareWar', { nid: plan.on }).ok) mind(S, nid).warT = S.t + 3 * DAY;
    return;
  }
  if (S.t < 10 * H || enemies(S, nid).length || (n.weary || 0) > 25 || (mind(S, nid).warT || 0) > S.t) return;
  const room = Math.round(5 * DIFFICULTY[S.difficulty].aiAggr) - conflicts(S);
  if (room <= 0) return;
  const mine = strength(S, nid, nid);
  let best = null, bs = 0;
  const near = new Set(neighbours(S, nid));
  for (const d of S.disputes || []) if (!d.proxy && d.claimants.includes(nid)) near.add(d.holder);
  for (const x of near) {
    // nobody starts a war with a country clearly bigger than itself, and a microstate starts none
    if (n.tier === 'micro' || (n.pow || 0) < (S.nat[x]?.pow || 0) * 0.8 || !mayFight(S, nid, x)) continue;
    const X = S.nat[x], grievance = hot(S, nid, x), cause = (S.causes?.[`${nid}|${x}`] || 0) > S.t;
    const claim = grievance || claimsOf(S, nid).some(k => k.on === x || S.prov[k.on]?.own === x);
    const feeling = score(S, nid, x);
    if (!claim && !cause && feeling > (persona(S, nid) === 'conqueror' ? 0 : -35)) continue;
    const lev = leverage(S, nid, x), odds = mine / Math.max(1, strength(S, nid, x));
    if (lev < 1.5 / Math.min(1.5, bold) || odds < 1.4) continue;
    // nuclear states are rarely attacked, and a country a great power stands behind almost never
    if (X.nuke > 0 && !(grievance?.heat >= 3 && chance(S, 0.03))) continue;
    if (shielded(S, nid, x) && !chance(S, 0.02)) continue;
    const v = Math.min(3, odds) * 10 - feeling / 5 + (claim ? 20 : 0) + (cause ? 15 : 0) + (grievance ? grievance.heat * 8 : 0) - (PERSONAS[persona(S, nid)].aggr < 1 ? 15 : 0);
    if (v > bs) { bs = v; best = x; }
  }
  if (best && chance(S, Math.min(0.8, bs / 100 * bold))) {
    const day = 1 + rand(S);
    mind(S, nid).plan = { on: best, t: S.t + Math.round(day * DAY) };
    mind(S, nid).warT = S.t + 3 * DAY;
    const claim = claimsOf(S, nid).find(c => S.prov[c.on]?.own === best && c.on !== S.nat[best].cap);
    if (!tryAct(S, nid, 'demand', { to: best, want: claim ? { type: 'cede', pid: claim.on } : { type: 'money', gold: 300 } })) tryAct(S, nid, 'denounce', { nid: best });
    addNews(S, { kind: 'war', text: `${n.name} is holding military exercises near ${S.nat[best].name}.`, nids: [nid, best] });
    tell(S, best, { kind: 'war', text: `${n.name} is massing troops and holding exercises on our doorstep. War may follow within two days.` });
  }
}

/* ---------- talking ---------- */

function answerDemands(S, nid) {
  for (const d of S.demands || []) {
    if (d.to !== nid || d.state !== 'open' || d.until - S.t > 11 * H) continue;
    let how = demandAdvice(S, d.id)?.how || 'refuse';
    if (how === 'accept' && d.want.type === 'cede' && persona(S, nid) !== 'trader' && leverage(S, d.from, nid) < 10) how = 'refuse';
    if (!tryAct(S, nid, 'answerDemand', { id: d.id, how })) tryAct(S, nid, 'answerDemand', { id: d.id, how: 'refuse' });
    return;
  }
}

// trade offers to the player come only from countries with a reason to make them, one open at a time
function mayPitch(S, nid, me) {
  return !S.demands?.some(d => d.to === me && d.state === 'open' && d.want.type === 'deal')
    && (neighbours(S, nid).has(me) || P[S.nat[nid].cap]?.reg === P[S.nat[me].cap]?.reg
      || S.nat[nid].blocs?.some(b => S.nat[me].blocs?.includes(b)) || relValue(S, nid, me) > 20);
}

function trade(S, nid) {
  const n = S.nat[nid];
  // enough paper in the world already, or enough for us
  if ((S.deals || []).length >= 260 || S.deals.filter(d => d.a === nid || d.b === nid).length >= 4) return;
  const partners = relevant(S, nid).filter(x => S.nat[x]?.alive && x !== nid && relValue(S, nid, x) > -10 && rel(S, nid, x) !== 'war');
  if (!partners.length) return;
  const want = (n.imports || []).find(r => ['food', 'steel', 'oil'].includes(r) && n.res[r] < 1500);
  const sellers = want ? partners.filter(x => S.nat[x].exports?.includes(want)) : [];
  const x = sellers.length ? pick(S, sellers) : pick(S, partners);
  if (isHuman(S, x) && !(mayPitch(S, nid, x) && mayAskPlayer(S, 3 * H, x))) return;
  if (sellers.length && n.res.gold > 400) {
    const units = Math.min(20, 3 + Math.floor(n.res.gold / 500));
    const give = { gold: Math.ceil(units * ({ food: 1, steel: 2, oil: 4 })[want] * 1.25) };
    if (tryAct(S, nid, 'propose', { to: x, kind: 'goods', give, get: { [want]: units } })) return;
  }
  if (n.tier !== 'micro' && (BIG[n.tier] && score(S, nid, x) > 20 && S.nat[x].tier === 'small' && n.res.gold > 3000)) {
    if (tryAct(S, nid, 'propose', { to: x, kind: 'aid', give: { gold: 10 } })) return;
  }
  tryAct(S, nid, 'propose', { to: x, kind: 'free', give: {}, get: {} });
}

function friends(S, nid) {
  const n = S.nat[nid], near = [...neighbours(S, nid)].filter(x => S.nat[x]?.alive && rel(S, nid, x) === 'neutral');
  // pacts: with a strong neighbour we would rather not fight, or a friendly one
  const x = near.find(x => (S.nat[x].pow || 0) > (n.pow || 0) * 1.3 && relValue(S, nid, x) > -30) || near.find(x => relValue(S, nid, x) > 20);
  if (x && S.pacts.filter(p => p.a === nid || p.b === nid).length < 2 && chance(S, 0.4) && (!isHuman(S, x) || mayAskPlayer(S, 3 * H, x))) tryAct(S, nid, 'offerPact', { nid: x });
  // great powers stand behind small friends who are under a shadow
  if (BIG[n.tier] && chance(S, 0.15)) {
    const ward = relevant(S, nid).find(y => S.nat[y]?.alive && relValue(S, nid, y) > 45 && (S.nat[y].pow || 0) < 10 && [...neighbours(S, y)].some(z => (S.nat[z]?.threat || 0) > 30));
    if (ward) tryAct(S, nid, 'guarantee', { nid: ward });
  }
  // blocs: join an open one that suits, or invite a friend into ours
  if (chance(S, 0.1)) {
    for (const id in S.blocs) {
      const b = S.blocs[id];
      if (b.members.includes(nid)) {
        if (b.lead !== nid) continue;
        const y = relevant(S, nid).find(y => S.nat[y]?.alive && !b.members.includes(y) && relValue(S, nid, y) > 40 && (b.rules.openTo !== 'region' || near.includes(y)));
        if (y && (!isHuman(S, y) || mayAskPlayer(S, 3 * H, y)) && tryAct(S, nid, 'inviteBloc', { bloc: id, nid: y })) return;
      } else if (chance(S, 0.2) && tryAct(S, nid, 'joinBloc', { bloc: id })) return;
    }
    if ((n.tier === 'regional' || n.tier === 'great') && n.res.gold > 2500 && chance(S, 0.04) && near.length > 1) {
      const name = `${n.adj} ${pick(S, ['Compact', 'League', 'Partnership', 'Council'])}`.slice(0, 30);
      tryAct(S, nid, 'foundBloc', { name, type: pick(S, ['economic', 'forum', 'defence']) });
    }
  }
  // countries born during the game
  if (chance(S, 0.1)) {
    const born = S.order.find(y => S.nat[y]?.alive && !recognises(S, nid, y) && score(S, nid, y) > 10);
    if (born) tryAct(S, nid, 'recognise', { nid: born });
  }
}

function pressure(S, nid) {
  const n = S.nat[nid], bold = aggrOf(S, nid), m = mind(S, nid);
  const near = relevant(S, nid).filter(x => x !== nid && S.nat[x]?.alive && !['war', 'ally'].includes(rel(S, nid, x)));
  if (!near.length) return;
  // the loudest quarrel first
  let foe = null, low = -35;
  for (const x of near) { const v = relValue(S, nid, x); if (v < low) { low = v; foe = x; } }
  if (foe) {
    if (leverage(S, nid, foe) > 1.3 && chance(S, 0.06 * bold)) tryAct(S, nid, 'sanction', { on: foe, lvl: low < -70 ? 2 : 1 });
    else if (chance(S, 0.08)) tryAct(S, nid, 'denounce', { nid: foe });
    else if ((S.nat[foe].threat || 0) > 30 && chance(S, 0.2)) tryAct(S, nid, 'proposeVote', { body: 'UN', kind: 'condemn', on: foe });
  }
  // schemers work from inside, and only where the odds are good: angry, weak countries
  if (foe && ['schemer', 'conqueror'].includes(persona(S, nid)) && chance(S, 0.1)) {
    const odds = covertOdds(S, nid, foe, 'coup');
    if (odds.success > 0.3 && odds.caught < 0.45 && tryAct(S, nid, 'coup', { nid: foe })) return;
    const weak = provsOf(S, foe).find(p => { const o = covertOdds(S, nid, p, 'separatists'); return o.success > 0.55 && o.caught < 0.35; });
    if (weak) tryAct(S, nid, 'fundRebels', { pid: weak });
  }
  if ((m.demandT || 0) > S.t || !chance(S, 0.15 * bold)) return;
  // demands go to neighbours and claim holders we clearly outweigh
  const targets = near.filter(x => (neighbours(S, nid).has(x) || BIG[n.tier]) && (S.nat[x].pow || 0) * 1.3 < (n.pow || 0) && relValue(S, nid, x) < 15);
  if (!targets.length) return;
  const to = pick(S, targets);
  if (leverage(S, nid, to) < 1.6) return;
  if (isHuman(S, to) && (S.t < 6 * H || !mayAskPlayer(S, 6 * H, to))) return;
  const claim = claimsOf(S, nid).find(c => S.prov[c.on]?.own === to && c.on !== S.nat[to].cap);
  const want = claim && chance(S, 0.4) ? { type: 'cede', pid: claim.on }
    : BIG[n.tier] && chance(S, 0.3) ? { type: 'basing' }
    : S.nat[to].exports?.includes('oil') ? { type: 'resources', res: { oil: 8 } }
    : { type: 'money', gold: 100 + Math.floor(rand(S) * 4) * 100 };
  if (tryAct(S, nid, 'demand', { to, want })) m.demandT = S.t + 2 * DAY;
}

function disputesAndSeas(S, nid) {
  const pa = persona(S, nid);
  for (const d of S.disputes || []) {
    const holder = d.holder === nid, claimant = d.claimants.includes(nid);
    if (!holder && !claimant) {
      // a trusted outsider with a good heart offers to mediate
      if ((pa === 'builder' || pa === 'trader') && d.heat >= 2 && chance(S, 0.01)) tryAct(S, nid, 'mediate', { id: d.id });
      continue;
    }
    if (!chance(S, 0.04 * d.heat)) continue;
    const act_ = holder ? (pa === 'defender' || d.heat > 2 ? 'fortifyDispute' : 'disputeTalks')
      : pa === 'conqueror' ? 'backSeparatists' : pa === 'schemer' ? pick(S, ['backSeparatists', 'disputeUN']) : pick(S, ['disputeTalks', 'disputeUN', 'referendum']);
    tryAct(S, nid, act_, { id: d.id });
    return;
  }
}

// straits and canals: enemies are shut out, the greedy charge, traders keep them open. Changed rarely.
function passages(S, nid) {
  const m = mind(S, nid), foes = enemies(S, nid);
  for (const x of W.passages || []) {
    if (!x.prov?.some(p => S.prov[p]?.own === nid)) continue;
    const now = S.pass?.[x.id] || { mode: 'open', banned: [] };
    const shut = now.banned?.filter?.(b => foes.includes(b)) || [];
    if (foes.length && PERSONAS[persona(S, nid)].aggr > 1 && !shut.length && chance(S, 0.2)) tryAct(S, nid, 'setPassage', { id: x.id, mode: 'closed', banned: foes });
    else if ((m.seaT || 0) <= S.t) {
      m.seaT = S.t + 3 * DAY;
      const greedy = ['opportunist', 'schemer'].includes(persona(S, nid));
      if (now.mode === 'closed' && !foes.length) tryAct(S, nid, 'setPassage', { id: x.id, mode: 'open' });
      else if (greedy && now.mode === 'open' && chance(S, 0.2)) tryAct(S, nid, 'setPassage', { id: x.id, mode: 'toll', toll: 8 });
    }
  }
}

function projects(S, nid) {
  const n = S.nat[nid];
  if (n.res.gold < 5000 || !chance(S, 0.1)) return;
  for (const id of ['space', 'fusion', 'ai', 'vaccine', 'greentech', 'rail', 'desal', 'shield', 'seamine', 'belt'])
    if (tryAct(S, nid, 'beginProject', { id })) return;
}

function coalition(S, nid) {
  const target = S.coalition?.target || (mind(S, nid).k % 3 ? null : menace(S));
  if (!target || target === nid || S.coalition?.members.includes(nid) || isAlly(S, nid, target)) return;
  const n = S.nat[nid];
  if (!(BIG[n.tier] || neighbours(S, nid).has(target))) return;
  // old rivals join hands: only friendship with the menace keeps a country out
  if (score(S, nid, target) < 25 && chance(S, 0.5)) tryAct(S, nid, 'joinCoalition', {});
}

/* ---------- thinking ---------- */

const isHeavy = (S, nid) => BIG[S.nat[nid].tier] || nearPlayer(S, nid) || !!S.coalition?.members.includes(nid)
  || S.wars.some(w => w.a === nid || w.b === nid);

// home affairs
function mindHome(S, nid) {
  const m = mind(S, nid), foes = enemies(S, nid);
  m.k = (m.k || 0) + 1;
  seen.clear();
  if (S.prov[S.nat[nid].cap]?.own !== nid) tryAct(S, nid, 'moveCapital', { pid: provsOf(S, nid)[0] });
  answerDemands(S, nid);
  if (m.k % 6 === 3 && !foes.length) aiInvest(S, nid);
  economy(S, nid, foes.length > 0);
}

// war and foreign affairs
function mindWar(S, nid) {
  const m = mind(S, nid), foes = enemies(S, nid);
  if (foes.length) { fight(S, nid); if (m.k % 2) peace(S, nid); }
  else if (Object.values(S.holds).some(h => h.by === nid)) fight(S, nid);
}
function mindAbroad(S, nid) {
  const m = mind(S, nid);
  seen.clear();
  coalition(S, nid);
  consider(S, nid);
  // one diplomatic errand per visit
  [trade, friends, pressure, disputesAndSeas, passages, projects][m.k % 6](S, nid);
  if (m.k % 6 === 1) m.size = provsOf(S, nid).length; // remembered to notice losses
}

const ready = (S, nid) => S.nat[nid]?.alive && provsOf(S, nid).length > 0;

export function think(S, nid) {
  if (!ready(S, nid)) return;
  mindHome(S, nid);
  mindWar(S, nid);
  mindAbroad(S, nid);
}

// Cost budget: one light think per step, and one third of a heavy one. The split is fixed, never timed, so saves replay.
export function tick(S) {
  let light = null, heavy = null, lightAt = Infinity, heavyAt = Infinity;
  for (let i = 0; i < S.order.length; i++) {
    const nid = S.order[i], n = S.nat[nid];
    if (!n.ai || !n.alive) continue;
    const m = n.mind ||= {};
    m.next ??= S.t + (i % SLOW);
    if (m.next > S.t || m.next >= Math.max(lightAt, heavyAt)) continue;
    if (isHeavy(S, nid)) { if (m.next < heavyAt) { heavy = nid; heavyAt = m.next; } }
    else if (m.next < lightAt) { light = nid; lightAt = m.next; }
  }
  if (S.aiHalf) {
    const [nid, part] = S.aiHalf;
    if (part === 1) S.aiHalf = [nid, 2]; else delete S.aiHalf;
    if (ready(S, nid)) (part === 1 ? mindWar : mindAbroad)(S, nid);
  } else if (heavy) {
    mind(S, heavy).next = S.t + FAST;
    if (ready(S, heavy)) { mindHome(S, heavy); S.aiHalf = [heavy, 1]; }
  }
  if (light) {
    mind(S, light).next = S.t + SLOW;
    think(S, light);
  }
}
