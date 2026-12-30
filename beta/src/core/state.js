import { RES, START, BUILDINGS, UNITS, WAR, DIPLO, MARKET, DIFFICULTY, H } from './config.js';
import { P, IDS } from '../map/data.js';
import { seedFrom } from './rng.js';
import { clamp, richMult, eduGold, isHuman } from './util.js';
import * as world from '../sim/world.js';
import * as battle from '../sim/battle.js';
import { output, caps, gdp, worldGdp, power } from '../sim/economy.js';

const NO_UNITS = Object.freeze(Object.fromEntries(Object.keys(UNITS).map(k => [k, 0])));
export const emptyUnits = () => ({ ...NO_UNITS });
export const rebelGarrison = p => Math.round(WAR.neutralInf * clamp(p.size, 0.5, 3));

// the set of provinces never changes, and walking S.prov with for-in is slow at this size
const keys = new WeakMap();
export function pidsOf(S) {
  let k = keys.get(S);
  if (!k) keys.set(S, k = Object.keys(S.prov));
  return k;
}

// ownership cache: rebuilt when missing, dropped by setOwner
const owned = new WeakMap(), vers = new WeakMap();
// for a mirrored state whose owners were changed by a patch, not by setOwner
export const forgetOwners = S => { owned.delete(S); vers.set(S, (vers.get(S) || 0) + 1); };
export function provsOf(S, nid) {
  let m = owned.get(S);
  if (!m) {
    owned.set(S, m = new Map());
    for (const pid in S.prov) {
      const o = S.prov[pid].own;
      if (o) m.has(o) ? m.get(o).push(pid) : m.set(o, [pid]);
    }
  }
  return m.get(nid) || [];
}
export const ownVer = S => vers.get(S) || 0;
export const nidOf = (S, pid) => S.prov[pid]?.own ?? null;

// The only way ownership changes.
export function setOwner(S, pid, nid) {
  const p = S.prov[pid], old = p.own;
  if (old === nid) return;
  p.own = nid;
  p.q = []; p.rq = []; // queued work dies with the old owner; nobody is charged
  p.capT = S.t;
  p.occUntil = nid && nid !== p.core ? S.t + WAR.occupationH * H : 0;
  if (p.occUntil) p.stab = Math.min(p.stab, 40);
  p.supplied = true; // corrected at the next settlement
  owned.delete(S);
  vers.set(S, ownVer(S) + 1);
  if (old) {
    const n = S.nat[old], left = provsOf(S, old);
    if (n.cap === pid) n.cap = [...left].sort((a, b) => S.prov[b].size - S.prov[a].size || (a < b ? -1 : 1))[0] ?? null;
    if (!left.length) n.alive = false;
  }
  if (nid) {
    const n = S.nat[nid];
    n.alive = true;
    n.cap ??= pid;
  }
}

const trim = (a, max) => { if (a.length > max) a.splice(0, a.length - max); };
export function addNews(S, { kind, text, pid, nids }) {
  S.news.push({ t: S.t, kind, text, ...(pid && { pid }), ...(nids && { nids }) });
  trim(S.news, 200);
}
export function tell(S, nid, { kind = 'info', text, pid, ref }) {
  const n = S.nat[nid];
  if (!n || n.ai) return;
  n.inbox.push({ id: S.nextId++, t: S.t, kind, text, read: false, ...(pid && { pid }), ...(ref !== undefined && { ref }) });
  trim(n.inbox, 80);
}
export function report(S, nid, rep) {
  const n = S.nat[nid];
  if (!n) return;
  n.reports.push({ id: S.nextId++, t: S.t, ...rep });
  trim(n.reports, n.ai ? 5 : 60); // AI reports are never read back far, and ~200 of them would bloat saves
}

function hsl(h, s, l) {
  const f = n => {
    const k = (n + h / 30) % 12, c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
const colorOf = i => hsl((i * 137.508) % 360, 0.62, [0.52, 0.4, 0.64][i % 3]);
const clean = (s, d) => String(s || '').replace(/[<>]/g, '').trim().slice(0, 40) || d;

// Empty but complete nation. seedWorld (or createNation) fills in who it really is.
function blankNation(id, i) {
  return {
    id, name: id, short: id, adj: id, leader: 'Head of State', leaderTitle: 'President', color: colorOf(i),
    flag: { pattern: i % 6, emblem: (i >> 3) % 6, colors: [colorOf(i), colorOf(i + 7), '#f4efe2'] },
    ai: true, alive: true, cap: null, res: Object.fromEntries(RES.map(r => [r, START.res[r] || 0])),
    debt: null, loanT: 0, contracts: {}, distrust: 0, techs: [], rs: null, rq: null, spec: null, policies: [], mods: [], tradeInc: {},
    groups: { industry: 50, military: 50, merchants: 50, workers: 50, farmers: 50 },
    rep: DIPLO.repStart, protUntil: START.protectionH * H, happy: 60, famine: false, broke: false,
    pow: 0, basePow: 0, might: 0, tier: 'small', threat: 0, weary: 0, gov: 'democracy', nuke: 0, blocs: [], home: 1, homeInfra: 0, outAvg: 0, scaled: false,
    decision: null, decT: 0, capMoveT: 0, reports: [], inbox: [], ach: {}, mind: {},
    st: { battlesWon: 0, battlesLost: 0, captured: 0, lost: 0, killed: 0, casualties: 0 },
  };
}

// Economic weight from GDP in billion USD. Square root keeps it playable at both ends: nobody is below one
// ordinary province (so a micro state is never stuck) and a superpower stops at 18 of them (so its treasury can
// still be spent). With buildings and development that is roughly 60 to 1 in real output.
export const econFromGdp = bn => clamp(Math.sqrt(Math.max(0, bn)) / 10, 1.75, 18);
const countryOf = pid => P[pid].c || pid;
const share = pid => P[pid].share ?? 1 / IDS.filter(id => countryOf(id) === countryOf(pid)).length;

// Sets size, development, buildings, techs, army and stockpiles of a nation that starts at its real weight.
//   econ: total economic weight, 1 = one ordinary province (use econFromGdp), mil: 0..100, dev: 1..5
//   army: real active soldiers in thousands, one unit each; without it the army is what the economy can feed
export function scaleStart(S, nid, { econ = 3, mil = 20, dev = 2, army } = {}) {
  const n = S.nat[nid], ids = provsOf(S, nid);
  if (!n || !ids.length) return;
  const d = clamp(Math.round(dev), 1, 5), lv = Math.floor((d - 1) / 2), h = clamp(mil, 0, 100) / 100;
  const total = ids.reduce((a, id) => a + share(id), 0) || 1;
  const sh = Object.fromEntries(ids.map(id => [id, share(id) / total]));
  const coast = ids.filter(id => P[id].coast);
  for (const id of ids) {
    const p = S.prov[id];
    // real GDP already reflects schooling, which now raises gold by itself: shrink the base by that much (gold is
    // about 30% of a province's value) so it is not counted twice
    p.size = Math.max(0.1, Math.round(clamp(econ, 0.6, 60) / (0.7 + 0.3 * eduGold(p.edu)) * sh[id] * 100) / 100);
    p.units = emptyUnits();
    for (const k in BUILDINGS) p.b[k] = 0;
    for (const k of ['farm', 'mine', 'refinery', 'market', 'barracks', 'infra', 'factory']) p.b[k] = lv;
    if (P[id].coast) p.b.port = lv;
    p.baseDev = p.dev = d;
  }
  const cap = S.prov[n.cap];
  cap.b.research = d;
  cap.b.barracks = lv + 1;
  cap.b.factory = Math.max(lv, mil >= 50 ? 3 : mil >= 30 ? 1 : 0);
  if (mil >= 30) cap.b.fortress = 1;

  const has = [[10, 'ballistics'], [15, 'drill'], [30, 'armour'], [35, 'naval'], [45, 'aviation'], [65, 'signals'], [70, 'guns'], [75, 'tanks2']];
  n.techs = has.filter(([m, t]) => mil >= m && (t !== 'naval' || coast.length)).map(x => x[1]);
  n.home = ids.length;
  n.homeInfra = ids.reduce((a, id) => a + S.prov[id].b.infra, 0);

  const prod = { food: 0, gold: 0, oil: 0 };
  for (const id of ids) {
    const o = output(S, id).res;
    for (const k in prod) prod[k] += o[k];
  }
  // A country short of farmland or oil starts with standing import contracts that bring it up to average,
  // paid in gold, never more than 30% of what it earns.
  n.contracts = {};
  let bill = 0, gold = 0;
  for (const id of ids) gold += output(S, id).res.gold;
  for (const [r, price] of [['food', MARKET.base.food], ['oil', MARKET.base.oil]]) {
    let gap = 0;
    for (const id of ids) gap += output(S, id).res[r] * Math.max(0, 1 / richMult(S.prov[id].rich[r]) - 1);
    if (gap >= 0.1) { n.contracts[r] = gap; bill += gap * price; }
  }
  const cut = bill ? Math.min(1, gold * 0.3 / bill) : 1;
  for (const r in n.contracts) { n.contracts[r] = Math.round(n.contracts[r] * cut * 10) / 10; prod[r] += n.contracts[r]; }
  if (bill) { n.contracts.gold = -Math.round(bill * cut * 10) / 10; prod.gold += n.contracts.gold; }

  const tech = u => !UNITS[u].tech || n.techs.includes(UNITS[u].tech);
  const budget = 0.15 + 0.5 * h;
  // how many copies of a package the budget feeds
  const fit = (pkg, shares) => {
    let k = Infinity;
    for (const r in shares) {
      const need = Object.entries(pkg).reduce((a, [u, c]) => a + (tech(u) ? (UNITS[u].upkeep[r] || 0) * c : 0), 0);
      if (need) k = Math.min(k, prod[r] * budget * shares[r] / need);
    }
    return k === Infinity ? 0 : k;
  };
  // machines and foot soldiers are budgeted apart, or scarce oil would shrink the infantry too
  const heavy = { art: 6 * h, tank: 8 * h, aa: 3 * h, drone: 3 * h, air: 3 * h, transport: h, fleet: coast.length ? 2 * h : 0 };
  const real = army !== undefined;
  const foot = real ? { inf: Math.max(5, Math.round(army)), sf: clamp(Math.round(army / 100), 2, 30) } : { inf: 100, sf: 4 };
  for (const [pkg, k] of [[heavy, fit(heavy, { gold: 0.5, food: 0.3, oil: 1 })], [foot, real ? 1 : fit(foot, { gold: 0.5, food: 0.8 })]]) {
    for (const u in pkg) {
      if (!tech(u)) continue;
      let left = Math.floor(pkg[u] * k);
      if (u === 'fleet') { S.prov[coast[0] ?? n.cap].units.fleet += left; continue; }
      if (u === 'inf' || u === 'art' || u === 'tank') for (const id of ids) {
        const c = Math.floor(pkg[u] * k * sh[id]);
        S.prov[id].units[u] += c;
        left -= c;
      }
      cap.units[u] += left;
    }
  }

  // A real army can be far bigger than the game economy could feed. The soldiers it starts with eat cheaper, which
  // brings it within 60% of the food, half the gold and 70% of the oil. New recruits pay in full (economy.js).
  let afford = 1, heads = 0;
  for (const [r, part] of [['food', 0.6], ['gold', 0.5], ['oil', 0.7]]) {
    let need = 0;
    for (const id of ids) for (const u in S.prov[id].units) need += (UNITS[u].upkeep[r] || 0) * S.prov[id].units[u];
    if (need) afford = Math.min(afford, Math.max(0, prod[r]) * part / need);
  }
  for (const id of ids) for (const u in S.prov[id].units) heads += S.prov[id].units[u];
  n.ration = afford < 1 ? { off: Math.round((1 - afford) * 1000) / 1000, heads } : null;

  // everyone can open with a few real moves, however small
  const stock = clamp(econ / 5, 1, 4), c = caps(S, nid);
  for (const r of RES) n.res[r] = Math.min(c[r], Math.round((START.res[r] || 0) * stock));
  n.outAvg = gdp(S, nid);
  n.scaled = true;
}

// Puts each country's soldiers where its government would: a quarter in the capital, the largest part facing
// hostile neighbours, the rest by size. Runs after relations are known. Totals do not change.
function deploy(S, nid) {
  const n = S.nat[nid], ids = provsOf(S, nid);
  if (ids.length < 2) return;
  const at = pid => S.prov[pid].own;
  const hate = o => {
    if (S.wars.some(w => (w.a === nid && w.b === o) || (w.a === o && w.b === nid))) return 6;
    const v = S.rel[nid < o ? `${nid}|${o}` : `${o}|${nid}`]?.v || 0;
    return v <= -60 ? 4 : v <= -25 ? 2 : 0;
  };
  const threat = ids.map(id => [...P[id].land, ...(P[id].sea || []).map(l => l[0])]
    .reduce((m, x) => (at(x) && at(x) !== nid ? Math.max(m, hate(at(x))) : m), 0));
  const front = threat.reduce((a, b) => a + b, 0), total = ids.reduce((a, id) => a + share(id), 0) || 1;
  const weight = ids.map((id, i) => (front ? 0.3 : 0.7) * share(id) / total + (front ? 0.45 * threat[i] / front : 0) + (id === n.cap ? 0.25 : 0));
  const sum = weight.reduce((a, b) => a + b, 0);
  for (const u of ['inf', 'art', 'tank', 'sf']) {
    const all = ids.reduce((a, id) => a + S.prov[id].units[u], 0);
    let left = all;
    ids.forEach((id, i) => { left -= (S.prov[id].units[u] = Math.floor(all * weight[i] / sum)); });
    S.prov[n.cap].units[u] += left;
  }
}

// Own-country land that cannot be reached over land from the capital (islands, exclaves) feeds itself.
function markDetached(S, ids, capId) {
  const mineSet = new Set(ids), seen = new Set([capId]), todo = [capId];
  while (todo.length) for (const x of P[todo.pop()].land) if (mineSet.has(x) && !seen.has(x)) { seen.add(x); todo.push(x); }
  for (const id of ids) S.prov[id].detached = !seen.has(id);
}

export function newGame({ seed = 1, player, name, leader, color, flag, difficulty = 'normal', maxDays = 30, chaos = 'normal' }) {
  const byC = new Map();
  for (const id of IDS) {
    const c = countryOf(id);
    byC.has(c) ? byC.get(c).push(id) : byC.set(c, [id]);
  }
  if (!byC.has(player)) throw new Error('newGame: unknown country ' + player);
  const num = typeof seed === 'number' ? seed >>> 0 : seedFrom(seed);
  const S = {
    v: 1, seed: num, rng: num, t: 0, over: null, player, difficulty: DIFFICULTY[difficulty] ? difficulty : 'normal', maxDays, name: '',
    chaos: ['calm', 'normal', 'wild'].includes(chaos) ? chaos : 'normal', climate: 0, chron: [],
    prov: {}, nat: {}, order: [...byC.keys()].sort(), armies: {}, battles: {}, holds: {},
    market: { price: { ...MARKET.base }, hist: [{ t: 0, ...MARKET.base }], depth: 0 },
    rel: {}, deals: [], sanctions: [], blocs: {}, demands: [], votes: [], occup: {}, puppets: {}, disputes: [], links: [], pass: {}, sites: [], bids: [],
    wars: [], pacts: [], truces: [], offers: [], coalition: null, spies: {}, race: null, project: null,
    news: [], nextId: 1, stats: {},
  };
  for (const id of IDS) {
    S.prov[id] = {
      own: countryOf(id), core: countryOf(id), size: 1, baseDev: 1, detached: false,
      b: Object.fromEntries(Object.keys(BUILDINGS).map(k => [k, 0])), q: [], rq: [],
      units: emptyUnits(), guests: {}, ready: 100, stab: 70, mood: 70, smog: 0, dev: 1, dmg: 0, geo: 3, edu: 50, rich: { food: 2.5, steel: 2.5, oil: 2.5, gold: 2.5 },
      occUntil: 0, capT: 0, entrench: 0, supplied: true, superiority: null, strikeT: 0,
    };
  }
  S.order.forEach((nid, i) => {
    const ids = byC.get(nid), n = S.nat[nid] = blankNation(nid, i);
    n.cap = ids.find(id => P[id].isCap) || [...ids].sort((a, b) => share(b) - share(a))[0];
    if (ids.length === 1) n.name = n.short = n.adj = P[n.cap].name;
    markDetached(S, ids, n.cap);
    identify(S, n, ids, world.W?.nations?.[nid]);
  });
  // world.js hands over its own idea of the sizes; the real figures it has just put on the nation are used instead
  world.seedWorld(S, (S2, nid, o = {}) => {
    const n = S2.nat[nid];
    scaleStart(S2, nid, n.gdp === undefined ? o : { econ: econFromGdp(n.gdp), mil: n.mil, dev: o.dev, army: world.W?.nations?.[nid]?.army });
  });
  const me = S.nat[player];
  me.ai = false;
  me.name = S.name = clean(name, me.name);
  if (leader) me.leader = clean(leader, me.leader);
  if (/^#[0-9a-f]{6}$/i.test(color)) me.color = color;
  if (flag) me.flag = flag;
  for (const nid of S.order) if (!S.nat[nid].scaled) scaleStart(S, nid);
  for (const nid of S.order) deploy(S, nid);
  // new-nation protection is not for those who start the game in a war
  for (const w of S.wars) S.nat[w.a].protUntil = S.nat[w.b].protUntil = 0;
  // pow and basePow belong to core, so the two are always measured the same way
  power(S);
  for (const nid of S.order) S.nat[nid].basePow = S.nat[nid].pow;
  S.market.depth = worldGdp(S);
  return S;
}

// who a country is, and what its land is good for
const TAG_RICH = { oil: ['oil', 0.4], gas: ['oil', 0.3], grain: ['food', 0.3], water: ['food', 0.2], minerals: ['steel', 0.3], lithium: ['steel', 0.3], uranium: ['steel', 0.2], gold: ['gold', 0.3], gems: ['gold', 0.3] };
function identify(S, n, ids, d) {
  if (d) {
    for (const k of ['name', 'short', 'adj', 'leaderTitle', 'gov']) if (d[k]) n[k] = d[k];
    if (d.leaderTitle) n.leader = d.leaderTitle;
    if (d.color) n.color = d.color;
    if (d.flag) n.flag = structuredClone(d.flag);
  }
  for (const id of ids) {
    const p = S.prov[id], val = P[id].val;
    for (const r in p.rich) p.rich[r] = d?.rich?.[r] ?? 2.5;
    for (const t of val?.tags || []) if (TAG_RICH[t]) { const [r, per] = TAG_RICH[t]; p.rich[r] = clamp(p.rich[r] + per * val.w, 0, 5); }
    p.geo = d?.geoRating ?? 3;
    p.edu = d?.edu ?? 50;
  }
}

// ---- nations come and go ----
const giveUnits = (S, pid, units) => { if (pid) for (const k in units) S.prov[pid].units[k] += units[k]; };

// Sends everything that is fighting or visiting in a province home before it changes hands.
function clearProvince(S, pid, keep) {
  const p = S.prov[pid];
  for (const [id, b] of Object.entries(S.battles)) if (b.pid === pid) {
    giveUnits(S, S.nat[b.att]?.cap, b.sides.att);
    for (const e of b.extra || []) giveUnits(S, S.nat[e.nid]?.cap, e.units);
    delete S.battles[id];
  }
  const h = S.holds[pid];
  if (h) { giveUnits(S, S.nat[h.by]?.cap, h.units); delete S.holds[pid]; }
  for (const g in p.guests) if (g !== keep) { giveUnits(S, S.nat[g]?.cap, p.guests[g]); delete p.guests[g]; }
}

// A new country. It takes the listed provinces (they become its core), a matching share of the parent's
// treasury and the parent's technology. The parent's garrisons march home; rebel garrisons join the new state.
export function createNation(S, { id, name, short, adj, color, flag, gov, leaderTitle, leader, cap, provs, from }) {
  provs = (provs || []).filter(pid => S.prov[pid]);
  if (!provs.length) throw new Error('createNation: no provinces');
  if (!id || S.nat[id]) { let k = 1; while (S.nat['X' + k]) k++; id = 'X' + k; }
  const parent = S.nat[from], n = blankNation(id, S.order.length);
  const fields = { name, short: short || name, adj: adj || name, gov, leaderTitle, leader };
  for (const k in fields) if (fields[k]) n[k] = clean(fields[k], n[k]);
  if (color) n.color = color;
  if (flag) n.flag = flag;
  n.protUntil = S.t;
  n.res = Object.fromEntries(RES.map(r => [r, 0]));
  if (parent) {
    const weight = ids => ids.reduce((a, x) => a + S.prov[x].size, 0);
    const part = Math.min(1, weight(provs.filter(x => S.prov[x].own === from)) / (weight(provsOf(S, from)) || 1));
    for (const r of RES) { const move = Math.floor(parent.res[r] * part); parent.res[r] -= move; n.res[r] = move; }
    n.techs = [...parent.techs];
  }
  S.nat[id] = n;
  S.order.push(id);
  n.cap = provs.includes(cap) ? cap : provs[0];
  const garrisons = [];
  for (const pid of provs) {
    const p = S.prov[pid], old = p.own;
    clearProvince(S, pid, id);
    if (old) { garrisons.push([old, p.units]); p.units = emptyUnits(); }
    p.core = id;
    setOwner(S, pid, id);
    p.stab = 70;
    p.detached = false;
  }
  // only after every province has moved do we know where the parent's capital ended up
  for (const [old, units] of garrisons) giveUnits(S, S.nat[old].cap ?? n.cap, units);
  n.home = provs.length;
  n.homeInfra = provs.reduce((a, x) => a + S.prov[x].b.infra, 0);
  n.outAvg = gdp(S, id);
  return id;
}

// Removes a nation and every reference to it. Land it still holds turns rebel. The player cannot be removed.
export function removeNation(S, nid) {
  if (!S.nat[nid] || isHuman(S, nid)) return false;
  battle.eliminate?.(S, nid); // its armies, holds, guests and attacks, counted as lost
  for (const [id, b] of Object.entries(S.battles)) {
    if (b.def !== nid && b.att !== nid) continue;
    if (b.att !== nid) giveUnits(S, S.nat[b.att]?.cap, b.sides.att);
    for (const e of b.extra || []) if (e.nid !== nid) giveUnits(S, S.nat[e.nid]?.cap, e.units);
    delete S.battles[id];
  }
  for (const [pid, h] of Object.entries(S.holds)) if (h.by === nid) delete S.holds[pid];
  for (const pid of [...provsOf(S, nid)]) {
    const p = S.prov[pid];
    clearProvince(S, pid, null);
    setOwner(S, pid, null);
    p.units.inf = Math.max(p.units.inf, rebelGarrison(p));
  }
  for (const pid in S.prov) {
    const p = S.prov[pid];
    delete p.guests[nid];
    if (p.core === nid) p.core = p.own;
    if (p.superiority?.nid === nid) p.superiority = null;
  }
  for (const [id, a] of Object.entries(S.armies)) if (a.own === nid) delete S.armies[id];
  for (const [id, s] of Object.entries(S.spies)) {
    if (s.own === nid) delete S.spies[id];
    else if (s.target === nid) Object.assign(s, { target: null, at: null, state: 'ready', until: S.t });
  }
  const not = (...keys) => x => keys.every(k => x[k] !== nid);
  S.wars = S.wars.filter(not('a', 'b'));
  S.pacts = S.pacts.filter(not('a', 'b'));
  S.truces = S.truces.filter(not('a', 'b'));
  S.deals = S.deals.filter(not('a', 'b'));
  S.sites = S.sites.filter(not('home'));
  S.bids = S.bids.filter(not('home', 'nid'));
  if (S.firms) S.firms = S.firms.filter(not('owner'));
  S.sanctions = S.sanctions.filter(not('by', 'on'));
  S.offers = S.offers.filter(not('from', 'to'));
  S.demands = S.demands.filter(not('from', 'to'));
  S.votes = S.votes.filter(not('by', 'on'));
  for (const v of S.votes) for (const k of ['yes', 'no']) if (Array.isArray(v[k])) v[k] = v[k].filter(x => x !== nid);
  for (const k in S.pass) if (S.pass[k].banned) S.pass[k].banned = S.pass[k].banned.filter(x => x !== nid);
  for (const k in S.water) if (k.split('|').includes(nid)) delete S.water[k];
  for (const k in S.rel) if (k.split('|').includes(nid)) delete S.rel[k];
  for (const k in S.puppets) if (k === nid || S.puppets[k] === nid) delete S.puppets[k];
  for (const [id, b] of Object.entries(S.blocs)) {
    if (!b.members.includes(nid)) continue;
    b.members = b.members.filter(x => x !== nid);
    if (b.lead === nid) b.lead = b.members[0] ?? null;
    if (b.members.length < 2) {
      for (const m of b.members) S.nat[m].blocs = S.nat[m].blocs.filter(x => x !== id);
      delete S.blocs[id];
    }
  }
  if (S.coalition) {
    S.coalition.members = S.coalition.members.filter(x => x !== nid);
    if (S.coalition.target === nid || !S.coalition.members.length) S.coalition = null;
  }
  if (S.race?.who === nid) S.race = null;
  if (S.project?.nid === nid) S.project = null;
  delete S.nat[nid];
  S.order = S.order.filter(x => x !== nid);
  owned.delete(S);
  return true;
}
