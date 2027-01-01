// Straits and canals: who controls them, open, toll or closed, and what that does.
import { isHuman } from '../core/util.js';

import { P } from '../map/data.js';
import { addNews, tell } from '../core/state.js';
import { H } from '../core/config.js';
import { chance } from '../core/rng.js';
import { ensure, score, adjust, atWar, allied, relevant, isGreat, hostile, leverage, makeDemand } from './geo.js';

const name = (S, n) => S.nat[n]?.name || n;
const alive = (S, n) => !!S.nat[n]?.alive;
const MODES = ['open', 'toll', 'closed'];
const CHANGE = H, AGAIN = 6 * H;

export function seedPassages(S, list = []) {
  S.passDef = []; S.pass = {};
  for (const d of list) {
    const prov = (d.prov || []).filter(p => S.prov[p]);
    if (!prov.length) continue;
    S.passDef.push({ id: d.id, name: d.name, prov, alt: d.alt || '', share: d.share || 0, oil: d.oil || 0, holder: d.holder || d.claim || null, links: d.links || [] });
    const st = d.start || {};
    S.pass[d.id] = { mode: MODES.includes(st.mode) ? st.mode : 'open', toll: st.toll || 0, banned: (st.banned || []).filter(n => S.nat[n]), t: -AGAIN, next: null };
  }
}
const def = (S, id) => S.passDef?.find(d => d.id === id);
const holderOf = (S, d) => {
  let best = null;
  for (const p of d.prov) {
    const o = S.prov[p].own;
    if (o === d.holder && o) return o;
    if (o && (!best || (S.nat[o]?.pow || 0) > (S.nat[best]?.pow || 0))) best = o;
  }
  return best;
};
// {nid, contested}: whoever holds the shore; with two shores the named claim, else the stronger
export function control(S, id) {
  const d = def(S, id);
  if (!d) return { nid: null, contested: false };
  const nid = holderOf(S, d);
  const invaded = d.prov.some(p => Object.keys(S.prov[p].guests || {}).some(g => nid && atWar(S, g, nid)) || Object.values(S.battles || {}).some(b => b.pid === p));
  return { nid, contested: invaded || (nid !== d.holder && d.prov.some(p => S.prov[p].own !== nid)) };
}
export const passagesOf = (S, nid) => (S.passDef || []).filter(d => holderOf(S, d) === nid).map(d => d.id);
// banned countries cannot pass at all, under a toll or a closure; a closure with an empty list is closed to all
const shut = (st, nid) => (st.mode === 'closed' && (!st.banned.length || st.banned.includes(nid))) || (st.mode === 'toll' && st.banned.includes(nid));
const freeRider = (S, holder, nid) => nid === holder || allied(S, holder, nid) || (S.nat[holder]?.blocs || []).some(b => S.blocs[b]?.rules.freeTrade && S.blocs[b].members.includes(nid));
// Which voyages go through which water, by real geography.
// cross: sea links of the map that run through it. lanes: long voyages the map lacks, which exist only through it.
// inside: coasts that are shut in behind it, so fleets cannot slip out along the shore either.
// shortcut: hand kept for the map's province ids; add to it when map.json gains sea links.
const GULF = ['KWT', 'IRQ_BS', 'IRN_KZ', 'SAU_EP', 'QAT', 'BHR', 'ARE', 'IRN_HZ'];
const BLACK = ['ROU_BU', 'BGR', 'UKR_OD', 'UKR_DN', 'UKR_DB', 'RUS_CR', 'RUS_SOU', 'GEO', 'GEO_AB', 'TUR_BS'];
const RED = ['SAU_HJ', 'SDN_KH', 'ERI', 'YEM_SA'];
export const WATERS = {
  hormuz: { cross: ['IRN_HZ OMN'], inside: GULF },
  bosphorus: { lanes: ['BGR GRC', 'BGR TUR_EG', 'ROU_BU GRC', 'RUS_CR GRC', 'UKR_OD TUR_EG', 'TUR_BS TUR_EG'], inside: BLACK },
  suez: { cross: ['EGY_SZ SAU_HJ', 'PSE_GZ SAU_HJ'] },
  mandeb: { cross: ['DJI YEM_SA'], lanes: ['SAU_HJ SOM_SL', 'ERI SOM_SL', 'SAU_HJ OMN'], inside: RED },
  malacca: { cross: ['IDN_SM MYS_MA', 'IDN_SM SGP', 'IDN_SM THA_BK'] },
  gibraltar: { cross: ['ESP_SO MAR_RB', 'DZA_AL MAR_RB'] },
  danish: { cross: ['DNK_HO NLD', 'DNK_HO NOR_OS'], inside: ['EST', 'LVA', 'LTU', 'POL_WE', 'RUS_KGD', 'SWE_ST', 'FIN_HE', 'DEU_BE'] },
  dover: { cross: ['FRA_NE GBR_LO'] },
  taiwan: { cross: ['CHN_ZJ TWN'] },
  panama: { cross: ['COL_NO PAN', 'NIC PAN'] },
};
export const LANES = Object.values(WATERS).flatMap(w => w.lanes || []).map(l => l.split(' '));
export function crosses(d, a, b) {
  const w = WATERS[d.id], has = list => list?.some(l => l === `${a} ${b}` || l === `${b} ${a}`);
  return has(w?.cross) || has(w?.lanes) || !!d.links?.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
// a passage shut to nid that lies between the two coasts
export function shutBetween(S, nid, a, b) {
  return (S.passDef || []).find(d => { const inside = WATERS[d.id]?.inside; return inside && inside.includes(a) !== inside.includes(b) && !passageOpen(S, nid, d.id); }) || null;
}
// may nid's ships pass? x is a passage id, a province id, or a sea link [pidA, pidB]
export function passageOpen(S, nid, x) {
  for (const d of S.passDef || []) {
    const st = S.pass[d.id];
    if (st.mode === 'open') continue;
    const hit = Array.isArray(x) ? crosses(d, x[0], x[1]) : x === d.id || d.prov.includes(x);
    if (!hit || !shut(st, nid)) continue;
    const holder = holderOf(S, d);
    if (holder && holder !== nid) return false;
  }
  return true;
}
// how much of nid's sea trade goes this way (0..0.5)
export function exposure(S, nid, id) {
  const d = def(S, id), here = P[d?.prov[0]]?.reg;
  return d ? Math.min(0.5, d.share * (here && P[S.nat[nid]?.cap]?.reg === here ? 2 : 1)) : 0;
}
export function tradeFactor(S, nid) {
  let f = 1;
  for (const d of S.passDef || []) {
    const st = S.pass[d.id];
    if (st.mode === 'open') continue;
    const holder = holderOf(S, d);
    if (!holder) continue;
    if (nid === holder) f -= d.share * (st.mode === 'closed' ? 0.3 : st.toll / 200);
    else if (shut(st, nid)) f -= exposure(S, nid, d.id);
    else if (st.mode === 'toll' && !freeRider(S, holder, nid)) f -= exposure(S, nid, d.id) * st.toll / 60;
  }
  return Math.max(0.3, Math.round(f * 1000) / 1000);
}
export function oilLoss(S, nid) {
  if (!S.nat[nid]?.imports?.includes('oil')) return 0;
  let v = 0;
  for (const d of S.passDef || []) if (shut(S.pass[d.id], nid) && holderOf(S, d) !== nid) v += exposure(S, nid, d.id) * d.oil * 60;
  return Math.round(v * 10) / 10;
}
// gold per hour from a toll: higher tolls drive ships away
export const tollGold = (share, toll) => Math.round(3000 * share * (toll / 100) * (1 - toll / 45));
export function tollIncome(S, nid) {
  let v = 0;
  for (const d of S.passDef || []) if (S.pass[d.id].mode === 'toll' && holderOf(S, d) === nid && !control(S, d.id).contested) v += tollGold(d.share, S.pass[d.id].toll);
  return v;
}

const bannedList = (S, nid, args) => (args.mode !== 'open' ? (args.banned || []).filter(n => alive(S, n) && n !== nid) : []);
// who is hurt, and so what kind of hostile act this is. Shared by the forecast and the real thing.
export function judge(S, nid, { id, mode, toll = 0, banned }) {
  const d = def(S, id);
  if (!d || mode === 'open') return { on: null };
  const st = { mode, toll, banned: bannedList(S, nid, { mode, banned }) };
  const hurt = relevant(S, nid).filter(n => shut(st, n) || (st.mode === 'toll' && !freeRider(S, nid, n)));
  if (!hurt.length) return { on: null };
  const weight = n => (S.nat[n].pow || 0.1) * exposure(S, n, id) * (score(S, nid, n) < 30 ? 1 : 0.3) + (st.banned.includes(n) ? 1000 : 0);
  const on = hurt.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  const enemiesOnly = st.mode === 'closed' && st.banned.length && st.banned.every(n => atWar(S, nid, n));
  // closing to an enemy in wartime is fair: only the enemy and its friends mind
  const only = enemiesOnly ? o => st.banned.includes(o) || score(S, o, on) >= 20 : st.mode === 'closed' && st.banned.length ? null : o => st.banned.includes(o) || (exposure(S, o, id) >= 0.04 && !freeRider(S, nid, o));
  return { on, kind: mode === 'toll' ? 'toll' : 'passage', only };
}
export function preview(S, nid, { id, mode, toll = 0 }) {
  const d = def(S, id), income = mode === 'toll' ? tollGold(d?.share || 0, toll) : 0;
  return { perHour: income, alt: d?.alt, text: mode === 'toll' ? `About ${income} gold per hour. Ships take other routes as the toll rises.` :
    mode === 'closed' ? `Nobody on the list can pass. ${d?.alt || ''} Your own trade suffers too.` : 'Ships pass freely.' };
}
function apply(S, id) {
  const st = S.pass[id], d = def(S, id), { nid } = control(S, id), n = st.next;
  st.next = null;
  if (!nid || n.by !== nid) return;
  const sea = judge(S, nid, { id, ...n });
  Object.assign(st, { mode: n.mode, toll: n.toll, banned: n.banned });
  const text = `${name(S, nid)} ${n.mode === 'closed' ? `closed ${d.name}${n.banned.length ? ` to ${n.banned.map(x => name(S, x)).join(', ')}` : ''}` : n.mode === 'toll' ? `put a ${n.toll}% toll on ${d.name}${n.banned.length ? ` and barred ${n.banned.map(x => name(S, x)).join(', ')}` : ''}` : `opened ${d.name} to all`}.`;
  addNews(S, { kind: 'diplo', text, pid: d.prov[0], nids: [nid, ...n.banned] });
  for (const x of n.banned) tell(S, x, { kind: 'diplo', text });
  if (n.mode === 'open') { for (const x of relevant(S, nid)) if (exposure(S, x, id) >= 0.04) adjust(S, x, nid, 3, 'passage', `${d.name} is open again`); return; }
  if (!sea.on) return;
  hostile(S, nid, sea.on, sea.kind, { pid: id + S.t, only: sea.only });
  // a much stronger power with ships at stake comes to the door
  const big = relevant(S, nid).filter(x => !isHuman(S, x) && isGreat(S, x) && !atWar(S, x, nid) && score(S, x, nid) < 30 && (shut(st, x) || n.toll >= 15) && leverage(S, x, nid) >= 2.2)
    .sort((a, b) => S.nat[b].pow - S.nat[a].pow)[0];
  if (big && !S.demands.some(q => q.from === big && q.to === nid && (q.state === 'open' || q.state === 'ladder'))) makeDemand(S, big, nid, { type: 'openPassage', id, name: d.name });
}
// used when the holder gives in to a demand
export function force(S, id) {
  if (S.pass?.[id]) Object.assign(S.pass[id], { mode: 'open', toll: 0, banned: [], next: null, t: S.t });
}
function set(S, nid, id, mode, toll, banned) {
  Object.assign(S.pass[id], { t: S.t, next: { by: nid, mode, toll: mode === 'toll' ? toll : 0, banned, at: S.t + CHANGE } });
}

// idempotent within a minute
export function tick(S) {
  if (!S.passDef?.length || S.passT === S.t) return;
  S.passT = S.t;
  ensure(S);
  for (const d of S.passDef) if (S.pass[d.id].next && S.t >= S.pass[d.id].next.at) apply(S, d.id);
  if (S.t % H !== 11) return;
  for (const d of S.passDef) {
    const st = S.pass[d.id], { nid } = control(S, d.id);
    if (st.mode === 'closed' && d.oil && S.market?.price) S.market.price.oil = Math.max(S.market.price.oil, Math.min(12, Math.round(S.market.price.oil * (1 + d.oil * 0.04) * 1000) / 1000));
    if (!nid || isHuman(S, nid) || st.next || S.t - st.t < AGAIN || !alive(S, nid)) continue;
    const n = S.nat[nid];
    const foes = S.wars.filter(w => w.a === nid || w.b === nid).map(w => (w.a === nid ? w.b : w.a)).filter(x => exposure(S, x, d.id) >= 0.04);
    const trader = n.gov === 'democracy';
    if (foes.length && st.mode !== 'closed') { if (chance(S, 0.15)) set(S, nid, d.id, 'closed', 0, foes); }
    else if (!foes.length && st.mode === 'closed' && st.t >= 0) set(S, nid, d.id, 'open', 0, []);
    else if (st.mode === 'open' && !trader && n.res.gold < 500 && chance(S, 0.02)) set(S, nid, d.id, 'toll', 10, []);
    else if (st.mode === 'toll' && st.t >= 0 && trader && chance(S, 0.05)) set(S, nid, d.id, 'open', 0, []);
  }
}

export const checks = {
  // setPassage{id, mode:'open'|'toll'|'closed', toll:0..30, banned:[nid]} banned cannot pass under toll or closure; closed with none = closed to all
  setPassage: (S, nid, { id, mode, toll = 0, banned = [] }) => {
    if (!def(S, id)) return 'There is no such sea lane.';
    const c = control(S, id);
    if (c.nid !== nid) return 'You do not control it.';
    if (c.contested) return 'It is contested. Drive the enemy off first.';
    if (!MODES.includes(mode)) return 'Choose open, toll or closed.';
    if (mode === 'toll' && !(Number.isInteger(toll) && toll >= 1 && toll <= 30)) return 'Set a toll from 1 to 30 percent.';
    if (!Array.isArray(banned) || banned.some(n => !alive(S, n) || n === nid)) return 'That list of countries is not right.';
    const st = S.pass[id];
    if (st.next) return 'Your last order is still being carried out.';
    if (S.t - st.t < AGAIN) return 'You can change it again in a few hours.';
    return st.mode === mode && st.toll === (mode === 'toll' ? toll : 0) && st.banned.join() === bannedList(S, nid, { mode, banned }).join() ? 'That is already so.' : null;
  },
};
export const actions = {
  setPassage(S, nid, { id, mode, toll = 0, banned = [] }) {
    set(S, nid, id, mode, toll, bannedList(S, nid, { mode, banned }));
    return { at: S.pass[id].next.at };
  },
};
