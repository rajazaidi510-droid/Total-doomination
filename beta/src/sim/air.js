// Air power: strikes, paratroops, airlifts and the bomb.
import { humans } from '../core/util.js';

import { UNITS, WAR, H } from '../core/config.js';
import { P } from '../map/data.js';
import { rand, seedFrom } from '../core/rng.js';
import { emptyUnits, provsOf, tell, report, addNews } from '../core/state.js';
import { rel } from './diplomacy.js';
import { fx } from './research.js';
import * as geo from './geo.js';
import { airDist, km, seatsOf, passes } from './paths.js';
import { U, total, some, addUnits, lose, cut, hurt, friend, nameOf, battleAt, fire, apply, ATTACK, DEFEND, sight } from './battle.js';
import { march, stock, unitsProblem, take, targetProblem, unprotect } from './armies.js';

const STRIKE_KILL = 0.1;
const bonus = (S, n, key) => (S.nat[n] && fx(S, n, key)) || 0;
const air = u => u === 'air' || u === 'drone';

// whoever stands on the ground at a province and would be hit
function ground(S, nid, pid) {
  const h = S.holds[pid], p = S.prov[pid];
  if (h && h.by !== nid) return [{ nid: h.by, units: h.units }];
  return [{ nid: p.own, units: p.units }, ...Object.entries(p.guests).map(([g, units]) => ({ nid: g, units }))];
}
// `tech` stands in for the defence technology when the viewer cannot know it
const dressed = (S, side, tech) => side.map(c => ({ ...c, m: 1 + (tech ?? (c.nid === null ? 0 : bonus(S, c.nid, 'def'))), tech: null, lost: emptyUnits() }));
// sized from config: the import cycle with battle.js means U is not ready yet
const dmgK = new Float64Array(Object.keys(UNITS).length), dmgL = new Float64Array(dmgK.length);

// one raid; changes the unit objects it is given
function raid(rng, S, nid, pid, planes, targets, tech) {
  const strength = 1 + bonus(S, nid, 'strike');
  const a = [{ nid, units: planes, m: strength, tech: U.map(u => 1 + bonus(S, nid, 'u_' + u)), lost: emptyUnits() }];
  const d = dressed(S, targets, tech);
  const sup = S.prov[pid].superiority;
  const cap = sup && sup.nid === nid && sup.until > S.t ? WAR.strikeMaxAdv : WAR.strikeMax;
  const luck = () => 0.8 + 0.4 * rand(rng);
  fire(a, ATTACK, luck(), d, dmgK);
  fire(d, DEFEND, luck(), a, dmgL);
  apply(rng, d, dmgK, STRIKE_KILL, cap);
  apply(rng, a, dmgL, STRIKE_KILL);
  return { a: a[0], d };
}

function strikeProblem(S, nid, { from, to, units }) {
  if (!P[from] || !P[to] || from === to) return 'Pick a target.';
  const bad = unitsProblem(S, nid, from, units);
  if (bad) return bad;
  if (Object.keys(units).some(u => units[u] > 0 && !air(u))) return 'Only Aircraft and Drones can strike.';
  const no = targetProblem(S, nid, to);
  if (no) return no;
  if (S.prov[to].own === nid && !S.holds[to]) return 'That is already yours.';
  const range = Math.min(...Object.keys(units).filter(u => units[u] > 0).map(u => UNITS[u].range)) + bonus(S, nid, 'airRange');
  if (airDist(from, to) > range) return 'Out of range.';
  if (S.prov[from].strikeT > S.t) return `The crews need ${S.prov[from].strikeT - S.t} more minutes.`;
  return null;
}

export function strikeForecast(S, nid, { from, to, units }) {
  const seen = sight(S, nid, to);
  const run = (target, tech) => {
    const rng = { rng: (S.seed ^ seedFrom(from + to + JSON.stringify(units))) >>> 0 };
    const kills = [], losses = [];
    for (let k = 0; k < 200; k++) {
      const r = raid(rng, S, nid, to, { ...emptyUnits(), ...units }, target.map(c => ({ nid: c.nid, units: { ...c.units } })), tech);
      kills.push(r.d.reduce((n, c) => n + total(c.lost), 0));
      losses.push(total(r.a.lost));
    }
    kills.sort((a, b) => a - b); losses.sort((a, b) => a - b);
    return { kill: [kills[20], kills[180]], loss: [losses[20], losses[180]] };
  };
  const low = seen.exact ? run(ground(S, nid, to)) : run([{ nid: seen.nid, units: seen.units[0] }], 0);
  const high = seen.exact ? low : run([{ nid: seen.nid, units: seen.units[2] }], 0.2);
  return { killLow: low.kill[0], killHigh: high.kill[1], lossLow: low.loss[0], lossHigh: high.loss[1], inRange: !strikeProblem(S, nid, { from, to, units }), exact: seen.exact };
}

function strike(S, nid, { from, to, units }) {
  unprotect(S, nid, to);
  const have = stock(S, nid, from);
  const planes = { ...emptyUnits(), ...units }, sent = total(planes);
  for (const u in units) have[u] -= units[u];
  const power = planes.air * UNITS.air.att + planes.drone * UNITS.drone.att;
  const target = ground(S, nid, to), foe = target[0].nid;
  const r = raid(S, S, nid, to, planes, target);
  addUnits(have, planes);
  let killed = 0;
  for (const c of r.d) killed += lose(S, c.nid, c.lost, to);
  const lost = lose(S, nid, r.a.lost, to);
  if (S.nat[nid]) S.nat[nid].st.killed += killed;
  if (S.nat[foe]) S.nat[foe].st.killed += lost;
  const p = S.prov[to];
  hurt(p, Math.round(Math.min(15, power / 100)));
  if (sent && lost / sent < 0.1) p.superiority = { nid, until: S.t + WAR.superiorityH * H };
  S.prov[from].strikeT = S.t + WAR.strikeCooldownMin;
  const where = P[to].name;
  report(S, nid, { kind: 'strike', pid: to, killed, lost, title: `Air strike on ${where}`, text: `Your raid destroyed ${some(killed, 'unit')}. You lost ${lost} aircraft.` });
  if (foe !== null) {
    report(S, foe, { kind: 'strike', pid: to, killed: lost, lost: killed, title: `Raid on ${where}`, text: `${nameOf(S, nid)} bombed ${where}. You lost ${some(killed, 'unit')} and shot down ${lost}.` });
    tell(S, foe, { kind: 'war', text: `${nameOf(S, nid)} bombed ${where}.`, pid: to });
  }
  if (foe !== null && p.core !== nid) geo.hostile?.(S, nid, foe, 'strike', { pid: to, later: true });
  return { killed, lost };
}

// anti-air and fighters meet the transports; troops go down with them. Survivors fly home at once.
export function flak(S, a) {
  const planes = a.units.transport || 0;
  if (!planes) return;
  const d = dressed(S, ground(S, a.own, a.to));
  const t = [{ nid: a.own, units: { ...emptyUnits(), transport: planes }, m: 1, tech: null, lost: emptyUnits() }];
  fire(d, DEFEND, 0.8 + 0.4 * rand(S), t, dmgL);
  apply(S, t, dmgL, STRIKE_KILL * 2);
  const down = t[0].lost.transport;
  a.units.transport = 0;
  if (down) {
    const troops = { ...a.units };
    const dead = cut(S, troops, down / planes);
    for (const u in dead) a.units[u] -= dead[u];
    dead.transport = down;
    const n = lose(S, a.own, dead, a.to);
    tell(S, a.own, { kind: 'war', text: `Anti-air over ${P[a.to].name} shot down ${some(down, 'transport')}. Units lost: ${n}.`, pid: a.to });
  }
  if (planes > down) {
    const home = S.prov[a.from].own === a.own ? a.from : provsOf(S, a.own)[0];
    march(S, { own: a.own, kind: 'return', from: a.to, to: home, units: { transport: planes - down }, path: [a.to, home], min: flightMin(a.to, home) });
  }
}

const flightMin = (a, b) => Math.max(10, Math.ceil((10 + km(a, b) / 40) / UNITS.transport.speed * 2));
const capacity = (S, nid, transports) => Math.floor(transports * UNITS.transport.carries * (1 + bonus(S, nid, 'airlift')));
const range = (S, nid) => UNITS.transport.range + bonus(S, nid, 'airRange');

function airborneProblem(S, nid, { from, to, units }) {
  if (!P[from] || !P[to] || from === to) return 'Pick a target.';
  const bad = unitsProblem(S, nid, from, units);
  if (bad) return bad;
  if (['tank', 'art', 'air', 'drone', 'fleet'].some(u => units[u] > 0)) return 'Only infantry, anti-air and Special Forces can jump.';
  if (!(units.inf > 0 || units.sf > 0)) return 'Choose troops to drop.';
  const cap = capacity(S, nid, units.transport || 0), seats = seatsOf(units);
  if (seats > cap) return `These transports carry ${cap} places. You chose ${Math.ceil(seats)}.`;
  const no = targetProblem(S, nid, to);
  if (no) return no;
  if (airDist(from, to) > range(S, nid)) return 'Out of range.';
  return null;
}

// {pid} is where the troops go; they leave from `from`, or the capital. Default load: as many as fit.
function lift(S, nid, { pid, from, units }) {
  from ??= S.nat[nid].cap;
  if (units) return { from, units };
  const have = P[from] && stock(S, nid, from);
  if (!have) return { from, units: null };
  const out = { transport: have.transport || 0 };
  let free = capacity(S, nid, out.transport);
  for (const u of ['sf', 'inf', 'aa', 'art', 'tank']) {
    out[u] = Math.min(have[u] || 0, Math.floor(free / UNITS[u].seats));
    free -= out[u] * UNITS[u].seats;
  }
  return { from, units: out };
}
function airliftProblem(S, nid, args) {
  const { from, units } = lift(S, nid, args), to = args.pid;
  if (!P[to] || !P[from] || from === to) return 'Pick a destination.';
  if (!passes(S, nid, to)) return 'You can only fly to your own or allied land.';
  if (!units) return 'You have no transports there.';
  const bad = unitsProblem(S, nid, from, units);
  if (bad) return bad;
  if (!(units.transport > 0)) return 'You have no transports there.';
  if (['air', 'drone', 'fleet'].some(u => units[u] > 0)) return 'Those cannot be carried.';
  const cap = capacity(S, nid, units.transport), seats = seatsOf(units);
  if (!seats) return 'Choose troops to fly.';
  if (seats > cap) return `These transports carry ${cap} places. You chose ${Math.ceil(seats)}.`;
  if (airDist(from, to) > range(S, nid)) return 'Out of range.';
  return null;
}

const NUKE_KM = [0, 2500, 7000, Infinity];
function nukeProblem(S, nid, { pid }) {
  const n = S.nat[nid];
  if (!(n.nuke > 0)) return 'You have no nuclear weapons.';
  if (!P[pid]) return 'Pick a target.';
  const who = S.holds[pid] && S.holds[pid].by !== nid ? S.holds[pid].by : S.prov[pid].own;
  if (who === null || who === nid || rel(S, nid, who) !== 'war') return 'You can only strike a nation you are at war with.';
  if (n.nukeT > S.t) return `Another launch is possible in ${Math.ceil((n.nukeT - S.t) / H)} hours.`;
  const reach = NUKE_KM[Math.min(3, n.nuke)];
  if (!provsOf(S, nid).some(q => km(q, pid) <= reach)) return 'Your missiles cannot reach that far.';
  return null;
}
function nuke(S, nid, { pid }) {
  unprotect(S, nid, pid);
  const n = S.nat[nid], p = S.prov[pid], share = 0.4 + 0.15 * Math.min(3, n.nuke);
  const target = ground(S, nid, pid), foe = target[0].nid;
  const b = battleAt(S, pid);
  // everyone in the province is hit, attackers included
  if (b) target.push({ nid: b.att, units: b.sides.att }, ...b.extra);
  const h = S.holds[pid];
  if (h && !target.some(c => c.units === h.units)) target.push({ nid: h.by, units: h.units });
  let killed = 0, own = 0; // own: my attackers caught in the blast
  for (const c of target) {
    const k = lose(S, c.nid, cut(S, c.units, share), pid);
    if (c.nid === nid) own += k; else killed += k;
  }
  p.dmg = 100;
  p.stab = Math.max(0, (p.stab ?? 70) - 40);
  p.ready = 20; p.entrench = 0; p.superiority = null;
  n.nukeT = S.t + 24 * H;
  const text = `${n.name} has used a nuclear weapon on ${P[pid].name}.`;
  addNews(S, { kind: 'nuke', text, pid, nids: [nid, foe] });
  for (const h of humans(S)) tell(S, h, { kind: 'war', text, pid });
  report(S, nid, { kind: 'nuke', pid, killed, lost: own, title: `Nuclear strike on ${P[pid].name}`, text: `${some(killed, 'enemy unit')} destroyed.${own ? ` ${some(own, 'unit')} of your own caught in the blast.` : ''} The province lies in ruins.` });
  report(S, foe, { kind: 'nuke', pid, killed: 0, lost: killed, title: `Nuclear strike on ${P[pid].name}`, text: `${n.name} struck ${P[pid].name}. The dead number thousands. Units destroyed: ${killed}.` });
  geo.hostile?.(S, nid, foe, 'nuke', { pid });
  return { killed };
}

export function tick() {} // planes act the moment they are ordered; marching flights are armies

export const checks = { strike: strikeProblem, airborne: airborneProblem, airlift: airliftProblem, nuke: nukeProblem };
export const actions = {
  strike,
  airborne(S, nid, { from, to, units }) {
    unprotect(S, nid, to);
    const ready = S.prov[from].ready ?? 100;
    return { army: march(S, { own: nid, kind: 'attack', from, to, units: take(S, nid, from, units), path: [from, to], min: flightMin(from, to), airborne: true, ready }).id };
  },
  airlift(S, nid, args) {
    const { from, units } = lift(S, nid, args), to = args.pid;
    return { army: march(S, { own: nid, kind: 'airlift', from, to, units: take(S, nid, from, units), path: [from, to], min: flightMin(from, to) }).id };
  },
  nuke,
};
