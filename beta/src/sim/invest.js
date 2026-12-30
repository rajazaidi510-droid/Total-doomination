// Education growth, foreign companies working a province, and a nation's own companies abroad.
// S.sites [{id,co,name,home,pid,host,res,share,boost,advance,own,nat,step,grip,squeeze,endT,t,renT,extras}]
// S.bids (offers awaiting an answer), S.firms [{id,owner,name,kind}], S.invCd {key: minute}
// economy.js applies siteFactor() and takes the company's cut; this file only pays that cut to a nation that
// invested itself (site.own). A multinational's cut leaves the game.
import { isHuman } from '../core/util.js';

import { EDU, INVEST, MARKET, MAX_LEVEL, H, DAY } from '../core/config.js';
import { P } from '../map/data.js';
import { provsOf, addNews, tell } from '../core/state.js';
import { rand, seedFrom } from '../core/rng.js';
import { hostile, score, atWar, adjust, setPuppet, neighbours } from './geo.js';
import { covertOdds, covertRoll, caught } from './unrest.js';
import { output, caps } from './economy.js';
import { fx } from './research.js';
import * as build from './build.js';

async function load() {
  const url = new URL('../../data/companies.json', import.meta.url);
  if (typeof process !== 'undefined' && process.versions?.node) return JSON.parse((await import('node:fs')).readFileSync(url, 'utf8'));
  const r = await fetch(url);
  return r.ok ? r.json() : []; // without the file there are no multinationals, the game still runs
}
export const COMPANIES = await load();

export const KINDS = { oil: ['oil'], mining: ['steel', 'gold'], farming: ['food'], ports: ['gold'], industry: ['steel', 'gold'] };
export const STEPS = ['Trading post', 'Monopoly', 'Company guards', 'Company rule'];
const STEP_ACT = [null, 'monopoly', 'guards', 'rule']; // covert kind for going from step n to n+1
const STEP_WEAK = [0, 0.2, 0.35, 0.5]; // how weak a host must be
export const EXTRAS = { school: [200, 0.03], jobs: [100, 0.02], port: [250, 0.02] }; // cost, what the host will give for it
const RESOURCES = ['food', 'steel', 'oil', 'gold'];
// "We want to ... in Balochistan"
export const WORK = { food: 'farm', steel: 'mine', oil: 'drill for oil', gold: 'dig for gold' };
const BID_H = 24, COOL = 48 * H, ADVANCE_H = 48, DISTRUST_MAX = 20, FOUND = 500, FIRMS = 3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = v => Math.round(v * 100) / 100;
const name = (S, n) => S.nat[n]?.name || n;
// a company that knocked about a place does not knock about it again for days
const ASK_AGAIN = 5 * DAY, askKey = pid => `ask|${pid}`;
const ensure = S => { S.sites ||= []; S.bids ||= []; S.firms ||= []; S.invCd ||= {}; };
// hidden numbers are recomputed from the seed, never stored where a screen could show them
const hidden = (S, ...k) => seedFrom([S.seed, ...k].join('|')) / 2 ** 32;
const period = S => Math.floor(S.t / (10 * DAY));

// ---- sites ----
const index = new WeakMap();
function siteAt(S, pid) {
  const list = S.sites;
  if (!list?.length) return null;
  let c = index.get(list);
  if (!c || c.n !== list.length) index.set(list, c = { n: list.length, map: new Map(list.map(s => [s.pid, s])) });
  return c.map.get(pid) || null;
}
const fought = (S, pid) => {
  const p = S.prov[pid];
  for (const id in S.battles) if (S.battles[id].pid === pid) return true;
  for (const g in p.guests) if (p.own && atWar(S, g, p.own)) return true;
  return false;
};
// why a site earns nothing right now, or null
export function stopped(S, s) {
  const p = S.prov[s.pid], owner = p.own;
  if (!owner || s.endT <= S.t) return 'Closed';
  if (s.own && (owner === s.home || !S.nat[s.home]?.alive)) return 'The investor is gone';
  if (S.t < p.occUntil) return 'Stopped under occupation';
  if (p.mood < (s.step >= 3 ? 8 : 15)) return 'Stopped by the revolt';
  if (fought(S, s.pid)) return 'Stopped by fighting';
  if (s.home !== owner && atWar(S, owner, s.home)) return 'Stopped by the war';
  return null;
}
// {res, mult, share, lost}: what economy.js applies to this province, or null
export function siteFactor(S, pid) {
  const s = siteAt(S, pid);
  if (!s || stopped(S, s)) return null;
  const lost = Math.max(0, (50 - (S.prov[pid].stab ?? 70)) / 100); // corruption eats part of the added output
  return { res: s.res, mult: 1 + s.boost * (1 - lost), share: Math.min(0.8, s.share + 0.1 * (s.squeeze || 0)), lost };
}
// per hour: extra = cut (to the company) + kept (to the host)
export function siteExtra(S, pid) {
  const f = siteFactor(S, pid);
  if (!f) return null;
  const extra = output(S, pid).res[f.res] * (1 - 1 / f.mult), cut = extra * f.share;
  return { res: f.res, extra, cut, kept: extra - cut };
}
export const sitesIn = (S, nid) => (S.sites || []).filter(s => S.prov[s.pid].own === nid);
export const sitesAbroad = (S, nid) => (S.sites || []).filter(s => s.own && s.home === nid);
export const bidsFor = (S, nid) => (S.bids || []).filter(b => b.nid === nid && b.until > S.t);
export const firmsOf = (S, nid) => (S.firms || []).filter(f => f.owner === nid);
// the strongest hold one nation's companies have on another
export const gripOn = (S, by, host) => (S.sites || []).reduce((m, s) => (s.own && s.home === by && S.prov[s.pid].own === host ? Math.max(m, s.grip) : m), 0);
// what a viewer may see of a site's grip: the investor always, the host only with people able to notice
export function gripView(S, viewer, s) {
  const host = S.prov[s.pid].own;
  if (viewer === s.home) return Math.round(s.grip);
  return viewer === host && (eduOf(S, host) >= 45 || fx(S, host, 'counter') > 0 || s.step >= 3) ? Math.round(s.grip) : null;
}

// rough value in gold of what a boost would add in an hour
const worth = (S, pid, res, boost) => output(S, pid).res[res] * boost * (MARKET.base[res] || 1);

export const eduOf = (S, nid) => {
  let v = 0, w = 0;
  for (const id of provsOf(S, nid)) { const p = S.prov[id]; v += (p.edu ?? 50) * p.size; w += p.size; }
  return w ? v / w : 50;
};
const avg = (S, nid, k, d) => { const l = provsOf(S, nid); return l.length ? l.reduce((s, id) => s + (S.prov[id][k] ?? d), 0) / l.length : d; };
// 0..1: how little a country can do to stop an outsider
export function weakness(S, nid) {
  const n = S.nat[nid];
  if (!n) return 0;
  return clamp(0.4 * clamp((65 - eduOf(S, nid)) / 40, 0, 1) + 0.4 * clamp((70 - avg(S, nid, 'stab', 70)) / 40, 0, 1)
    + (n.debt || n.famine || n.broke ? 0.2 : 0) + (n.res.gold < 300 ? 0.1 : 0), 0, 1);
}
const protectedBy = (S, host, from) => (S.nat[host]?.blocs || []).some(b => S.blocs[b]?.rules.mutualDefence && !S.blocs[b].members.includes(from)) ||
  (S.guar || []).some(g => g.of === host && g.by !== from && S.nat[g.by]?.alive);

// ---- offers ----
const sanctioned = (S, by, on) => (S.sanctions || []).some(x => x.by === by && x.on === on && x.lvl >= 2);
const rivals = (S, a, b) => (S.rivals || []).some(r => (r.a === a && r.b === b) || (r.a === b && r.b === a));
const monopolist = (S, host) => (S.sites || []).find(s => s.own && s.step >= 2 && S.prov[s.pid].own === host)?.home ?? null;
const willing = (S, nid) => COMPANIES.filter(c => c.home !== nid && S.nat[c.home]?.alive &&
  !atWar(S, nid, c.home) && !sanctioned(S, c.home, nid) && score(S, nid, c.home) > -50);

function makeBids(S, nid, pid, res) {
  const pool = willing(S, nid).filter(c => c.res.includes(res)).map(c => [rand(S), c]).sort((a, b) => a[0] - b[0]).slice(0, 3);
  for (const [, co] of pool) {
    const boost = r2(INVEST.boost[0] + (INVEST.boost[1] - INVEST.boost[0]) * rand(S));
    const share = r2(INVEST.companyShare - 0.05 + 0.13 * rand(S));
    const extras = { school: rand(S) < 0.35, jobs: rand(S) < 0.6, port: !!P[pid].coast && rand(S) < 0.25 };
    S.bids.push({
      id: S.nextId++, nid, pid, res, co: co.id, name: co.name, home: co.home, own: false, share, boost,
      upfront: Math.round(worth(S, pid, res, boost) * share * 12),
      days: INVEST.days[0] + Math.floor(rand(S) * (INVEST.days[1] - INVEST.days[0] + 1)),
      extras, rounds: INVEST.rounds, final: false, until: S.t + BID_H * H,
    });
  }
  return pool.length;
}
// the lowest share this company would really take for this place; changes every ten days
const floorOf = (S, co, pid, res, offer) => Math.max(INVEST.min, offer - 0.04 - 0.1 * hidden(S, 'floor', co, pid, res, period(S)));

const myBid = (S, nid, id) => (S.bids || []).find(b => b.id === id && b.nid === nid && b.until > S.t);
function bidProblem(S, nid, id) {
  const b = myBid(S, nid, id);
  if (!b) return 'That offer is no longer on the table.';
  if (S.prov[b.pid]?.own !== nid) return 'You no longer hold that land.';
  return null;
}
function siteProblem(S, host, pid, res) {
  const p = S.prov[pid];
  if (!p || p.own !== host) return 'That province has changed hands.';
  if (!RESOURCES.includes(res)) return 'Companies do not work that.';
  if (p.rich[res] < 2) return 'Not enough there to interest anyone.';
  if (siteAt(S, pid)) return 'A company already works this province.';
  if (S.t < p.occUntil || fought(S, pid)) return 'No company will come while the province is unsettled.';
  if (sitesIn(S, host).length >= INVEST.maxPerNation) return `No more than ${INVEST.maxPerNation} foreign sites at once.`;
  return null;
}

// ---- a nation's own companies abroad ----
const boostFrom = edu => r2(clamp(INVEST.boost[0] + (INVEST.boost[1] - INVEST.boost[0]) * (edu - 50) / 45, ...INVEST.boost));
// {boost, cost}: what going in takes, before any money up front to the host
export function offerQuote(S, nid, pid, res, extras = {}) {
  const boost = boostFrom(eduOf(S, nid));
  let cost = Math.max(100, Math.round(worth(S, pid, res, boost) * 12));
  for (const k in EXTRAS) if (extras[k]) cost += EXTRAS[k][0];
  return { boost, cost };
}
// the largest share the host will let the outsider keep, and the reason that weighs most against
export function hostView(S, host, by, pid, res, cash = 0, extras = {}) {
  let limit = INVEST.companyShare - 0.03 + 0.1 * (hidden(S, 'host', host, by, pid, period(S)) - 0.5), why = 'We want to keep more of it.';
  const sc = score(S, host, by), edu = eduOf(S, host), distrust = S.nat[host].distrust || 0;
  if (sc < 0) return { limit: 0, why: 'We do not trust you enough.' };
  if (rivals(S, host, by)) return { limit: 0, why: 'Not to a rival.' };
  if (sanctioned(S, host, by) || sanctioned(S, by, host)) return { limit: 0, why: 'There are sanctions between us.' };
  if (distrust > 50) return { limit: 0, why: 'We have had enough of foreign companies.' };
  limit += sc / 500 - distrust / 400;
  if (edu > 65) { limit -= (edu - 65) / 300; why = 'Our own people can do this.'; } else limit += 0.04;
  if (S.nat[host].res.gold < 500 || S.nat[host].debt) limit += 0.04;
  if (avg(S, host, 'stab', 70) < 40) limit += 0.03;
  limit += Math.min(0.1, 0.03 * cash / Math.max(100, worth(S, pid, res, 0.5) * 12));
  for (const k in EXTRAS) if (extras[k]) limit += EXTRAS[k][1];
  return { limit: clamp(limit, 0, INVEST.max), why };
}

const cool = (S, key) => (S.invCd?.[key] > S.t ? Math.ceil((S.invCd[key] - S.t) / H) : 0);
const room = (S, nid, res, amount) => { // add up to the storage cap, never taking anything away
  const n = S.nat[nid], c = caps(S, nid)[res] ?? Infinity;
  n.res[res] = Math.max(n.res[res], Math.min(c, n.res[res] + amount));
};
// money up front is owed back, shrinking to nothing over two days, if the company is thrown out early
export const owedAdvance = (S, s) => Math.max(0, Math.round((s.advance || 0) * (1 - (S.t - s.t) / (ADVANCE_H * H))));
export const stepCost = (S, s) => Math.max(200, Math.round(worth(S, s.pid, s.res, s.boost) * 12 * s.step));

function open(S, site) {
  S.sites.push({ id: S.nextId++, host: S.prov[site.pid].own, nat: false, step: 1, grip: 0, squeeze: 0, t: S.t, renT: S.t + COOL, ...site });
  S.bids = S.bids.filter(x => x.pid !== site.pid);
}
function give(S, pid, extras) {
  const p = S.prov[pid];
  if (extras.school) p.b.school = Math.min(MAX_LEVEL, (p.b.school || 0) + 1);
  if (extras.port && P[pid].coast) p.b.port = Math.min(MAX_LEVEL, p.b.port + 1);
  if (extras.jobs) p.mood = Math.min(100, p.mood + 6);
}
// an own company moves in: the investor pays, the cash up front goes to the host
function settle(S, by, pid, res, co, firm, share, boost, cash, extras, cost) {
  S.nat[by].res.gold -= cost + cash;
  S.nat[S.prov[pid].own].res.gold += cash; // one-off payments are never clipped by storage
  const host = S.prov[pid].own;
  open(S, { co, name: firm, home: by, pid, res, share, boost, advance: cash, own: true, endT: S.t + INVEST.days[1] * DAY, extras });
  give(S, pid, extras);
  addNews(S, { kind: 'trade', text: `${firm} of ${name(S, by)} is starting work in ${P[pid].name}.`, pid, nids: [by, host] });
}

export function stepProblem(S, nid, id) {
  const s = (S.sites || []).find(x => x.id === id);
  if (!s || !s.own || s.home !== nid) return 'That is not your company.';
  if (s.step >= 4) return 'There is no further step.';
  const why = stopped(S, s);
  if (why) return `${why}.`;
  const host = S.prov[s.pid].own, next = s.step + 1;
  if (s.grip < 25 * s.step) return `Needs ${25 * s.step} grip. It grows while the company works.`;
  if (weakness(S, host) < STEP_WEAK[s.step]) return `${name(S, host)} is too stable and well schooled for this.`;
  if (next === 2 && ![null, nid].includes(monopolist(S, host))) return 'Another company holds the monopoly there.';
  if (next >= 3 && protectedBy(S, host, nid)) return `${name(S, host)} has protectors.`;
  if (next === 4) {
    if (S.nat[host].nuke || (S.nat[host].pow || 0) > (S.nat[nid].pow || 0) * 0.5) return `${name(S, host)} is too strong to be ruled.`;
    if (S.puppets?.[host] || S.puppets?.[nid]) return 'Their loyalty, or yours, is already spoken for.';
  }
  return S.nat[nid].res.gold < stepCost(S, s) ? `You need ${stepCost(S, s)} gold.` : null;
}
// the chances shown before going up a step: the same rule that is rolled
export const stepOdds = (S, s) => covertOdds(S, s.home, S.prov[s.pid].own, STEP_ACT[s.step]);

const mySite = (S, id) => (S.sites || []).find(x => x.id === id);

export const checks = {
  tender(S, nid, { pid, res }) {
    const why = siteProblem(S, nid, pid, res);
    if (why) return why;
    if (monopolist(S, nid)) return 'A foreign monopoly bars other companies.';
    if ((S.nat[nid].distrust || 0) > DISTRUST_MAX) return 'Companies do not trust you yet.';
    if (bidsFor(S, nid).some(b => b.pid === pid)) return 'Offers for this province are already on the table.';
    const h = cool(S, `t|${nid}|${pid}`);
    if (h) return `Wait ${h} more hours before asking again.`;
    return willing(S, nid).some(c => c.res.includes(res)) ? null : 'No company will come.';
  },
  counterBid(S, nid, { bid, share }) {
    const why = bidProblem(S, nid, bid);
    if (why) return why;
    const b = myBid(S, nid, bid);
    if (b.final || b.rounds <= 0) return 'They will not move any further.';
    if (!Number.isFinite(share) || share < INVEST.min || r2(share) >= b.share) return `Ask for a share from ${Math.round(INVEST.min * 100)}% up to less than their ${Math.round(b.share * 100)}%.`;
    return null;
  },
  acceptBid(S, nid, { bid }) {
    const why = bidProblem(S, nid, bid);
    if (why) return why;
    const b = myBid(S, nid, bid);
    if (atWar(S, nid, b.home)) return 'You are at war with their home country.';
    if (![null, b.home].includes(monopolist(S, nid))) return 'A foreign monopoly bars other companies.';
    if (b.own && !(S.nat[b.home]?.res.gold >= b.cost + b.upfront)) return 'They can no longer pay for it.';
    return siteProblem(S, nid, b.pid, b.res);
  },
  rejectBid: (S, nid, { bid }) => bidProblem(S, nid, bid),
  renegotiate(S, nid, { site, share }) {
    const s = mySite(S, site);
    if (!s || S.prov[s.pid].own !== nid || s.nat || s.step >= 4) return 'There is no contract of yours to reopen.';
    if (s.renT > S.t) return `They will talk again in ${Math.ceil((s.renT - S.t) / H)} hours.`;
    return Number.isFinite(share) && share >= INVEST.min && r2(share) <= s.share ? null : 'Ask for the same share or a smaller one.';
  },
  nationalise(S, nid, { site }) {
    const s = mySite(S, site);
    if (!s || S.prov[s.pid].own !== nid || s.nat) return 'There is nothing to take over.';
    if (s.step >= 4 && S.puppets?.[nid] === s.home) return 'They rule here now. Only a revolt or a war will end it.';
    const owed = S.causes?.[`${nid}|${s.home}`] > S.t ? 0 : owedAdvance(S, s);
    return S.nat[nid].res.gold < owed ? `Return the ${owed} gold they paid in advance first.` : null;
  },
  foundCompany(S, nid, { name: n, kind }) {
    if (!Object.hasOwn(KINDS, kind)) return 'Choose what the company does.';
    if (typeof n !== 'string' || !n.replace(/[<>]/g, '').trim()) return 'Give the company a name.';
    if (firmsOf(S, nid).length >= FIRMS) return `No more than ${FIRMS} companies.`;
    if (eduOf(S, nid) < 50) return 'You need education 50 to run a company abroad.';
    return S.nat[nid].res.gold < FOUND ? `Founding a company costs ${FOUND} gold.` : null;
  },
  offerSite(S, nid, { co, pid, res, share, cash = 0, extras = {} }) {
    const firm = firmsOf(S, nid).find(f => f.id === co), host = S.prov[pid]?.own;
    if (!firm) return 'Found a company first.';
    if (!host || host === nid) return 'Choose a province in another country.';
    if (!KINDS[firm.kind].includes(res)) return 'Your company does not do that work.';
    if (!Number.isFinite(share) || share < INVEST.min || share > INVEST.max) return `Your share must be ${INVEST.min * 100}% to ${INVEST.max * 100}%.`;
    if (!Number.isInteger(cash) || cash < 0) return 'Money up front must be a whole amount.';
    const why = siteProblem(S, host, pid, res);
    if (why) return why;
    if (![null, nid].includes(monopolist(S, host))) return 'Another company holds the monopoly there.';
    if (atWar(S, nid, host)) return 'You are at war with them.';
    if (sitesAbroad(S, nid).length >= INVEST.maxPerNation) return `No more than ${INVEST.maxPerNation} ventures abroad at once.`;
    if (bidsFor(S, host).some(b => b.pid === pid && b.home === nid)) return 'They are still thinking about your offer.';
    if (isHuman(S, host) && S.invCd?.[askKey(pid)] > S.t) return 'That place was asked about only days ago.';
    const h = cool(S, `a|${nid}|${host}`);
    if (h) return `${name(S, host)} will listen again in ${h} hours.`;
    const need = offerQuote(S, nid, pid, res, extras || {}).cost + cash;
    return S.nat[nid].res.gold < need ? `You need ${need} gold.` : null;
  },
  raiseStep: (S, nid, { site }) => stepProblem(S, nid, site),
  squeeze(S, nid, { site, level }) {
    const s = mySite(S, site);
    if (!s || !s.own || s.home !== nid) return 'That is not your company.';
    return [0, 1, 2].includes(level) && level !== s.squeeze ? null : 'Choose a different level.';
  },
  withdrawSite(S, nid, { site }) {
    const s = mySite(S, site);
    return s && s.own && s.home === nid ? null : 'That is not your company.';
  },
};

export const actions = {
  tender(S, nid, { pid, res }) {
    ensure(S);
    S.invCd[`t|${nid}|${pid}`] = S.t + COOL;
    return { offers: makeBids(S, nid, pid, res) };
  },
  counterBid(S, nid, { bid, share }) {
    const b = myBid(S, nid, bid), ask = r2(share), floor = floorOf(S, b.co, b.pid, b.res, b.offer ??= b.share);
    b.rounds--;
    if (ask >= floor) { b.share = ask; b.final = true; return { agreed: true, share: ask }; }
    if (ask < floor - 0.08) {
      S.bids = S.bids.filter(x => x !== b);
      return { agreed: false, walked: true };
    }
    // the step depends on what was asked, not on the hidden floor, so the floor cannot be worked back
    const step = (b.share - ask) * (0.2 + 0.25 * hidden(S, 'step', b.id, b.rounds));
    b.share = Math.min(b.share, Math.max(Math.ceil(floor * 100) / 100, r2(b.share - step)));
    b.final = b.rounds <= 0;
    return { agreed: false, share: b.share };
  },
  acceptBid(S, nid, { bid }) {
    const b = myBid(S, nid, bid);
    if (b.own) settle(S, b.home, b.pid, b.res, b.co, b.name, b.share, b.boost, b.upfront, b.extras, b.cost);
    else {
      open(S, { offer: b.offer ?? b.share, co: b.co, name: b.name, home: b.home, pid: b.pid, res: b.res, share: b.share, boost: b.boost, advance: b.upfront, own: false, endT: S.t + b.days * DAY, extras: b.extras });
      S.nat[nid].res.gold += b.upfront;
      give(S, b.pid, b.extras);
      addNews(S, { kind: 'trade', text: `${b.name} of ${name(S, b.home)} is starting work in ${P[b.pid].name}.`, pid: b.pid, nids: [nid, b.home] });
    }
    return {};
  },
  rejectBid(S, nid, { bid }) {
    S.bids = S.bids.filter(x => x.id !== bid);
    return {};
  },
  renegotiate(S, nid, { site, share }) {
    const s = mySite(S, site), ask = r2(share);
    s.renT = S.t + COOL;
    // a nation's own company is capped by its host; a multinational has to be talked round
    if (s.own) {
      s.share = ask;
      s.grip = Math.max(0, s.grip - 15);
      tell(S, s.home, { kind: 'trade', text: `${name(S, nid)} has capped our share in ${P[s.pid].name}.`, pid: s.pid });
      return { agreed: true, share: ask };
    }
    const floor = floorOf(S, s.co, s.pid, s.res, s.offer ??= s.share);
    if (ask >= floor || ask === s.share) {
      s.share = ask;
      s.endT += 5 * DAY;
      return { agreed: true, share: ask };
    }
    if (ask >= floor - 0.1) return { agreed: false };
    S.sites = S.sites.filter(x => x !== s);
    S.nat[nid].distrust = Math.min(100, (S.nat[nid].distrust || 0) + 15);
    return { agreed: false, walked: true };
  },
  nationalise(S, nid, { site }) {
    const s = mySite(S, site), n = S.nat[nid], p = S.prov[s.pid], home = s.home;
    const cause = S.causes?.[`${nid}|${home}`] > S.t; // caught red-handed: they forfeit everything, and nobody minds
    const owed = cause ? 0 : owedAdvance(S, s);
    n.res.gold -= owed;
    if (s.own && S.nat[home]?.alive) S.nat[home].res.gold += owed; // the investor gets the advance back
    // the experts leave; schooled locals keep more of the added output going
    s.boost = r2(s.boost * (0.3 + 0.6 * (p.edu ?? 50) / 100));
    Object.assign(s, { share: 0, advance: 0, nat: true, own: false, step: 1, grip: 0, squeeze: 0 });
    n.distrust = 80;
    S.bids = S.bids.filter(x => x.nid !== nid);
    if (!cause && home !== nid && S.nat[home]?.alive) hostile(S, nid, home, 'nationalise', { pid: s.pid });
    addNews(S, { kind: 'trade', text: `${n.name} has nationalised the ${s.name} site in ${P[s.pid].name}.`, pid: s.pid, nids: [nid, home] });
    tell(S, home, { kind: 'diplo', text: `${n.name} has taken over our company's site in ${P[s.pid].name}.`, pid: s.pid });
    return {};
  },
  foundCompany(S, nid, { name: n, kind }) {
    ensure(S);
    S.nat[nid].res.gold -= FOUND;
    const firm = { id: 'f' + S.nextId++, owner: nid, name: n.replace(/[<>]/g, '').trim().slice(0, 40), kind };
    S.firms.push(firm);
    return { co: firm.id };
  },
  offerSite(S, nid, { co, pid, res, share, cash = 0, extras = {} }) {
    ensure(S);
    const host = S.prov[pid].own, firm = firmsOf(S, nid).find(f => f.id === co);
    const x = { school: !!extras?.school, jobs: !!extras?.jobs, port: !!extras?.port }, q = offerQuote(S, nid, pid, res, x);
    if (isHuman(S, host)) { // the player answers for themselves
      S.invCd[askKey(pid)] = S.t + ASK_AGAIN;
      S.bids.push({ id: S.nextId++, nid: host, pid, res, co, name: firm.name, home: nid, own: true, share: r2(share), boost: q.boost,
        upfront: cash, cost: q.cost, days: INVEST.days[1], extras: x, rounds: INVEST.rounds, final: false, until: S.t + BID_H * H });
      tell(S, host, { kind: 'trade', text: `${firm.name} of ${name(S, nid)} asks to ${WORK[res]} in ${P[pid].name}. They want ${Math.round(share * 100)}%.`, pid });
      return { pending: true };
    }
    const v = hostView(S, host, nid, pid, res, cash, x);
    if (r2(share) <= v.limit) {
      settle(S, nid, pid, res, co, firm.name, r2(share), q.boost, cash, x, q.cost);
      return { answer: 'accept', why: 'Agreed.' };
    }
    const offer = Math.floor(v.limit * 100) / 100;
    if (offer >= INVEST.min && share <= v.limit + 0.12) return { answer: 'counter', share: offer, why: v.why };
    S.invCd[`a|${nid}|${host}`] = S.t + COOL;
    return { answer: 'reject', why: v.why };
  },
  raiseStep(S, nid, { site }) {
    const s = mySite(S, site), host = S.prov[s.pid].own, kind = STEP_ACT[s.step], cost = stepCost(S, s);
    S.nat[nid].res.gold -= cost;
    const roll = covertRoll(S, nid, host, kind);
    if (roll.success) {
      s.step++;
      const where = `${s.name} in ${P[s.pid].name}`;
      if (s.step === 2) { S.nat[host].res.gold += Math.round(cost / 2); S.bids = S.bids.filter(b => b.nid !== host || b.home === nid); }
      if (s.step === 3) for (const o of [host, ...neighbours(S, host)]) if (o !== nid && S.nat[o]?.alive) adjust(S, o, nid, -10, 'guards', `${name(S, nid)} keeps armed company guards`);
      if (s.step === 4) setPuppet(S, host, nid);
      tell(S, host, { kind: 'alarm', text: s.step === 4 ? `${where} now rules us. We pay tribute and follow ${name(S, nid)}.`
        : s.step === 3 ? `${where} has raised armed guards. Throw them out before they rule us.`
          : `${where} has bought a monopoly here. Its hold on us is growing.`, pid: s.pid });
      addNews(S, { kind: 'trade', text: `${where}: ${STEPS[s.step - 1].toLowerCase()}.`, pid: s.pid, nids: [nid, host] });
    } else s.grip = Math.max(0, s.grip - 15);
    if (roll.caught) {
      caught(S, nid, host, kind);
      tell(S, host, { kind: 'alarm', text: `We caught ${s.name} of ${name(S, nid)} at dirty work. We may seize their sites.`, pid: s.pid });
      // an AI host throws them out; the player decides for themselves
      if (!isHuman(S, host) && (kind !== 'monopoly' || rand(S) < 0.5))
        for (const x of sitesAbroad(S, nid)) if (S.prov[x.pid].own === host) perform(S, host, 'nationalise', { site: x.id });
    }
    return { success: roll.success, caught: roll.caught, step: s.step };
  },
  squeeze(S, nid, { site, level }) {
    const s = mySite(S, site), a = S.nat[nid];
    if (level > s.squeeze) a.rep = Math.max(0, (a.rep ?? 60) - level);
    s.squeeze = level;
    const host = S.prov[s.pid].own;
    if (level === 2) tell(S, host, { kind: 'alarm', text: `${s.name} is squeezing ${P[s.pid].name} hard. The people are angry.`, pid: s.pid });
    return {};
  },
  withdrawSite(S, nid, { site }) {
    const s = mySite(S, site), host = S.prov[s.pid].own;
    S.sites = S.sites.filter(x => x !== s);
    if (s.step === 4 && S.puppets?.[host] === nid && !sitesAbroad(S, nid).some(x => x.step === 4 && S.prov[x.pid].own === host)) setPuppet(S, host, null);
    addNews(S, { kind: 'trade', text: `${s.name} has left ${P[s.pid].name}.`, pid: s.pid, nids: [nid, host] });
    return {};
  },
};

const perform = (S, nid, key, args, set = { checks, actions }) => (set.checks[key](S, nid, args) ? null : set.actions[key](S, nid, args));

// ---- education ----
const provIds = new WeakMap();
function learn(S, pid) { // one game hour in one province
  const p = S.prov[pid], n = S.nat[p.own];
  if (p.edu === undefined) p.edu = 50;
  const base = (p.edu0 ??= p.edu), policy = n ? fx(S, p.own, 'edu') : 0;
  const target = clamp(base + EDU.perSchool * (p.b.school || 0) + 2 * Math.max(0, p.dev - p.baseDev) + (policy ? 6 : 0) + (p.stab >= 75 ? 2 : 0)
    - 0.25 * p.dmg - (n?.famine ? 8 : 0) - (S.t < p.occUntil ? 8 : 0), 0, 100);
  const rate = EDU.growthDay / 24;
  const next = p.edu < target ? Math.min(target, p.edu + rate * (1 + policy) * (p.stab < 50 ? 0.5 : 1)) : Math.max(target, p.edu - rate / 2);
  if (next !== p.edu) p.edu = Math.round(next * 1000) / 1000;
}
export function eduTick(S) { // a sixtieth of the world each minute
  let ids = provIds.get(S);
  if (!ids) provIds.set(S, ids = Object.keys(S.prov));
  for (let i = S.t % 60; i < ids.length; i += 60) learn(S, ids[i]);
}

function nationDay(S, nid) {
  const n = S.nat[nid];
  if (!n.alive) return;
  if (n.distrust) n.distrust = Math.max(0, n.distrust - 20);
  const mine = provsOf(S, nid);
  if (!mine.length) return;
  const mood = avg(S, nid, 'mood', 70);
  n.brainDrain = eduOf(S, nid) >= 55 && mood < 45;
  if (n.brainDrain) {
    for (const id of mine) {
      const p = S.prov[id];
      p.edu = Math.max(0, Math.round((p.edu - 0.6) * 1000) / 1000);
      if (p.edu0 !== undefined) p.edu0 = Math.max(0, Math.round((p.edu0 - 0.4) * 1000) / 1000);
    }
    tell(S, nid, { kind: 'info', text: 'Skilled workers are leaving. Unhappy, educated people are finding work abroad.' });
  }
  for (const s of sitesIn(S, nid).filter(x => x.own)) {
    if (s.step === 4) { // company rule ends in a rising, or when the tie is broken some other way
      if (S.puppets?.[nid] !== s.home) s.step = 3;
      else if (mood < 30) {
        setPuppet(S, nid, null);
        S.sites = S.sites.filter(x => !(x.own && x.home === s.home && S.prov[x.pid].own === nid));
        addNews(S, { kind: 'war', text: `${n.name} has risen against ${s.name} and thrown it out.`, pid: s.pid, nids: [nid, s.home] });
        tell(S, s.home, { kind: 'alarm', text: `${n.name} has risen. Our company is gone.` });
      }
    } else if (!isHuman(S, nid) && s.grip >= 25 && rand(S) < 0.3 * (1 - weakness(S, nid)) ** 2) {
      perform(S, nid, 'nationalise', { site: s.id }); // a country able to notice throws them out
    }
  }
  if (!isHuman(S, nid)) return;
  // a company knocks on the player's door when something valuable lies badly used
  if (!bidsFor(S, nid).length && (n.distrust || 0) <= DISTRUST_MAX && rand(S) < 0.3 && eduOf(S, nid) < 70) {
    for (const pid of mine) {
      if (S.invCd[askKey(pid)] > S.t) continue;
      const res = RESOURCES.find(r => S.prov[pid].rich[r] >= 3.5 && !checks.tender(S, nid, { pid, res: r }));
      if (!res || !actions.tender(S, nid, { pid, res }).offers) continue;
      S.invCd[askKey(pid)] = S.t + ASK_AGAIN;
      tell(S, nid, { kind: 'trade', text: `Foreign companies want to ${WORK[res]} in ${P[pid].name}. Their offers stand for a day.`, pid });
      break;
    }
  }
}

function siteHour(S, s) {
  const p = S.prov[s.pid];
  if (p.own !== s.host) Object.assign(s, { host: p.own, grip: 0, step: 1, squeeze: 0 }); // a conqueror inherits the contract, not the hold
  if (stopped(S, s)) { s.grip = Math.max(0, s.grip - 0.5); return; }
  p.smog = Math.min(100, Math.round((p.smog + 0.02) * 100) / 100);
  if (!s.own) return;
  const x = siteExtra(S, s.pid);
  if (x) room(S, s.home, x.res, Math.round(x.cut * 10) / 10);
  const was = s.grip, weak = weakness(S, p.own);
  s.grip = Math.min(100, Math.round((s.grip + (0.3 + 0.6 * weak) * (1 + 0.3 * (s.step - 1)) * (1 + 0.3 * s.squeeze)) * 100) / 100);
  if (was < 50 && s.grip >= 50) tell(S, p.own, { kind: 'alarm', text: `${s.name} of ${name(S, s.home)} has a strong hold on ${P[s.pid].name}. Cap its share or take it over.`, pid: s.pid });
  if (s.squeeze) {
    p.inc = Math.min(30, (p.inc || 0) + 0.3 * s.squeeze);
    p.mood = Math.max(0, Math.round((p.mood - 0.1 * s.squeeze) * 100) / 100);
  }
}

export function tick(S) {
  ensure(S);
  eduTick(S);
  for (let i = S.t % DAY; i < S.order.length; i += DAY) nationDay(S, S.order[i]);
  // each contract has its own minute of the hour
  for (let i = S.t % 60; i < S.sites.length; i += 60) {
    const s = S.sites[i];
    if (!S.prov[s.pid].own) continue;
    if (s.step >= 2) s.endT = Math.max(s.endT, S.t + DAY);
    siteHour(S, s);
  }
  if (S.t % 60 !== 7) return;
  if (S.sites.length) {
    // a vanished investor, rebel land or an expired contract ends a site
    const keep = S.sites.filter(s => S.prov[s.pid].own && (s.endT > S.t || s.step >= 2) && !(s.own && (S.prov[s.pid].own === s.home || !S.nat[s.home]?.alive)));
    if (keep.length !== S.sites.length) S.sites = keep;
  }
  if (S.bids.length) S.bids = S.bids.filter(b => b.until > S.t && S.nat[b.home] && S.nat[b.nid] && S.prov[b.pid].own === b.nid);
  if (S.firms.length) S.firms = S.firms.filter(f => S.nat[f.owner]);
}

// ---- the AI: one sensible step ----
function aiAbroad(S, nid, n) {
  for (const s of sitesAbroad(S, nid)) {
    // great powers and schemers push their luck; others only trade
    const bold = n.tier === 'super' || n.tier === 'great' || n.mind?.personality === 'schemer';
    if (bold && rand(S) < 0.5 && perform(S, nid, 'raiseStep', { site: s.id })) return true;
    if (bold && s.step >= 3 && s.squeeze < 1 && perform(S, nid, 'squeeze', { site: s.id, level: 1 })) return true;
  }
  if (eduOf(S, nid) < 65 || n.res.gold < 2000 || rand(S) > 0.3) return false;
  if (!firmsOf(S, nid).length) {
    const kind = Object.keys(KINDS)[Math.floor(rand(S) * 5)];
    return !!perform(S, nid, 'foundCompany', { name: `${n.adj} ${kind} company`, kind });
  }
  const firm = firmsOf(S, nid)[0], to = new Set();
  for (const id of provsOf(S, nid)) for (const x of [...P[id].land, ...(P[id].sea || []).map(l => l[0])]) if (S.prov[x]?.own && S.prov[x].own !== nid) to.add(x);
  for (const pid of to) {
    const res = KINDS[firm.kind].find(r => S.prov[pid].rich[r] >= 3);
    if (!res || perform(S, nid, 'offerSite', { co: firm.id, pid, res, share: 0.28, cash: 0 }) === null) continue;
    return true;
  }
  return false;
}
export function aiInvest(S, nid) {
  const n = S.nat[nid];
  if (!n?.alive || isHuman(S, nid) || S.over) return false;
  ensure(S);
  const offers = bidsFor(S, nid).sort((a, b) => b.boost * (1 - b.share) - a.boost * (1 - a.share));
  if (offers.length) {
    const b = offers[0];
    if (b.share > 0.27 && rand(S) < 0.5 && perform(S, nid, 'counterBid', { bid: b.id, share: r2(b.share - 0.04) })) return true;
    return !!perform(S, nid, 'acceptBid', { bid: b.id });
  }
  const ids = provsOf(S, nid), edu = eduOf(S, nid);
  if (!ids.length) return false;
  if (edu < 55) { // a poorly schooled country that is calm enough builds a school
    const calm = ids.filter(id => S.prov[id].stab >= 40 && (S.prov[id].b.school || 0) < 5).sort((a, b) => S.prov[b].size - S.prov[a].size);
    if (calm.length && !S.prov[calm[0]].q.length && perform(S, nid, 'build', { pid: calm[0], b: 'school' }, build)) return true;
  }
  if (aiAbroad(S, nid, n)) return true;
  if (edu < 75) for (const pid of ids) {
    const res = RESOURCES.filter(r => S.prov[pid].rich[r] >= 3).sort((a, b) => S.prov[pid].rich[b] - S.prov[pid].rich[a])[0];
    if (res && perform(S, nid, 'tender', { pid, res })) return true;
  }
  return false;
}
