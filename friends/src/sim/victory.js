// Winning, losing, the project, achievements and national ambitions.
import { humans, isHuman } from '../core/util.js';

import { WIN, DAY, H, UNITS } from '../core/config.js';
import { provsOf, addNews, tell } from '../core/state.js';
import { P } from '../map/data.js';
import * as economy from './economy.js';
import * as nation from './nation.js';

const HOW = { map: 'conquest', gdp: 'economy', diplomacy: 'diplomacy' };
const DIP_RISE = 0.15; // a great power must still grow its following; it cannot win with the friends it started with
const total = S => Object.keys(S.prov).length;
const live = S => S.order.filter(n => S.nat[n]?.alive);
const gdpOf = (S, nid) => economy.gdp?.(S, nid) || 0;

// Played online, the world goes on until one of the players wins: the computer's countries cannot end it.
// The room's list is used, not S.humans, because a player who dropped out for a while still counts.
const players = S => (S.mp ? S.mp.list.map(p => p.nid).filter(Boolean) : null);
const mayWin = (S, nid) => !S.mp || (!S.mp.endless && players(S).includes(nid));

// share of world power that follows each bloc leader or puppet master
function following(S) {
  const sets = new Map(), of = n => sets.get(n) || sets.set(n, new Set([n])).get(n);
  for (const k in S.blocs) {
    const b = S.blocs[k];
    if (b.type !== 'forum' && S.nat[b.lead]?.alive) for (const m of b.members) of(b.lead).add(m);
  }
  for (const k in S.puppets || {}) if (S.nat[S.puppets[k]]?.alive) of(S.puppets[k]).add(k);
  let world = 0;
  for (const n of S.order) if (S.nat[n]?.alive) world += S.nat[n].pow || 0;
  const out = new Map();
  for (const [lead, set] of sets) {
    let s = 0;
    for (const m of set) if (S.nat[m]?.alive) s += S.nat[m].pow || 0;
    out.set(lead, s / Math.max(1, world));
  }
  return out;
}

// who holds a winning position right now
function leader(S) {
  for (const n of live(S)) if (mayWin(S, n) && provsOf(S, n).length / total(S) >= WIN.mapShare) return { kind: 'map', who: n };
  const world = economy.worldGdp?.(S) || 0;
  // only the few strongest could hold that much of the world's output, so only they are added up
  if (world) for (const n of live(S).sort((a, b) => (S.nat[b].pow || 0) - (S.nat[a].pow || 0)).slice(0, 3))
    if (mayWin(S, n) && gdpOf(S, n) / world >= WIN.gdpShare) return { kind: 'gdp', who: n };
  let strongest = 0;
  for (const n of S.order) if (S.nat[n]?.alive && S.nat[n].pow > strongest) strongest = S.nat[n].pow;
  for (const [n, s] of following(S)) {
    // followers are not enough: a weak country that inherited the chair of a big club does not rule the world
    if (!mayWin(S, n) || !(S.nat[n].pow >= 0.4 * strongest)) continue;
    const m = (S.nat[n].mind ||= {});
    m.dip0 ??= s;
    if (s >= 0.5 && s >= m.dip0 + DIP_RISE) return { kind: 'diplomacy', who: n };
  }
  return null;
}

function announce(S, nid, text) {
  addNews(S, { kind: 'victory', text, nids: [nid] });
  for (const h of humans(S)) tell(S, h, { kind: 'victory', text });
}

function end(S, winner, how) {
  S.over = { winner, how, t: S.t };
  S.race = null;
  addNews(S, { kind: 'victory', text: winner ? `${S.nat[winner].name} has won the game.` : 'Your nation has fallen.', ...(winner && { nids: [winner] }) });
  if (isHuman(S, winner)) award(S, winner, 'winner');
}

function race(S) {
  const lead = S.t >= WIN.fromDay * DAY ? leader(S) : (following(S).forEach((s, n) => (S.nat[n].mind ||= {}).dip0 ??= s), null);
  const r = S.race;
  if (r && (!lead || lead.kind !== r.kind || lead.who !== r.who)) {
    announce(S, r.who, `${S.nat[r.who]?.name} lost its grip. The countdown has stopped.`);
    S.race = null;
  }
  if (!lead) return;
  if (!S.race) {
    S.race = { ...lead, startT: S.t, needT: WIN.holdH * H };
    announce(S, lead.who, `${S.nat[lead.who].name} is ${WIN.holdH} hours from victory by ${HOW[lead.kind]}.`);
    return;
  }
  const left = S.race.startT + S.race.needT - S.t;
  if (left <= 0) end(S, lead.who, lead.kind);
  else if (left % (6 * H) === 0 || left === H) announce(S, lead.who, `${S.nat[lead.who].name} wins in ${left / H} hours unless someone stops it.`);
}

export const checks = {
  startProject(S, nid, { pid }) {
    if (!mayWin(S, nid)) return S.mp.endless ? 'This game now only ends when one player is left' : 'Only the players can win this game';
    const w = WIN.project, n = S.nat[nid], p = S.prov[pid];
    if (S.project) return S.project.nid === nid ? 'Your project is already running' : 'Another nation is already running the project';
    if (!n.techs.includes('project')) return 'Research The Meridian Project first';
    if (p?.own !== nid) return 'Choose one of your provinces';
    if (p.b.research < w.research) return `Needs a level ${w.research} Research Centre`;
    if (p.b.factory < w.factory) return `Needs a level ${w.factory} Factory`;
    if (p.b.infra < w.infra) return `Needs level ${w.infra} Infrastructure`;
    for (const [k, v] of Object.entries(w.cost)) if (n.res[k] < v) return `Needs ${v} ${k}`;
    return null;
  },
};
export const actions = {
  startProject(S, nid, { pid }) {
    for (const [k, v] of Object.entries(WIN.project.cost)) S.nat[nid].res[k] -= v;
    S.project = { nid, pid, startT: S.t };
    announce(S, nid, `${S.nat[nid].name} has started The Meridian Project in ${P[pid].name}. Hold it for ${WIN.projectH} hours and it wins.`);
    return {};
  },
};

function project(S) {
  const j = S.project;
  if (!j) return;
  if (!S.nat[j.nid]?.alive || S.prov[j.pid]?.own !== j.nid) {
    announce(S, j.nid, `The Meridian Project in ${P[j.pid].name} has been lost.`);
    S.project = null;
    return;
  }
  const left = j.startT + WIN.projectH * H - S.t;
  if (left <= 0) end(S, j.nid, 'project');
  else if (left % (12 * H) === 0 || left === H) announce(S, j.nid, `The Meridian Project finishes in ${left / H} hours.`);
}

const units = (S, nid, k) => provsOf(S, nid).reduce((a, p) => a + S.prov[p].units[k], 0);
const pacts = (S, nid) => S.pacts.filter(p => p.a === nid || p.b === nid).length;
const deals = (S, nid) => (S.deals || []).filter(d => d.a === nid || d.b === nid).length;
// what the country started with: only what is added to it counts as an achievement
const base = (S, nid) => S.nat[nid].mind?.base || {};
const region = (S, nid) => P[S.nat[nid].cap]?.reg;
const topOf = (S, nid, ids) => ids.every(x => x === nid || (S.nat[x].pow || 0) < (S.nat[nid].pow || 0));
const led = (S, nid) => Object.values(S.blocs || {}).filter(b => b.lead === nid);
const gained = (S, nid, f) => provsOf(S, nid).some(p => S.prov[p].core !== nid && f(p));

const bigLead = (S, n) => led(S, n).some(b => b.members.length >= 6);
const topRegion = (S, n) => topOf(S, n, live(S).filter(x => region(S, x) === region(S, n)));

export const ACHIEVEMENTS = {
  first_win:    ['First Blood', 'Win a battle', (S, n) => S.nat[n].st.battlesWon >= 1],
  veteran:      ['Veteran Army', 'Win 25 battles', (S, n) => S.nat[n].st.battlesWon >= 25],
  first_land:   ['New Ground', 'Capture a province', (S, n) => S.nat[n].st.captured >= 1],
  ten_land:     ['Cartographer', 'Capture 10 provinces', (S, n) => S.nat[n].st.captured >= 10],
  forty_land:   ['Empire', 'Capture 40 provinces', (S, n) => S.nat[n].st.captured >= 40],
  pact:         ['Handshake', 'Sign a pact', (S, n) => pacts(S, n) > base(S, n).pacts],
  three_pacts:  ['Good Neighbour', 'Hold 3 pacts at once', (S, n) => pacts(S, n) >= 3 && pacts(S, n) > base(S, n).pacts],
  founder:      ['Founding Father', 'Found a bloc', (S, n) => led(S, n).some(b => b.made)],
  big_bloc:     ['Chairman', 'Lead a bloc of 6 members', (S, n) => !base(S, n).big && bigLead(S, n)],
  trader:       ['Open for Business', 'Hold 5 trade deals at once', (S, n) => deals(S, n) >= 5 && deals(S, n) > base(S, n).deals],
  scientist:    ['Laboratory State', 'Finish 3 new technologies', (S, n) => S.nat[n].techs.length >= (S.nat[n].mind.tech0 ?? 0) + 3],
  richer:       ['Boom Years', 'Double your economy', (S, n) => S.nat[n].mind.gdp0 > 0 && gdpOf(S, n) >= 2 * S.nat[n].mind.gdp0],
  aviator:      ['Wings', 'Field aircraft', (S, n) => units(S, n, 'air') > base(S, n).air],
  admiral:      ['Blue Water', 'Field a fleet', (S, n) => units(S, n, 'fleet') > base(S, n).fleet],
  shadows:      ['Spymaster', 'Run 3 spies', (S, n) => Object.values(S.spies).filter(x => x.own === n).length >= 3],
  coalition:    ['Common Front', 'Join a containment coalition', (S, n) => !!S.coalition?.members.includes(n)],
  feared:       ['Public Enemy', 'Have a coalition formed against you', (S, n) => S.coalition?.target === n],
  master:       ['Puppet Master', 'Gain a puppet state', (S, n) => Object.values(S.puppets || {}).includes(n)],
  treasure:     ['Prize Ground', 'Take a truly valuable province', (S, n) => gained(S, n, p => P[p].val?.w >= 4)],
  settled:      ['Dispute Closed', 'Take a disputed province you claim', (S, n) => Object.values(S.disputes || {}).some(d => d.claimants?.includes(n) && d.provs?.some(p => S.prov[p]?.own === n && S.prov[p].core !== n))],
  regional:     ['Regional Power', 'Become the strongest nation in your region', (S, n) => S.t >= DAY && !base(S, n).region && topRegion(S, n)],
  summit:       ['Top of the World', 'Become the strongest nation on Earth', (S, n) => S.t >= DAY && !base(S, n).top && topOf(S, n, live(S))],
  quiet:        ['Quiet Week', 'Stay at peace for 7 days', (S, n) => S.t >= 7 * DAY && !S.nat[n].mind.warred],
  survivor:     ['Still Standing', 'Survive 10 days', S => S.t >= 10 * DAY],
  long_haul:    ['The Long Haul', 'Survive 30 days', S => S.t >= 30 * DAY],
  winner:       ['Meridian', 'Win the game', () => false],
};

function award(S, me, key) {
  const n = S.nat[me];
  if (n.ach[key]) return;
  n.ach[key] = S.t || 1;
  tell(S, me, { kind: 'achievement', text: `Achievement: ${ACHIEVEMENTS[key]?.[0] || key}.` });
}

// personal goals that fit the country being played
export function ambitions(S, nid) {
  const n = S.nat[nid], list = [];
  for (const d of Object.values(S.disputes || {}))
    if (d.claimants?.includes(nid) && d.holder !== nid)
      list.push({ id: 'amb:' + d.id, text: `Win ${d.name}`, done: d.provs?.length > 0 && d.provs.every(p => S.prov[p]?.own === nid) });
  list.push({ id: 'amb:region', text: 'Lead your region', done: ACHIEVEMENTS.regional[2](S, nid) });
  list.push({ id: 'amb:rich', text: 'Double your economy', done: ACHIEVEMENTS.richer[2](S, nid) });
  list.push({ id: 'amb:friends', text: 'Lead a bloc of 6 members', done: ACHIEVEMENTS.big_bloc[2](S, nid) });
  for (const x of list) x.done ||= !!n.ach[x.id];
  return list;
}

function achievements(S, me) {
  const n = S.nat[me];
  if (!n?.alive) return;
  n.mind ||= {};
  n.mind.base ||= {
    air: units(S, me, 'air'), fleet: units(S, me, 'fleet'), pacts: pacts(S, me), deals: deals(S, me),
    big: bigLead(S, me), region: topRegion(S, me), top: topOf(S, me, live(S)),
  };
  n.mind.gdp0 ??= gdpOf(S, me);
  n.mind.tech0 ??= n.techs.length;
  if (S.wars.some(w => w.a === me || w.b === me)) n.mind.warred = true;
  for (const k in ACHIEVEMENTS) if (!n.ach[k] && ACHIEVEMENTS[k][2](S, me)) award(S, me, k);
  for (const a of ambitions(S, me)) if (a.done && !n.ach[a.id]) {
    n.ach[a.id] = S.t || 1;
    tell(S, me, { kind: 'achievement', text: `Ambition fulfilled: ${a.text}.` });
  }
}

// an online game that a computer country ended under the old rules goes on from where it stopped
export function reopen(S) {
  if (!S.mp || !S.over || mayWin(S, S.over.winner) || players(S).filter(n => S.nat[n]?.alive).length < 2) return false;
  S.over = S.race = null;
  return true;
}

// the players won or lost on points and want to go on: from here only the last one standing wins
export const canCarryOn = S => !!S.mp && !!S.over && players(S).filter(n => S.nat[n]?.alive).length > 1;
export function carryOn(S) {
  S.mp.endless = true;
  S.over = S.race = S.project = null;
}

export function tick(S) {
  if (S.player && S.nat[S.player] && humans(S).every(h => !S.nat[h]?.alive)) return end(S, null, 'defeat');
  project(S);
  if (S.over) return;
  const alive = S.t % H === 0 ? live(S) : null;
  if (alive?.length === 1) return end(S, alive[0], 'last');
  if (alive && S.mp && players(S).length > 1) {
    const left = players(S).filter(n => S.nat[n]?.alive);
    if (left.length === 1) return end(S, left[0], 'rivals');
  }
  if (S.t % H === 0) race(S);
  if (S.over) return;
  if (S.t === 1 || S.t % H === 7) for (const h of humans(S)) achievements(S, h); // the first step records the starting state
  const days = S.maxDays ?? WIN.maxDays;
  if (days && S.t >= days * DAY) {
    let best = null, bs = -Infinity;
    for (const n of live(S)) {
      const s = nation.score ? nation.score(S, n) : provsOf(S, n).length;
      if (s > bs) { bs = s; best = n; }
    }
    end(S, best, 'score');
  }
}
