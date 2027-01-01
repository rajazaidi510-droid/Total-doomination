import { BUILDINGS, UNITS, TECHS, MAX_LEVEL, DEV_LEVELS } from '../core/config.js';
import { P } from '../map/data.js';
import { provsOf, tell, pidsOf } from '../core/state.js';
import { canPay, pay, refund, sum } from '../core/util.js';
import { fx, researchLevel, researchMinutes, chips } from './research.js';
import { caps } from './economy.js';

// config.js has no batch limit: 50 plus 30 per Barracks level ("+30 batch size")
export const BASE_BATCH = 50;
export const QUEUE_MAX = 10, RECRUIT_MAX = 5;
const MACHINES = ['tank', 'art', 'aa', 'air', 'drone', 'transport', 'fleet'];

export const slots = (S, nid) => 2 + Math.floor(provsOf(S, nid).length / 5);
export const maxBatch = (S, pid) => BASE_BATCH + 30 * S.prov[pid].b.barracks;
export const devOf = p => Math.max(p.baseDev || 1, DEV_LEVELS.filter(x => sum(p.b) >= x).length);

export function cost(S, nid, kind, id, lvlOrN) {
  const out = {};
  if (kind === 'build') {
    for (const k in BUILDINGS[id].cost) out[k] = Math.round(BUILDINGS[id].cost[k] * 1.4 ** (lvlOrN - 1));
    return out;
  }
  if (kind === 'tech') return { ...TECHS[id].cost };
  let m = 1 + fx(S, nid, 'recruitCost');
  if (MACHINES.includes(id)) m -= chips(S, nid);
  if (id === 'tank' || id === 'art') m += fx(S, nid, 'machineCost');
  if (id === 'air' || id === 'drone') m += fx(S, nid, 'airCost');
  for (const k in UNITS[id].cost) out[k] = Math.ceil(UNITS[id].cost[k] * lvlOrN * Math.max(0.5, m) - 1e-9);
  return out;
}

export function minutes(S, nid, kind, id, lvlOrN, pid) {
  if (kind === 'tech') return researchMinutes(S, nid, id);
  if (kind === 'build') return Math.max(1, Math.ceil(BUILDINGS[id].min * 1.45 ** (lvlOrN - 1) * (1 + fx(S, nid, 'buildTime'))));
  const b = S.prov[pid]?.b || { barracks: 0, factory: 0 };
  const speed = 1 + 0.25 * b.barracks + (MACHINES.includes(id) ? 0.08 * b.factory : 0);
  return Math.max(1, Math.ceil(UNITS[id].min * lvlOrN / 10 / speed));
}

// level of the next order of building b in a province, counting what is queued
export const nextLevel = (S, pid, b) => S.prov[pid].b[b] + S.prov[pid].q.filter(x => x.b === b).length + 1;

const relevel = (p, b) => { let l = p.b[b]; for (const x of p.q) if (x.b === b) x.lvl = ++l; };

const byId = (a, b) => a.it.id - b.it.id;
const done = (S, q) => { for (const x of q) if (x.done !== null && x.done <= S.t) return true; return false; };
const items = (S, nid, key) => {
  const out = [];
  for (const pid of provsOf(S, nid)) for (const it of S.prov[pid][key]) out.push({ pid, it });
  return out.sort(byId);
};
export const buildQueue = (S, nid) => items(S, nid, 'q');     // nation-wide order
export const recruitQueue = (S, nid) => items(S, nid, 'rq');

function begin(S, nid, it, c, min) {
  pay(S.nat[nid].res, c);
  it.paid = c;
  it.start = S.t;
  it.done = S.t + min;
}

// Strict order: the first order that cannot be afforded stops everything behind it.
// An order held back only by its own province (already busy) is stepped over, it spends nothing.
function pumpBuild(S, nid, list = buildQueue(S, nid)) {
  const res = S.nat[nid].res;
  let free = slots(S, nid) - list.filter(x => x.it.start !== null).length;
  for (const { pid, it } of list) {
    if (free <= 0) break;
    if (it.start !== null) continue;
    const busy = S.prov[pid].q.filter(x => x.start !== null);
    if (busy.length >= 2 || busy.some(x => x.b === it.b)) continue;
    const c = cost(S, nid, 'build', it.b, it.lvl);
    if (!canPay(res, c)) break;
    begin(S, nid, it, c, minutes(S, nid, 'build', it.b, it.lvl));
    free--;
  }
}
function pumpRecruit(S, nid, list = recruitQueue(S, nid)) {
  const res = S.nat[nid].res;
  for (const { pid, it } of list) {
    if (it.start !== null || S.prov[pid].rq.some(x => x.start !== null)) continue;
    const c = cost(S, nid, 'unit', it.u, it.n);
    if (!canPay(res, c)) break;
    begin(S, nid, it, c, minutes(S, nid, 'unit', it.u, it.n, pid));
  }
}

const mine = (S, nid, pid) => (S.prov[pid]?.own !== nid ? 'That province is not yours.' : null);

export const actions = {
  build(S, nid, { pid, b }) {
    S.prov[pid].q.push({ id: S.nextId++, b, lvl: nextLevel(S, pid, b), start: null, done: null, paid: null });
    pumpBuild(S, nid);
    return {};
  },
  cancelBuild(S, nid, { pid, i }) {
    const p = S.prov[pid], [it] = p.q.splice(i, 1);
    if (it.paid) refund(S.nat[nid].res, it.paid);
    relevel(p, it.b);
    pumpBuild(S, nid);
    return { refunded: it.paid || {} };
  },
  recruit(S, nid, { pid, u, n }) {
    S.prov[pid].rq.push({ id: S.nextId++, u, n, start: null, done: null, paid: null });
    pumpRecruit(S, nid);
    return {};
  },
  cancelRecruit(S, nid, { pid, i }) {
    const [it] = S.prov[pid].rq.splice(i, 1);
    if (it.paid) refund(S.nat[nid].res, it.paid);
    pumpRecruit(S, nid);
    return { refunded: it.paid || {} };
  },
  disband(S, nid, { pid, units }) {
    for (const k in units) {
      S.prov[pid].units[k] -= units[k];
      S.nat[nid].res.manpower += (UNITS[k].cost.manpower || 0) * units[k];
      const ration = S.nat[nid].ration;
      if (ration) ration.heads = Math.max(0, ration.heads - units[k]);
    }
    return {};
  },
};

export const checks = {
  build(S, nid, { pid, b }) {
    const why = mine(S, nid, pid);
    if (why) return why;
    if (!Object.hasOwn(BUILDINGS, b)) return 'No such building.';
    if (BUILDINGS[b].coastal && !P[pid].coast) return 'That needs a coast.';
    if (nextLevel(S, pid, b) > MAX_LEVEL) return 'Already at the highest level.';
    return buildQueue(S, nid).length >= QUEUE_MAX ? `Your build queue is full (${QUEUE_MAX}).` : null;
  },
  cancelBuild: (S, nid, { pid, i }) => mine(S, nid, pid) || (Number.isInteger(i) && S.prov[pid].q[i] ? null : 'No such order.'),
  recruit(S, nid, { pid, u, n }) {
    const why = mine(S, nid, pid);
    if (why) return why;
    const d = Object.hasOwn(UNITS, u) && UNITS[u], p = S.prov[pid];
    if (!d) return 'No such unit.';
    if (!Number.isInteger(n) || n < 1) return 'Choose how many.';
    if (n > maxBatch(S, pid)) return `One batch here holds at most ${maxBatch(S, pid)}.`;
    if (d.tech && !S.nat[nid].techs.includes(d.tech)) return `Needs ${TECHS[d.tech].name}.`;
    if (d.factory && p.b.factory < d.factory) return `Needs a Factory of level ${d.factory} here.`;
    if (d.research && researchLevel(S, nid) < d.research) return `Needs a Research Centre of level ${d.research}.`;
    if (d.coastal && !P[pid].coast) return 'That needs a coast.';
    if (p.rq.length >= RECRUIT_MAX) return `This province already has ${RECRUIT_MAX} batches queued.`;
    // a batch dearer than the stores can ever hold would block every recruit order behind it for good
    const have = S.nat[nid].res, c = cost(S, nid, 'unit', u, n), room = Object.keys(c).some(k => c[k] > have[k]) && caps(S, nid);
    const big = room && Object.keys(c).find(k => c[k] > Math.max(have[k], room[k]));
    return big ? `Your stores cannot hold enough ${big} for so large a batch. Order fewer.` : null;
  },
  cancelRecruit: (S, nid, { pid, i }) => mine(S, nid, pid) || (Number.isInteger(i) && S.prov[pid].rq[i] ? null : 'No such order.'),
  disband(S, nid, { pid, units }) {
    const why = mine(S, nid, pid);
    if (why) return why;
    const e = Object.entries(units || {});
    if (!e.length || e.every(([, v]) => v === 0)) return 'Choose who to send home.';
    return e.every(([k, v]) => Object.hasOwn(UNITS, k) && Number.isInteger(v) && v >= 0 && v <= S.prov[pid].units[k]) ? null : 'You do not have that many there.';
  },
};

export function tick(S) {
  // one pass over the map collects every nation's orders
  const builds = new Map(), recruits = new Map();
  const add = (m, nid, pid, it) => (m.get(nid) || m.set(nid, []).get(nid)).push({ pid, it });
  for (const pid of pidsOf(S)) {
    const p = S.prov[pid];
    if (p.q.length) {
      if (done(S, p.q)) for (const it of p.q.filter(x => x.done !== null && x.done <= S.t)) {
        p.b[it.b] = Math.min(MAX_LEVEL, p.b[it.b] + 1);
        p.q.splice(p.q.indexOf(it), 1);
        p.dev = devOf(p);
        tell(S, p.own, { kind: 'build', text: `${BUILDINGS[it.b].name} level ${p.b[it.b]} finished in ${P[pid].name}.`, pid });
      }
      for (const it of p.q) add(builds, p.own, pid, it);
    }
    if (p.rq.length) {
      if (done(S, p.rq)) for (const it of p.rq.filter(x => x.done !== null && x.done <= S.t)) {
        p.units[it.u] += it.n;
        p.rq.splice(p.rq.indexOf(it), 1);
        tell(S, p.own, { kind: 'recruit', text: `${it.n} ${UNITS[it.u].name} ready in ${P[pid].name}.`, pid });
      }
      for (const it of p.rq) add(recruits, p.own, pid, it);
    }
  }
  // only nations with something still waiting need the queue walked in order
  const waiting = list => list.some(x => x.it.start === null);
  for (const [nid, list] of builds) if (waiting(list)) pumpBuild(S, nid, list.sort(byId));
  for (const [nid, list] of recruits) if (waiting(list)) pumpRecruit(S, nid, list.sort(byId));
}
