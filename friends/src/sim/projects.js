/* H: exports
   PROJECTS {id:{name,text,cost,hours,needs?,exclusive?,bloc?}}
   projectList(S,nid) -> [{id,name,text,cost,hours,needs,exclusive,bloc,state:'open'|'locked'|'running'|'done'|'taken',why:null|'reason',pct,leaders:[{nid,pct}]}]
   actions/checks: beginProject{id} cancelProject{id} (half refunded)  uniteWith{nid} (the other country joins yours)
   S.proj = {run:[{id,nid,partners:[nid],t,done}], done:{id:[nid]}}    S.links [{a,b,kind:'land'|'sea',km}] new routes
   unite(S,a,b)  b's land, troops and treasury join a, b is removed
   perk(S,nid,id) -> bool  (shield, ai, vaccine...)     tick(S) */
import { P } from '../map/data.js';
import * as St from '../core/state.js';
import { rand, pick } from '../core/rng.js';
import { H, DAY } from '../core/config.js';
import { clamp, canPay, pay, short, isHuman } from '../core/util.js';
import { bump, relv, chron, warring, hasBorder, jolt, natName, provName } from './unrest.js';

const J = (name, hours, gold, steel, oil, text, fx = {}, more = {}) => ({ name, hours, cost: { gold, steel, oil }, text, fx, ...more });
// fx: income per hour (gold food steel oil influence manpower), clean, link
export const PROJECTS = {
  greentech: J('Green Technology', 36, 3000, 1200, 200, 'Cleaner plants: 40% less smog at home, a little more steel.', { steel: 20 }),
  greenbelt: J('Green Belt', 48, 2500, 300, 100, 'A wall of trees against dust and drought. More food, cleaner air.', { food: 40, clean: 2 }),
  desal:     J('Desalination Coast', 48, 4000, 2000, 600, 'Fresh water from the sea. A lot more food.', { food: 90 }, { coast: true }),
  rail:      J('High Speed Rail', 60, 5000, 3000, 300, 'Every province feels closer. More trade, happier people.', { gold: 80, mood: 8 }),
  vaccine:   J('Vaccine Programme', 48, 3500, 500, 100, 'Outbreaks pass you by. More workers.', { manpower: 10 }),
  ai:        J('Thinking Machines Institute', 72, 7000, 2000, 500, 'Sharper planning everywhere. More gold and influence.', { gold: 90, influence: 2 }),
  shield:    J('Missile Shield', 72, 8000, 4000, 1000, 'Your provinces are 10% harder to take.', {}, { needs: ['ai'] }),
  seamine:   J('Deep Sea Mining', 60, 5000, 2500, 900, 'Metals off the ocean floor. Neighbours grumble about the fish.', { steel: 80 }, { coast: true }),
  space:     J('Space Programme', 96, 9000, 4000, 1500, 'First in orbit earns the world’s attention.', { influence: 3 }, { exclusive: true }),
  moon:      J('Moon Base', 120, 12000, 6000, 2500, 'A flag, a hut and a great deal of prestige.', { influence: 4, gold: 40 }, { exclusive: true, needs: ['space'] }),
  fusion:    J('Fusion Power', 120, 14000, 6000, 2000, 'Nearly free power. The first to crack it keeps the lead.', { oil: 90, gold: 40, clean: 5 }, { exclusive: true, needs: ['greentech'] }),
  canal:     J('A New Canal', 96, 7000, 3500, 800, 'Cuts a sea route between two of your coasts or a friend’s. Ships pay you.', { gold: 100, link: 'canal' }, { exclusive: true, coast: true }),
  tunnel:    J('Undersea Tunnel', 96, 8000, 5000, 600, 'Joins your coast to a neighbour across the water.', { gold: 60, link: 'tunnel' }, { coast: true }),
  arctic:    J('Northern Sea Route', 72, 6000, 3000, 1200, 'Icebreakers and ports open a short way across the top of the world.', { gold: 120, link: 'arctic' }, { exclusive: true, coast: true, cold: true }),
  currency:  J('Currency Union', 48, 6000, 500, 100, 'One coin for your whole bloc. Everyone in it earns more.', { gold: 60 }, { bloc: true }),
  grid:      J('Continental Power Grid', 72, 9000, 5000, 500, 'Your bloc shares its electricity. Fewer blackouts, more output.', { gold: 40, steel: 40 }, { bloc: true, needs: ['greentech'] }),
};

const st = S => (S.proj ||= { run: [], done: {} });
export const perk = (S, nid, id) => !!S.proj?.done[id]?.includes(nid);
const blocmates = (S, nid) => {
  const b = Object.values(S.blocs || {}).filter(b => b.members?.includes(nid)).sort((a, b) => b.members.length - a.members.length)[0];
  return b ? b.members.filter(m => m !== nid && S.nat[m]?.alive) : [];
};
const coldCoast = (S, nid) => St.provsOf(S, nid).some(q => P[q].coast && P[q].y < (P.ISL?.y ?? 700) + 150);

function problem(S, nid, id) {
  const j = PROJECTS[id], s = S.proj || { run: [], done: {} };
  if (!j) return 'Unknown project';
  if (s.done[id]?.includes(nid)) return 'Already built';
  if (j.exclusive && s.done[id]?.length) return `${natName(S, s.done[id][0])} got there first`;
  if (s.run.some(r => r.id === id && (r.nid === nid || r.partners.includes(nid)))) return 'Already under way';
  if (s.run.some(r => r.nid === nid)) return 'Finish your current project first';
  for (const n of j.needs || []) if (!s.done[n]?.includes(nid)) return `Needs ${PROJECTS[n].name} first`;
  if (j.coast && !St.provsOf(S, nid).some(q => P[q].coast)) return 'Needs a coast';
  if (j.cold && !coldCoast(S, nid)) return 'Needs a northern coast';
  if (j.bloc && !blocmates(S, nid).length) return 'Needs a bloc to build it with';
  if (j.fx.link && !linkFor(S, nid, j.fx.link)) return 'No good site for it';
  return null;
}

export function projectList(S, nid) {
  const s = S.proj || { run: [], done: {} };
  return Object.entries(PROJECTS).map(([id, j]) => {
    const mine = s.run.find(r => r.id === id && (r.nid === nid || r.partners.includes(nid)));
    const why = checks.beginProject(S, nid, { id });
    const state = s.done[id]?.includes(nid) ? 'done' : mine ? 'running' : j.exclusive && s.done[id]?.length ? 'taken' : problem(S, nid, id) ? 'locked' : 'open';
    const pct = r => Math.floor(100 * clamp((S.t - r.t) / Math.max(1, r.done - r.t), 0, 1));
    return { id, name: j.name, text: j.text, cost: j.cost, hours: j.hours, needs: j.needs || [], exclusive: !!j.exclusive, bloc: !!j.bloc,
      state, why, pct: mine ? pct(mine) : state === 'done' ? 100 : 0, leaders: s.run.filter(r => r.id === id).map(r => ({ nid: r.nid, pct: pct(r) })) };
  });
}

// the shortest new route between one of our coasts and a coast we are allowed to build to
function linkFor(S, nid, kind) {
  const mine = St.provsOf(S, nid).filter(q => P[q].coast && (kind !== 'arctic' || P[q].y < (P.ISL?.y ?? 700) + 150));
  const linked = (a, b) => (P[a].land || []).includes(b) || (P[a].sea || []).some(x => x[0] === b) || (S.links || []).some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  const [min, max] = kind === 'arctic' ? [1200, 5000] : kind === 'canal' ? [150, 1500] : [20, 700];
  const unit = 40075 / 10000; // map units to km, near enough at these distances
  let best = null;
  for (const a of mine) for (const b in S.prov) {
    const o = S.prov[b].own;
    if (a === b || !P[b].coast || (o !== nid && !(o && relv(S, nid, o) >= 0 && kind !== 'canal')) || (kind === 'tunnel' && o === nid)) continue;
    const km = Math.round(Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y) * unit);
    if (km >= min && km <= max && !linked(a, b) && (!best || km < best.km)) best = { a, b, kind: kind === 'tunnel' ? 'land' : 'sea', km };
  }
  return best;
}

const share = (S, nid, id) => PROJECTS[id].bloc ? 1 / (1 + Math.min(3, blocmates(S, nid).length)) : 1;
const costFor = (S, nid, id) => Object.fromEntries(Object.entries(PROJECTS[id].cost).map(([k, v]) => [k, Math.round(v * share(S, nid, id))]));

export const checks = {
  beginProject(S, nid, { id }) {
    const bad = problem(S, nid, id);
    if (bad) return bad;
    const lack = short(S.nat[nid].res, costFor(S, nid, id));
    return lack.length ? `Not enough ${lack.join(' and ')}` : null;
  },
  cancelProject: (S, nid, { id }) => S.proj?.run.some(r => r.id === id && r.nid === nid) ? null : 'Not under way',
  uniteWith(S, nid, { nid: to }) {
    const a = S.nat[nid], b = S.nat[to];
    if (!b?.alive || to === nid) return 'Choose another country';
    if (isHuman(S, to)) return 'They will not be asked like this';
    if (warring(S, nid, to)) return 'You are at war';
    if (relv(S, nid, to) < 60) return 'You need to be close friends first (relations 60)';
    if (!hasBorder(S, nid, to) && !Object.values(S.blocs || {}).some(x => x.members?.includes(nid) && x.members.includes(to))) return 'You need a shared border or a shared bloc';
    if ((b.pow || 0) > (a.pow || 0)) return 'They are stronger than you and would rather not';
    if (St.provsOf(S, to).length > St.provsOf(S, nid).length + 2) return 'They are too large to join you';
    return canPay(a.res, UNION_COST) ? null : `Needs ${UNION_COST.gold} gold and ${UNION_COST.influence} influence`;
  },
};
const UNION_COST = { gold: 1500, influence: 150 };

export const actions = {
  beginProject(S, nid, { id }) {
    const s = st(S), j = PROJECTS[id], paid = costFor(S, nid, id);
    pay(S.nat[nid].res, paid);
    const partners = j.bloc ? blocmates(S, nid) : [];
    s.run.push({ id, nid, partners, paid, t: S.t, done: S.t + j.hours * H });
    const text = `${natName(S, nid)} has started on ${j.name}.`;
    St.addNews(S, { kind: 'project', text, nids: [nid] });
    return {};
  },
  cancelProject(S, nid, { id }) {
    const s = st(S), r = s.run.find(r => r.id === id && r.nid === nid);
    for (const k in r.paid) S.nat[nid].res[k] += Math.floor(r.paid[k] / 2);
    s.run = s.run.filter(x => x !== r);
    return {};
  },
  uniteWith(S, nid, { nid: to }) {
    pay(S.nat[nid].res, UNION_COST);
    unite(S, nid, to);
    return {};
  },
};

export function unite(S, a, b) {
  const A = S.nat[a], B = S.nat[b];
  if (!A || !B || a === b || isHuman(S, b)) return false;
  const names = [A.short || A.name, B.short || B.name], was = [A.name, B.name];
  const home = A.cap;
  // everyone of theirs, wherever they stand, is now ours
  for (const id in S.armies) if (S.armies[id].own === b) S.armies[id].own = a;
  for (const pid in S.prov) {
    const p = S.prov[pid], g = p.guests?.[b];
    if (g) { const to = p.own === a || p.own === b ? p.units : S.prov[home].units; for (const k in g) to[k] += g[k]; delete p.guests[b]; }
    if (p.core === b) p.core = a;
  }
  for (const pid of [...St.provsOf(S, b)]) {
    St.setOwner(S, pid, a);
    const p = S.prov[pid];
    p.occUntil = 0; p.core = a; jolt(S, pid, 8);
  }
  for (const k in B.res) A.res[k] += B.res[k];
  for (const d of Object.values(S.disputes || {})) {
    if (d.holder === b) d.holder = a;
    if (d.claimants) d.claimants = [...new Set(d.claimants.map(c => c === b ? a : c))].filter(c => c !== d.holder);
    if (d.backers) delete d.backers[b];
  }
  for (const k in S.causes || {}) if (k.split('|').includes(b)) delete S.causes[k];
  for (const r of st(S).run) r.partners = r.partners.filter(x => x !== b);
  S.proj.run = S.proj.run.filter(r => r.nid !== b);
  for (const id in S.proj.done) if (S.proj.done[id].includes(b)) S.proj.done[id] = [...new Set(S.proj.done[id].map(x => x === b ? a : x))];
  St.removeNation(S, b);
  A.name = `Union of ${names[0]} and ${names[1]}`;
  A.short = A.short || names[0];
  const text = `${was[0]} and ${was[1]} are now one country: the ${A.name}.`;
  St.addNews(S, { kind: 'union', text, nids: [a] });
  chron(S, { kind: 'union', text, nids: [a] });
  return true;
}

function finish(S, r) {
  const s = st(S), j = PROJECTS[r.id], who = [r.nid, ...r.partners].filter(n => S.nat[n]?.alive);
  if (j.exclusive && s.done[r.id]?.length) return;
  if (!who.length) return;
  (s.done[r.id] ||= []).push(...who);
  if (j.fx.link) {
    const l = linkFor(S, r.nid, j.fx.link);
    if (l) (S.links ||= []).push(l);
  }
  for (const nid of who) {
    for (const pid of St.provsOf(S, nid)) if (j.fx.mood) jolt(S, pid, j.fx.mood);
    S.nat[nid].rep = (S.nat[nid].rep ?? 60) + (j.exclusive ? 10 : 3);
    St.tell(S, nid, { kind: 'good', text: `${j.name} is finished. ${j.text}` });
  }
  if (j.fx.clean) S.climate = clamp((S.climate ?? 25) - j.fx.clean, 0, 100);
  const text = `${natName(S, r.nid)} has completed ${j.name}${j.exclusive ? ', the first in the world' : ''}.`;
  St.addNews(S, { kind: 'project', text, nids: who });
  if (j.exclusive || who.some(n => isHuman(S, n))) chron(S, { kind: 'project', text, nids: who });
  if (j.exclusive) for (const other of s.run.filter(x => x.id === r.id && x !== r)) { // beaten: money back, pride not
    for (const k in other.paid) if (S.nat[other.nid]) S.nat[other.nid].res[k] += Math.floor(other.paid[k] * 0.7);
    St.tell(S, other.nid, { kind: 'warn', text: `We were beaten to ${j.name}. Most of the money is back.` });
    s.run = s.run.filter(x => x !== other);
  }
}

function income(S) {
  for (const id in S.proj.done) for (const nid of S.proj.done[id]) {
    const n = S.nat[nid], fx = PROJECTS[id]?.fx;
    if (!n?.alive) continue;
    for (const k of ['gold', 'food', 'steel', 'oil', 'influence', 'manpower']) if (fx[k]) n.res[k] += fx[k];
  }
}

function aiTurn(S) {
  const nid = pick(S, S.order), n = S.nat[nid];
  if (!n?.alive || !n.ai || S.t < DAY) return;
  const id = pick(S, Object.keys(PROJECTS));
  // keep a cushion: a project must not leave an AI unable to fight
  if (canPay(n.res, Object.fromEntries(Object.entries(PROJECTS[id].cost).map(([k, v]) => [k, v * 1.2]))) && !checks.beginProject(S, nid, { id })) actions.beginProject(S, nid, { id });
  // now and then two small close friends become one country
  if (rand(S) < 0.03 && (n.pow || 0) < 30) {
    const to = S.order.find(o => o !== nid && relv(S, nid, o) >= 75 && hasBorder(S, nid, o) && !checks.uniteWith(S, nid, { nid: o }));
    if (to) actions.uniteWith(S, nid, { nid: to });
  }
}

export function tick(S) {
  if (S.t % H) return;
  const s = st(S);
  for (const r of [...s.run]) {
    if (!S.nat[r.nid]?.alive) { s.run = s.run.filter(x => x !== r); continue; }
    if (r.done <= S.t && s.run.includes(r)) { s.run = s.run.filter(x => x !== r); finish(S, r); }
  }
  income(S);
  aiTurn(S);
  if (S.t % DAY === 0) for (const k in S.causes || {}) if (S.causes[k] <= S.t) delete S.causes[k];
}
