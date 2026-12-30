// War and peace, pacts, truces, offers, coalition, opinions. Alliances are blocs of type 'defence' (owned by G).
// Rules for the awkward cases:
//  * War on a nation calls in whoever stands by it (G's defenders(), else mutual defence blocs). Anyone holding a pact,
//    a truce or a bloc seat with the attacker stays out: nothing of theirs is broken.
//  * Each declaration starts one conflict (root). Those who join share its root. Peace between the two who started it ends it for everyone.
//  * The attacker's friends are never dragged in. You cannot attack an ally: leave the bloc first.
//  * A nation that is wiped out or removed leaves no trace: wars, pacts, truces, offers, puppet ties, coalition seat, spies, holds, armies.
import { humans } from '../core/util.js';

import { DIPLO, WAR, DAY, H, RES } from '../core/config.js';
import { provsOf, setOwner, addNews, tell } from '../core/state.js';
import { strength, borders, relevant } from './intel.js';
import { fx } from './research.js';
import { P } from '../map/data.js';
import * as geo from './geo.js';
import * as blocs from './blocs.js';
import * as battle from './battle.js';
import * as trade from './trade.js';
import * as disputes from './disputes.js';
import { seedFrom } from '../core/rng.js';

const BIG = { super: 1, great: 1 };
const OFFER_MIN = 12 * H, ASK_AGAIN = 6 * H, THREAT_LINE = 40;

export const PERSONAS = {
  conqueror:   { aggr: 1.5, pact: -10, peace: -10 },
  builder:     { aggr: 0.6, pact: 12,  peace: 10 },
  trader:      { aggr: 0.5, pact: 16,  peace: 14 },
  schemer:     { aggr: 1.1, pact: 8,   peace: 0 },
  defender:    { aggr: 0.45,pact: 6,   peace: 6 },
  opportunist: { aggr: 1.2, pact: 0,   peace: 0 },
};
const BY_GOV = {
  democracy: ['builder', 'trader', 'defender', 'builder', 'trader', 'opportunist'],
  hybrid: ['opportunist', 'defender', 'trader', 'schemer', 'builder', 'conqueror'],
  autocracy: ['conqueror', 'schemer', 'defender', 'opportunist', 'conqueror', 'builder'],
  monarchy: ['trader', 'builder', 'defender', 'schemer', 'trader', 'opportunist'],
  junta: ['conqueror', 'opportunist', 'defender', 'schemer', 'conqueror', 'defender'],
};

// stable per game, no state needed
export function persona(S, nid) {
  let h = S.seed >>> 0;
  for (const c of nid) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (BY_GOV[S.nat[nid]?.gov] || BY_GOV.hybrid)[h % 6];
}

export const mind = (S, nid) => (S.nat[nid].mind ||= {});

const VOICES = {
  conqueror: {
    war: 'Your borders were drawn by timid people. I am here to redraw them.',
    pact: 'I will not march on you. Not yet. Sign.',
    ally: 'Ride with me. The world has more land than you can hold alone.',
    peace: 'My generals want rest. Take the peace before they change their minds.',
    yes: 'Agreed. Do not make me regret it.',
    no: 'No. Strong nations do not need your paper.',
    threat: 'I have counted your soldiers. It did not take long.',
    thanks: 'A gift. I will remember who fed my army.',
    betray: 'Our agreement was useful. It has stopped being useful.',
    help: 'Your enemy is mine now. Stay out of my line of march.',
    gloat: 'That province suits my map better than yours.',
  },
  builder: {
    war: 'I did not want this. You left me no room to build.',
    pact: 'Leave my farms alone and I will leave yours. Simple.',
    ally: 'Two nations build faster than two nations fighting.',
    peace: 'Every shell costs a school. Shall we stop?',
    yes: 'Gladly. There is work to do at home.',
    no: 'Not today. I need to be sure of you first.',
    threat: 'My walls are finished. Please test them somewhere else.',
    thanks: 'This goes straight into the granaries. Thank you.',
    betray: 'I am sorry. The plans have changed.',
    help: 'You helped hold my roof up. I am coming to help with yours.',
    gloat: 'I will run that land better. Watch.',
  },
  trader: {
    war: 'Bad for business, this. Sadly, you are worse for business.',
    pact: 'No war between customers. Shall we sign?',
    ally: 'Partners split the risk and keep the profit. Join me.',
    peace: 'I ran the numbers. Peace pays better for both of us.',
    yes: 'Done. A pleasure, as always.',
    no: 'The price is wrong. Come back with better terms.',
    threat: 'Friendly advice. Your credit in this region is running low.',
    thanks: 'Received and recorded. I always repay a good account.',
    betray: 'Nothing personal. Someone made a better offer.',
    help: 'My partner is under attack. That is my money you are burning.',
    gloat: 'A fine acquisition.',
  },
  schemer: {
    war: 'You trusted the quiet. That was the plan.',
    pact: 'Sign here. What could I possibly gain by waiting?',
    ally: 'I know things about your neighbours. Stand with me and you will too.',
    peace: 'Let us forget this. I forget very little, but let us say I will.',
    yes: 'Of course. I was hoping you would ask.',
    no: 'Charming. No.',
    threat: 'You sleep well. I have checked.',
    thanks: 'How generous. How curious.',
    betray: 'You kept your word. How sweet. I never meant to keep mine.',
    help: 'My friends are useful to me. You will not have them.',
    gloat: 'It was mine before you knew it was in danger.',
  },
  defender: {
    war: 'You were warned. We fight until you stop.',
    pact: 'I guard my own land and want no other. Agreed?',
    ally: 'Alone we are targets. Together we are a wall.',
    peace: 'Go home and we will say no more.',
    yes: 'Agreed. My word holds.',
    no: 'I cannot put my name next to yours yet.',
    threat: 'One more step and you will find the door locked and loaded.',
    thanks: 'Friends in hard hours are rare. Thank you.',
    betray: 'My people come first. I have to do this.',
    help: 'You struck my ally. You struck me.',
    gloat: 'Now it is defended properly.',
  },
  opportunist: {
    war: 'You looked busy elsewhere. Too good to miss.',
    pact: 'You watch your side, I watch mine. For now.',
    ally: 'I like to stand near the winner. Today that is you.',
    peace: 'This stopped being fun. Call it even?',
    yes: 'Sure. Suits me today.',
    no: 'Ask me when you look stronger.',
    threat: 'You seem stretched thin. Just an observation.',
    thanks: 'I never say no to free things.',
    betray: 'The wind turned. So did I.',
    help: 'Looks like the right side to be on. Coming through.',
    gloat: 'Left lying around, so I picked it up.',
  },
};

// message to the player from an AI leader; silent for AI recipients
export function say(S, from, to, key, extra = {}) {
  if (S.nat[to].ai || !S.nat[from].ai) return;
  const n = S.nat[from];
  tell(S, to, { kind: key, text: `${n.leader} of ${n.name}: "${VOICES[persona(S, from)][key]}"`, ...extra });
}

const pair = (x, a, b) => (x.a === a && x.b === b) || (x.a === b && x.b === a);
const alive = (S, n) => !!S.nat[n]?.alive;
const name = (S, n) => S.nat[n].name;
const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const relEntry = (S, a, b) => S.rel?.[key(a, b)];
// wars, pacts and truces are only ever pushed to or replaced, so array and length tell when the index is stale
const indexes = new WeakMap();
function find(list, a, b) {
  let c = indexes.get(list);
  if (!c || c.n !== list.length) {
    const m = new Map();
    for (const x of list) m.set(key(x.a, x.b), x);
    indexes.set(list, c = { n: list.length, m });
  }
  return c.m.get(key(a, b));
}

export const relValue = (S, a, b) => relEntry(S, a, b)?.v || 0;
export const defenceBlocs = (S, nid) => (S.nat[nid]?.blocs || []).map(id => S.blocs[id]).filter(x => x?.type === 'defence');
export function allies(S, nid) {
  const out = new Set();
  for (const bl of defenceBlocs(S, nid)) for (const m of bl.members) out.add(m);
  if (S.puppets?.[nid]) out.add(S.puppets[nid]);
  for (const k in S.puppets || {}) if (S.puppets[k] === nid) out.add(k);
  out.delete(nid);
  return [...out];
}
export function isAlly(S, a, b) {
  if (S.puppets?.[a] === b || S.puppets?.[b] === a) return true;
  for (const id of S.nat[a]?.blocs || []) { const x = S.blocs[id]; if (x?.type === 'defence' && x.members.includes(b)) return true; }
  return false;
}
export const atWar = (S, a, b) => !!find(S.wars, a, b);
export const enemies = (S, nid) => S.wars.filter(w => w.a === nid || w.b === nid).map(w => w.a === nid ? w.b : w.a);
export const conflicts = S => new Set(S.wars.map(w => w.root || w.id)).size;
export const hasPact = (S, a, b) => !!find(S.pacts, a, b);
export const truceWith = (S, a, b) => { const x = find(S.truces, a, b); return x && x.until > S.t ? x : null; };

export function rel(S, a, b) {
  if (a === b) return 'self';
  if (atWar(S, a, b)) return 'war';
  if (isAlly(S, a, b)) return 'ally';
  if (hasPact(S, a, b)) return 'pact';
  if (truceWith(S, a, b)) return 'truce';
  return 'neutral';
}

export function canPass(S, nid, pid) {
  const own = S.prov[pid].own;
  if (own === null) return false;
  if (own === nid || isAlly(S, nid, own)) return true;
  return !!S.deals?.some(d => (d.kind === 'transit' || d.kind === 'basing') && pair(d, nid, own));
}

// the nation the world is frightened enough of to gang up on, or null
export function menace(S) {
  let top = null, best = THREAT_LINE, total = 0;
  for (const k in S.prov) total++;
  for (const n of S.order) {
    if (!alive(S, n)) continue;
    // only conquest or real menace draws a coalition; a loud neighbour does not
    const got = S.nat[n].st?.captured || 0, threat = S.nat[n].threat || 0;
    const t = threat + got * 350 / total;
    // one small war (two or three provinces) scares the neighbours but does not unite the world
    if ((got >= 6 || threat >= 90 || (threat >= 70 && got >= 4)) && t >= best) { best = t; top = n; }
  }
  return top;
}

export function opinion(S, a, b) {
  const reasons = [];
  const add = (v, text) => { v = Math.round(v); if (v) reasons.push({ text, v }); };
  if (a !== b) {
    const A = S.nat[a], B = S.nat[b], r = rel(S, a, b), e = relEntry(S, a, b);
    if (e) {
      let rest = e.v;
      for (const g of e.g || []) { add(g.v, g.text); rest -= Math.round(g.v); }
      add(rest, rest > 0 ? 'Long friendship' : 'Old quarrels');
    }
    add((B.rep - DIPLO.repStart) / 2, B.rep > DIPLO.repStart ? 'Your word is trusted' : 'You have a bad name');
    if (r === 'ally') add(35, 'We are allies');
    if (r === 'pact') add(15, 'We have a pact');
    if (r === 'truce') add(-6, 'We fought not long ago');
    if (r === 'war') add(-60, 'We are at war');
    const foes = enemies(S, a), theirs = enemies(S, b);
    if (foes.some(x => theirs.includes(x))) add(18, 'We share an enemy');
    if (foes.some(x => isAlly(S, x, b))) add(-20, 'You stand with my enemy');
    if (B.threat) add(-B.threat * (borders(S, a, b) ? 0.6 : 0.3), 'Your ambitions frighten us');
    if (A.gov && A.gov === B.gov) add(4, 'We are governed alike');
    if (S.coalition?.target === b && S.coalition.members.includes(a)) add(-30, 'We are pledged to contain you');
  }
  let score = reasons.reduce((s, x) => s + x.v, 0);
  // the scale ends at 100 either way; the cut is listed so the reasons still add up to the number shown
  const cut = Math.max(-100, Math.min(100, score)) - score;
  if (cut) reasons.push({ text: 'Feelings only go so far', v: cut });
  return { score: score + cut, reasons };
}

// does AI nation a accept b's offer? returns {yes, why, score, reasons}
export function judge(S, a, b, kind, data) {
  const pa = PERSONAS[persona(S, a)];
  let reasons = [], score = 0;
  const add = (v, text) => { v = Math.round(v); if (v) { reasons.push({ text, v }); score += v; } };
  if (kind === 'pact') {
    const op = opinion(S, a, b);
    reasons = [...op.reasons]; score = op.score;
    add(pa.pact, pa.pact > 0 ? 'I like a quiet border' : 'I dislike tying my hands');
    add(-8, 'A pact must be worth something');
    if (!relevant(S, a, b)) add(-60, 'There is nothing between our countries to settle');
    else if (strength(S, a, b) > strength(S, a, a)) add(14, 'Better not to fight you');
  } else {
    // peace ignores friendship: it is about who is winning and who is tired
    const r = strength(S, a, b) / Math.max(1, strength(S, a, a));
    add(Math.max(-40, Math.min(40, Math.log2(Math.max(r, 0.05)) * 25)), r > 1 ? 'You are winning' : 'I am winning');
    const w = S.wars.find(x => pair(x, a, b));
    add(Math.min(30, (S.t - (w?.t ?? S.t)) / H * 1.2) - 14, 'How long this has dragged on');
    add((S.nat[a].weary || 0) / 2, 'My people are tired of war');
    add((enemies(S, a).length - 1) * 14, 'I have other enemies');
    add(pa.peace, pa.peace > 0 ? 'I never wanted a long war' : 'I like to finish what I start');
    const t = data || {};
    if (t.amt > 0) add(Math.min(45, t.amt / 60), 'Your gold');
    if (t.amt < 0) add(Math.max(-60, t.amt / 30), 'You want my gold');
    if (t.pid) {
      const v = 8 * ((P[t.pid]?.val?.w || 0) + (disputed(S, t.pid) ? 3 : 0));
      if (S.prov[t.pid].own === b) add(30 + v, 'You offer land'); else add(-50 - v, 'You want my land');
    }
    if (t.disarm) { if (t.disarm === a) add(-40, 'You want me disarmed'); else add(25, 'You will disarm'); }
    if (t.puppet) { if (t.puppet === a) { add(-90, 'I will not be your puppet'); if (r > 3) add(110, 'We cannot survive this war'); } else add(60, 'You submit to me'); }
    if (t.leave) { if (t.leave.nid === a) add(-25, 'You want me to abandon my friends'); else add(15, 'You will leave your friends'); }
  }
  const yes = score >= 0;
  const sorted = [...reasons].sort((x, y) => yes ? y.v - x.v : x.v - y.v);
  return { yes, why: sorted[0]?.text || (yes ? 'Why not' : 'I see no reason to'), score, reasons };
}

export const disputed = (S, pid) => Object.values(S.disputes || {}).find(d => d.provs?.includes(pid)) || null;

function rep(S, nid, d) { S.nat[nid].rep = Math.max(0, Math.min(100, S.nat[nid].rep + d)); }
const exFriend = (S, a, b) => { (mind(S, a).ex ||= {})[b] = S.t + DAY; (mind(S, b).ex ||= {})[a] = S.t + DAY; };
const hostile = (S, by, on, kind, opts) => geo.hostile?.(S, by, on, kind, opts);

export const deterred = (S, a, b) => S.nat[a].nuke > 0 && S.nat[b].nuke > 0 && (BIG[S.nat[a].tier] || BIG[S.nat[b].tier]);

function startWar(S, a, b, root) {
  if (atWar(S, a, b)) return null;
  const id = 'W' + S.nextId++;
  S.wars.push({ id, a, b, t: S.t, root: root || id });
  S.offers = S.offers.filter(o => !pair({ a: o.from, b: o.to }, a, b));
  S.pacts = S.pacts.filter(p => !pair(p, a, b));
  return id;
}

export function defenders(S, attacker, target) {
  let list = blocs.defenders?.(S, attacker, target);
  if (!list) {
    const set = new Set();
    for (const bl of defenceBlocs(S, target)) if (bl.rules?.mutualDefence !== false) for (const m of bl.members) set.add(m);
    list = [...set];
  }
  const c = S.coalition;
  // against a conqueror of 12 or more provinces, members next door to either side march at once; a smaller one is left to
  // the victim's own friends (coalition strikes and arms in ai.js and geo.js still come)
  if (c && c.target === attacker && c.members.includes(target) && provsOf(S, attacker).filter(p => S.prov[p].core !== attacker).length >= 12) list = [...new Set([...list, ...c.members.filter(m => geo.neighbours(S, m).has(target) || geo.neighbours(S, m).has(attacker))])];
  // nuclear powers arm each other's enemies; they do not march on each other because a treaty says so
  list = list.filter(m => !deterred(S, m, attacker));
  // a pact, truce or shared bloc with the attacker keeps a friend out: an ally's war never breaks your pact
  return list.filter(m => m !== attacker && m !== target && alive(S, m) && rel(S, m, attacker) === 'neutral' && !(S.nat[m].protUntil > S.t));
}

function endPair(S, a, b) {
  S.wars = S.wars.filter(w => !pair(w, a, b));
  S.truces = S.truces.filter(x => !pair(x, a, b) && x.until > S.t);
  S.truces.push({ a, b, until: S.t + DIPLO.truceH * H });
  S.offers = S.offers.filter(o => !pair({ a: o.from, b: o.to }, a, b));
}

export function makePeace(S, a, b, terms = {}) {
  const w = S.wars.find(x => pair(x, a, b));
  const principals = w && (w.root || w.id) === w.id;
  endPair(S, a, b);
  if (principals) for (const x of S.wars.filter(x => x.root === w.id)) endPair(S, x.a, x.b);
  if (terms.amt) {
    const [payer, got] = terms.amt > 0 ? [a, b] : [b, a], n = Math.abs(terms.amt);
    S.nat[payer].res.gold -= n;
    S.nat[got].res.gold += n;
  }
  if (terms.pid) { const old = S.prov[terms.pid].own; handOver(S, terms.pid, old, old === a ? b : a); }
  if (terms.disarm) for (const pid of provsOf(S, terms.disarm)) { const u = S.prov[pid].units; for (const k in u) u[k] = Math.floor(u[k] / 2); }
  if (terms.puppet) (S.puppets ||= {})[terms.puppet] = terms.puppet === a ? b : a;
  if (terms.leave) blocs.removeMember(S, terms.leave.bloc, terms.leave.nid);
  hostile(S, a, b, 'peace');
  addNews(S, { kind: 'peace', text: `${name(S, a)} and ${name(S, b)} made peace.`, nids: [a, b] });
}

// ceded province: the old owner's garrison walks home, nothing is destroyed
function handOver(S, pid, old, neu) {
  const p = S.prov[pid];
  setOwner(S, pid, neu);
  const home = provsOf(S, old)[0];
  if (home) for (const k in p.units) { S.prov[home].units[k] += p.units[k]; p.units[k] = 0; }
}

function peaceProblem(S, from, to, terms) {
  if (!atWar(S, from, to)) return 'You are not at war with them';
  const t = terms || {}, side = n => n === from || n === to;
  if (t.amt || Number.isNaN(t.amt)) {
    if (!Number.isFinite(t.amt)) return 'That is not a sum of gold';
    const payer = t.amt > 0 ? from : to;
    if (S.nat[payer].res.gold < Math.abs(t.amt)) return payer === from ? 'You do not have that much gold' : 'They do not have that much gold';
  }
  if (t.pid) {
    const own = S.prov[t.pid]?.own;
    if (!side(own)) return 'That province belongs to neither side';
    if (S.nat[own].cap === t.pid) return 'A capital cannot be signed away';
    if (Object.values(S.battles).some(x => x.pid === t.pid)) return 'There is fighting in that province';
  }
  if ((t.disarm && !side(t.disarm)) || (t.puppet && !side(t.puppet))) return 'That term names neither side';
  if (t.leave && !(side(t.leave.nid) && S.blocs[t.leave.bloc]?.members.includes(t.leave.nid))) return 'They are not in that bloc';
  return null;
}

function other(S, nid, to) {
  if (to === nid || !S.nat[to]) return 'Pick another nation';
  return alive(S, to) ? null : 'That nation is gone';
}

function asked(S, from, to, kind) {
  if (S.offers.some(o => o.from === from && o.to === to && o.kind === kind && o.until > S.t)) return 'They have not answered yet';
  return (S.nat[from].mind?.no?.[to + kind] || 0) > S.t ? 'They refused recently. Wait a few hours' : null;
}

function apply(S, from, to, kind, data) {
  if (kind === 'peace') return makePeace(S, from, to, data);
  if (!hasPact(S, from, to)) S.pacts.push({ a: from, b: to, t: S.t, endT: null });
  addNews(S, { kind: 'diplo', text: `${name(S, from)} and ${name(S, to)} signed a pact.`, nids: [from, to] });
}

function termsText(S, from, to, t = {}) {
  const you = n => (n === to ? 'you' : 'they');
  return [
    t.amt > 0 && `they pay you ${t.amt} gold`, t.amt < 0 && `you pay them ${-t.amt} gold`,
    t.puppet && (t.puppet === to ? 'you become their puppet' : 'they become your puppet'),
    t.disarm && `${you(t.disarm)} disarm by half`,
    t.pid && `${P[t.pid]?.name || t.pid} goes to ${S.prov[t.pid].own === to ? 'them' : 'you'}`,
    t.leave && `${you(t.leave.nid)} leave ${S.blocs[t.leave.bloc]?.name || 'a bloc'}`,
  ].filter(Boolean).join(', ');
}

// AI answers at once; a player gets an offer in the inbox
function propose(S, from, to, kind, data) {
  if (S.nat[to].ai) {
    const j = judge(S, to, from, kind, data);
    if (j.yes) apply(S, from, to, kind, data);
    else (mind(S, from).no ||= {})[to + kind] = S.t + ASK_AGAIN;
    say(S, to, from, j.yes ? 'yes' : 'no');
    return { ok: true, accepted: j.yes, why: j.why, reasons: j.reasons };
  }
  const id = 'O' + S.nextId++;
  S.offers.push({ id, from, to, kind, data, until: S.t + OFFER_MIN });
  say(S, from, to, kind, { ref: id });
  // between two people there is no leader's voice: the message is plain
  if (!S.nat[from].ai && !S.nat[to].ai) {
    const list = termsText(S, from, to, data);
    tell(S, to, { kind, text: `${name(S, from)} offers you ${kind === 'peace' ? 'peace' : 'a pact'}.${list ? ` Terms: ${list}.` : ''}`, ref: id });
  }
  // the price of a peace must be in the message: signing it cannot be undone
  if (S.nat[from].ai && !S.nat[to].ai) {
    const list = termsText(S, from, to, data);
    if (list) tell(S, to, { kind, text: `${name(S, from)}'s terms: ${list}.`, ref: id });
  }
  return { ok: true, offer: id };
}

export const checks = {
  declareWar(S, nid, { nid: to }) {
    const bad = other(S, nid, to);
    if (bad) return bad;
    const r = rel(S, nid, to);
    if (r === 'war') return 'You are already at war';
    if (r === 'ally') return 'You are allies. Leave the bloc first';
    if (r === 'pact') return 'You have a pact. Break it first';
    if (truceWith(S, nid, to)) return 'A truce is still in force';
    if (S.nat[nid].ai && deterred(S, nid, to)) return 'Neither side dares: both have nuclear weapons';
    if (S.nat[to].protUntil > S.t) return 'They are still under new nation protection';
    return S.nat[nid].res.influence < WAR.warInfluence ? `You need ${WAR.warInfluence} influence` : null;
  },
  offerPeace(S, nid, { nid: to, terms }) {
    return other(S, nid, to) || peaceProblem(S, nid, to, terms) || asked(S, nid, to, 'peace');
  },
  offerPact(S, nid, { nid: to }) {
    const bad = other(S, nid, to);
    if (bad) return bad;
    const r = rel(S, nid, to);
    if (r === 'war') return 'Make peace first';
    if (r === 'ally') return 'You are already allies';
    if (r === 'pact') return 'You already have a pact';
    return asked(S, nid, to, 'pact');
  },
  breakPact(S, nid, { nid: to }) {
    const p = S.pacts.find(x => pair(x, nid, to));
    if (!p) return 'There is no pact with them';
    const left = p.t + DIPLO.pactLockH * H - S.t;
    return left > 0 ? `The pact is locked for ${Math.ceil(left / H)} more hours` : null;
  },
  sendAid(S, nid, { nid: to, res }) {
    const bad = other(S, nid, to);
    if (bad) return bad;
    if (atWar(S, nid, to)) return 'You are at war with them';
    const e = Object.entries(res || {}).filter(([, v]) => v);
    if (!e.length) return 'Choose something to send';
    for (const [k, v] of e) {
      if (!RES.includes(k) || k === 'influence' || k === 'manpower') return 'That cannot be sent';
      if (!Number.isFinite(v) || v < 0) return 'Enter a positive amount';
      if (S.nat[nid].res[k] < v) return `Not enough ${k}`;
    }
    return null;
  },
  answerOffer(S, nid, { id, yes }) {
    const o = S.offers.find(x => x.id === id && x.to === nid);
    if (!o || o.until <= S.t) return 'That offer is gone';
    if (!yes) return null;
    if (!alive(S, o.from)) return 'That nation is gone';
    if (o.kind === 'peace') return peaceProblem(S, o.from, o.to, o.data);
    return atWar(S, o.from, o.to) ? 'You are at war with them' : null;
  },
  joinCoalition(S, nid) {
    const c = S.coalition, target = c ? c.target : menace(S);
    if (!target) return 'No nation frightens the world enough';
    if (target === nid) return 'The coalition is against you';
    if (isAlly(S, nid, target)) return 'Your ally is the target';
    return c?.members.includes(nid) ? 'You are already a member' : null;
  },
};

const checksAndActions = { get checks() { return checks; }, get actions() { return actions; } };
export const actions = {
  declareWar(S, nid, { nid: to }) {
    const me = S.nat[nid];
    me.res.influence -= WAR.warInfluence;
    if ((me.mind?.ex?.[to] || 0) > S.t) rep(S, nid, DIPLO.betrayFriend);
    me.protUntil = Math.min(me.protUntil || 0, S.t);
    const helpers = defenders(S, nid, to);
    const root = startWar(S, nid, to);
    hostile(S, nid, to, 'war', { later: true }); // weighing the whole world here cost one 17 ms step
    addNews(S, { kind: 'war', text: `${name(S, nid)} declared war on ${name(S, to)}.`, nids: [nid, to] });
    say(S, nid, to, 'war');
    say(S, to, nid, 'war');
    if (!me.ai && !S.nat[to].ai) tell(S, to, { kind: 'war', text: `${name(S, nid)} declared war on you.` });
    for (const m of helpers) {
      startWar(S, nid, m, root);
      addNews(S, { kind: 'war', text: `${name(S, m)} joined the war to defend ${name(S, to)}.`, nids: [nid, m, to] });
      say(S, m, nid, 'help');
    }
    return {};
  },
  offerPeace(S, nid, { nid: to, terms }) { return propose(S, nid, to, 'peace', terms || {}); },
  offerPact(S, nid, { nid: to }) { return propose(S, nid, to, 'pact', {}); },
  breakPact(S, nid, { nid: to }) {
    S.pacts = S.pacts.filter(p => !pair(p, nid, to));
    rep(S, nid, DIPLO.breakPact);
    exFriend(S, nid, to);
    hostile(S, nid, to, 'brokenPact');
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} tore up its pact with ${name(S, to)}.`, nids: [nid, to] });
    say(S, nid, to, 'betray');
    if (!S.nat[nid].ai && !S.nat[to].ai) tell(S, to, { kind: 'betray', text: `${name(S, nid)} tore up your pact.` });
    return {};
  },
  sendAid(S, nid, { nid: to, res }) {
    for (const [k, v] of Object.entries(res)) {
      if (!v) continue;
      S.nat[nid].res[k] -= v;
      S.nat[to].res[k] += v;
    }
    say(S, to, nid, 'thanks');
    tell(S, to, { kind: 'aid', text: `${name(S, nid)} sent you aid.` });
    return {};
  },
  answerOffer(S, nid, { id, yes }) {
    const o = S.offers.find(x => x.id === id);
    S.offers = S.offers.filter(x => x !== o);
    if (!S.nat[o.from].ai && !S.nat[nid].ai) tell(S, o.from, { kind: 'diplo', text: `${name(S, nid)} ${yes ? 'accepted' : 'refused'} your offer of ${o.kind === 'peace' ? 'peace' : 'a pact'}.` });
    if (yes) apply(S, o.from, o.to, o.kind, o.data);
    // a leader the player turned down waits days, not hours, before asking the same again
    else (mind(S, o.from).no ||= {})[o.to + o.kind] = S.t + (o.kind === 'pact' ? 3 * DAY : S.nat[nid].ai ? ASK_AGAIN : DAY);
    return {};
  },
  joinCoalition(S, nid) {
    if (!S.coalition) {
      const target = menace(S);
      S.coalition = { target, members: [], t: S.t };
      addNews(S, { kind: 'coalition', text: `A coalition has formed to contain ${name(S, target)}.`, nids: [target, nid] });
      tell(S, target, { kind: 'coalition', text: 'The world is uniting against you. They will fight together and attack you harder.' });
    }
    S.coalition.members.push(nid);
    return {};
  },
};

function eliminate(S, nid) {
  const n = S.nat[nid];
  mind(S, nid).dead = true; // setOwner already clears alive; this marks the tidy-up as done
  n.alive = false;
  n.cap = null;
  addNews(S, { kind: 'dead', text: `${n.name} has been wiped off the map.`, nids: [nid] });
  battle.eliminate(S, nid); // armies, holds, guests and attacks: every lost unit is counted
  for (const id in S.spies) if (S.spies[id].own === nid) delete S.spies[id];
}

// drops every reference to the gone and every tie that stopped making sense
function cleanup(S) {
  for (const n of S.order) if (S.nat[n] && !provsOf(S, n).length && !S.nat[n].mind?.dead) eliminate(S, n);
  const live = x => alive(S, x.a) && alive(S, x.b);
  if (!S.wars.every(live)) S.wars = S.wars.filter(live);
  if (!S.pacts.every(live)) S.pacts = S.pacts.filter(live);
  if (S.truces.some(x => !live(x) || x.until <= S.t)) S.truces = S.truces.filter(x => live(x) && x.until > S.t);
  const good = o => o.until > S.t && alive(S, o.from) && alive(S, o.to);
  if (!S.offers.every(good)) S.offers = S.offers.filter(good);
  for (const k in S.puppets || {}) if (!alive(S, k) || !alive(S, S.puppets[k])) delete S.puppets[k];
  const c = S.coalition;
  if (c) {
    c.members = c.members.filter(m => alive(S, m) && !isAlly(S, m, c.target));
    const t = S.nat[c.target];
    // the world turns on a new conqueror who has far outgrown the one it is watching
    const held = n => provsOf(S, n).filter(p => S.prov[p].core !== n).length;
    const top = S.t % H === 0 ? menace(S) : null, outgrown = top && top !== c.target && held(top) >= 25 && held(top) > 2 * held(c.target);
    if (outgrown || !c.members.length || !alive(S, c.target) || (S.t - c.t > DAY && menace(S) !== c.target && (t.threat || 0) < THREAT_LINE / 2)) {
      S.coalition = null;
      addNews(S, { kind: 'coalition', text: 'The coalition has broken up.', nids: [c.target] });
    }
  }
}

// ---- the world comes to the player: friends court, rivals warn, the great want something ----
// About two approaches a day, three in a crisis. Never the same ask from the same country within three days,
// none while three offers or demands wait. Chance comes from the seed and the clock, so no other dice move.
const LINES = {
  gift: ['Brothers do not send invoices. Put this to good use.', 'Our treasury had a good week. Share it with us.', 'You stood by us once. Take this.'],
  arms: ['Your army could use these. Friends pay less.', 'Fresh from our depots, at a price for friends only.', 'Better these guard your border than our warehouse.'],
  goods: ['We have {good} to spare and you can use it.', 'A steady supply of {good}, at a fair price.', 'Why buy {good} from strangers?'],
  free: ['Let our merchants in and we will let in yours.', 'Lower the gates on both sides. Everyone eats better.', 'Trade first. The speeches can wait.'],
  pact: ['Calm borders suit us both. Sign, and sleep better.', 'No soldiers across the line, yours or ours. Agreed?', 'One signature and our generals can go fishing.'],
  invite: ['There is a chair for you at our table.', 'We are stronger with you inside than outside.', 'Come in. The door will not stay open for ever.'],
  transit: ['Our convoys need your roads. We pay for the wear.', 'Let us pass through, and take this for the trouble.', 'A road is only useful if it is open. We will pay.'],
  vote: ['We are taking {foe} to the United Nations. We want your vote.', 'Stand with us at the UN against {foe}.', 'A vote against {foe} would not be forgotten.'],
  sanction: ['We are squeezing {foe}. Sanction them too and we will remember it.', 'Close your ports to {foe}. Friends should.', 'Trading with {foe} helps {foe}. Think about it.'],
  support: ['On {quarrel} you are not alone. Our voice is yours.', 'We have told the world where we stand on {quarrel}: beside you.', 'Stand firm on {quarrel}. We are watching your back.'],
  warn: ['Your troops are closer to us than we like. Step carefully.', 'We are keeping a list. You are on it.', 'Do not mistake our patience for sleep.'],
  claim: ['{quarrel} is not settled, whatever your maps say.', 'Every day you sit on {quarrel} makes this harder.', 'Talk about {quarrel} now, or talk louder later.'],
  water: ['Our fields drink from rivers that cross your land. Share the water.', 'A dry season is coming. Remember who lives downstream.', 'Water is not a weapon between neighbours. Keep it flowing.'],
  bases: [], money: [],
};
const roll = (S, ...k) => seedFrom([S.seed, S.t, ...k].join('|')) / 2 ** 32;

// every approach this country could honestly make right now: [type, weight, run]
function approaches(S, x, me) {
  const X = S.nat[x], Me = S.nat[me], out = [];
  const r = rel(S, x, me);
  if (r === 'war') return out;
  const feel = geo.score(S, x, me), near = geo.neighbours(S, me).has(x), great = BIG[X.tier];
  const friend = r === 'ally' || feel >= 40, rival = !friend && feel <= -30;
  const line = type => LINES[type][Math.floor(roll(S, x, type) * LINES[type].length)] || '';
  const quote = (type, words) => `${X.leader} of ${X.name}: "${line(type).replace(/\{(\w+)\}/g, (_, k) => words?.[k] || '')}"`;
  // an existing order, given by them; the inbox line it makes gets their voice
  const order = (mod, act, args, type, words) => () => {
    if (mod.checks[act](S, x, args)) return false;
    const before = Me.inbox.at(-1)?.id;
    mod.actions[act](S, x, args);
    const msg = Me.inbox.at(-1);
    if (!msg || msg.id === before) return false;
    if (LINES[type].length) msg.text = `${quote(type, words)} ${msg.text.startsWith(X.leader) ? '' : msg.text}`.trim();
    return true;
  };
  const note = (type, words, kind = 'diplo') => () => (tell(S, me, { kind, text: quote(type, words) }), true);
  const add = (type, w, run) => out.push([type, w, run]);
  const deal = (type, w, give, get, words) => add(type, w, order(trade, 'propose', { to: me, kind: type, give, get }, type, words));
  const quarrel = Object.values(S.disputes || {}).find(d => (d.holder === me && d.claimants.includes(x)) || (d.holder === x && d.claimants.includes(me)));
  const vote = foe => () => {
    const args = { body: 'UN', kind: 'condemn', on: foe };
    if (blocs.checks.proposeVote(S, x, args)) return false;
    const { id } = blocs.actions.proposeVote(S, x, args);
    // a neighbour's trouble has already been announced by the vote itself
    if (Me.inbox.at(-1)?.ref === id) Me.inbox.pop();
    tell(S, me, { kind: 'vote', text: quote('vote', { foe: S.nat[foe].name }), ref: id });
    return true;
  };

  if (rival) {
    if (quarrel) add('claim', 3, note('claim', { quarrel: quarrel.name }, 'war'));
    add('warn', near ? 2 : 1, note('warn', null, 'war'));
    if ((X.pow || 0) > (Me.pow || 0) * 1.5) add('money', 1.5, order(geo, 'demand', { to: me, want: { type: 'money', gold: 100 + Math.min(400, Math.floor(Me.res.gold / 10)) } }, 'money'));
  }
  if (!rival && disputes.waterTargets(S, me).includes(x) && S.water?.[`${me}|${x}`] !== 'share') add('water', 3, note('water'));
  if (friend) {
    const gift = Math.min(300, Math.floor(X.res.gold / 10));
    if (gift >= 50) add('gift', enemies(S, me).length ? 5 : 2, () => { X.res.gold -= gift; Me.res.gold += gift; tell(S, me, { kind: 'aid', text: `${quote('gift')} They sent ${gift} gold.` }); return true; });
    const cap = X.cap && S.prov[X.cap], price = Math.min(Math.floor(Me.res.gold / 3), 200);
    if (cap?.units.inf >= 40 && price >= 40 && X.tier !== 'micro' && X.tier !== 'small') deal('arms', enemies(S, me).length ? 4 : 2, { inf: 20 }, { gold: price });
    if (quarrel == null) for (const d of S.disputes || []) if (d.holder === me && !d.claimants.includes(x)) { add('support', 3, note('support', { quarrel: d.name })); break; }
    for (const id of X.blocs || []) if (S.blocs[id] && !S.blocs[id].members.includes(me) && S.blocs[id].lead === x) add('invite', 2, order(blocs, 'inviteBloc', { bloc: id, nid: me }, 'invite'));
    const foe = enemies(S, x).concat(enemies(S, me)).find(f => f !== me && f !== x) || S.order.find(f => f !== me && f !== x && alive(S, f) && (S.rivals || []).some(v => (v.a === me && v.b === f) || (v.b === me && v.a === f)) && geo.score(S, x, f) < 40);
    if (foe) add('vote', 2, vote(foe));
  }
  if (great && !rival) {
    const foe = (S.rivals || []).map(v => (v.a === x ? v.b : v.b === x ? v.a : null)).find(f => f && f !== me && alive(S, f) && geo.score(S, x, f) < -30);
    if (foe) {
      add('vote', 1.5, vote(foe));
      if ((S.sanctions || []).some(s => s.by === x && s.on === foe) && !S.sanctions.some(s => s.by === me && s.on === foe)) add('sanction', 2, note('sanction', { foe: S.nat[foe].name }));
    }
    if (!friend && geo.leverage(S, x, me) > 2) add('bases', 0.6, order(geo, 'demand', { to: me, want: { type: 'basing' } }, 'bases'));
  }
  if (!rival) {
    const good = ['oil', 'food', 'steel'].find(g => X.exports?.includes(g) && Me.imports?.includes(g) && X.res[g] >= 100) || ['oil', 'food', 'steel'].find(g => X.exports?.includes(g) && X.res[g] >= 100);
    const w = friend ? 1.5 : near ? 1.2 : 1;
    if (good && Me.res.gold >= 100) deal('goods', w, { [good]: 4 }, { gold: good === 'oil' ? 14 : good === 'steel' ? 7 : 4 }, { good });
    if (feel > -10) deal('free', w);
    if ((near || friend) && r === 'neutral') add('pact', near ? 2 : 1, order(checksAndActions, 'offerPact', { nid: me }, 'pact'));
    if (near && !friend && X.res.gold >= 400) deal('transit', 1, { gold: 100 }, {});
  }
  return out;
}

function court(S, me) {
  const Me = S.nat[me];
  if (!Me?.alive || Me.ai || S.t % H) return;
  const m = (mind(S, me).court ||= { next: 3 * H, done: {}, last: [] });
  if (S.t < m.next) return;
  if (S.offers.filter(o => o.to === me).length + S.demands.filter(d => d.to === me && d.state === 'open').length >= 3) return;
  const crisis = enemies(S, me).length || S.coalition?.target === me || S.order.some(n => S.nat[n].mind?.plan?.on === me);
  for (const k in m.done) if (S.t - m.done[k] >= 3 * DAY) delete m.done[k];
  const near = new Set(geo.relevant(S, me));
  for (const k in S.rel) { const [a, b] = k.split('|'); if (a === me) near.add(b); else if (b === me) near.add(a); }
  const all = [];
  for (const x of near) {
    if (!alive(S, x) || !S.nat[x].ai) continue;
    const feel = Math.abs(geo.score(S, x, me));
    // those who care most speak most, and nobody speaks twice in a day
    const care = 1 + feel / 25 + (geo.neighbours(S, me).has(x) ? 1 : 0) + (BIG[S.nat[x].tier] ? 0.5 : 0);
    if (S.t - (m.done[x] ?? -1e9) < DAY) continue;
    for (const [type, w, run] of approaches(S, x, me)) {
      // and no purse of gold more than once in three days, whoever it is from
      if (m.done[`${x}|${type}`] !== undefined || (type === 'gift' && m.done.gift !== undefined)) continue;
      const stale = m.last.includes(type) ? 0.25 : 1;
      all.push([roll(S, x, type, 'pick') ** (1 / (w * care * care * stale)), x, type, run]);
    }
  }
  all.sort((a, b) => b[0] - a[0]);
  for (const [, x, type, run] of all.slice(0, 12)) {
    if (!run()) continue;
    m.done[x] = m.done[`${x}|${type}`] = S.t;
    if (type === 'gift') m.done.gift = S.t;
    m.last = [...m.last, type].slice(-3);
    break;
  }
  m.next = S.t + Math.round((crisis ? 7 : 12) + roll(S, 'gap') * (crisis ? 3 : 5)) * H;
}

export function tick(S) {
  cleanup(S);
  for (const h of humans(S)) court(S, h);
  if (S.t % DAY === 0) {
    for (const n of S.order) {
      if (!alive(S, n)) continue;
      if (S.pacts.some(p => p.a === n || p.b === n)) rep(S, n, DIPLO.pactDay * (1 + fx(S, n, 'repGain')));
    }
  }
}
