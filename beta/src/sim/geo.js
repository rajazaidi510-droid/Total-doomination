// Relations, power and leverage, outrage and reactions, demands, threat, war's side effects, new countries.
// Who decides what (answer to D's NEEDS FROM G):
//  * G decides the automatic reactions to hostile acts (plan/hostile), the escalation ladder after a refused demand,
//    AI votes not cast by the deadline, lifting of stale sanctions, and answers AI demands left unanswered at the deadline.
//  * D decides everything elective: demands, sanctions, denounce, guarantee, invites, and may answer demands earlier.
import { humans, isHuman } from '../core/util.js';

import { P } from '../map/data.js';
import { provsOf, ownVer, setOwner, addNews, tell } from '../core/state.js';
import { rand, chance, pick } from '../core/rng.js';
import { H } from '../core/config.js';
import { TRADE, LEV, OUTRAGE, AGGRO, WANT, RUNGS, GEO_H, AGGRO_FADE_H, WORTH } from './geo_config.js';
import * as trade from './trade.js';
import * as blocs from './blocs.js';
import * as passages from './passages.js';
import * as disputes from './disputes.js';
import * as diplomacy from './diplomacy.js';
import * as battle from './battle.js';
import * as mood from './unrest.js';

export const clampV = v => Math.max(-100, Math.min(100, Math.round(v * 10) / 10));
export const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export function ensure(S) {
  S.rel ||= {}; S.deals ||= []; S.sanctions ||= []; S.blocs ||= {}; S.demands ||= []; S.votes ||= []; S.disputes ||= [];
  S.puppets ||= {}; S.rivals ||= []; S.claims ||= []; S.guar ||= []; S.ties ||= {}; S.react ||= []; S.acted ||= {}; S.wars ||= [];
  S.known ||= {}; S.recog ||= {}; S.bv ||= 0;
}
const name = (S, n) => S.nat[n]?.name || n;
const alive = (S, n) => !!S.nat[n]?.alive;
// index of a by/on or a/b list by pair. Lists are only pushed to or replaced, so (array, length) tells if it is current.
const indexes = new WeakMap();
export function between(list, a, b) {
  let c = indexes.get(list);
  if (!c || c.n !== list.length) {
    if (!c || c.n > list.length) indexes.set(list, c = { n: 0, map: new Map() });
    for (let i = c.n; i < list.length; i++) {
      const x = list[i];
      const p = x.by ?? x.a, q = x.on ?? x.b;
      for (const [u, v] of [[p, q], [q, p]]) {
        let m = c.map.get(u);
        if (!m) c.map.set(u, m = new Map());
        m.has(v) ? m.get(v).push(x) : m.set(v, [x]);
      }
    }
    c.n = list.length;
  }
  return c.map.get(a)?.get(b) || NONE;
}
const NONE = Object.freeze([]);
export const atWar = (S, a, b) => {
  for (const w of S.wars) if ((w.a === a && w.b === b) || (w.a === b && w.b === a)) return true;
  return false;
};
export const isGreat = (S, n) => S.nat[n]?.tier === 'super' || S.nat[n]?.tier === 'great';
export const link = (S, a, b) => {
  for (const [x, y] of [[a, b], [b, a]]) { const l = (S.ties[x] ||= []); if (!l.includes(y)) { l.push(y); S.bv++; } }
};

// ---- size ----
export function gdpNow(S, nid) {
  let g = 0;
  for (const pid of provsOf(S, nid)) {
    const p = S.prov[pid];
    g += (p.gdp ?? (S.nat[p.core]?.gdp ?? 10) * (P[pid]?.share ?? 1)) * (p.core && p.core !== nid ? 0.5 : 1);
  }
  return g;
}
export function armyCount(S, nid) {
  let c = 0;
  for (const pid of provsOf(S, nid)) { const u = S.prov[pid].units; for (const k in u) c += u[k]; }
  return c;
}
// 0..100 national power. USA about 100, a great regional power about 40, a micro state near 0.
export function natPower(S, nid) {
  const n = S.nat[nid];
  if (!n?.alive) return 0;
  const army = n.army0 ? Math.min(3, (armyCount(S, nid) + 1) / (n.army0 + 1)) : 1;
  const p = 50 * Math.min(2, (gdpNow(S, nid) / 28000) ** 0.6) + 35 * ((n.mil ?? 10) / 100) ** 2 * army + 5 * (n.nuke || 0);
  return Math.round(Math.max(0.1, Math.min(100, p)) * 10) / 10;
}

// ---- neighbours and relevance ----
const caches = new WeakMap();
function cache(S) {
  let c = caches.get(S);
  if (!c) caches.set(S, c = { at: [] });
  // Capitals and cores also move without a change of owner. Whatever is remembered must equal what a reloaded game
  // would work out, or the two drift apart; looked at once a step.
  if (c.t !== S.t) {
    c.t = S.t;
    let i = 0;
    const see = v => { if (c.at[i] !== v) { c.at[i] = v; c.own = null; } i++; };
    for (const pid in S.prov) see(S.prov[pid].core);
    for (const n of S.order) see(S.nat[n].cap);
  }
  const own = `${ownVer(S)}|${S.order.length}`;
  if (c.own !== own) {
    const great = S.order.filter(n => isGreat(S, n) && alive(S, n));
    const regions = new Map();
    for (const n of S.order) { const r = regionOf(S, n); if (r && alive(S, n)) regions.has(r) ? regions.get(r).push(n) : regions.set(r, [n]); }
    Object.assign(c, { own, sig: null, near: new Map(), size: new Map(), dep: new Map(), great, regions });
  }
  // trade weights too: a newborn nation gets its economy after it gets its land, and only S.bv says so
  if (c.sig !== S.bv) Object.assign(c, { sig: S.bv, rel: new Map(), size: new Map(), dep: new Map() });
  return c;
}
// economic weight in trade, remembered until a border moves
export function size(S, nid) {
  const c = cache(S);
  let v = c.size.get(nid);
  if (v === undefined) c.size.set(nid, v = gdpNow(S, nid) ** TRADE.pow);
  return v;
}
export function neighbours(S, nid) {
  const c = cache(S);
  let s = c.near.get(nid);
  if (!s) {
    c.near.set(nid, s = new Set());
    for (const pid of provsOf(S, nid)) {
      const p = P[pid];
      if (!p) continue;
      for (const q of p.land || []) { const o = S.prov[q]?.own; if (o && o !== nid) s.add(o); }
      for (const [q] of p.sea || []) { const o = S.prov[q]?.own; if (o && o !== nid) s.add(o); }
    }
  }
  return s;
}
const regionOf = (S, n) => P[S.nat[n]?.cap]?.reg;
// who this nation actually deals with: neighbours, region, bloc partners, old ties, great powers
export function relevant(S, nid) {
  const c = cache(S);
  let l = c.rel.get(nid);
  if (!l) {
    const s = new Set(neighbours(S, nid));
    for (const id of S.nat[nid]?.blocs || []) for (const m of S.blocs[id]?.members || []) s.add(m);
    for (const x of S.ties[nid] || []) s.add(x);
    for (const x of c.great) s.add(x);
    for (const x of c.regions.get(regionOf(S, nid)) || []) s.add(x);
    s.delete(nid);
    c.rel.set(nid, l = [...s].filter(x => alive(S, x)));
  }
  return l;
}
export const isRelevant = (S, a, b) => relevant(S, a).includes(b) || relevant(S, b).includes(a);

let mapW = 0;
export function distKm(S, a, b) {
  const x = P[S.nat[a]?.cap], y = P[S.nat[b]?.cap];
  if (!x || !y) return 8000;
  mapW ||= Math.max(1000, ...Object.values(P).map(p => p.x || 0));
  let dx = Math.abs(x.x - y.x);
  if (dx > mapW / 2) dx = mapW - dx;
  return Math.hypot(dx, x.y - y.y) * (40000 / mapW);
}

// ---- relations ----
export function adjust(S, a, b, dv, k, text) {
  if (a === b || !dv || !S.nat[a] || !S.nat[b]) return;
  const r = (S.rel[key(a, b)] ||= { v: 0, g: [] });
  const before = r.v;
  r.v = clampV(r.v + dv);
  const d = r.v - before;
  if (!d || !text) return; // no text: moves the score only, to keep the save small
  let g = r.g.find(e => e.k === k);
  if (!g) { r.g.push(g = { k, v: 0, t: S.t, text }); if (r.g.length > 4) r.g.splice(r.g[0].k === 'history' ? 1 : 0, 1); }
  g.v = Math.round((g.v + d) * 10) / 10; g.t = S.t; g.text = text;
}
const inBoth = (S, a, b) => {
  const x = S.nat[a]?.blocs, y = S.nat[b]?.blocs;
  if (x && y) for (const id of x) if (y.includes(id) && S.blocs[id]) return true;
  return false;
};
export const allied = (S, a, b) => {
  const y = S.nat[b]?.blocs;
  if (y) for (const id of S.nat[a]?.blocs || []) if (y.includes(id) && S.blocs[id]?.rules.mutualDefence) return true;
  return false;
};
// adds up what colours a relation right now; fills `out` with the reasons when asked
function colour(S, a, b, out) {
  const A = S.nat[a], B = S.nat[b];
  if (!A || !B) return 0;
  let sum = 0, n = 0, defence = null, first = null;
  if (B.blocs) for (const id of A.blocs || []) {
    const bloc = B.blocs.includes(id) && S.blocs[id];
    if (!bloc) continue;
    n++; first ||= bloc;
    if (bloc.rules.mutualDefence) defence ||= bloc;
  }
  let v;
  if (n) { sum += v = Math.min(20, (defence ? 12 : 0) + 3 * n); if (out) out.push({ text: defence ? `Allies in ${defence.name}` : `Both in ${first.name}`, v }); }
  if (atWar(S, a, b)) { sum += -100; if (out) out.push({ text: 'You are at war', v: -100 }); }
  if (A.gov === 'democracy' && B.gov === 'democracy') { sum += 5; if (out) out.push({ text: 'Both are democracies', v: 5 }); }
  else if ((A.gov === 'democracy' && B.gov === 'junta') || (B.gov === 'democracy' && A.gov === 'junta')) { sum += -8; if (out) out.push({ text: 'Democracy dislikes military rule', v: -8 }); }
  const s = between(S.sanctions, a, b)[0];
  if (s) { sum += v = -5 * s.lvl; if (out) out.push({ text: `Sanctions by ${name(S, s.by)}`, v }); }
  if (between(S.deals, a, b).length) { sum += 8; if (out) out.push({ text: 'Agreements in force', v: 8 }); }
  if (B.threat > 25 && !n) { sum += v = -Math.round((B.threat - 25) / 3); if (out) out.push({ text: `${B.name} looks dangerous`, v }); }
  return sum;
}
export function modifiers(S, a, b) {
  const out = [];
  colour(S, a, b, out);
  return out;
}
const rawScore = (S, a, b) => (S.rel[a < b ? a + '|' + b : b + '|' + a]?.v || 0) + colour(S, a, b);
// set only inside plan(), which reads S and never writes it: the same pairs are asked for by every observer
let memo = null;
export function score(S, a, b) {
  if (!memo) return clampV(rawScore(S, a, b));
  const k = a + '|' + b;
  let v = memo.get(k);
  if (v === undefined) memo.set(k, v = clampV(rawScore(S, a, b)));
  return v;
}
export function relation(S, a, b) {
  const mods = modifiers(S, a, b), g = S.rel[key(a, b)]?.g || [];
  return { v: score(S, a, b), reasons: [...g.map(e => ({ text: e.text, v: e.v })), ...mods].filter(r => r.v).sort((x, y) => Math.abs(y.v) - Math.abs(x.v)) };
}

// ---- friends and leverage ----
// who would really stand with x against `vs`, and how reliably (0..1)
export function backers(S, x, vs) {
  const m = new Map();
  const add = (n, w) => {
    if (n === x || n === vs || !alive(S, n)) return;
    const loyal = Math.max(0, Math.min(1, 0.55 + score(S, n, x) / 150 - Math.max(0, score(S, n, vs)) / 120));
    const v = Math.round(loyal * w * 100) / 100;
    if (v > (m.get(n) || 0)) m.set(n, v);
  };
  for (const id of S.nat[x]?.blocs || []) {
    const b = S.blocs[id];
    const w = b?.rules.mutualDefence ? 0.8 : b?.rules.jointSanctions ? 0.25 : 0;
    if (w) for (const n of b.members) add(n, w);
  }
  for (const g of S.guar) if (g.of === x) add(g.by, 0.9);
  if (S.puppets[x]) add(S.puppets[x], 1);
  for (const d of S.demands) if (d.to === x && d.from === vs && d.backers) for (const n of d.backers) add(n, 1);
  return [...m].filter(e => e[1] > 0.1).map(([nid, w]) => ({ nid, w }));
}
// share of a's trade that is with b (ownership and geography only, so it is stable)
// total over neighbours, region and great powers only: depends on borders alone, so it is rebuilt rarely
function grossOf(S, a) {
  const c = cache(S);
  let d = c.dep.get(a);
  if (!d) {
    const map = new Map();
    let tot = 0;
    for (const n of new Set([...neighbours(S, a), ...c.great, ...(c.regions.get(regionOf(S, a)) || [])])) { const v = trade.grossValue(S, a, n); map.set(n, v); tot += v; }
    c.dep.set(a, d = { tot, map });
  }
  return d;
}
export const gross = (S, a, b) => grossOf(S, a).map.get(b) ?? trade.grossValue(S, a, b);
export function dependence(S, a, b) {
  const d = grossOf(S, a);
  if (!d.tot) return 0;
  const v = d.map.get(b);
  if (v !== undefined) return v / d.tot;
  const far = trade.grossValue(S, a, b);
  return far / (d.tot + far);
}
export function leverageInfo(S, x, target) {
  const weigh = (who, vs) => {
    const f = backers(S, who, vs);
    let w = S.nat[who]?.pow || 0.1;
    for (const b of f) w += (S.nat[b.nid].pow || 0) * b.w * 0.6;
    return { w, f };
  };
  const me = weigh(x, target), them = weigh(target, x);
  const dep = dependence(S, x, target), theirs = dependence(S, target, x);
  const ratio = (me.w + 0.3) / (them.w + 0.3) * (1 - 0.6 * dep) * (1 + 0.6 * theirs);
  const level = ratio < LEV.low ? 'low' : ratio < LEV.high ? 'medium' : 'high';
  const top = f => f.sort((p, q) => (S.nat[q.nid].pow * q.w) - (S.nat[p.nid].pow * p.w)).slice(0, 4).map(b => b.nid);
  const why = `${name(S, x)} with friends weighs ${Math.round(me.w)}, ${name(S, target)} with friends ${Math.round(them.w)}.` +
    (dep > 0.08 ? ` ${Math.round(dep * 100)}% of ${name(S, x)}'s trade is with ${name(S, target)}.` : '');
  return { ratio: Math.round(ratio * 100) / 100, level, mine: me.w, theirs: them.w, friends: top(me.f), foes: top(them.f), dependence: dep, why };
}
export const leverage = (S, x, target) => leverageInfo(S, x, target).ratio;

// ---- outrage ----
export const claimsOn = (S, by, on) => S.claims.some(c => c.by === by && (c.on === on || S.prov[c.on]?.own === on));
export function outrage(S, obs, actor, kind, target) {
  const reasons = [];
  let v = OUTRAGE[kind] ?? 20;
  const mul = (f, text) => { if (f !== 1) { v *= f; reasons.push({ text, v: Math.round((f - 1) * 100) }); } };
  if (obs === target) mul(1.6, 'It is aimed at us');
  else {
    const t = score(S, obs, target);
    mul(1 + t / 120, t > 0 ? `${name(S, target)} is a friend` : `We do not care much for ${name(S, target)}`);
    if (neighbours(S, obs).has(target)) mul(1.3, `It sides with ${name(S, target)}, its neighbour`);
    if (inBoth(S, obs, target)) mul(1.3, `${name(S, target)} is in our bloc`);
    if (S.nat[obs].gov === S.nat[target]?.gov) mul(1.1, 'A government like ours');
    mul(1 / (1 + Math.max(0, distKm(S, obs, target) - 2000) / 9000), 'It is far away');
  }
  // the war being judged must not colour the judgement
  const a = clampV(rawScore(S, obs, actor) + (atWar(S, obs, actor) ? 100 : 0));
  mul(Math.max(0.3, 1 - a / 150), a > 0 ? `${name(S, actor)} is our friend` : `We already distrust ${name(S, actor)}`);
  if (allied(S, obs, actor)) mul(0.35, `${name(S, actor)} is our ally`);
  if (claimsOn(S, actor, target)) mul(0.65, 'There is an old claim behind it');
  if (S.wars.some(w => w.a === target && w.b === actor)) mul(0.3, `${name(S, target)} attacked first`);
  else if (S.wars.some(w => w.a === target && w.b !== actor && allied(S, actor, w.b))) mul(0.4, 'Done to defend an ally');
  return { v: Math.round(Math.min(150, v)), reasons };
}

// ---- reactions: one function decides them, for the forecast and for the real thing ----
const TEXT = {
  join: 'will join the war against you', complain: 'will complain', condemn: 'will condemn you and vote against you', drift: 'will move its trade elsewhere',
  recall: 'will recall its ambassador and cancel deals', tariff: 'will put tariffs on you', sanction: 'will put sanctions on you',
  embargo: 'will freeze your assets and stop all trade', arm: 'will send weapons to your target',
};
const DONE = {
  complain: 'complained', condemn: 'condemned {on}', drift: 'is moving its trade away from {on}', recall: 'recalled its ambassador from {on}',
  tariff: 'put tariffs on {on}', sanction: 'put sanctions on {on}', embargo: 'froze the assets of {on}', arm: 'is sending weapons against {on}',
};
const HEAVY = { join: 9, embargo: 8, sanction: 6, arm: 5, tariff: 4, recall: 3, drift: 2, condemn: 1, complain: 0 };
const HIT = { complain: 3, condemn: 7, drift: 6, recall: 12, tariff: 10, sanction: 18, embargo: 30, arm: 8 };
// certainty falls when the case is close to a threshold
function sure(o, lev) {
  const m = Math.min(...[15, 35, 45, 60, 70, 90].map(t => Math.abs(o - t) / 8), Math.abs(lev - LEV.low) / 0.15, Math.abs(lev - LEV.high) / 0.3);
  return m >= 1 ? 1 : Math.round((0.6 + 0.4 * m) * 100) / 100;
}
export function plan(S, actor, kind, target, only) {
  if (memo) return weighUp(S, actor, kind, target, only);
  memo = new Map();
  try { return weighUp(S, actor, kind, target, only); } finally { memo = null; }
}
function weighUp(S, actor, kind, target, only) {
  const obs = new Set([target, ...relevant(S, target)]);
  if (kind !== 'demand' && kind !== 'sanction') { const near = neighbours(S, actor); for (const n of relevant(S, actor)) if (near.has(n) || isGreat(S, n)) obs.add(n); }
  obs.delete(actor);
  for (const h of humans(S)) obs.delete(h); // people choose their own reaction
  const joins = kind === 'war' ? new Set(diplomacy.defenders?.(S, actor, target) ?? blocs.defenders(S, actor, target)) : new Set();
  const out = [];
  for (const o of obs) {
    if (!alive(S, o) || (only && !only(o))) continue;
    if (joins.has(o)) { out.push({ nid: o, reaction: 'join', why: `It has promised to defend ${name(S, target)}`, certainty: 1, o: 100 }); continue; }
    if (atWar(S, o, actor) && o !== target) continue;
    const { v: rage, reasons } = outrage(S, o, actor, kind, target);
    if (rage < 15) continue;
    const top = reasons.filter(x => x.text !== 'It is far away').sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0]?.text || `${name(S, actor)} did this`;
    // mild anger only ever ends in words, whatever the strength, so skip the weighing
    if (rage < 35) { out.push({ nid: o, reaction: 'complain', why: top, certainty: 1, o: rage }); continue; }
    const L = leverageInfo(S, o, actor);
    const eff = rage * (1 - Math.min(0.5, L.dependence * 1.5)); // nobody cuts off their best customer lightly
    let r;
    if (L.level === 'low') r = eff >= 60 && L.dependence < 0.1 ? 'drift' : eff >= 45 ? 'condemn' : 'complain';
    else if (L.level === 'medium') r = eff >= 60 ? 'tariff' : eff >= 35 ? 'recall' : 'complain';
    else r = eff >= 90 && (o === target || isGreat(S, o)) ? 'embargo' : eff >= 70 ? 'sanction' : eff >= 45 ? 'tariff' : eff >= 35 ? 'recall' : 'complain';
    const friend = o !== target && kind === 'war' && L.level !== 'low' && eff >= 55 && score(S, o, target) >= 20 && (isGreat(S, o) || neighbours(S, o).has(target));
    const why = top;
    const note = L.level === 'low' && rage >= 45 ? '. Too weak to do more' : L.dependence > 0.15 ? '. It needs your trade' : '';
    const c = sure(eff, L.ratio);
    out.push({ nid: o, reaction: r, why: why + note, certainty: c, o: rage });
    if (friend) out.push({ nid: o, reaction: 'arm', why: `It wants ${name(S, target)} to hold`, certainty: c, o: rage });
  }
  return out.sort((a, b) => HEAVY[b.reaction] - HEAVY[a.reaction] || (S.nat[b.nid].pow || 0) - (S.nat[a.nid].pow || 0) || (a.nid < b.nid ? -1 : 1));
}

const WHAT = { war: 'went to war', annex: 'annexed land', brokenPact: 'broke its word', nuke: 'used a nuclear weapon', coup: 'plotted a coup', fundRebels: 'armed rebels', subversion: 'was caught meddling', strike: 'bombed', demand: 'made demands', sanction: 'put sanctions', puppet: 'made a puppet state', passage: 'closed a sea lane', toll: 'started charging ships', spy: 'was caught spying', water: 'cut off water', nationalise: 'seized our company sites' };
function queueReactions(S, list, by, on) {
  for (const x of list) {
    if (x.reaction === 'join' || !chance(S, x.certainty)) continue;
    // words cost nothing and need no queue
    if (x.reaction === 'complain') { adjust(S, x.nid, by, -HIT.complain, 'reaction'); continue; }
    S.react.push({ at: S.t + 30 + Math.floor(rand(S) * 8 * H), by: x.nid, on: by, r: x.reaction, for: on, o: x.o });
  }
}
const SLICES = 6;
// one slice of the observers per step
function workPlans(S) {
  const p = S.plans?.[0];
  if (!p) return;
  if (alive(S, p.by) && alive(S, p.on)) {
    const only = o => (S.nat[o].id.charCodeAt(0) * 7 + S.nat[o].id.charCodeAt(1) * 3 + S.nat[o].id.charCodeAt(2)) % SLICES === p.k;
    queueReactions(S, plan(S, p.by, p.kind, p.on, only), p.by, p.on);
    if (++p.k < SLICES) return;
  }
  S.plans.shift();
}

// D calls this for 'war' | 'annex' | 'brokenPact' | 'nuke' | 'peace'; H for exposed subversion. Safe to call twice.
// later: the world's reaction is worked out over the next few steps, so a capture does not stall the game
export function hostile(S, by, on, kind, { pid, only, later, planned } = {}) {
  ensure(S);
  if (!S.nat[by] || !S.nat[on] || by === on) return [];
  if (kind === 'peace') {
    adjust(S, by, on, 15, 'peace', 'We made peace');
    delete S.acted[`war|${by}|${on}`]; delete S.acted[`war|${on}|${by}`];
    return [];
  }
  const id = kind === 'war' ? `war|${by}|${on}` : `${kind}|${by}|${on}|${pid || ''}`;
  if (S.acted[id] !== undefined && (kind === 'war' || S.t - S.acted[id] < H)) return [];
  const list = later ? [] : planned || plan(S, by, kind, on, only);
  S.acted[id] = S.t;
  const just = (claimsOn(S, by, on) ? 0.6 : 1) * (S.wars.some(w => w.a === on && w.b === by) ? 0.2 : 1);
  S.nat[by].aggro = Math.min(100, (S.nat[by].aggro || 0) + (AGGRO[kind] || 0) * just);
  if (kind === 'war' || kind === 'brokenPact' || kind === 'nuke') S.nat[by].rep = Math.max(0, (S.nat[by].rep ?? 60) - Math.round(AGGRO[kind] * just * 0.6));
  adjust(S, by, on, -(OUTRAGE[kind] || 20) * 0.5, kind, `${name(S, by)} ${WHAT[kind] || 'acted against us'}`);
  queueReactions(S, list, by, on);
  if (later) { (S.plans ||= []).push({ by, on, kind, k: 0 }); if (S.plans.length > 30) S.plans.shift(); }
  if (kind === 'nuke') for (const n of relevant(S, on)) if (n !== by) adjust(S, n, by, -40, 'nuke', `${name(S, by)} used a nuclear weapon`);
  return list;
}

function applyReaction(S, x) {
  const { by, on, r } = x;
  if (!alive(S, by) || !alive(S, on) || isHuman(S, by)) return;
  adjust(S, by, on, -HIT[r] * Math.min(1.2, (x.o || 60) / 60), 'reaction', `${name(S, by)} reacted to what ${name(S, on)} did`);
  if (r === 'recall' || r === 'drift') trade.cutDeals(S, by, on);
  // only great powers and those next door turn anger into sanctions; the rest have had their say
  const near = isGreat(S, by) || neighbours(S, by).has(on) || neighbours(S, by).has(x.for);
  const lvl = near && { tariff: 1, sanction: 2, embargo: 3 }[r];
  if (lvl) trade.setSanction(S, by, on, lvl, `what you did to ${name(S, x.for)}`);
  if (r === 'arm') sendArms(S, by, x.for);
  if (r !== 'complain' && (isHuman(S, on) || isHuman(S, x.for))) {
    const text = `${name(S, by)} ${DONE[r].replace('{on}', name(S, on))}.`;
    addNews(S, { kind: 'diplo', text, nids: [by, on] });
    tell(S, on, { kind: 'diplo', text });
  }
}
export function sendArms(S, from, to) {
  const cap = S.nat[to]?.cap, f = S.nat[from];
  if (!cap || !f?.res || f.res.gold < 100) return;
  const n = Math.min(60, Math.ceil((f.pow || 1) / 2) + 5);
  f.res.gold -= Math.min(f.res.gold, n * 10);
  S.prov[cap].units.inf += n;
  addNews(S, { kind: 'war', text: `${f.name} sent weapons to ${name(S, to)}.`, pid: cap, nids: [from, to] });
}

// ---- the forecast the player sees before acting ----
const targetOf = (S, args) => args.nid || args.on || (S.nat[args.to] ? args.to : null) || S.prov[args.to || args.pid]?.own || (S.nat[args.target] ? args.target : S.prov[args.target]?.own);
const KIND_OF = { declareWar: 'war', attack: 'war', airborne: 'war', strike: 'strike', demand: 'demand', sanction: 'sanction', breakPact: 'brokenPact', coup: 'coup', fundRebels: 'fundRebels', subvert: 'subversion', nuke: 'nuke', denounce: 'denounce', annex: 'annex', puppet: 'puppet', water: 'water', setPassage: 'passage' };
// company moves: who the real reaction will be aimed at. Seizing a caught company's site angers nobody.
function companyMove(S, nid, act, { site }) {
  const s = (S.sites || []).find(x => x.id === site);
  if (!s) return { on: null };
  if (act === 'nationalise') {
    const caughtOut = S.causes?.[`${nid}|${s.home}`] > S.t;
    return { on: caughtOut || s.home === nid ? null : s.home, kind: 'nationalise' };
  }
  const on = S.prov[s.pid].own, hidden = { 1: 'monopoly', 2: 'guards', 3: 'rule' }[s.step];
  if (!hidden) return { on: null };
  // company rule is open for all to see; the lower steps only cause outrage if we are caught
  return { on, kind: s.step === 3 ? 'puppet' : 'subversion', odds: mood.covertOdds(S, nid, on, hidden), ifCaught: s.step < 3 };
}
export function consequences(S, nid, act, args = {}) {
  ensure(S);
  const firm = act === 'nationalise' || act === 'raiseStep' ? companyMove(S, nid, act, args) : null;
  const sea = act === 'setPassage' ? passages.judge(S, nid, args) : null;
  const on = sea ? sea.on : firm ? firm.on : targetOf(S, args), kind = sea ? sea.kind : firm ? firm.kind : KIND_OF[act];
  if (!kind || !on || on === nid || !S.nat[on]) return { list: [], all: [], totals: {}, leverage: null, summary: 'Nothing much will happen.' };
  const all = plan(S, nid, kind, on, sea?.only);
  const totals = {};
  for (const x of all) totals[x.reaction] = (totals[x.reaction] || 0) + 1;
  const L = leverageInfo(S, nid, on);
  const res = { list: all.slice(0, 8).map(x => ({ nid: x.nid, reaction: x.reaction, text: `${name(S, x.nid)} ${TEXT[x.reaction]}`, why: x.why, certainty: x.certainty })), all, totals, leverage: L };
  const hard = new Set(all.filter(x => HEAVY[x.reaction] >= 4).map(x => x.nid)).size;
  const hidden = { coup: 'coup', fundRebels: 'separatists', subvert: args.kind }[act];
  if (firm?.odds) { res.odds = firm.odds; res.ifCaught = !!firm.ifCaught; }
  if (hidden) res.odds = mood.covertOdds?.(S, nid, args.pid || args.nid || args.target || on, hidden);
  res.summary = (L.level === 'high' ? 'You are far stronger than them and their friends. ' : L.level === 'medium' ? 'This is a fairly even match. ' : 'They and their friends are stronger than you. ') +
    (hard ? `${hard} ${hard === 1 ? 'country' : 'countries'} will really hurt you for this.` : all.length ? 'Expect mostly words.' : 'Nobody will care much.');
  if (firm?.ifCaught) res.summary = `Nothing happens unless we are caught (${Math.round(res.odds.caught * 100)}% chance). If we are: ${res.summary}`;
  if (sea) res.passage = passages.preview(S, nid, args);
  if (act === 'sanction') res.damage = trade.sanctionDamage(S, nid, on, args.lvl || 1);
  if (act === 'demand') res.answer = judgeDemand(S, { from: nid, to: on, want: args.want || { type: 'money' } });
  return res;
}

// ---- demands and ultimatums ----
const price = w => WANT[w.type] ?? 30;
export function wantText(S, w) {
  return {
    money: () => `pay ${w.gold} gold`, resources: () => `sell ${Object.keys(w.res || {}).join(' and ')} at half price`, basing: () => 'give military bases',
    endDeal: () => `end all agreements with ${name(S, w.with)}`, leaveBloc: () => `leave ${S.blocs[w.bloc]?.name || 'the bloc'}`,
    liftSanction: () => `lift sanctions on ${name(S, w.on)}`, stopWar: () => `stop the war on ${name(S, w.on)}`, cede: () => `hand over ${P[w.pid]?.name || w.pid}`,
    openPassage: () => `open ${w.name || 'the sea lane'} to shipping`,
    joinBloc: () => `join ${S.blocs[w.bloc]?.name || 'the bloc'}`, deal: () => `sign ${/^[aeiou]/.test(trade.KINDS[w.kind]) ? 'an' : 'a'} ${trade.KINDS[w.kind]} agreement`,
  }[w.type]?.() || 'do something';
}
// what a sensible target would answer
export function judgeDemand(S, d) {
  if (d.want.type === 'joinBloc') { const y = blocs.willJoin(S, d.to, d.want.bloc); return { how: y.yes ? 'accept' : 'refuse', why: y.why }; }
  if (d.want.type === 'deal') { const y = trade.dealEval(S, d.from, d.to, d.want.kind, d.want.give, d.want.get); return { how: y.yes ? 'accept' : 'refuse', why: y.why }; }
  const L = leverage(S, d.from, d.to), p = price(d.want), give = p / 12, who = name(S, d.from);
  if (L >= give) return { how: 'accept', why: `${who} is far too strong to refuse over this` };
  if (!d.backers && L > 0.6 && backers(S, d.to, d.from).some(b => b.w > 0.4 && S.nat[b.nid].pow > (S.nat[d.to].pow || 0))) return { how: 'backing', why: 'Friends may stand with them' };
  if (L >= give * 0.6 && p < 60) return { how: 'counter', why: `${who} is strong, so they will offer money instead` };
  return { how: 'refuse', why: L < 1 ? `${who} cannot force the point` : 'National pride will not allow it' };
}
export const demandAdvice = (S, id) => { const d = S.demands.find(x => x.id === id); return d ? judgeDemand(S, d) : null; };
const offerKey = d => `offer|${d.from}|${d.to}|${d.want.kind || d.want.bloc}`;
export function makeDemand(S, from, to, want) {
  const d = { id: S.nextId++, from, to, want, until: S.t + GEO_H.demandOpen * H, state: 'open', heat: 0 };
  S.demands.push(d);
  // a friendly offer the player turned down does not come back for three days, nor twice at once
  const soft = want.type === 'deal' || want.type === 'joinBloc';
  if (soft && isHuman(S, to) && (S.t - (S.acted[offerKey(d)] ?? -1e9) < 72 * H || S.demands.some(x => x !== d && x.state === 'open' && x.to === to && offerKey(x) === offerKey(d)))) {
    d.state = 'dropped';
    return d;
  }
  if (want.type !== 'deal' && want.type !== 'joinBloc') adjust(S, from, to, -6, 'demand', `${name(S, from)} made demands`);
  const text = want.type === 'deal' ? `${name(S, from)} offers you ${/^a/.test(trade.KINDS[want.kind]) ? 'an' : 'a'} ${trade.KINDS[want.kind]} agreement.`
    : want.type === 'joinBloc' ? `${name(S, from)} invites you to join ${S.blocs[want.bloc]?.name || 'its bloc'}.`
      : `${name(S, from)} wants you to ${wantText(S, want)}.`;
  tell(S, to, { kind: 'demand', text, ref: d.id });
  return d;
}
export function peace(S, a, b) {
  if (diplomacy.makePeace) return diplomacy.makePeace(S, a, b);
  S.wars = S.wars.filter(x => !((x.a === a && x.b === b) || (x.b === a && x.a === b)));
  hostile(S, a, b, 'peace');
}
function enact(S, d) {
  const { from, to, want: w } = d, A = S.nat[from], B = S.nat[to];
  switch (w.type) {
    case 'money': { const g = Math.min(B.res.gold, w.gold); B.res.gold -= g; A.res.gold += g; break; }
    case 'resources': trade.addDeal(S, to, from, 'goods', w.res, { gold: Math.round(Object.entries(w.res).reduce((s, [k, v]) => s + v * (WORTH[k] || 1), 0) / 2) }, S.t + 72 * H); break;
    case 'basing': trade.addDeal(S, to, from, 'basing'); break;
    case 'endDeal': trade.cutDeals(S, to, w.with); break;
    case 'leaveBloc': blocs.removeMember(S, w.bloc, to); break;
    case 'liftSanction': trade.removeSanction(S, to, w.on); break;
    case 'stopWar': peace(S, to, w.on); break;
    case 'cede': if (S.prov[w.pid]?.own === to) setOwner(S, w.pid, from); break;
    case 'openPassage': passages.force(S, w.id); break;
    case 'joinBloc': blocs.addMember(S, w.bloc, to); break;
    case 'deal': trade.addDeal(S, from, to, w.kind, w.give, w.get); break;
  }
}
// why a demand can no longer be met: the world moved on while it sat on the desk
function moot(S, d) {
  const w = d.want, b = w.bloc && S.blocs[w.bloc];
  if (atWar(S, d.from, d.to)) return 'You are at war with them.';
  if (w.bloc && !b) return 'That bloc is gone.';
  if (w.type === 'joinBloc' && b.members.some(m => atWar(S, m, d.to))) return 'You are at war with a member.';
  if (w.type === 'stopWar' && !atWar(S, d.to, w.on)) return 'That war is already over.';
  return null;
}
export function answer(S, d, how) {
  const { from, to } = d, soft = d.want.type === 'deal' || d.want.type === 'joinBloc';
  if (how === 'accept') {
    d.state = 'accepted';
    enact(S, d);
    if (!soft) { adjust(S, from, to, 3, 'demand', `${name(S, to)} gave in`); S.nat[to].rep = Math.max(0, (S.nat[to].rep ?? 60) - 3); }
  } else if (how === 'counter') {
    if (leverage(S, from, to) >= price(d.want) / 10) return answer(S, d, 'refuse');
    const gold = Math.min(S.nat[to].res.gold, price(d.want) * 12);
    S.nat[to].res.gold -= gold; S.nat[from].res.gold += gold;
    d.state = 'countered';
  } else if (how === 'backing') {
    d.backers = backers(S, to, from).filter(b => b.w > 0.3).map(b => b.nid);
    if (!d.backers.length || leverage(S, from, to) >= 1) return answer(S, d, 'refuse');
    d.state = 'dropped';
    adjust(S, from, to, -4, 'demand', `${name(S, to)} called its friends`);
  } else {
    d.state = soft ? 'refused' : 'ladder';
    if (soft) S.acted[offerKey(d)] = S.t;
    d.next = S.t + GEO_H.rung * H;
    d.heat = 0;
    if (!soft) {
      adjust(S, from, to, -8, 'demand', `${name(S, to)} said no`);
      const n = S.nat[to];
      n.rep = Math.min(100, (n.rep ?? 60) + 3);
      n.happy = Math.min(100, (n.happy ?? 60) + 5);
    }
  }
  const word = d.state === 'accepted' ? 'agreed to' : d.state === 'countered' ? 'paid instead of agreeing to' : d.state === 'dropped' ? 'got its friends to block the demand to' : 'refused to';
  const text = soft ? `${name(S, to)} ${d.state === 'accepted' ? 'accepted' : 'turned down'} ${d.want.type === 'deal' ? `a ${trade.KINDS[d.want.kind]} agreement` : 'an invitation'} from ${name(S, from)}.`
    : `${name(S, to)} ${word} ${wantText(S, d.want)} for ${name(S, from)}.`;
  tell(S, from, { kind: 'demand', text, ref: d.id });
  if (isHuman(S, from) || isHuman(S, to) || (!soft && isGreat(S, from))) addNews(S, { kind: 'diplo', text, nids: [from, to] });
  return d.state;
}
// highest rung the demander is willing to climb to
export function maxRung(S, d) {
  const L = leverage(S, d.from, d.to), p = price(d.want), A = S.nat[d.from];
  let m = L >= 4 ? 5 : L >= 2.2 ? 4 : L >= LEV.high ? 2 : L >= 0.8 ? 1 : 0;
  if (p < 30) m = Math.min(m, 3);
  if (m === 5 && ((p < 60 && A.gov === 'democracy') || (!neighbours(S, d.from).has(d.to) && !isGreat(S, d.from)))) m = 4;
  return m;
}
function climb(S, d) {
  const { from, to } = d, max = maxRung(S, d), h = d.stepped ? d.heat + 1 : 0;
  if (h > max) { d.state = 'dropped'; tell(S, to, { kind: 'demand', text: `${name(S, from)} has let the matter drop.` }); return; }
  d.heat = h; d.stepped = true;
  d.next = S.t + GEO_H.rung * H;
  const who = name(S, from);
  adjust(S, from, to, -5, 'ladder', `${who} is pressing us`);
  if (h === 1) trade.setSanction(S, from, to, 1, 'a refused demand');
  if (h === 2) trade.setSanction(S, from, to, 2, 'a refused demand');
  if (h === 4) {
    const pid = provsOf(S, to).find(q => (P[q]?.land || []).some(r => S.prov[r]?.own === from)) || S.nat[to].cap;
    if (pid) battle.hitGarrison?.(S, pid, 0.06, 'border clash');
  }
  if (h === 5) {
    if (!atWar(S, from, to) && !diplomacy.checks?.declareWar?.(S, from, { nid: to })) diplomacy.actions?.declareWar?.(S, from, { nid: to });
    d.state = 'war';
  }
  const text = `${who} answered ${name(S, to)} with ${RUNGS[h]}.`;
  tell(S, to, { kind: 'demand', text, ref: d.id });
  if (h >= 2 || isHuman(S, from) || isHuman(S, to)) addNews(S, { kind: 'diplo', text, nids: [from, to] });
}

// ---- threat and containment ----
export function threatOf(S, nid) {
  const n = S.nat[nid];
  if (!n?.alive) return 0;
  let land = 0;
  for (const pid of provsOf(S, nid)) { const p = S.prov[pid]; if (p.core && p.core !== nid) land += 2 + Math.sqrt(p.gdp ?? 4) / 2; }
  return Math.round(Math.min(100, land + Math.max(0, (n.pow || 0) - (n.basePow || 0)) + (n.aggro || 0)));
}
export function containment(S, nid) {
  const threat = S.nat[nid]?.threat || 0;
  const level = threat >= 70 ? 3 : threat >= 50 ? 2 : threat >= 30 ? 1 : 0;
  const near = level ? neighbours(S, nid) : null;
  const members = level ? relevant(S, nid).filter(m => S.puppets[m] !== nid && (level === 3 || !allied(S, m, nid)) &&
    (near.has(m) || isGreat(S, m)) && score(S, m, nid) < (level === 3 ? 30 : level === 2 ? 5 : -15)) : [];
  return { threat, level, members, text: ['The world is calm about this country.', 'Neighbours are rearming.', 'Blocs are closing ranks and arming its enemies.', 'The world is uniting against it.'][level] };
}
function contain(S, nid) {
  const { level, members } = containment(S, nid);
  if (!members.length) return;
  const m = pick(S, members), n = S.nat[m];
  if (isHuman(S, m)) return;
  const cost = 120 * level;
  if (n.cap && n.res.gold >= cost) { n.res.gold -= cost; S.prov[n.cap].units.inf += 4 * level; }
  adjust(S, m, nid, -level, 'threat', `${name(S, nid)} keeps growing`);
  if (level < 2) return;
  const other = pick(S, members);
  if (other !== m && neighbours(S, nid).has(other) && !S.guar.some(g => g.by === m && g.of === other) && score(S, m, other) > (level === 3 ? -100 : -60)) {
    S.guar.push({ by: m, of: other, vs: nid });
    adjust(S, m, other, level === 3 ? 25 : 10, 'common', `United against ${name(S, nid)}`);
    addNews(S, { kind: 'diplo', text: `${n.name} and ${name(S, other)} are standing together against ${name(S, nid)}.`, nids: [m, other, nid] });
  }
  for (const w of S.wars) {
    const victim = w.a === nid ? w.b : w.b === nid ? w.a : null;
    if (victim && victim !== m && isGreat(S, m)) { sendArms(S, m, victim); break; }
  }
}

// ---- war's side effects ----
export function onCasualties(S, nid, n, pid) {
  const x = S.nat[nid];
  if (!x || !(n > 0)) return;
  ensure(S);
  const soft = x.gov === 'democracy' ? 1.5 : x.gov === 'autocracy' ? 0.7 : 1;
  x.weary = Math.min(100, (x.weary || 0) + Math.min(8, (40 * n) / ((x.army0 || 100) + 100)) * soft);
  if (!pid || n < 20) return;
  // refugees cross into a neighbouring country
  const to = (P[pid]?.land || []).map(q => S.prov[q]?.own).find(o => o && o !== nid && !atWar(S, o, nid));
  if (!to) return;
  const h = S.nat[to], p = S.prov[h.cap];
  h.res.gold = Math.max(0, h.res.gold - Math.min(150, n));
  if (p) p.stab = Math.max(0, p.stab - 1);
  if (isHuman(S, to) && S.t - (S.acted[`ref|${to}`] ?? -1e9) > 12 * H) {
    S.acted[`ref|${to}`] = S.t;
    tell(S, to, { kind: 'info', text: `Refugees are arriving from ${x.name}. They cost gold and stir unrest.` });
  }
}
export function setPuppet(S, nid, master) {
  ensure(S);
  if (!master) delete S.puppets[nid];
  else if (nid !== master && S.nat[nid] && S.nat[master] && S.puppets[master] !== nid) {
    hostile(S, master, nid, 'puppet');
    S.puppets[nid] = master;
  }
}
export const puppetMaster = (S, nid) => S.puppets[nid] || null;

// ---- countries born during play ----
export function onNewNation(S, nid, from) {
  ensure(S);
  const n = S.nat[nid];
  if (!n || S.known[nid]) return;
  S.known[nid] = 1;
  from ??= provsOf(S, nid).map(pid => S.prov[pid].was).find(x => x && x !== nid);
  n.from = from || null;
  for (const pid of provsOf(S, nid)) S.prov[pid].was = nid;
  const par = from !== nid ? S.nat[from] : null;
  n.gov ||= par?.gov || 'hybrid';
  n.gdp = gdpNow(S, nid) || 1;
  Object.assign(n, { tier: n.tier || (n.gdp > 500 ? 'middle' : 'small'), nuke: n.nuke || 0, mil: n.mil ?? par?.mil ?? 10, pop: n.pop ?? 5, exports: n.exports || par?.exports || [], imports: n.imports || par?.imports || [], blocs: n.blocs || [], threat: 0, aggro: 0, weary: 0 });
  n.army0 = armyCount(S, nid);
  n.pow ||= natPower(S, nid);
  n.basePow ||= n.pow;
  S.recog[nid] = [];
  S.bv++;
  if (par) {
    link(S, nid, from);
    adjust(S, nid, from, -50, 'birth', `${n.name} broke away from ${par.name}`);
    for (const x of new Set([...neighbours(S, nid), ...relevant(S, from)])) {
      if (x === nid || x === from || !alive(S, x)) continue;
      const old = score(S, x, from);
      if (old <= -30) { adjust(S, nid, x, 30, 'birth', `${name(S, x)} is no friend of ${par.name} either`); link(S, nid, x); }
      else if (old >= 30) adjust(S, nid, x, -15, 'birth', `${name(S, x)} sides with ${par.name}`);
    }
  }
  for (const c of S.claims) if (provsOf(S, nid).includes(c.on) && alive(S, c.by)) { adjust(S, nid, c.by, -30, 'claim', `${name(S, c.by)} claims our land`); link(S, nid, c.by); }
}
export const recognises = (S, by, nid) => !S.recog?.[nid] || by === nid || S.recog[nid].includes(by);
export function recognise(S, by, nid) {
  if (recognises(S, by, nid)) return;
  S.recog[nid].push(by);
  adjust(S, by, nid, 20, 'recognise', `${name(S, by)} recognised us`);
  const from = S.nat[nid].from;
  if (from && S.nat[from]) adjust(S, by, from, -10, 'recognise', `${name(S, by)} recognised ${name(S, nid)}`);
}

function hourly(S, nid) {
  const n = S.nat[nid];
  const wars = S.wars.filter(w => w.a === nid || w.b === nid).length;
  // H owns mood and revolts and reads weary from here
  // a war against a far weaker country barely tires anyone: each enemy counts by its size against ours
  let strain = 0;
  for (const w of S.wars) if (w.a === nid || w.b === nid) strain += Math.min(1, (S.nat[w.a === nid ? w.b : w.a]?.pow || 0) / Math.max(1, n.pow || 0));
  n.weary = Math.max(0, Math.min(100, (n.weary || 0) + (strain >= 0.2 ? Math.min(2, strain) * (n.gov === 'democracy' ? 0.8 : 0.4) : wars ? 0 : -1.5)));
  if (wars && S.market?.price) {
    const size = Math.min(1, (n.pow || 1) / 40) * 0.01;
    for (const r of ['oil', 'food']) if (n.exports?.includes(r)) S.market.price[r] = Math.max(S.market.price[r], Math.min(r === 'oil' ? 12 : 3, Math.round(S.market.price[r] * (1 + size) * 1000) / 1000));
  }
  const m = S.puppets[nid];
  if (m) {
    if (!alive(S, m) || (S.nat[m].pow || 0) < (n.pow || 0)) { delete S.puppets[nid]; addNews(S, { kind: 'diplo', text: `${n.name} broke free.`, nids: [nid] }); }
    else { const g = Math.min(n.res.gold, provsOf(S, nid).length * 8); n.res.gold -= g; S.nat[m].res.gold += g; }
  }
  // smog drifts over borders and neighbours complain
  const smog = provsOf(S, nid).find(pid => S.prov[pid].smog > 60);
  if (smog && chance(S, 0.03)) {
    const o = (P[smog]?.land || []).map(q => S.prov[q]?.own).find(x => x && x !== nid);
    if (o) { adjust(S, nid, o, -4, 'smog', `Smog from ${n.name} is choking the border`); if (isHuman(S, o) || isHuman(S, nid)) addNews(S, { kind: 'diplo', text: `${name(S, o)} blames ${n.name} for the smog on its side of the border.`, pid: smog, nids: [o, nid] }); }
  }
}

const INCIDENTS = [
  [-5, 'Shots were fired across the border between {a} and {b}.'], [-3, '{a} and {b} are racing to buy weapons.'], [-4, 'A river water quarrel flared between {a} and {b}.'],
  [-2, 'A match between {a} and {b} ended in ugly scenes.'], [-4, '{a} and {b} expelled each other\'s diplomats.'], [5, '{a} and {b} opened quiet talks and things calmed down.'],
];
function rivalry(S, r) {
  if (!alive(S, r.a) || !alive(S, r.b) || atWar(S, r.a, r.b) || !chance(S, 0.015 * r.heat)) return;
  const [dv, tpl] = INCIDENTS[Math.floor(rand(S) * INCIDENTS.length)];
  const text = tpl.replace('{a}', name(S, r.a)).replace('{b}', name(S, r.b));
  adjust(S, r.a, r.b, dv, 'rivalry', (dv > 0 ? 'Talks over ' : 'Trouble over ') + r.about);
  const v = score(S, r.a, r.b);
  if (v < -85 && r.heat < 3) r.heat++; else if (v > -30 && r.heat > 1) r.heat--;
  if ([r.a, r.b].some(x => humans(S).some(h => x === h || isRelevant(S, h, x)))) addNews(S, { kind: 'diplo', text, nids: [r.a, r.b] });
}

// nations removed from the game leave no trace. Old reasons fade into the score so the save stays small.
function fade(S) {
  const stale = e => e.k !== 'history' && (S.t - e.t >= 48 * H || Math.abs(e.v) < 2);
  for (const k in S.rel) {
    const i = k.indexOf('|'), r = S.rel[k];
    if (!S.nat[k.slice(0, i)] || !S.nat[k.slice(i + 1)]) { delete S.rel[k]; continue; }
    if (r.g.some(stale)) r.g = r.g.filter(e => !stale(e));
    // the player reads the reasons; between two others the two latest are enough
    if (r.g.length > 2 && !humans(S).some(h => k.includes(h))) r.g = r.g.slice(-2);
    if (!r.g.length && Math.abs(r.v) < 8) delete S.rel[k];
  }
}
const newest = (list, max, keep) => {
  if (list.length <= max) return list;
  let drop = list.length - max; // lists are in the order things happened
  return list.filter(x => keep(x) || drop-- <= 0);
};
export function prune(S) {
  const ok = n => alive(S, n);
  S.deals = S.deals.filter(d => ok(d.a) && ok(d.b) && (d.endT == null || d.endT > S.t));
  S.sanctions = S.sanctions.filter(s => ok(s.by) && ok(s.on));
  S.demands = S.demands.filter(d => ok(d.from) && ok(d.to) && (d.state === 'open' || d.state === 'ladder' || S.t - d.until < 24 * H));
  S.guar = S.guar.filter(g => ok(g.by) && ok(g.of));
  S.rivals = S.rivals.filter(r => ok(r.a) && ok(r.b));
  S.claims = S.claims.filter(c => ok(c.by));
  S.react = S.react.filter(x => ok(x.by) && ok(x.on) && (!x.for || ok(x.for)));
  S.votes = S.votes.filter(v => ok(v.by) && (!v.on || S.disputes.some(d => d.id === v.on) || ok(v.on)));
  for (const n in S.puppets) if (!ok(n) || !ok(S.puppets[n])) delete S.puppets[n];
  for (const id in S.blocs) for (const m of [...(S.blocs[id]?.members || [])]) if (!ok(m)) blocs.removeMember(S, id, m);
  for (const n in S.recog) if (!S.nat[n]) delete S.recog[n];
  for (const n in S.known) if (!S.nat[n]) delete S.known[n];
  for (const k in S.acted) if (k.split('|').some(x => /^X\d+$/.test(x) && !S.nat[x])) delete S.acted[k];
  for (const n in S.ties) if (!S.nat[n]) delete S.ties[n]; else S.ties[n] = S.ties[n].filter(x => S.nat[x]);
  // what keeps a long game's save from growing for ever
  S.sanctions = newest(S.sanctions, 450, s => isHuman(S, s.by) || isHuman(S, s.on));
  S.guar = newest(S.guar, 200, g => isHuman(S, g.by) || isHuman(S, g.of));
  for (const id in S.acted) {
    if (S.t - S.acted[id] < 96 * H) continue;
    const [kind, a, b, v] = id.split('|');
    if (kind === 'war' && atWar(S, a, b)) continue;
    if (kind === 'cause' && String(S.causes?.[`${a}|${b}`]) === v) continue;
    delete S.acted[id];
  }
  for (const nid of S.order) { const n = S.nat[nid]; if (n.ai && n.reports?.length > 3) n.reports.splice(0, n.reports.length - 3); }
}

// one sixtieth of the world each minute, so every nation is looked at hourly
export function tick(S) {
  ensure(S);
  for (let i = S.t % H; i < S.order.length; i += H) {
    const nid = S.order[i], n = S.nat[nid];
    if (!n?.alive) continue;
    if (!S.known[nid]) onNewNation(S, nid);
    n.pow ||= natPower(S, nid);
    n.basePow ||= n.pow;
    n.aggro = Math.max(0, (n.aggro || 0) - AGGRO_FADE_H);
    n.threat = threatOf(S, nid);
    hourly(S, nid);
    if (n.threat >= 30 && chance(S, 0.5)) contain(S, nid);
  }
  if (S.t % H === 30) {
    for (const r of S.rivals) rivalry(S, r);
    prune(S);
  }
  if (S.t % (4 * H) === 47) fade(S);
  if (S.t % 5 === 0) {
    // wars nobody reported still cause outrage, one at a time
    const w = S.wars.find(w => S.acted[`war|${w.a}|${w.b}`] === undefined && S.acted[`war|${w.b}|${w.a}`] === undefined);
    if (w) blocs.isCallUp(S, w) ? (S.acted[`war|${w.a}|${w.b}`] = S.t) : hostile(S, w.a, w.b, 'war');
  }
  if (S.causes && S.t % 5 === 1) for (const k in S.causes) {
    const id = `cause|${k}|${S.causes[k]}`;
    if (S.acted[id] !== undefined) continue;
    S.acted[id] = S.t;
    const [on, by] = k.split('|');
    hostile(S, by, on, 'subversion', { pid: String(S.causes[k]) });
    break;
  }
  workPlans(S);
  if (S.react.length) {
    let done = 0;
    S.react = S.react.filter(x => {
      if (x.at > S.t || done >= 2) return true;
      done++;
      applyReaction(S, x);
      return false;
    });
  }
  const d = S.demands.find(d => (d.state === 'open' && S.t >= d.until) || (d.state === 'ladder' && S.t >= d.next));
  if (d) {
    if (moot(S, d)) d.state = 'dropped';
    else if (d.state === 'open') answer(S, d, isHuman(S, d.to) ? 'refuse' : judgeDemand(S, d).how);
    else if (isHuman(S, d.from)) d.state = 'refused'; // the player decides what to do next
    else climb(S, d);
  }
}

// ---- actions ----
const other = (S, nid, x) => (x === nid ? 'That is your own country.' : !alive(S, x) ? 'That country no longer exists.' : null);
export const need = (S, nid, cost) => { for (const k in cost) if (!(S.nat[nid].res[k] >= cost[k])) return `You need ${cost[k]} ${k}.`; return null; };
export const spend = (S, nid, cost) => { for (const k in cost) S.nat[nid].res[k] -= cost[k]; };
const posInt = v => Number.isInteger(v) && v > 0 && v <= 1e6;
function wantCheck(S, nid, to, w) {
  if (!w || !(w.type in WANT) || w.type === 'deal' || w.type === 'joinBloc') return 'Choose what you want.';
  if (w.type === 'money' && !posInt(w.gold)) return 'Name an amount of gold.';
  if (w.type === 'resources' && !(w.res && Object.keys(w.res).length && Object.entries(w.res).every(([k, v]) => ['food', 'steel', 'oil'].includes(k) && posInt(v)))) return 'Name the goods you want.';
  if (w.type === 'endDeal' && !S.deals.some(d => (d.a === to && d.b === w.with) || (d.b === to && d.a === w.with))) return 'They have no agreement with that country.';
  if (w.type === 'leaveBloc' && !S.blocs[w.bloc]?.members.includes(to)) return 'They are not in that bloc.';
  if (w.type === 'liftSanction' && !S.sanctions.some(s => s.by === to && s.on === w.on)) return 'They have no sanctions on that country.';
  if (w.type === 'stopWar' && !atWar(S, to, w.on)) return 'They are not at war with that country.';
  if (w.type === 'cede') {
    if (S.prov[w.pid]?.own !== to) return 'They do not hold that province.';
    if (w.pid === S.nat[to].cap) return 'No country will hand over its capital.';
    if (!disputes.claimable(S, nid, w.pid)) return 'That quarrel is over islands and waters, not this land.';
  }
  return null;
}
const FUND = { gold: 400, influence: 40 }, COUP = { gold: 1000, influence: 100 };
// cost and outrage live here; success, exposure and the effect are H's subvert (covertOdds, caught)
function meddle(S, by, target, kind, on, outrageKind, cost) {
  spend(S, by, cost);
  // weighed before being caught sours relations, so the world does what the player was shown
  const planned = plan(S, by, outrageKind, on);
  const r = mood.subvert(S, by, target, kind);
  if (r.exposed) {
    if (S.causes?.[`${on}|${by}`] !== undefined) S.acted[`cause|${on}|${by}|${S.causes[`${on}|${by}`]}`] = S.t;
    hostile(S, by, on, outrageKind, { pid: String(S.t), planned });
  }
  return { success: !!r.success, caught: !!r.exposed, text: r.text };
}

export const checks = {
  // demand{to, want:{type:'money',gold}|{type:'resources',res}|{type:'basing'}|{type:'endDeal',with}|{type:'leaveBloc',bloc}|{type:'liftSanction',on}|{type:'stopWar',on}|{type:'cede',pid}}
  demand: (S, nid, { to, want }) => (ensure(S), other(S, nid, to) || (atWar(S, nid, to) ? 'You are already at war.' : null) ||
    (!isRelevant(S, nid, to) ? 'They are too far away for this to matter.' : null) ||
    (S.demands.some(d => d.from === nid && d.to === to && (d.state === 'open' || d.state === 'ladder')) ? 'A demand is already on their desk.' : null) ||
    wantCheck(S, nid, to, want) || need(S, nid, { influence: 10 })),
  // answerDemand{id, how:'accept'|'refuse'|'counter'|'backing'}
  answerDemand: (S, nid, { id, how }) => {
    const d = S.demands?.find(x => x.id === id);
    if (!d || d.to !== nid || d.state !== 'open') return 'That demand is no longer open.';
    const soft = d.want.type === 'deal' || d.want.type === 'joinBloc';
    if (!(soft ? ['accept', 'refuse'] : ['accept', 'refuse', 'counter', 'backing']).includes(how)) return 'Choose an answer.';
    if (how === 'accept' && moot(S, d)) return moot(S, d);
    if (how === 'counter' && !(S.nat[nid].res.gold >= price(d.want) * 12)) return `A counter offer costs ${price(d.want) * 12} gold.`;
    if (how === 'backing' && !backers(S, nid, d.from).some(b => b.w > 0.3)) return 'Nobody will stand with you.';
    return null;
  },
  // summit{nid}
  summit: (S, nid, { nid: x }) => (ensure(S), other(S, nid, x) || (atWar(S, nid, x) ? 'You are at war. Offer peace instead.' : null) ||
    (S.t - (S.acted[`summit|${key(nid, x)}`] ?? -1e9) < GEO_H.summitAgain * H ? 'You met them only recently.' : null) ||
    (score(S, nid, x) < -70 ? 'They refuse to meet you.' : null) || need(S, nid, { influence: 30 })),
  // denounce{nid}
  denounce: (S, nid, { nid: x }) => (ensure(S), other(S, nid, x) || (S.t - (S.acted[`denounce|${nid}|${x}`] ?? -1e9) < 24 * H ? 'You denounced them already today.' : null) || need(S, nid, { influence: 15 })),
  // guarantee{nid}
  guarantee: (S, nid, { nid: x }) => (ensure(S), other(S, nid, x) || (atWar(S, nid, x) ? 'You are at war.' : null) ||
    (S.guar.some(g => g.by === nid && g.of === x) ? 'You already guarantee them.' : null) || (score(S, nid, x) < 10 ? 'Relations are too cold for that.' : null) || need(S, nid, { influence: 40 })),
  // recognise{nid}: only countries born during the game need it
  recognise: (S, nid, { nid: x }) => other(S, nid, x) || (recognises(S, nid, x) ? 'You already recognise them.' : null),
  // fundRebels{pid}
  fundRebels: (S, nid, { pid }) => (S.prov[pid]?.own ? other(S, nid, S.prov[pid].own) : 'Pick a province of another country.') || need(S, nid, FUND),
  // coup{nid}
  coup: (S, nid, { nid: x }) => (ensure(S), other(S, nid, x) || (S.t - (S.acted[`coupTry|${nid}|${x}`] ?? -1e9) < 48 * H ? 'Your agents need more time.' : null) || need(S, nid, COUP)),
};

export const actions = {
  demand(S, nid, { to, want }) {
    spend(S, nid, { influence: 10 });
    hostile(S, nid, to, 'demand', { pid: String(S.t), later: true });
    return { id: makeDemand(S, nid, to, { ...want }).id };
  },
  answerDemand(S, nid, { id, how }) { return { state: answer(S, S.demands.find(x => x.id === id), how) }; },
  summit(S, nid, { nid: x }) {
    spend(S, nid, { influence: 30 });
    S.acted[`summit|${key(nid, x)}`] = S.t;
    adjust(S, nid, x, 10, 'summit', 'Our leaders met');
    return {};
  },
  denounce(S, nid, { nid: x }) {
    spend(S, nid, { influence: 15 });
    S.acted[`denounce|${nid}|${x}`] = S.t;
    adjust(S, nid, x, -12, 'denounce', `${name(S, nid)} denounced ${name(S, x)}`);
    const n = S.nat[x];
    if (n.aggro > 5) n.aggro = Math.min(100, n.aggro + 2);
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} denounced ${name(S, x)}.`, nids: [nid, x] });
    return {};
  },
  guarantee(S, nid, { nid: x }) {
    spend(S, nid, { influence: 40 });
    S.guar.push({ by: nid, of: x });
    link(S, nid, x);
    adjust(S, nid, x, 12, 'guarantee', `${name(S, nid)} promised to defend ${name(S, x)}`);
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} now guarantees ${name(S, x)}.`, nids: [nid, x] });
    tell(S, x, { kind: 'diplo', text: `${name(S, nid)} promises to defend you.` });
    return {};
  },
  recognise(S, nid, { nid: x }) {
    recognise(S, nid, x);
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} recognised ${name(S, x)}.`, nids: [nid, x] });
    return {};
  },
  fundRebels(S, nid, { pid }) { return meddle(S, nid, pid, 'separatists', S.prov[pid].own, 'fundRebels', FUND); },
  coup(S, nid, { nid: x }) {
    S.acted[`coupTry|${nid}|${x}`] = S.t;
    return meddle(S, nid, x, 'coup', x, 'coup', COUP);
  },
};
