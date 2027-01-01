import { TECHS, SPECS, SPEC_UNLOCK, POLICIES, H, EDU } from '../core/config.js';
import { P } from '../map/data.js';
import { provsOf, tell } from '../core/state.js';
import { canPay, pay, refund, short, clamp } from '../core/util.js';

// What an unhappy (below 30) group takes away, or a content (above 70) group adds.
export const GROUP_FX = { industry: ['steel', 0.12], military: ['att', 0.08], merchants: ['gold', 0.1], workers: ['prod', 0.07], farmers: ['food', 0.12] };
export const band = v => (v < 30 ? -1 : v > 70 ? 1 : 0);

// cached per nation. A copy of every input is kept and compared, so the cache cannot go stale and nothing is allocated on a hit.
const cache = new WeakMap();
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
function fresh(n, c) {
  if (c.spec !== n.spec || !same(n.techs, c.techs) || !same(n.policies, c.policies) || n.mods.length !== c.mods.length) return false;
  for (let i = 0; i < n.mods.length; i++) if (n.mods[i].k !== c.mods[i][0] || n.mods[i].v !== c.mods[i][1]) return false;
  let j = 0;
  for (const g in GROUP_FX) if (band(n.groups[g]) !== c.bands[j++]) return false;
  return true;
}
const NONE = Object.freeze({});
// every effect of a nation at once: {key: summed value}. Do not write to it.
export function effects(S, nid) {
  const n = S.nat[nid];
  if (!n) return NONE;
  let c = cache.get(n);
  if (!c || !fresh(n, c)) {
    const sum = {}, add = (k, v) => { sum[k] = (sum[k] || 0) + v; };
    const all = o => { for (const k in o) add(k, o[k]); };
    for (const t of n.techs) all(TECHS[t]?.fx);
    all(SPECS[n.spec]?.fx);
    for (const p of n.policies) all(POLICIES[p]?.fx);
    for (const m of n.mods) add(m.k, m.v);
    const bands = [];
    for (const g in GROUP_FX) { bands.push(band(n.groups[g])); add(GROUP_FX[g][0], GROUP_FX[g][1] * bands.at(-1)); }
    cache.set(n, c = { spec: n.spec, techs: [...n.techs], policies: [...n.policies], mods: n.mods.map(m => [m.k, m.v]), bands, sum });
  }
  return c.sum;
}
export const fx = (S, nid, key) => effects(S, nid)[key] || 0;

// holding chip plants makes machines cheaper and research faster, up to 15%
export function chips(S, nid) {
  let w = 0;
  for (const id of provsOf(S, nid)) { const v = P[id].val; if (v?.tags.includes('chips')) w += v.w; }
  return Math.min(0.15, 0.02 * w);
}

export const researchLevel = (S, nid) => provsOf(S, nid).reduce((m, id) => Math.max(m, S.prov[id].b.research), 0);
// schooling of the whole country, weighted by province size
export function eduOf(S, nid) {
  let sum = 0, weight = 0;
  for (const id of provsOf(S, nid)) { const p = S.prov[id]; sum += (p.edu ?? 50) * p.size; weight += p.size; }
  return weight ? sum / weight : 50;
}
export const researchMinutes = (S, nid, id) =>
  Math.round(TECHS[id].hours * H * (1 - chips(S, nid)) * (EDU.researchAt0 + (EDU.researchAt100 - EDU.researchAt0) * eduOf(S, nid) / 100));
export const speedCost = (S, nid) => {
  const rs = S.nat[nid].rs;
  return rs ? clamp(Math.ceil((rs.done - S.t) / 4), 10, 500) : 0;
};

// Why this tech cannot be chosen at all (money aside). `doing` is the tech that will finish before it.
function blocked(S, nid, id, doing) {
  const n = S.nat[nid], t = TECHS[id];
  if (!Object.hasOwn(TECHS, id)) return 'No such technology.';
  if (n.techs.includes(id) || n.rs?.id === id || n.rq === id) return 'Already researched or on the way.';
  const need = (t.needs || []).find(x => !n.techs.includes(x) && x !== doing);
  if (need) return `Needs ${TECHS[need].name} first.`;
  if (researchLevel(S, nid) < t.research) return `Needs a Research Centre of level ${t.research}.`;
  if (t.pick && [...n.techs, doing].some(x => TECHS[x]?.pick === t.pick)) return 'You already chose the other path.';
  return null;
}

function start(S, nid, id) {
  const n = S.nat[nid], paid = { ...TECHS[id].cost };
  pay(n.res, paid);
  n.rs = { id, start: S.t, done: S.t + researchMinutes(S, nid, id), paid, sped: false };
}

export const actions = {
  research(S, nid, { id }) {
    const n = S.nat[nid];
    if (n.rs) n.rq = id; else start(S, nid, id);
    return { queued: n.rq === id };
  },
  cancelResearch(S, nid) {
    const n = S.nat[nid];
    if (n.rq) { n.rq = null; return {}; }
    refund(n.res, n.rs.paid);
    n.rs = null;
    return {};
  },
  speedResearch(S, nid) {
    const n = S.nat[nid];
    n.res.influence -= speedCost(S, nid);
    n.rs.done = S.t + Math.ceil((n.rs.done - S.t) / 2);
    n.rs.sped = true;
    return {};
  },
  setSpec(S, nid, { id }) { S.nat[nid].spec = id; return {}; },
};

export const checks = {
  research(S, nid, { id }) {
    const n = S.nat[nid];
    if (n.rs && n.rq) return 'Your research queue is full.';
    const why = blocked(S, nid, id, n.rs?.id);
    if (why) return why;
    if (!n.rs && !canPay(n.res, TECHS[id].cost)) return `Not enough ${short(n.res, TECHS[id].cost).join(', ')}.`;
    return null;
  },
  cancelResearch: (S, nid) => (S.nat[nid].rs || S.nat[nid].rq ? null : 'Nothing to cancel.'),
  speedResearch(S, nid) {
    const n = S.nat[nid];
    if (!n.rs) return 'Nothing is being researched.';
    if (n.rs.sped) return 'Already rushed once.';
    return n.res.influence < speedCost(S, nid) ? 'Not enough influence.' : null;
  },
  setSpec(S, nid, { id }) {
    if (!Object.hasOwn(SPECS, id)) return 'No such specialisation.';
    if (S.nat[nid].spec) return 'You already have a specialisation. It is permanent.';
    if (provsOf(S, nid).length < SPEC_UNLOCK.provinces) return `Needs ${SPEC_UNLOCK.provinces} provinces.`;
    return researchLevel(S, nid) < SPEC_UNLOCK.research ? `Needs a Research Centre of level ${SPEC_UNLOCK.research}.` : null;
  },
};

export function tick(S) {
  for (const nid of S.order) {
    const n = S.nat[nid];
    if (!n.alive) continue;
    if (n.rs && n.rs.done <= S.t) {
      const { id } = n.rs;
      n.techs.push(id);
      n.rs = null;
      tell(S, nid, { kind: 'research', text: `${TECHS[id].name} is ready.`, ref: id });
    }
    if (!n.rs && n.rq) { // the queued tech waits for money
      const id = n.rq;
      n.rq = null;
      if (blocked(S, nid, id)) tell(S, nid, { kind: 'research', text: `${TECHS[id].name} was dropped from the queue.` });
      else if (canPay(n.res, TECHS[id].cost)) start(S, nid, id);
      else n.rq = id;
    }
  }
}
