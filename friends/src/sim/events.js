/* H: exports
   S.chaos 'calm'|'normal'|'wild' (absent = normal). S.ev.open = [{id,key,pid?,nid?,other?,did?,t,until,sev,title,text,pending:[nid]}] running events (map effects).
   pendingFor(S,nid) -> [{id,key,title,text,pid,until,sev,choices:[{id,label,text,why:null|'reason'}]}]
   choicesFor(S,event,nid)   season(S,pid)->'winter'|'spring'|'summer'|'autumn'   hazardsOf(pid)->[..]
   fire(S,key,{pid,nid,other,did}?) -> event|null (tests and director)
   actions/checks: eventChoice{id,choice}  setChaos{level}      tick(S) */
import * as battle from './battle.js';
import { P } from '../map/data.js';
import * as St from '../core/state.js';
import { rand, pick } from '../core/rng.js';
import { H, DAY } from '../core/config.js';
import { clamp, short, pay, humans, isHuman } from '../core/util.js';
import { CHAOS, EVENTS, VOLCANIC, SMOGGY } from './chaos_config.js';
import { jolt, moodOf, bump, relv, chron, startWar, provName, natName, disputes, subvert, apology, answerCaught } from './unrest.js';

// 'caught' is never drawn: unrest.caught opens it when a covert act is exposed
export const BY_KEY = Object.fromEntries([...EVENTS, { key: 'caught', sev: 1, hours: 12, fx: {} }].map(e => [e.key, e]));
const iso = pid => P[pid]?.c || pid.split('_')[0];
const state = S => {
  const e = (S.ev ||= {});
  e.open ||= []; e.seen ||= {};
  e.acc ??= 0; e.accN ??= 0; e.newsT ??= 0; e.heavyT ??= 0;
  e.start ??= St.provsOf(S, S.player).length;
  e.big ??= S.t + Math.round(DAY * (1.5 + rand(S) * (CHAOS[S.chaos || 'normal'].bigDays - 1)));
  return e;
};

const ALIAS = { earthquake: 'quake', hurricane: 'cyclone', typhoon: 'cyclone', storm: 'cyclone', wildfire: 'fire', heatwave: 'heat', locusts: 'locust', winter: 'cold', blizzard: 'cold' };
const hazCache = new Map();
export function hazardsOf(pid) {
  const info = P[pid];
  let h = hazCache.get(info);
  if (h) return h;
  const raw = info.hz ? (Array.isArray(info.hz) ? info.hz : Object.keys(info.hz).filter(k => info.hz[k])) : null;
  if (raw) {
    h = raw.map(k => ALIAS[k] || k);
    // the map has no tsunami or locust data: derive them
    if (h.includes('quake') && info.coast && VOLCANIC.includes(iso(pid))) h.push('tsunami');
    if (h.includes('drought') && (info.reg === 'Africa' || info.reg === 'Asia')) h.push('locust');
  } else { // no hazard data from the map: judge by land, coast and region
    const { ter, coast, reg, eco } = info, warm = reg !== 'Europe';
    h = [['quake', ter === 'mountains' || ter === 'hills'], ['flood', ter === 'plains' || ter === 'forest' || eco === 'farming'],
      ['cyclone', coast && warm && ter !== 'arctic' && ter !== 'desert'], ['drought', ter === 'desert' || (warm && eco === 'farming')],
      ['fire', ter === 'forest' || ter === 'hills'], ['heat', ter !== 'arctic'], ['cold', ter === 'arctic' || ter === 'mountains' || reg === 'Europe'],
      ['volcano', VOLCANIC.includes(iso(pid))], ['tsunami', coast && VOLCANIC.includes(iso(pid))],
      ['locust', (ter === 'desert' || eco === 'farming') && (reg === 'Africa' || reg === 'Asia')],
      ['smog', eco === 'industrial' || SMOGGY.includes(iso(pid))]].filter(x => x[1]).map(x => x[0]);
  }
  hazCache.set(info, h);
  return h;
}

const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
export function season(S, pid) {
  let m = ((S.seed || 0) % 12 + Math.floor(S.t / (DAY * CHAOS.daysPerMonth))) % 12;
  const equator = (P.UGA || P.ECU || P.KEN)?.y;
  if (pid && equator && P[pid].y > equator) m = (m + 6) % 12;
  return SEASONS[m];
}

const alive = (S, n) => !!S.nat[n]?.alive;
// a pact, a truce or a shared defence bloc keeps two neighbours from stumbling into war
const bound = (S, a, b) => [...S.pacts, ...S.truces].some(x => (x.a === a && x.b === b) || (x.a === b && x.b === a))
  || Object.values(S.blocs || {}).some(k => k.type === 'defence' && k.members.includes(a) && k.members.includes(b))
  || S.nat[a].protUntil > S.t || S.nat[b].protUntil > S.t;
// wars and vanished nations from other modules belong in the story too
function watch(S, st) {
  const big = n => isHuman(S, n) || ['super', 'great'].includes(S.nat[n]?.tier);
  const worth = m => {
    if (m.kind === 'dead') return m.nids?.some(n => big(n) || S.nat[n]?.tier === 'regional');
    if (m.kind !== 'war' || !/declared war|are at war/.test(m.text) || !m.nids?.some(big)) return false;
    // a pile-on, or a war that stops and starts again, is one story: one line per target in ten days
    const target = m.nids.some(n => isHuman(S, n)) ? m.text : m.text.slice(m.text.search(/ (on|and) /));
    return !(S.chron || []).some(c => c.kind === 'war' && c.text.endsWith(target) && S.t - c.t < 10 * DAY);
  };
  for (const m of S.news) if (m.t > (st.seenNews ?? -1) && worth(m)) chron(S, { kind: m.kind, text: m.text, nids: m.nids });
  st.seenNews = S.t;
}
const harmful = e => ['mood', 'nmood', 'grief'].some(k => e.fx[k] < 0) || e.fx.dmg > 0;
const size = (S, nid) => clamp(Math.sqrt(St.provsOf(S, nid).length), 1, 4);
const nearProvs = (S, h = S.player) => {
  const set = new Set(St.provsOf(S, h));
  for (const pid of [...set]) for (const q of P[pid].land || []) set.add(q);
  for (const pid of St.provsOf(S, h)) for (const q of P[pid].sea || []) set.add(Array.isArray(q) ? q[0] : q);
  return set;
};

/* ---------- picking where it happens ---------- */

function provFits(S, e, pid) {
  if (!S.prov[pid].own || !P[pid]) return false;
  if (e.coast && !P[pid].coast) return false;
  if (e.hz && !hazardsOf(pid).includes(e.hz)) return false;
  return !e.season || e.season.includes(season(S, pid));
}

function place(S, e, near, who = S.player) {
  const zone = near ? nearProvs(S, who) : null;
  if (e.at === 'w') return near ? null : {};
  if (e.at === 'p') {
    const list = (zone ? [...zone] : Object.keys(S.prov)).filter(pid => provFits(S, e, pid));
    if (!list.length) return null;
    const pid = pick(S, list);
    return { pid, nid: S.prov[pid].own };
  }
  const nations = zone ? [...new Set([...zone].map(q => S.prov[q].own))] : S.order;
  if (e.at === 'n') {
    const list = nations.filter(n => alive(S, n) && !(['epidemic', 'flu'].includes(e.key) && S.proj?.done.vaccine?.includes(n)) && (!e.gov || e.gov.includes(S.nat[n].gov)) && (!e.broke || S.nat[n].broke));
    return list.length ? { nid: pick(S, list) } : null;
  }
  if (e.at === 'd') {
    const list = disputes(S).filter(d => alive(S, d.holder) && (!e.dtype || e.dtype.includes(d.type))
      && (d.claimants || []).some(c => c !== d.holder && alive(S, c))
      && (!zone || d.holder === who || d.claimants.includes(who) || d.provs?.some(q => zone.has(q))));
    if (!list.length) return null;
    const d = pick(S, list);
    let nid = d.holder, other = pick(S, d.claimants.filter(c => c !== d.holder && alive(S, c)));
    if (isHuman(S, other)) [nid, other] = [other, nid];
    return { did: d.id, pid: d.provs?.find(q => S.prov[q]), nid, other };
  }
  // neighbouring pair
  for (let i = 0; i < 40; i++) {
    let a = near ? who : pick(S, S.order);
    if (!alive(S, a)) return null;
    const mine = St.provsOf(S, a), pid = pick(S, mine);
    if (!pid) continue;
    let b = pick(S, (P[pid].land || []).map(q => S.prov[q]?.own).filter(o => o && o !== a));
    if (!b || !alive(S, b)) continue;
    if (e.badRel && relv(S, a, b) > -20) continue;
    if (e.aiOnly && (isHuman(S, a) || isHuman(S, b))) continue;
    if (e.fx.war && bound(S, a, b)) continue;
    if (isHuman(S, b)) [a, b] = [b, a];
    return { nid: a, other: b, pid };
  }
  return null;
}

/* ---------- effects ---------- */

function res(S, nid, k, v) {
  const r = S.nat[nid]?.res;
  if (r) r[k] = Math.max(0, Math.floor((r[k] || 0) + (v > -1 && v < 0 ? (r[k] || 0) * v : v)));
}

function apply(S, fx, x) {
  const { nid, other, pid } = x, until = S.t + (x.hours || 12) * H;
  const mine = () => (nid ? St.provsOf(S, nid) : []);
  const land = pid && S.prov[pid].own === nid ? [pid] : mine();
  if (fx.grief && pid) S.prov[pid].grief = clamp((S.prov[pid].grief || 0) + fx.grief, -40, 0);
  for (const k of ['gold', 'food', 'steel', 'oil', 'manpower', 'influence']) if (fx[k]) {
    if (x.world) for (const n of S.order) res(S, n, k, fx[k]);
    else if (nid) res(S, nid, k, fx[k]);
  }
  if (fx.mood) for (const q of land) jolt(S, q, fx.mood);
  if (fx.nmood) for (const q of x.world ? Object.keys(S.prov) : mine()) jolt(S, q, fx.nmood);
  for (const q of land) {
    const p = S.prov[q];
    if (fx.dmg) p.dmg = clamp((p.dmg || 0) + fx.dmg, 0, 60);
    if (fx.smog) p.smog = clamp((p.smog || 0) + fx.smog, 0, 80);
    if (fx.output) p.hit = { m: Math.min(fx.output, p.hit?.m ?? 1), until };
  }
  if (fx.bld && pid) for (let i = 0; i < fx.bld; i++) {
    const b = S.prov[pid].b, top = Object.keys(b).sort((a, c) => b[c] - b[a])[0];
    if (b[top] > 0) b[top]--;
  }
  if (fx.units) for (const q of pid && S.prov[pid].own === nid ? [pid] : mine().slice(0, 3)) {
    const u = S.prov[q].units, dead = {};
    for (const k in u) u[k] -= dead[k] = Math.floor(u[k] * fx.units);
    battle.lose(S, S.prov[q].own, dead, q);
  }
  if (fx.price) for (const k in fx.price) if (S.market?.price?.[k]) S.market.price[k] = Math.round(S.market.price[k] * fx.price[k] * 100) / 100;
  if (fx.rel) {
    const partner = other || pickFriend(S, nid);
    if (partner) bump(S, nid, partner, fx.rel, x.title);
  }
  if (fx.rep && S.nat[nid]) S.nat[nid].rep = (S.nat[nid].rep ?? 60) + fx.rep;
  if (fx.climate) S.climate = clamp((S.climate ?? 25) + fx.climate, 0, 100);
  if (fx.heat && x.did) {
    const d = disputes(S).find(d => d.id === x.did);
    if (d) d.heat = clamp(Math.round(((d.heat ?? 1) + fx.heat) * 10) / 10, 0, 3);
  }
  if (fx.war && other && startWar(S, nid, other)) St.addNews(S, { kind: 'war', text: `${natName(S, nid)} and ${natName(S, other)} are at war.`, nids: [nid, other] });
}

const friends = (S, nid, n = 3) => S.order.filter(o => o !== nid && !isHuman(S, o) && alive(S, o) && relv(S, nid, o) >= 25)
  .sort((a, b) => (S.nat[b].pow || 0) - (S.nat[a].pow || 0) || (a < b ? -1 : 1)).slice(0, n);
const pickFriend = (S, nid) => (nid && friends(S, nid, 1)[0]) || null;

/* ---------- choices ---------- */

const scale = (cost, m) => Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, Math.round(v * m)]));
export function choicesFor(S, ev, nid) {
  const e = BY_KEY[ev.key];
  // a province that has changed hands takes its questions with it
  if (e.at === 'p' && ev.pid && ev.nid && S.prov[ev.pid].own !== ev.nid) return [];
  if (ev.key === 'caught') return nid !== ev.nid ? [] : [
    { id: 'deny', label: 'Deny everything', text: 'Sometimes works. Worse against educated people or a second time.' },
    { id: 'apologise', label: 'Apologise and pay', text: 'Takes away their cause for war.', cost: apology(ev) },
    { id: 'own', label: 'Own it', text: 'No excuses. Some at home will cheer.' },
  ];
  if (e.dis && ev.sev >= 2) {
    if (nid === ev.nid) return [
      { id: 'self', label: 'Run the relief yourself', text: 'Repairs start at once and people see it.', cost: scale({ gold: 120, steel: 40 }, ev.sev) },
      { id: 'ask', label: 'Ask the world for help', text: 'Friends may send money. Pride may suffer.' },
      { id: 'leave', label: 'Leave it to the province', text: 'Costs nothing today.' },
    ];
    return [
      { id: 'send', label: `Send aid to ${natName(S, ev.nid)}`, text: 'Warms relations, even with a rival.', cost: scale({ gold: 100 }, ev.sev) },
      { id: 'exploit', label: 'Use the chaos', text: 'Spread stories while they are weak. You may be caught.', cost: { influence: 20 } },
      { id: 'ignore', label: 'Stay out of it', text: 'No cost, no thanks.' },
    ];
  }
  return nid === ev.nid ? e.choices || [] : [];
}

function choose(S, ev, nid, id) {
  const e = BY_KEY[ev.key], ch = choicesFor(S, ev, nid).find(c => c.id === id);
  ev.pending = ev.pending.filter(n => n !== nid);
  if (!ch) return;
  if (ev.key === 'caught') return answerCaught(S, ev, id);
  if (ch.cost) pay(S.nat[nid].res, ch.cost);
  if (!(e.dis && ev.sev >= 2)) return apply(S, ch.fx, { ...ev, hours: 12 });
  const land = ev.pid && S.prov[ev.pid].own === ev.nid ? ev.pid : null, s = ev.sev;
  if (id === 'self' && land) { const p = S.prov[land]; p.dmg = Math.max(0, (p.dmg || 0) - 8 * s); jolt(S, land, 4 * s); }
  if (id === 'leave' && land) jolt(S, land, -3 * s);
  if (id === 'ask') {
    const came = friends(S, nid).filter(o => (S.nat[o].res.gold || 0) >= 120 * s);
    for (const o of came) { res(S, o, 'gold', -60 * s); res(S, nid, 'gold', 60 * s); bump(S, nid, o, 6, 'They helped us'); }
    if (land) jolt(S, land, came.length ? 2 * s : -2 * s);
    St.tell(S, nid, { kind: 'aid', text: came.length ? `Aid has arrived from ${came.map(o => natName(S, o)).join(', ')}.` : 'Nobody answered the call for help.' });
  }
  if (id === 'send') {
    res(S, ev.nid, 'gold', ch.cost.gold);
    res(S, nid, 'influence', 8 * s);
    bump(S, nid, ev.nid, relv(S, nid, ev.nid) < -20 ? 18 : 10, 'Aid after a disaster');
    if (land) jolt(S, land, 2 * s);
  }
  if (id === 'exploit') {
    const r = subvert(S, nid, land || ev.nid, 'propaganda');
    bump(S, nid, ev.nid, -8, 'Made hay from our grief');
    if (r.text) St.tell(S, nid, { kind: 'info', text: r.text });
  }
}

const why = (S, nid, ch) => {
  const lack = ch.cost ? short(S.nat[nid].res, ch.cost) : [];
  return lack.length ? `Not enough ${lack.join(' and ')}` : null;
};
const fallback = (S, ev, nid) => [...choicesFor(S, ev, nid)].reverse().find(c => !c.cost)?.id;

/* ---------- firing ---------- */

export function fire(S, key, at, near = false) {
  const st = state(S), e = BY_KEY[key];
  const x = at ? { nid: at.pid ? S.prov[at.pid].own : undefined, ...at } : place(S, e, near);
  // 'caught' has no script of its own, and a nation may have gone since the caller picked it
  if (!x || !e?.title || [x.nid, x.other].some(n => n && !S.nat[n]) || (x.pid && !S.prov[x.pid])) return null;
  const word = { p: x.pid ? provName(x.pid) : '', n: x.nid ? natName(S, x.nid) : '', o: x.other ? natName(S, x.other) : '', d: disputes(S).find(d => d.id === x.did)?.name || '' };
  const fill = s => s.replace(/\{([pnod])\}/g, (_, k) => word[k]);
  const ev = {
    id: S.nextId++, key, t: S.t, sev: e.sev, title: fill(e.title), text: fill(e.text), pending: [],
    until: S.t + e.hours * H, ...JSON.parse(JSON.stringify(x)),
  };
  const hits = h => x.world || e.at === 'w' || x.nid === h || x.other === h;
  const touches = humans(S).some(hits);
  if (touches && harmful(e) && e.sev >= 2) st.heavyT = S.t + CHAOS.heavyGapH * H;
  apply(S, e.fx, { ...ev, world: e.at === 'w', hours: e.hours });
  st.seen[key] = S.t;
  st.open.push(ev);

  const nids = [ev.nid, ev.other].filter(Boolean);
  const close = h => hits(h) || (!!ev.pid && nearProvs(S, h).has(ev.pid));
  St.addNews(S, { kind: 'event', text: `${ev.title}. ${ev.text}`, ...(ev.pid && { pid: ev.pid }), nids });
  if (e.sev >= 3 || (touches && e.sev >= 2)) chron(S, { kind: 'event', text: e.at === 'r' ? ev.text : ev.title, pid: ev.pid, nids });
  for (const h of humans(S)) if (alive(S, h) && close(h)) {
    st.newsT = S.t;
    if (hits(h)) St.tell(S, h, { kind: e.sev >= 2 ? 'alarm' : 'info', text: `${ev.title}. ${ev.text}`, pid: ev.pid, ref: ev.id });
  }

  // who has a say
  const needs = [];
  if (ev.nid && choicesFor(S, ev, ev.nid).length) needs.push(ev.nid);
  if (e.dis && e.sev >= 2) for (const h of humans(S)) if (ev.nid !== h && alive(S, h) && (close(h) || relv(S, h, ev.nid) <= -40)) needs.push(h);
  for (const n of needs) {
    ev.pending.push(n);
    if (!S.nat[n].ai) { ev.until = Math.max(ev.until, S.t + 12 * H); continue; }
    const open = choicesFor(S, ev, n).filter(c => !why(S, n, c));
    choose(S, ev, n, open.length && rand(S) < 0.6 ? open[0].id : fallback(S, ev, n));
  }
  if (e.dis && e.sev >= 3) for (const o of friends(S, ev.nid)) { // the world rallies round
    if ((S.nat[o].res.gold || 0) < 400) continue;
    res(S, o, 'gold', -100); res(S, ev.nid, 'gold', 100); bump(S, o, ev.nid, 5, 'Aid after a disaster');
  }
  return ev;
}

/* ---------- director ---------- */

function draw(S, { near, big, who }) {
  const st = state(S), protect = S.t < CHAOS.quietH * H || st.heavyT > S.t || collapsing(S);
  const warm = 1 + (S.climate ?? 25) / 100;
  const pool = EVENTS.filter(e => (big ? e.sev === 3 : e.sev < 3)
    && !(near && protect && harmful(e) && e.sev >= 2)
    && !(e.at === 'w' && harmful(e) && e.sev >= 2 && st.heavyT > S.t)
    && !(S.t - (st.seen[e.key] ?? -1e9) < (e.once ? Infinity : (e.sev > 2 ? 12 : e.sev > 1 ? 2 : 0.5) * DAY)));
  for (let tries = 0; tries < 12 && pool.length; tries++) {
    let r = rand(S) * pool.reduce((s, e) => s + e.w * (e.clim ? warm : 1), 0), i = 0;
    while ((r -= pool[i].w * (pool[i].clim ? warm : 1)) > 0 && i < pool.length - 1) i++;
    const e = pool[i], x = place(S, e, near, who);
    const hitsPlayer = x && (isHuman(S, x.nid) || isHuman(S, x.other));
    // a heavy blow chosen by chance must not land on a protected player either
    if (!x || (hitsPlayer && protect && harmful(e) && e.sev >= 2)) { pool.splice(i, 1); continue; }
    return fire(S, e.key, x);
  }
  return null;
}

const collapsing = S => {
  const mine = St.provsOf(S, S.player);
  return mine.length < state(S).start * 0.6 || (mine.length > 0 && mine.reduce((s, q) => s + moodOf(S, q), 0) / mine.length < 35);
};

function director(S) {
  const st = state(S), cfg = CHAOS[S.chaos || 'normal'];
  const early = S.t < CHAOS.quietH * H ? 0.3 : 1, jitter = () => 0.5 + rand(S);
  const lull = S.t - st.newsT > 12 * H ? 1.5 : 1, mercy = collapsing(S) ? 0.6 : 1;
  st.acc += (cfg.world - cfg.near) / 24 * early * jitter();
  st.accN += cfg.near / 24 * early * lull * mercy * jitter();
  if (st.acc >= 1) { st.acc--; draw(S, {}); }
  const up = humans(S).filter(h => alive(S, h)); // trouble next door takes turns between people
  if (st.accN >= 1 && up.length) { st.accN--; st.turn = up.length > 1 ? (st.turn || 0) + 1 : st.turn; draw(S, { near: true, who: up[(st.turn || 0) % up.length] }); }
  if (S.t >= st.big) {
    st.big = S.t + Math.round(cfg.bigDays * DAY * (0.7 + rand(S) * 0.6));
    draw(S, { big: true });
  }
}

export function pendingFor(S, nid) {
  return (S.ev?.open || []).filter(ev => ev.pending.includes(nid) && choicesFor(S, ev, nid).length).map(ev => ({
    id: ev.id, key: ev.key, title: ev.title, text: ev.text, pid: ev.pid, until: ev.until, sev: ev.sev,
    choices: choicesFor(S, ev, nid).map(c => ({ id: c.id, label: c.label, text: c.cost ? `${c.text} (${Object.entries(c.cost).map(([k, v]) => `${v} ${k}`).join(', ')})` : c.text, why: why(S, nid, c) })),
  }));
}

export const checks = {
  eventChoice(S, nid, { id, choice }) {
    const ev = S.ev?.open.find(e => e.id === id);
    if (!ev || !ev.pending.includes(nid)) return 'That moment has passed';
    const ch = choicesFor(S, ev, nid).find(c => c.id === choice);
    return ch ? why(S, nid, ch) : 'Unknown choice';
  },
  setChaos: (S, nid, { level }) => ['calm', 'normal', 'wild'].includes(level) ? (nid === S.player ? null : 'Only the player sets this') : 'Choose calm, normal or wild',
};
export const actions = {
  eventChoice(S, nid, { id, choice }) { choose(S, S.ev.open.find(e => e.id === id), nid, choice); return {}; },
  setChaos(S, nid, { level }) { S.chaos = level; return {}; },
};

export function tick(S) {
  const st = state(S);
  for (let i = st.open.length - 1; i >= 0; i--) {
    const ev = st.open[i];
    const gone = (ev.nid && !alive(S, ev.nid)) || (ev.other && !alive(S, ev.other));
    if (!gone && ev.until > S.t) continue;
    if (!gone) for (const n of [...ev.pending]) if (alive(S, n)) choose(S, ev, n, fallback(S, ev, n));
    if (ev.pid && S.prov[ev.pid]?.hit?.until <= S.t) delete S.prov[ev.pid].hit;
    st.open.splice(i, 1);
  }
  if (S.t % H === 0) {
    director(S);
    watch(S, st);
  }
}
