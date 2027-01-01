// Battles, holds, captures and the ledger of lost units. forecast() runs the same round() as real fights.
import { UNITS, WAR, TERRAIN, DIPLO, DIFFICULTY, H } from '../core/config.js';
import { P } from '../map/data.js';
import { rand, seedFrom } from '../core/rng.js';
import { emptyUnits, provsOf, setOwner, addNews, tell, report } from '../core/state.js';
import { rel } from './diplomacy.js';
import { view } from './intel.js';
import { fx } from './research.js';
import * as geo from './geo.js';
import { sendHome } from './armies.js';
import { route, passes } from './paths.js';

export const U = Object.keys(UNITS);
const N = U.length, AT = Object.fromEntries(U.map((u, i) => [u, i])), SF = AT.sf;
// toughness of one unit
const HP = { inf: 1, tank: 3, art: 2.5, aa: 2.5, air: 6, drone: 2, transport: 2, fleet: 8, sf: 1 };
const HPA = U.map(u => HP[u]), ATT = U.map(u => UNITS[u].att), DEF = U.map(u => UNITS[u].def);
// how well the shooter (row) hurts the target (column); absent = 1
const VS = {
  inf:       { tank: 0.7, air: 0.1, drone: 0.2, fleet: 0.3, transport: 0.02 },
  tank:      { inf: 1.6, art: 1.5, aa: 1.5, air: 0.05, drone: 0.1, fleet: 0.3, transport: 0.02 },
  art:       { inf: 1.3, aa: 1.2, air: 0.02, drone: 0.05, transport: 0 },
  aa:        { inf: 0.3, tank: 0.3, art: 0.3, aa: 0.3, air: 8, drone: 8, transport: 8, fleet: 0.3 },
  air:       { tank: 2, art: 1.6, fleet: 1.5, inf: 0.8, aa: 0.6 },
  drone:     { tank: 1.6, art: 1.8, aa: 0.6, inf: 0.8, air: 0.3 },
  fleet:     { air: 0.3, drone: 0.3, tank: 0.8 },
  transport: { air: 0.1, drone: 0.1 },
};
const M = U.map(a => U.map(b => VS[a]?.[b] ?? 1));
const KILL = 0.14; // share of effective fire that kills each round; sets how long even fights last
export const MAX_ROUNDS = 48;

export const total = u => { let n = 0; for (const k in u) n += u[k]; return n; };
// "1 unit", "2 units"
export const some = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const addUnits = (into, from) => { for (const k in from) into[k] = (into[k] || 0) + from[k]; };
const hpOf = u => { let h = 0; for (let i = 0; i < N; i++) h += (u[U[i]] || 0) * HPA[i]; return h; };
const sideHp = side => { let h = 0; for (const c of side) h += hpOf(c.units); return h; };
export const nameOf = (S, n) => n === null ? 'rebels' : S.nat[n]?.name ?? 'a fallen nation';
export const gone = (S, n) => !S.nat[n] || !provsOf(S, n).length;
export const friend = (S, a, b) => a === b || (b !== null && a !== null && rel(S, a, b) === 'ally');
export const hostile = (S, a, b) => b === null || rel(S, a, b) === 'war';
export const hurt = (p, x) => { p.dmg = Math.min(100, (p.dmg || 0) + x); };
const bonus = (S, n, key) => (n !== null && S.nat[n] && fx(S, n, key)) || 0;

// Every unit that stops existing goes through here.
export function lose(S, nid, lost, pid) {
  const n = total(lost);
  if (!n) return 0;
  const book = ((S.stats ||= {}).lost ||= emptyUnits());
  addUnits(book, lost);
  if (S.nat[nid]) {
    S.nat[nid].st.casualties += n;
    const ration = S.nat[nid].ration;
    if (ration) ration.heads = Math.max(0, ration.heads - n);
    geo.onCasualties?.(S, nid, n, pid);
  }
  return n;
}
// removes about `share` of each kind from units and returns what was removed
export function cut(rng, units, share) {
  const out = emptyUnits();
  for (const u in units) {
    const k = Math.min(units[u], Math.floor(units[u] * share + rand(rng)));
    units[u] -= k; out[u] = k;
  }
  return out;
}

// ---------- strength ----------
function attMods(S, nid, { pid, def = null, sea, airborne, ready, p = pid && S.prov[pid] }) {
  const f = [];
  const add = (name, mult) => { if (Math.abs(mult - 1) > 1e-9) f.push({ side: 'att', name, mult }); };
  add('Attack technology', 1 + bonus(S, nid, 'att'));
  if (sea || airborne) add('Landing under fire', 1 - WAR.landingDef + (sea ? bonus(S, nid, 'landing') : 0));
  if (sea && pid) add('Port defences', 1 / (1 + 0.05 * (p.b?.port || 0)));
  if (def && S.coalition?.target === def && S.coalition.members.includes(nid)) add('Coalition', 1 + DIPLO.coalitionAtt);
  if (ready !== undefined) add('Readiness', 0.7 + 0.003 * ready);
  return f;
}
// what `n` ten-minute rests do for a garrison; full entrenchment takes six hours
export const rested = (p, n) => ({ ...p, ready: Math.min(100, (p.ready ?? 100) + n * WAR.readinessPerH / 6), entrench: Math.min(1, (p.entrench || 0) + n / 36) });

// blind: `p` is a guess and the defender's technology is unknown
function defMods(S, nid, pid, { hold = false, siege = 0, p = S.prov[pid], blind = null } = {}) {
  const f = [];
  const add = (name, mult) => { if (Math.abs(mult - 1) > 1e-9) f.push({ side: 'def', name, mult }); };
  add('Terrain', TERRAIN[P[pid].ter] || 1);
  if (nid === null) return f;
  if (!hold) {
    add('Fortress', 1 + (0.12 + (blind ? 0 : bonus(S, nid, 'fort'))) * (p.b?.fortress || 0) * (1 - siege));
    add('Dug in', 1 + 0.25 * (p.entrench || 0));
    add('Readiness', 0.7 + 0.003 * (p.ready ?? 100));
    add('Stability', 0.8 + 0.002 * (p.stab ?? 100));
    if (p.mood < 50) add('Unhappy population', 1 - (50 - p.mood) / 250);
    if (p.supplied === false) add('Cut off from supplies', 0.75);
  }
  add('Defence technology', 1 + (blind ? blind.tech : bonus(S, nid, 'def')));
  return f;
}
const product = f => f.reduce((m, x) => m * x.mult, 1);
const unitTech = (S, nid) => U.map(u => 1 + bonus(S, nid, 'u_' + u));

export function power(S, { units, nid, pid, sea, airborne, ready, vs, hold }) {
  const tech = unitTech(S, nid);
  const a = attMods(S, nid, { pid, def: vs, sea, airborne, ready });
  const d = pid ? defMods(S, nid, pid, { hold }) : [{ side: 'def', name: 'Defence technology', mult: 1 + bonus(S, nid, 'def') }];
  let att = 0, def = 0;
  for (let i = 0; i < N; i++) {
    const n = units[U[i]] || 0;
    att += n * ATT[i] * tech[i];
    def += n * DEF[i];
  }
  return { att: att * product(a), def: def * product(d), factors: [...a, ...d.filter(x => x.mult !== 1)] };
}

// ---------- the round function ----------
export const attackers = b => [{ nid: b.att, units: b.sides.att, from: b.from, ready: b.ready }, ...b.extra];
export function defenders(S, b) {
  if (b.hold) { const h = S.holds[b.pid]; return [{ nid: h.by, units: h.units }]; }
  const p = S.prov[b.pid], out = [{ nid: p.own, units: p.units }];
  for (const g in p.guests) out.push({ nid: g, units: p.guests[g] });
  return out;
}

// Gathers everything a round needs. Reads S only; `atk` and `dfn` are the unit objects that will be changed.
function setup(S, b, atk, dfn, blind = null) {
  let art = 0, all = 0;
  for (const c of atk) for (let i = 0; i < N; i++) {
    const v = (c.units[U[i]] || 0) * ATT[i];
    all += v; if (U[i] === 'art') art += v;
  }
  const siege = all ? Math.min(0.6, 2 * art / all) : 0;
  const factors = [];
  const a = atk.map(c => {
    const f = attMods(S, c.nid, { pid: b.pid, def: b.def, sea: b.sea, airborne: b.airborne, ready: c.ready, p: blind ? blind.p : S.prov[b.pid] });
    factors.push(...f);
    return { nid: c.nid, units: c.units, m: product(f), tech: unitTech(S, c.nid), lost: emptyUnits() };
  });
  const d = dfn.map(c => {
    const f = defMods(S, c.nid, b.pid, { hold: b.hold, siege, p: blind ? blind.p : b.at, blind });
    factors.push(...f);
    return { nid: c.nid, units: c.units, m: product(f), tech: null, lost: emptyUnits() };
  });
  const capital = !b.hold && S.nat[S.prov[b.pid].own]?.cap === b.pid;
  return { a, d, factors, aStart: hpOf(b.sides.attStart), dStart: hpOf(b.sides.defStart), breakD: capital ? WAR.capitalBreakAt : WAR.breakAt, luck: b.luck };
}

const newLuck = rng => [0.85 + 0.3 * rand(rng), 0.85 + 0.3 * rand(rng)];

const fireA = new Float64Array(N), countT = new Float64Array(N), dmgA = new Float64Array(N), dmgD = new Float64Array(N);
// damage that `side` does to each unit kind of `targets`
export function fire(side, stat, mult, targets, dmg) {
  fireA.fill(0); countT.fill(0); dmg.fill(0);
  for (const c of side) for (let i = 0; i < N; i++) {
    const n = c.units[U[i]];
    if (n) fireA[i] += n * stat[i] * c.m * (c.tech ? c.tech[i] : 1) * mult;
  }
  let hp = 0;
  for (const c of targets) for (let i = 0; i < N; i++) countT[i] += c.units[U[i]] || 0;
  for (let j = 0; j < N; j++) if (j !== SF) hp += countT[j] * HPA[j];
  const onlySf = hp === 0; // special forces die last
  if (onlySf) hp = countT[SF] * HPA[SF];
  if (!hp) return dmg;
  for (let j = 0; j < N; j++) {
    if (!countT[j] || (j === SF) !== onlySf) continue;
    const share = countT[j] * HPA[j] / hp;
    for (let i = 0; i < N; i++) dmg[j] += fireA[i] * share * M[i][j];
  }
  return dmg;
}
export const ATTACK = ATT, DEFEND = DEF;
// turns damage into dead units, spread over contingents; `cap` limits the share of any kind
export function apply(rng, side, dmg, k, cap = 1) {
  countT.fill(0);
  for (const c of side) for (let i = 0; i < N; i++) countT[i] += c.units[U[i]] || 0;
  let dead = 0;
  for (let j = 0; j < N; j++) {
    if (!dmg[j] || !countT[j]) continue;
    const kills = k * dmg[j] / HPA[j];
    for (const c of side) {
      const n = c.units[U[j]] || 0;
      if (!n) continue;
      let x = kills * n / countT[j];
      x = Math.min(Math.floor(x + rand(rng)), Math.floor(n * cap));
      c.units[U[j]] = n - x; c.lost[U[j]] += x; dead += x;
    }
  }
  return dead;
}

export function round(rng, f) {
  const la = f.luck[0] * (0.8 + 0.4 * rand(rng)), ld = f.luck[1] * (0.8 + 0.4 * rand(rng));
  fire(f.a, ATT, la, f.d, dmgA);
  fire(f.d, DEF, ld, f.a, dmgD);
  const before = sideHp(f.a) + sideHp(f.d);
  const dL = apply(rng, f.d, dmgA, KILL), aL = apply(rng, f.a, dmgD, KILL);
  const aS = sideHp(f.a), dS = sideHp(f.d);
  const fa = f.aStart ? aS / f.aStart : 0, fd = f.dStart ? dS / f.dStart : 0;
  const aOut = !aS || fa <= WAR.breakAt, dOut = !dS || fd <= f.breakD;
  let winner = null;
  // if both sides give way, the one further above its breaking point holds the field; a tie goes to the defender
  if (aOut && dOut) winner = aS && fa - WAR.breakAt > fd - f.breakD ? 'a' : 'd';
  else if (dOut) winner = 'a';
  else if (aOut) winner = 'd';
  return { aL, dL, aS, dS, winner, hpKilled: before - aS - dS };
}

// ---------- setting up a fight ----------
export const battleAt = (S, pid) => { for (const id in S.battles) if (S.battles[id].pid === pid) return S.battles[id]; return null; };

export function newBattle(S, { pid, att, units, from, sea, airborne, ready }) {
  const hold = S.holds[pid] && S.holds[pid].by !== att ? S.holds[pid] : null;
  const b = {
    id: null, pid, att, def: hold ? hold.by : S.prov[pid].own, from, sides: { att: { ...emptyUnits(), ...units }, attStart: { ...emptyUnits(), ...units }, defStart: emptyUnits() },
    round: 0, nextT: S.t + WAR.roundMin, log: [], sea: !!sea, airborne: !!airborne, extra: [], ready: ready ?? 100, hold: !!hold, luck: null,
    holdLeft: hold ? Math.max(1, hold.until - S.t) : 0,
  };
  for (const c of defenders(S, b)) addUnits(b.sides.defStart, c.units);
  return b;
}

export function join(S, b, { own, units, from, ready = 100 }) {
  addUnits(b.sides.attStart, units);
  if (own === b.att) {
    const was = hpOf(b.sides.att), more = hpOf(units);
    b.ready = Math.round((b.ready * was + ready * more) / (was + more || 1));
    return addUnits(b.sides.att, units);
  }
  const c = b.extra.find(c => c.nid === own);
  if (c) addUnits(c.units, units);
  else b.extra.push({ nid: own, units: { ...units }, from, ready });
}

// Starts the fight. Rebel land is settled on the spot; fights against nations go round by round.
export function startBattle(S, spec) {
  const b = newBattle(S, spec);
  b.id = 'B' + S.nextId++;
  b.luck = newLuck(S);
  if (b.def === null) return resolve(S, b);
  S.battles[b.id] = b;
  tell(S, b.def, { kind: 'war', text: `${nameOf(S, b.att)} is attacking ${P[b.pid].name}.`, pid: b.pid, ref: b.id });
  addNews(S, { kind: 'war', text: `Fighting has broken out in ${P[b.pid].name}.`, pid: b.pid, nids: [b.att, b.def] });
  return b;
}

// one round of a real battle; returns the winner or null
function fightRound(S, b) {
  const f = setup(S, b, attackers(b), defenders(S, b));
  const r = round(S, f);
  b.round++;
  b.log.push({ r: b.round, aL: r.aL, dL: r.dL, aS: r.aS, dS: r.dS });
  if (b.log.length > 12) b.log.shift();
  for (const [side, other] of [[f.a, f.d], [f.d, f.a]]) for (const c of side) {
    const n = lose(S, c.nid, c.lost, b.pid);
    if (n && S.nat[other[0].nid]) S.nat[other[0].nid].st.killed += n;
    const tally = ((b.dead ||= {}));
    if (n) tally[c.nid] = (tally[c.nid] || 0) + n;
  }
  hurt(S.prov[b.pid], Math.round(1 + Math.min(3, r.hpKilled / 200)));
  return r.winner || (b.round >= MAX_ROUNDS ? 'd' : null);
}

export function resolve(S, b) {
  let w = null;
  while (!w) w = fightRound(S, b);
  finish(S, b, w);
  return b;
}

// everyone who took part gets a report, guests and helpers too
function tally(S, b, attWon) {
  const dead = b.dead || {}, where = P[b.pid].name;
  const atk = attackers(b).map(c => c.nid), dfn = b.def === null ? [] : defenders(S, b).map(c => c.nid);
  const sum = list => list.reduce((n, nid) => n + (dead[nid] || 0), 0);
  for (const [mine, theirs, won, other] of [[atk, dfn, attWon, b.def], [dfn, atk, !attWon, b.att]]) for (const nid of mine) {
    const n = S.nat[nid];
    if (!n) continue;
    n.st[won ? 'battlesWon' : 'battlesLost']++;
    const lost = dead[nid] || 0, killed = sum(theirs);
    report(S, nid, {
      kind: 'battle', pid: b.pid, won, lost, killed, rounds: b.round,
      title: `${won ? 'Victory' : 'Defeat'} in ${where}`,
      text: `${won ? 'You beat' : 'You lost to'} ${nameOf(S, other)} after ${some(b.round, 'round')}. You lost ${some(lost, 'unit')}. They lost ${killed}.`,
    });
  }
}

export function finish(S, b, winner) {
  delete S.battles[b.id];
  const p = S.prov[b.pid], atk = attackers(b).filter(c => total(c.units)), attWon = winner === 'a' && atk.length > 0;
  tally(S, b, attWon);
  const home = c => sendHome(S, c.nid, c.units, b.pid, c.from);
  if (!b.hold) p.ready = Math.min(p.ready ?? 100, 60);
  if (!attWon) {
    atk.forEach(home);
    if (b.hold && S.holds[b.pid]) S.holds[b.pid].until = S.t + b.holdLeft;
    return;
  }
  if (b.hold) {
    const h = S.holds[b.pid];
    delete S.holds[b.pid];
    if (h) sendHome(S, h.by, h.units, b.pid, h.from);
    if (p.own !== null && atk.some(c => friend(S, c.nid, p.own))) {
      for (const c of atk) {
        if (c.nid === p.own) addUnits(p.units, c.units);
        else if (friend(S, c.nid, p.own)) addUnits(p.guests[c.nid] ||= emptyUnits(), c.units);
        else home(c);
      }
      addNews(S, { kind: 'war', text: `${P[b.pid].name} has been relieved.`, pid: b.pid, nids: [p.own] });
      return;
    }
  }
  const needsSf = p.own !== null || DIFFICULTY[S.difficulty]?.sfNeutral;
  const captor = atk.find(c => c.units.sf > 0) || (needsSf ? null : atk[0]);
  if (!captor) {
    atk.forEach(c => { tell(S, c.nid, { kind: 'war', text: `You broke the defence of ${P[b.pid].name}, but with no Special Forces you could not take it. Your troops are coming home.`, pid: b.pid }); home(c); });
    return;
  }
  for (const c of atk) if (c !== captor) home(c);
  if (p.own === null && !needsSf) return capture(S, b.pid, captor.nid, captor.units);
  const min = p.own === null ? WAR.holdNeutralMin : WAR.holdOwnedMin;
  S.holds[b.pid] = { pid: b.pid, by: captor.nid, from: captor.from, units: { ...captor.units }, until: S.t + min };
  tell(S, p.own, { kind: 'war', text: `The defence of ${P[b.pid].name} has broken. ${nameOf(S, captor.nid)} takes it in ${min} minutes unless you counter-attack.`, pid: b.pid });
  tell(S, captor.nid, { kind: 'war', text: `Your Special Forces are taking ${P[b.pid].name}. Hold it for ${min} minutes.`, pid: b.pid });
  withdrawDefenders(S, b.pid);
}

// broken defenders fall back if they have anywhere to go; otherwise they hang on until the capture
function withdrawDefenders(S, pid) {
  const p = S.prov[pid];
  if (p.own === null) return;
  if (provsOf(S, p.own).some(q => q !== pid)) {
    const units = p.units;
    p.units = emptyUnits();
    lose(S, p.own, cut(S, units, WAR.retreatLoss), pid);
    sendHome(S, p.own, units, pid, null, true);
  }
  for (const g in p.guests) {
    const units = p.guests[g];
    delete p.guests[g];
    lose(S, g, cut(S, units, WAR.retreatLoss), pid);
    sendHome(S, g, units, pid, null, true);
  }
}

export function capture(S, pid, nid, units) {
  const p = S.prov[pid], old = p.own;
  if (old === nid) return addUnits(p.units, units);
  const wasCap = old !== null && S.nat[old]?.cap === pid;
  const left = p.units, guests = p.guests;
  p.units = { ...emptyUnits(), ...units };
  p.guests = {};
  setOwner(S, pid, nid);
  p.ready = 40; p.entrench = 0; p.superiority = null;
  const retreat = (who, u) => {
    lose(S, who, cut(S, u, WAR.retreatLoss), pid);
    sendHome(S, who, u, pid);
  };
  if (old === null) lose(S, null, left, pid);
  else retreat(old, left);
  for (const g in guests) {
    if (g === nid) addUnits(p.units, guests[g]);
    else if (passes(S, g, pid)) p.guests[g] = guests[g];
    else retreat(g, guests[g]);
  }
  if (S.nat[nid]) S.nat[nid].st.captured++;
  addNews(S, { kind: 'capture', text: `${nameOf(S, nid)} has taken ${P[pid].name}${old === null ? '' : ' from ' + nameOf(S, old)}.`, pid, nids: old === null ? [nid] : [nid, old] });
  if (old !== null && S.nat[old]) {
    S.nat[old].st.lost++;
    tell(S, old, { kind: 'war', text: `${P[pid].name} has fallen to ${nameOf(S, nid)}.`, pid });
    if (!provsOf(S, old).length) eliminate(S, old);
    else if (wasCap) {
      for (const q of provsOf(S, old)) {
        const x = S.prov[q];
        x.ready = Math.min(x.ready ?? 100, 50);
        x.stab = Math.max(0, (x.stab ?? 70) - 10);
      }
      const cap = S.nat[old].cap;
      addNews(S, { kind: 'war', text: `${nameOf(S, old)} has lost its capital and fights on from ${P[cap]?.name}.`, pid: cap, nids: [old] });
      tell(S, old, { kind: 'war', text: `Your capital has fallen. The government has moved to ${P[cap]?.name}. Readiness and stability are down.`, pid: cap });
    }
  }
  // taking back your own soil outrages nobody
  if (old !== null && p.core !== nid) geo.hostile?.(S, nid, old, 'annex', { pid, later: true });
}

// a nation with no land left: everything it had in the field is gone
export function eliminate(S, nid) {
  for (const id in S.armies) if (S.armies[id].own === nid) { lose(S, nid, S.armies[id].units); delete S.armies[id]; }
  for (const pid in S.holds) if (S.holds[pid].by === nid) { lose(S, nid, S.holds[pid].units, pid); delete S.holds[pid]; }
  for (const pid in S.prov) {
    const g = S.prov[pid].guests;
    if (g[nid]) { lose(S, nid, g[nid], pid); delete g[nid]; }
  }
  for (const b of Object.values(S.battles)) drop(S, b, c => c.nid === nid, c => lose(S, nid, c.units, b.pid));
}

// takes attacking contingents out of a battle, promoting an ally to lead if the leader leaves
function drop(S, b, which, then) {
  if (S.battles[b.id] !== b) return; // already broken up: its troops have been dealt with
  const atk = attackers(b), out = atk.filter(which);
  if (!out.length) return;
  const stay = atk.filter(c => !out.includes(c));
  if (stay.length) {
    const [lead, ...extra] = stay;
    Object.assign(b, { att: lead.nid, from: lead.from, ready: lead.ready, extra });
    b.sides.att = lead.units;
  } else {
    delete S.battles[b.id];
    if (b.hold && S.holds[b.pid]) S.holds[b.pid].until = S.t + b.holdLeft;
  }
  out.forEach(then);
}

// armed revolts and other troubles hurting a garrison; returns how many were lost
export function hitGarrison(S, pid, share, why) {
  const p = S.prov[pid];
  if (p.own === null) return 0;
  const n = lose(S, p.own, cut(S, p.units, Math.max(0, Math.min(1, share))), pid);
  if (n) tell(S, p.own, { kind: 'war', text: `${(why || 'Attacks').replace(/^./, c => c.toUpperCase())} in ${P[pid].name} cost you ${some(n, 'unit')}.`, pid });
  return n;
}

// ---------- tick ----------
function checkBattle(S, b) {
  const p = S.prov[b.pid];
  if (b.hold && !S.holds[b.pid]) b.hold = false;
  const enemy = b.hold ? S.holds[b.pid].by : p.own;
  if (!b.hold) b.def = enemy;
  drop(S, b, c => gone(S, c.nid), c => lose(S, c.nid, c.units, b.pid));
  drop(S, b, c => !b.hold && enemy !== null && friend(S, c.nid, enemy), c => {
    addUnits(c.nid === enemy ? p.units : (p.guests[c.nid] ||= emptyUnits()), c.units);
    addUnits(b.sides.defStart, c.units);
  });
  drop(S, b, c => !hostile(S, c.nid, enemy), c => {
    tell(S, c.nid, { kind: 'war', text: `The fighting in ${P[b.pid].name} is over for you. Your troops are coming home.`, pid: b.pid });
    sendHome(S, c.nid, c.units, b.pid, c.from);
  });
}

export function tick(S) {
  for (const id in S.battles) {
    const b = S.battles[id];
    if (!b) continue;
    checkBattle(S, b);
    if (!S.battles[id]) continue;
    if (b.def === null) resolve(S, b);
    else if (S.t >= b.nextT) {
      const w = fightRound(S, b);
      if (w) finish(S, b, w);
      else b.nextT = S.t + WAR.roundMin;
    }
  }
  for (const pid in S.holds) {
    const h = S.holds[pid], own = S.prov[pid].own;
    if (gone(S, h.by)) { delete S.holds[pid]; lose(S, h.by, h.units, pid); continue; }
    if (own === h.by) { delete S.holds[pid]; addUnits(S.prov[pid].units, h.units); continue; }
    if (!total(h.units) && !battleAt(S, pid)) { // bombed out of existence: nobody is left to take it
      delete S.holds[pid];
      tell(S, h.by, { kind: 'war', text: `Your takeover force in ${P[pid].name} has been destroyed.`, pid });
      continue;
    }
    if (own !== null && (friend(S, h.by, own) || !hostile(S, h.by, own))) {
      delete S.holds[pid];
      tell(S, h.by, { kind: 'war', text: `Your takeover of ${P[pid].name} has been called off.`, pid });
      sendHome(S, h.by, h.units, pid, h.from);
    } else if (S.t >= h.until && !battleAt(S, pid)) {
      delete S.holds[pid];
      capture(S, pid, h.by, h.units);
    }
  }
}

export const checks = {
  withdraw(S, nid, { battle }) {
    const b = S.battles[battle];
    if (!b) return 'That battle is over.';
    return attackers(b).some(c => c.nid === nid) ? null : 'You are not attacking there.';
  },
};
export const actions = {
  withdraw(S, nid, { battle }) {
    const b = S.battles[battle];
    let lost = 0;
    drop(S, b, c => c.nid === nid, c => {
      lost = lose(S, nid, cut(S, c.units, WAR.retreatLoss), b.pid);
      sendHome(S, nid, c.units, b.pid, c.from);
    });
    report(S, nid, { kind: 'withdraw', pid: b.pid, title: `Withdrawal from ${P[b.pid].name}`, text: `You pulled out and lost ${some(lost, 'unit')} on the way.` });
    return { lost };
  },
};

// ---------- forecast ----------
const copies = side => side.map(c => ({ nid: c.nid, units: { ...c.units }, m: c.m, tech: c.tech, lost: emptyUnits() }));
const SIMS = 300;
// What a viewer assumes about a garrison it cannot see into: the soft, usual and hard case.
const GUESS = [
  { p: { b: {}, entrench: 0, ready: 70, stab: 50 }, tech: 0 },
  { p: { b: {}, entrench: 1, ready: 100, stab: 70 }, tech: 0 },
  { p: { b: { fortress: 4 }, entrench: 1, ready: 100, stab: 100 }, tech: 0.2 },
];

// Whoever stands against `nid` in a province, as intel.view lets nid see them.
// Returns { exact } or the estimate as three unit sets: low, middle, high.
export function sight(S, nid, pid) {
  const p = S.prov[pid], h = S.holds[pid] && S.holds[pid].by !== nid ? S.holds[pid] : null;
  // a takeover force is viewed as if it were the province's own garrison
  const v = view(h ? { ...S, prov: { ...S.prov, [pid]: { ...p, own: h.by, units: h.units, guests: {} } } } : S, nid, pid);
  if (v.exact || (h && p.own === nid)) return { exact: true };
  const [lo, hi] = v.range, err = lo + hi ? (hi - lo) / (hi + lo) : 0;
  const known = emptyUnits();
  if (!h) for (const g in p.guests) if (friend(S, nid, g)) addUnits(known, p.guests[g]);
  const scaled = k => Object.fromEntries(U.map(u => [u, known[u] + Math.max(0, Math.round((v.units[u] || 0) * k) - known[u])]));
  return { exact: false, nid: h ? h.by : p.own, units: [scaled(1 / (1 + err)), scaled(1), scaled(1 / Math.max(0.1, 1 - err))] };
}

function simulate(S, nid, b, f, rng, sims, luck) {
  let wins = 0;
  const losses = [], rounds = [];
  for (let k = 0; k < sims; k++) {
    const g = { ...f, a: copies(f.a), d: copies(f.d), luck: luck || newLuck(rng) };
    let r, n = b.round;
    do { r = round(rng, g); n++; } while (!r.winner && n < MAX_ROUNDS);
    if (r.winner === 'a') wins++;
    rounds.push(n - b.round);
    // my share of the attacking side's dead
    let lost = 0;
    for (const c of g.a) if (c.nid === nid) lost += total(c.lost);
    losses.push(lost);
  }
  losses.sort((x, y) => x - y); rounds.sort((x, y) => x - y);
  return { chance: wins / sims, lossLow: losses[Math.floor(sims * 0.1)], lossHigh: losses[Math.floor(sims * 0.9)], rounds: rounds[sims >> 1] };
}

function factorsOf(f) {
  const eff = (side, stat, other) => {
    const d = fire(side, stat, 1, other, dmgA);
    let got = 0, raw = 0;
    for (const x of d) got += x;
    for (const c of side) for (let i = 0; i < N; i++) raw += (c.units[U[i]] || 0) * stat[i] * c.m * (c.tech ? c.tech[i] : 1);
    return raw ? got / raw : 1;
  };
  const seen = new Set();
  return [...f.factors, { side: 'att', name: 'Unit matchup', mult: eff(f.a, ATT, f.d) }, { side: 'def', name: 'Unit matchup', mult: eff(f.d, DEF, f.a) }]
    .filter(x => Math.abs(x.mult - 1) > 0.005 && !seen.has(x.side + x.name + x.mult) && seen.add(x.side + x.name + x.mult));
}

// Odds for sending `units` from `from` into `to`. Never changes S or its random seed.
// With less than exact sight of the enemy, `chance` is the middle case between chanceLow and chanceHigh.
export function forecast(S, nid, { from, to, units, airborne }) {
  const h = S.holds[to], sure = { chance: 1, lossLow: 0, lossHigh: 0, rounds: 0, factors: [], captures: true, exact: true };
  if (h && h.by === nid) return sure;
  if (!h && S.prov[to].own === nid) return sure;
  const way = airborne ? null : route(S, nid, from, to, { units, kind: 'attack' });
  const spec = { own: nid, units: { ...emptyUnits(), ...units }, from, ready: S.prov[from].ready ?? 100 };
  const cur = battleAt(S, to);
  let b;
  if (cur && friend(S, nid, cur.att)) {
    b = { ...cur, sides: { att: { ...cur.sides.att }, attStart: { ...cur.sides.attStart }, defStart: cur.sides.defStart }, extra: cur.extra.map(c => ({ ...c, units: { ...c.units } })) };
    join(S, b, spec);
  } else b = newBattle(S, { pid: to, att: nid, units: spec.units, from, sea: way?.landing, airborne, ready: spec.ready });
  // seeded by the order itself, so the number holds still while the screen is open
  const rng = { rng: (S.seed ^ seedFrom(from + to + JSON.stringify(units))) >>> 0 };
  const captures = (S.prov[to].own === null && !DIFFICULTY[S.difficulty]?.sfNeutral) || attackers(b).some(c => c.units.sf > 0);
  const seen = sight(S, nid, to);
  if (seen.exact) {
    // the garrison keeps resting and digging in while the army is on the road
    if (!cur && way) b.at = rested(S.prov[to], Math.floor((S.t + way.min - 1) / 10) - Math.floor(S.t / 10));
    const f = setup(S, b, attackers(b), defenders(S, b));
    return { ...simulate(S, nid, b, f, rng, SIMS, b.luck), factors: factorsOf(f), captures, exact: true };
  }
  const runs = GUESS.map((guess, i) => {
    const b2 = { ...b, sides: { ...b.sides, defStart: seen.units[i] } };
    const f = setup(S, b2, attackers(b2), [{ nid: seen.nid, units: seen.units[i] }], guess);
    return { f, ...simulate(S, nid, b2, f, rng, SIMS / 2) };
  });
  const [soft, mid, hard] = runs;
  return {
    chance: mid.chance, chanceLow: hard.chance, chanceHigh: soft.chance, lossLow: soft.lossLow, lossHigh: hard.lossHigh, rounds: mid.rounds,
    // only what the viewer really knows is listed
    factors: factorsOf(mid.f).filter(x => x.side === 'att' || x.name === 'Terrain' || x.name === 'Unit matchup'),
    captures, exact: false,
  };
}
