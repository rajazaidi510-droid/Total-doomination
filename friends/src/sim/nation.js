import { POLICIES, GROUPS, UNITS, H } from '../core/config.js';
import { P } from '../map/data.js';
import { provsOf, setOwner, tell, emptyUnits, rebelGarrison } from '../core/state.js';
import { rand, randInt, pick } from '../core/rng.js';
import { clamp, canPay, pay, refund, round1, sum } from '../core/util.js';
import { fx, band } from './research.js';
import { adminPenalty, armyOf, gdp } from './economy.js';
import { actions as buildActions } from './build.js';
import { DECISIONS } from './decisions.js';
export { DECISIONS };

export const COSTS = { policy: { influence: 20 }, campaign: { influence: 30, gold: 100 }, moveCapital: { influence: 100, gold: 500 } };
export const maxPolicies = (S, nid) => (provsOf(S, nid).length >= 15 ? 3 : 2);

export function score(S, nid) {
  const army = armyOf(S, nid);
  let a = 0;
  for (const u in army) a += army[u] * (UNITS[u].att + UNITS[u].def);
  return Math.round(provsOf(S, nid).length * 100 + gdp(S, nid) / 10 + a / 10 + S.nat[nid].techs.length * 50);
}

// ---- situational decisions ----
const scale = (S, nid) => clamp(round1(provsOf(S, nid).reduce((a, id) => a + S.prov[id].size, 0) / 5), 0.3, 8);
const amounts = (o, k) => Object.fromEntries(Object.entries(o || {}).map(([r, v]) => [r, Math.max(1, Math.round(v * k))]));
const byId = id => DECISIONS.find(x => x.id === id);

export function offerDecision(S, nid, id, pid) {
  const d = byId(id), n = S.nat[nid];
  const at = d.prov ? pid || pick(S, provsOf(S, nid)) : null;
  n.decision = { id, until: S.t + 12 * H, data: { k: scale(S, nid), ...(at && { pid: at }) } };
  tell(S, nid, { kind: 'decision', text: d.title, pid: at, ref: id });
}

const MODS = { gold: 'gold', food: 'food', steel: 'steel', oil: 'oil', manpower: 'manpower', influence: 'influence', prod: 'all output', att: 'attack', def: 'defence', upkeep: 'army upkeep' };
function hint(c, k) {
  const out = [], sign = v => (v > 0 ? '+' : '') + v;
  for (const [r, v] of Object.entries(amounts(c.cost, k))) out.push(`-${v} ${r}`);
  for (const [r, v] of Object.entries(amounts(c.gain, k))) out.push(`+${v} ${r}`);
  if (c.stab) out.push(`${sign(c.stab)} stability everywhere`);
  if (c.pstab) out.push(`${sign(c.pstab)} stability there`);
  if (c.rep) out.push(`${sign(c.rep)} reputation`);
  for (const g in c.groups) out.push(`${GROUPS[g]} ${sign(c.groups[g])}`);
  if (c.units) for (const u in c.units) out.push(`${sign(c.units[u])} ${UNITS[u].name} at the capital`);
  if (c.mod) out.push(`${sign(Math.round(c.mod[1] * 100))}% ${MODS[c.mod[0]]} for ${c.mod[2]}h`);
  return out.join(', ') || 'No effect';
}

// what the UI shows; the amounts here are the amounts charged
export function decisionView(S, nid) {
  const cur = S.nat[nid].decision;
  if (!cur) return null;
  const d = byId(cur.id), where = cur.data.pid ? P[cur.data.pid].name : '';
  return {
    id: d.id, until: cur.until, pid: cur.data.pid, title: d.title, text: d.text.replaceAll('{p}', where),
    choices: d.choices.map((c, i) => ({ label: c.label, hint: hint(c, cur.data.k), why: checks.decide(S, nid, { choice: i }) })),
  };
}

function apply(S, nid, choice) {
  const n = S.nat[nid], { id, data } = n.decision, c = byId(id).choices[choice];
  pay(n.res, amounts(c.cost, data.k));
  refund(n.res, amounts(c.gain, data.k));
  if (c.stab) for (const pid of provsOf(S, nid)) S.prov[pid].stab = clamp(S.prov[pid].stab + c.stab, 0, 100);
  const p = S.prov[data.pid];
  if (c.pstab && p?.own === nid) p.stab = clamp(p.stab + c.pstab, 0, 100);
  if (c.rep) n.rep = clamp(n.rep + c.rep, 0, 100);
  for (const g in c.groups) n.groups[g] = clamp(n.groups[g] + c.groups[g], 0, 100);
  if (c.units && n.cap) for (const u in c.units) S.prov[n.cap].units[u] = Math.max(0, S.prov[n.cap].units[u] + c.units[u]);
  if (c.mod) n.mods.push({ name: byId(id).title, k: c.mod[0], v: c.mod[1], until: S.t + c.mod[2] * H });
  n.decision = null;
}

// ---- orders ----
const own = (S, nid, pid) => (S.prov[pid]?.own !== nid ? 'That province is not yours.' : null);
const afford = (S, nid, cost) => (canPay(S.nat[nid].res, cost) ? null : `Needs ${Object.entries(cost).map(([r, v]) => `${v} ${r}`).join(' and ')}.`);
const fighting = (S, pid) => Object.values(S.battles).some(b => b.pid === pid) || !!S.holds[pid];

export const actions = {
  policy(S, nid, { id, on }) {
    const n = S.nat[nid];
    if (!on) {
      n.policies = n.policies.filter(x => x !== id);
      // the cheer (or anger) of bringing it in goes away with it, or flipping it on and off would farm the groups
      for (const g in POLICIES[id].likes) n.groups[g] = clamp(n.groups[g] - POLICIES[id].likes[g], 0, 100);
      return {};
    }
    pay(n.res, COSTS.policy);
    n.policies.push(id);
    for (const g in POLICIES[id].likes) n.groups[g] = clamp(n.groups[g] + POLICIES[id].likes[g], 0, 100);
    return {};
  },
  campaign(S, nid, { pid }) {
    pay(S.nat[nid].res, COSTS.campaign);
    const p = S.prov[pid];
    p.stab = Math.min(100, p.stab + 15);
    p.campT = S.t + 6 * H;
    return {};
  },
  moveCapital(S, nid, { pid }) {
    const n = S.nat[nid];
    pay(n.res, COSTS.moveCapital);
    n.cap = pid;
    n.capMoveT = S.t + 24 * H;
    return {};
  },
  abandon(S, nid, { pid }) {
    const p = S.prov[pid];
    while (p.q.length) buildActions.cancelBuild(S, nid, { pid, i: p.q.length - 1 });
    for (const it of p.rq.splice(0)) refund(S.nat[nid].res, it.paid || {});
    setOwner(S, pid, null);
    p.units = { ...emptyUnits(), inf: rebelGarrison(p) };
    return {};
  },
  decide(S, nid, { choice }) { apply(S, nid, choice); return {}; },
};

export const checks = {
  policy(S, nid, { id, on }) {
    const n = S.nat[nid];
    if (!Object.hasOwn(POLICIES, id)) return 'No such policy.';
    if (!on) return n.policies.includes(id) ? null : 'That policy is not in force.';
    if (n.policies.includes(id)) return 'Already in force.';
    if (n.policies.length >= maxPolicies(S, nid)) return `You can run ${maxPolicies(S, nid)} policies at once.`;
    return afford(S, nid, COSTS.policy);
  },
  campaign(S, nid, { pid }) {
    const why = own(S, nid, pid);
    if (why) return why;
    if (S.t < (S.prov[pid].campT || 0)) return 'They have only just heard your speeches.';
    if (S.prov[pid].stab >= 100) return 'They could not be calmer.';
    return afford(S, nid, COSTS.campaign);
  },
  moveCapital(S, nid, { pid }) {
    const why = own(S, nid, pid), n = S.nat[nid];
    if (why) return why;
    if (n.cap === pid) return 'That is already the capital.';
    if (!S.prov[pid].supplied || S.t < S.prov[pid].occUntil || fighting(S, pid)) return 'Pick a calm, supplied province.';
    if (S.t < n.capMoveT) return 'The ministries are still unpacking.';
    return afford(S, nid, COSTS.moveCapital);
  },
  abandon(S, nid, { pid }) {
    const why = own(S, nid, pid), p = S.prov[pid];
    if (why) return why;
    if (S.nat[nid].cap === pid) return 'You cannot abandon your capital.';
    if (fighting(S, pid)) return 'There is fighting there.';
    return sum(p.units) || Object.values(p.guests).some(u => sum(u)) ? 'Move the troops out first.' : null;
  },
  decide(S, nid, { choice }) {
    const n = S.nat[nid], c = n.decision && Number.isInteger(choice) && byId(n.decision.id).choices[choice];
    if (!c) return 'Nothing to decide.';
    return canPay(n.res, amounts(c.cost, n.decision.data.k)) ? null : 'You cannot afford that.';
  },
};

// ---- the hourly round, called from economy.tick one nation at a time ----
export function nationHour(S, nid) {
  const n = S.nat[nid];
  n.outAvg += (gdp(S, nid) - n.outAvg) / 24; // the bank lends against the last day, not against one good hour
  if (n.mods.some(m => m.until && m.until <= S.t)) n.mods = n.mods.filter(m => !m.until || m.until > S.t);

  // interest groups drift toward what the country is actually like
  const want = { industry: 50, military: 50, merchants: 50, workers: 50, farmers: 50 };
  for (const id of n.policies) for (const g in POLICIES[id].likes) want[g] += 2 * POLICIES[id].likes[g];
  if (S.wars.some(w => w.a === nid || w.b === nid)) { want.military += 10; want.merchants -= 10; }
  if (S.sanctions.some(s => s.on === nid)) { want.merchants -= 20; want.industry -= 10; }
  if (n.tradeInc.gold > 0) want.merchants += 10;
  if (n.famine) { want.workers -= 30; want.farmers -= 20; }
  if (n.broke) { want.military -= 25; want.industry -= 15; }
  want.workers -= n.weary * 0.3;
  let avg = 0;
  for (const g in want) {
    const was = band(n.groups[g]);
    n.groups[g] = round1(clamp(n.groups[g] + clamp(want[g] - n.groups[g], -3, 3), 0, 100));
    avg += n.groups[g] / 5;
    if (band(n.groups[g]) === -1 && was !== -1) tell(S, nid, { kind: 'politics', text: `The ${GROUPS[g]} have had enough, and it shows in the figures.` });
  }
  const mood = 10 + avg - n.weary * 0.3 - (n.famine ? 20 : 0) - (n.broke ? 10 : 0) - (n.debt?.due > 0 ? 10 : 0);
  n.happy = round1(clamp(n.happy + (mood - n.happy) * 0.2, 0, 100));

  const tired = n.weary * (n.gov === 'democracy' ? 0.35 : 0.2);
  const base = 70 + fx(S, nid, 'stab') + (n.happy - 60) * 0.3 - adminPenalty(S, nid) * 50 - tired - (n.famine ? 30 : 0) - (n.broke ? 10 : 0);
  for (const pid of provsOf(S, nid)) {
    const p = S.prov[pid];
    const target = base + (p.mood - 70) * 0.2 - (S.t < p.occUntil ? 35 : p.core !== nid ? 10 : 0) - (p.supplied ? 0 : 15) - p.dmg * 0.15 +
      Math.min(10, sum(p.units) / (10 * Math.max(0.5, p.size)));
    p.stab = round1(clamp(p.stab + clamp(target - p.stab, -3, 2), 0, 100));
    if (n.famine) for (const k in p.units) if (UNITS[k].upkeep.food && p.units[k]) p.units[k] -= Math.ceil(p.units[k] * 0.02);
    if (n.broke) for (const k in p.units) if (!UNITS[k].upkeep.food && p.units[k]) p.units[k] -= Math.ceil(p.units[k] * 0.02);
  }
  if (n.famine) tell(S, nid, { kind: 'famine', text: 'The granaries are empty. Soldiers are walking home.' });

  // decisions: an unanswered one takes the last (free) choice
  if (n.decision && n.decision.until <= S.t) apply(S, nid, byId(n.decision.id).choices.length - 1);
  if (!n.decT) n.decT = S.t + randInt(S, 1, 6) * H;
  else if (!n.decision && S.t >= n.decT && provsOf(S, nid).length) {
    offerDecision(S, nid, DECISIONS[Math.floor(rand(S) * DECISIONS.length)].id);
    n.decT = S.t + randInt(S, 5, 10) * H;
  }
}
