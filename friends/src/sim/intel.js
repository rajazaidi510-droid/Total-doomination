// Fog of war and spies. Estimates are derived from seed, province and a 3 hour bucket, never from S.rng, so they do not flicker.
import { UNITS, SPY, H } from '../core/config.js';
import { provsOf } from '../core/state.js';
import { chance } from '../core/rng.js';
import { P } from '../map/data.js';
import { isAlly } from './diplomacy.js';
import { fx } from './research.js';
import * as unrest from './unrest.js';
import { SUBVERT } from './chaos_config.js';

const BUCKET = 3 * H;
export const spyOps = () => ({
  recon: 'Watch their army',
  ...Object.fromEntries(Object.entries(SUBVERT).map(([k, v]) => [k, v.name])),
});

export function borders(S, a, b) {
  for (const pid of provsOf(S, a)) for (const q of P[pid]?.land || []) if (S.prov[q]?.own === b) return true;
  return false;
}
const BIG = { super: 1, great: 1 };
// do these two have any reason to deal with each other?
export function relevant(S, a, b) {
  const A = S.nat[a], B = S.nat[b];
  if (!A || !B) return false;
  if (BIG[A.tier] || BIG[B.tier] || S.rel?.[a < b ? a + '|' + b : b + '|' + a] || borders(S, a, b)) return true;
  if (P[A.cap]?.reg && P[A.cap].reg === P[B.cap]?.reg) return true;
  for (const k in S.blocs) { const m = S.blocs[k].members; if (m.includes(a) && m.includes(b)) return true; }
  return false;
}

function hash(a, str, b) {
  let h = a >>> 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  h = Math.imul(h ^ b, 2246822519) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const watching = (S, viewer, own) => {
  for (const id in S.spies) { const x = S.spies[id]; if (x.own === viewer && x.target === own && x.state === 'recon') return true; }
  return false;
};

// what `viewer` believes is in a province: {exact, units, total, range:[low, high]}
export function view(S, viewer, pid) {
  const p = S.prov[pid], own = p.own, units = { ...p.units };
  if (p.fog) return { ...p.fog, units }; // a guest's mirror: the host already blurred it
  for (const g in p.guests) for (const k in p.guests[g]) units[k] += p.guests[g][k];
  let total = 0;
  for (const k in units) total += units[k];
  if (own === viewer || p.guests?.[viewer] || (own && isAlly(S, viewer, own)) || fx(S, viewer, 'sat') || (own && watching(S, viewer, own)))
    return { exact: true, units, total, range: [total, total] };
  const near = P[pid]?.land.some(q => S.prov[q]?.own === viewer);
  const err = (near ? 0.25 : 0.5) / (1 + fx(S, viewer, 'intel'));
  const f = 1 + (hash(S.seed, viewer + pid, Math.floor(S.t / BUCKET)) * 2 - 1) * err;
  total = 0;
  for (const k in units) { units[k] = Math.round(units[k] * f); total += units[k]; }
  return { exact: false, units, total, range: [Math.round(total / f * (1 - err)), Math.round(total / f * (1 + err))] };
}

export const worth = (units, kind) => {
  let s = 0;
  for (const k in units) if (units[k]) s += units[k] * (kind ? UNITS[k][kind] : (UNITS[k].att + UNITS[k].def) / 2);
  return s;
};

// estimated military weight of a whole nation as `viewer` sees it (own nation: exact, including troops on the march)
export function strength(S, viewer, nid) {
  let s = 0;
  for (const pid of provsOf(S, nid)) s += worth(viewer === nid ? S.prov[pid].units : view(S, viewer, pid).units);
  if (viewer === nid) for (const id in S.armies) if (S.armies[id].own === nid) s += worth(S.armies[id].units);
  return s;
}

const spy = (S, nid, id) => S.spies[id]?.own === nid ? S.spies[id] : null;
export const checks = {
  trainSpy(S, nid) {
    if (Object.values(S.spies).filter(x => x.own === nid).length >= SPY.max) return `You can run ${SPY.max} spies at most`;
    return S.nat[nid].res.gold < SPY.cost ? `A spy costs ${SPY.cost} gold` : null;
  },
  sendSpy(S, nid, { spy: id, nid: to }) {
    const x = spy(S, nid, id);
    if (!x) return 'No such spy';
    if (x.state !== 'ready') return 'That spy is busy';
    return to === nid || !S.nat[to]?.alive ? 'Pick another nation' : null;
  },
  spyOp(S, nid, { spy: id, op, pid }) {
    const x = spy(S, nid, id);
    if (!x) return 'No such spy';
    if (x.state !== 'ready' || !x.target) return 'Send the spy somewhere first, and wait until ready';
    if (!spyOps()[op]) return 'No such operation';
    if (!S.nat[x.target]?.alive) return 'That nation is gone';
    const lack = Object.entries(SUBVERT?.[op]?.cost || {}).find(([k, v]) => S.nat[nid].res[k] < v);
    if (lack) return `Not enough ${lack[0]}`;
    return pid && S.prov[pid]?.own !== x.target ? 'That province is not theirs' : null;
  },
};

export const actions = {
  trainSpy(S, nid) {
    const id = 'Y' + S.nextId++;
    S.nat[nid].res.gold -= SPY.cost;
    S.spies[id] = { id, own: nid, at: null, target: null, state: 'train', until: S.t + SPY.trainMin };
    return { id };
  },
  sendSpy(S, nid, { spy: id, nid: to }) {
    Object.assign(S.spies[id], { target: to, at: S.nat[to].cap, state: 'travel', until: S.t + SPY.travelMin });
    return {};
  },
  spyOp(S, nid, { spy: id, op, pid }) {
    const x = S.spies[id], on = x.target;
    if (pid) x.at = pid;
    // one rule for every hidden act: H rolls the odds the player was shown, and handles being caught
    if (op === 'recon') {
      if (chance(S, unrest.covertOdds(S, nid, pid || on, 'recon').caught)) {
        delete S.spies[id];
        unrest.caught(S, nid, on, 'recon', 1);
        return { caught: true };
      }
      Object.assign(x, { state: 'recon', until: S.t + SPY.reconH * H });
      return { caught: false };
    }
    Object.assign(x, { state: 'rest', until: S.t + SPY.restH * H });
    for (const [k, v] of Object.entries(SUBVERT[op].cost)) S.nat[nid].res[k] -= v;
    const r = unrest.subvert(S, nid, pid || on, op);
    if (r.exposed) delete S.spies[id];
    return { caught: !!r.exposed, success: r.success, text: r.text };
  },
};

export function tick(S) {
  for (const id in S.spies) {
    const x = S.spies[id];
    if (!S.nat[x.own]?.alive) { delete S.spies[id]; continue; }
    if (x.target && !S.nat[x.target]?.alive) Object.assign(x, { target: null, at: null, state: 'ready' });
    if (x.state !== 'ready' && x.until <= S.t) x.state = 'ready';
  }
}
