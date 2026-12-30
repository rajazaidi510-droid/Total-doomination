// Armies on the march: orders, arrivals, returns, recalls.
import { UNITS, WAR, H } from '../core/config.js';
import { P } from '../map/data.js';
import { emptyUnits, tell } from '../core/state.js';
import { rel } from './diplomacy.js';
import { route, nearestOwn, marchMinutes, passes } from './paths.js';
import { U, total, some, addUnits, lose, gone, friend, hostile, nameOf, battleAt, startBattle, join, rested } from './battle.js';
import { flak } from './air.js';

export { hitGarrison } from './battle.js';
const GROUND = ['inf', 'tank', 'art', 'sf'];

export function march(S, a) {
  const id = 'A' + S.nextId++;
  const units = { ...emptyUnits(), ...a.units };
  const min = a.min ?? marchMinutes(S, a.own, a.path, units);
  S.armies[id] = { id, own: a.own, kind: a.kind, from: a.from, to: a.to, path: a.path, units, dep: S.t, arr: S.t + min, sea: !!a.sea, landing: !!a.landing, airborne: !!a.airborne, joins: null, ready: a.ready ?? 100 };
  return S.armies[id];
}

// puts friendly troops into a province, counting them if it is being fought over
function station(S, pid, nid, units) {
  const p = S.prov[pid], b = battleAt(S, pid);
  addUnits(p.own === nid ? p.units : (p.guests[nid] ||= emptyUnits()), units);
  if (b && !b.hold) addUnits(b.sides.defStart, units);
}

// Troops at `at` head for `prefer`, or the nearest province of their own. Lost only if they have none.
export function sendHome(S, nid, units, at, prefer = null, quiet = false) {
  if (!total(units)) return;
  if (gone(S, nid)) { lose(S, nid, units, at); return; }
  const safe = q => q && S.prov[q].own === nid && (!S.holds[q] || S.holds[q].by === nid);
  const to = safe(prefer) ? prefer : nearestOwn(S, nid, at);
  if (to === at) return station(S, at, nid, units);
  const way = route(S, nid, at, to, { units, kind: 'return' });
  const a = march(S, { own: nid, kind: 'return', from: at, to, units, path: way?.path || [at, to], min: way?.min, sea: way?.sea });
  if (!quiet) tell(S, nid, { kind: 'army', text: `${some(total(units), 'unit')} heading from ${P[at].name} to ${P[to].name}.`, pid: to, ref: a.id });
}

function turnBack(S, a, why) {
  tell(S, a.own, { kind: 'army', text: `${why} Your army is turning back from ${P[a.to].name}.`, pid: a.to });
  sendHome(S, a.own, a.units, a.to, a.from, true);
}

// enemy action against the province: join the fight there or start one
function assault(S, a) {
  const b = battleAt(S, a.to);
  if (b && !friend(S, a.own, b.att)) return turnBack(S, a, 'Another army is already fighting there.');
  if (a.airborne) flak(S, a);
  if (!total(a.units)) return;
  if (b) return join(S, b, a);
  startBattle(S, { pid: a.to, att: a.own, units: a.units, from: a.from, sea: a.landing, airborne: a.airborne, ready: a.ready });
}

function arrive(S, a) {
  const pid = a.to, p = S.prov[pid], me = a.own, own = p.own, h = S.holds[pid];
  if (gone(S, me)) return lose(S, me, a.units, pid);
  if (h) {
    if (h.by === me) {
      const b = battleAt(S, pid);
      if (b) addUnits(b.sides.defStart, a.units);
      return addUnits(h.units, a.units);
    }
    if (rel(S, me, h.by) === 'war') return assault(S, a);
    if (own !== me) return turnBack(S, a, `${nameOf(S, h.by)} is already taking it.`);
  }
  if (own === me) return station(S, pid, me, a.units);
  if (a.kind !== 'attack') {
    if (passes(S, me, pid)) return station(S, pid, me, a.units);
    if (a.kind === 'return') return sendHome(S, me, a.units, pid);
    return turnBack(S, a, `${P[pid].name} is no longer open to you.`);
  }
  if (own !== null) {
    if (friend(S, me, own)) return turnBack(S, a, `${nameOf(S, own)} is now your ally.`);
    if (rel(S, me, own) !== 'war') return turnBack(S, a, `You are not at war with ${nameOf(S, own)}.`);
    if (S.nat[own]?.protUntil > S.t) return turnBack(S, a, `${nameOf(S, own)} is under protection.`);
  }
  assault(S, a);
}

export function tick(S) {
  for (const id in S.armies) {
    const a = S.armies[id];
    if (gone(S, a.own)) { delete S.armies[id]; lose(S, a.own, a.units); }
    else if (a.arr <= S.t) { delete S.armies[id]; arrive(S, a); }
  }
  if (S.t % 10) return;
  const busy = new Set(Object.values(S.battles).map(b => b.pid));
  for (const pid in S.prov) {
    const p = S.prov[pid];
    for (const g in p.guests) {
      const u = p.guests[g];
      if (!gone(S, g) && g !== p.own && passes(S, g, pid)) continue;
      delete p.guests[g];
      sendHome(S, g, u, pid);
    }
    if (busy.has(pid)) continue;
    if (p.ready < 100 || p.entrench < 1) {
      const r = rested(p, 1);
      p.ready = r.ready; p.entrench = r.entrench;
    }
  }
}

// ---------- orders ----------
export const stock = (S, nid, pid) => S.prov[pid]?.own === nid ? S.prov[pid].units : S.prov[pid]?.guests[nid];

export function unitsProblem(S, nid, from, units) {
  const have = stock(S, nid, from);
  if (!have) return 'You have no troops there.';
  if (!units || typeof units !== 'object') return 'Choose some troops.';
  let n = 0;
  for (const u in units) {
    const k = units[u];
    if (!Object.hasOwn(UNITS, u) || !Number.isInteger(k) || k < 0) return 'That is not a valid number of troops.';
    if (k > (have[u] || 0)) return `You only have ${have[u] || 0} ${UNITS[u].name} there.`;
    n += k;
  }
  if (!n) return 'Choose some troops.';
  const b = battleAt(S, from);
  if (b && !b.hold) return 'Your troops there are fighting.';
  return null;
}

// takes troops out of a province; the men left behind are less dug in
export function take(S, nid, from, units) {
  const p = S.prov[from], have = stock(S, nid, from), before = total(have);
  const out = emptyUnits();
  for (const u in units) { have[u] -= units[u]; out[u] = units[u]; }
  if (before) p.entrench = (p.entrench || 0) * total(have) / before;
  if (p.own !== nid && !total(have)) delete p.guests[nid];
  return out;
}

export function protection(S, nid, to) {
  const h = S.holds[to], who = h && h.by !== nid ? h.by : S.prov[to].own;
  if (who !== null && who !== nid && S.nat[who]?.protUntil > S.t) return `${nameOf(S, who)} is under protection for ${Math.ceil((S.nat[who].protUntil - S.t) / H)} more hours.`;
  return null;
}
// striking first gives up your own protection
export function unprotect(S, nid, to) {
  if (S.prov[to].own !== null) S.nat[nid].protUntil = Math.min(S.nat[nid].protUntil || 0, S.t);
}

export function targetProblem(S, nid, to) {
  const h = S.holds[to], own = S.prov[to].own;
  if (h && h.by !== nid) return rel(S, nid, h.by) === 'war' ? protection(S, nid, to) : `${nameOf(S, h.by)} is taking it and you are not at war with them.`;
  if (own === nid) return h ? null : 'That is already yours.';
  if (own !== null && friend(S, nid, own)) return 'You cannot attack an ally.';
  if (own !== null && rel(S, nid, own) !== 'war') return `Declare war on ${nameOf(S, own)} first.`;
  return protection(S, nid, to);
}

function orderProblem(S, nid, { from, to, units }, kind) {
  if (!P[from] || !P[to] || from === to) return 'Pick two different provinces.';
  const bad = unitsProblem(S, nid, from, units);
  if (bad) return bad;
  if (kind === 'attack') {
    const no = targetProblem(S, nid, to);
    if (no) return no;
    if (!GROUND.some(u => units[u] > 0)) return 'An attack needs ground troops.';
    const p = S.prov[from];
    if (p.capT > 0 && S.t - p.capT < WAR.attackAfterCaptureMin) return `These troops need ${WAR.attackAfterCaptureMin - (S.t - p.capT)} more minutes to settle in.`;
  } else if (kind === 'ally') {
    const own = S.prov[to].own;
    if (own === null || own === nid || !friend(S, nid, own)) return 'You can only send troops to an ally.';
  } else if (!passes(S, nid, to) && !(S.holds[to]?.by === nid)) return 'You can only move to your own or allied land.';
  const way = route(S, nid, from, to, { units, kind: kind === 'attack' ? 'attack' : 'move' });
  if (!way) return kind === 'attack' ? 'There is no way there within reach.' : 'There is no way there.';
  return way.why;
}

function order(S, nid, { from, to, units }, kind) {
  const way = route(S, nid, from, to, { units, kind });
  const ready = S.prov[from].ready ?? 100;
  return { army: march(S, { own: nid, kind, from, to, units: take(S, nid, from, units), path: way.path, min: way.min, sea: way.sea, landing: way.landing, ready }).id };
}

function guestsProblem(S, nid, { from }) {
  const p = S.prov[from];
  if (!p || p.own === nid || !p.guests[nid]) return 'You have no troops to call back from there.';
  const b = battleAt(S, from);
  return b && !b.hold ? 'Your troops there are fighting.' : null;
}

export const checks = {
  move: (S, nid, a) => orderProblem(S, nid, a, 'move'),
  attack: (S, nid, a) => orderProblem(S, nid, a, 'attack'),
  sendAlly: (S, nid, a) => orderProblem(S, nid, a, 'ally'),
  recall(S, nid, args) {
    if (args.army === undefined) return guestsProblem(S, nid, args);
    const a = S.armies[args.army];
    if (!a || a.own !== nid) return 'That army is no longer on the march.';
    if (a.kind === 'return') return 'That army is already coming back.';
    return null;
  },
};

export const actions = {
  move: (S, nid, a) => order(S, nid, a, 'move'),
  sendAlly: (S, nid, a) => order(S, nid, a, 'move'),
  attack(S, nid, a) {
    unprotect(S, nid, a.to);
    return order(S, nid, a, 'attack');
  },
  // {army} turns a marching army round; {from} brings home troops stationed with an ally
  recall(S, nid, { army, from }) {
    if (army === undefined) {
      const units = S.prov[from].guests[nid];
      delete S.prov[from].guests[nid];
      sendHome(S, nid, units, from);
      return {};
    }
    const a = S.armies[army], gonefor = S.t - a.dep, whole = a.arr - a.dep;
    if (S.prov[a.from].own !== nid) {
      delete S.armies[army];
      sendHome(S, nid, a.units, gonefor * 2 < whole ? a.from : a.to);
      return {};
    }
    // same road back from the same spot, so the marker does not jump
    Object.assign(a, { kind: 'return', from: a.to, to: a.from, path: [...a.path].reverse(), dep: S.t - (whole - gonefor), arr: S.t + Math.max(1, gonefor), landing: false, airborne: false });
    return { army };
  },
};
