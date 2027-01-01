// Trade with everybody, agreements with haggling, sanctions.
import { humans, isHuman } from '../core/util.js';

import { addNews, tell } from '../core/state.js';
import { H, UNITS } from '../core/config.js';
import { TRADE, WORTH } from './geo_config.js';
import { ensure, size, neighbours, distKm, relevant, isRelevant, score, atWar, adjust, allied, makeDemand, isGreat, link, hostile, between, dependence, gross } from './geo.js';
import * as passages from './passages.js';
import * as mood from './unrest.js';

const name = (S, n) => S.nat[n]?.name || n;
// gold per hour two countries would trade from size, distance and what each sells. No politics.
export function grossValue(S, a, b) {
  const A = S.nat[a], B = S.nat[b];
  if (a === b || !A?.alive || !B?.alive) return 0;
  const hit = (x, y) => { let n = 0; for (const r of x.exports || []) if (y.imports?.includes(r)) n++; return Math.min(3, n); };
  const comp = 0.7 + 0.25 * (hit(A, B) + hit(B, A));
  const near = neighbours(S, a).has(b) ? TRADE.border : 1;
  return TRADE.k * size(S, a) * size(S, b) * comp * near / (1 + distKm(S, a, b) / TRADE.kmHalf);
}
const pairOf = (x, a, b) => (x.a === a && x.b === b) || (x.a === b && x.b === a);
const freeDeal = (S, a, b) => between(S.deals, a, b).some(d => d.kind === 'free');
const freeBloc = (S, a, b) => (S.nat[a].blocs || []).some(id => S.blocs[id]?.rules.freeTrade && S.nat[b].blocs?.includes(id));
export function sanctionLevel(S, a, b) {
  let l = 0;
  for (const s of between(S.sanctions, a, b)) if (s.lvl > l) l = s.lvl;
  return l;
}
// a friend of the target who does not sanction it lets goods leak through
const smuggler = (S, by, on) => (S.ties[on] || []).find(f => f !== by && S.nat[f]?.alive && score(S, f, on) >= 40 && !S.sanctions.some(s => s.by === f && s.on === on));
export function tradeValue(S, a, b, lvl) {
  ensure(S);
  const g = gross(S, a, b);
  if (!g || atWar(S, a, b)) return 0;
  lvl ??= sanctionLevel(S, a, b);
  let v = g * (1 + score(S, a, b) / 200);
  if (freeDeal(S, a, b)) v *= TRADE.free;
  if (freeBloc(S, a, b)) v *= TRADE.bloc;
  let m = TRADE.mult[lvl];
  if (lvl >= 2) {
    const s = between(S.sanctions, a, b).find(x => x.lvl === lvl);
    if (s && smuggler(S, s.by, s.on)) m = Math.max(m, TRADE.smuggle);
  }
  return Math.round(v * m * 10) / 10;
}
export function tradeLines(S, nid, among = relevant(S, nid)) {
  ensure(S);
  const out = [];
  for (const b of among) {
    const v = tradeValue(S, nid, b);
    const lvl = sanctionLevel(S, nid, b);
    if (v < 0.5 && !lvl) continue;
    const why = lvl ? ['', 'Cut by tariffs', 'Cut by a trade embargo', 'Stopped by full sanctions'][lvl] : freeDeal(S, nid, b) ? 'Free trade agreement' : freeBloc(S, nid, b) ? 'Shared market' : neighbours(S, nid).has(b) ? 'Neighbours' : 'Ordinary trade';
    out.push({ nid: b, value: v, why });
  }
  return out.sort((x, y) => y.value - x.value || (x.nid < y.nid ? -1 : 1));
}
// gold per hour: only your biggest partners count
// only the natural partners are weighed: politics moves a figure, it does not turn a stranger into a top customer
const natural = (S, nid) => relevant(S, nid).map(b => [b, gross(S, nid, b)]).sort((x, y) => y[1] - x[1]).slice(0, TRADE.natural).map(x => x[0]);
// the same sum as over tradeLines, without writing out the reasons
export function tradeIncome(S, nid) {
  ensure(S);
  const values = [];
  for (const b of natural(S, nid)) { const v = tradeValue(S, nid, b); if (v >= 0.5 || sanctionLevel(S, nid, b)) values.push(v); }
  values.sort((x, y) => y - x);
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i] * (i < TRADE.partners ? 1 : TRADE.minor);
  return Math.round(s * passages.tradeFactor(S, nid) * 10) / 10;
}

// ---- sanctions ----
export function sanctionDamage(S, by, on, lvl) {
  const now = sanctionLevel(S, by, on);
  const before = tradeValue(S, by, on, now), after = tradeValue(S, by, on, Math.max(now, lvl));
  const lost = Math.round((before - after) * 10) / 10;
  const share = n => { const t = tradeIncome(S, n); return t ? Math.min(100, Math.round((lost / t) * 100)) : 0; };
  const leak = lvl >= 2 ? smuggler(S, by, on) || null : null;
  const targetPct = share(on), senderPct = share(by);
  return { perHour: lost, targetPct, senderPct, smuggler: leak,
    text: lost <= 0 ? 'There is no trade between you left to cut.' : `Both sides lose ${lost} gold per hour. That is ${targetPct}% of their trade and ${senderPct}% of the sender's.${leak ? ` Some goods will leak through ${name(S, leak)}.` : ''}` };
}
export function setSanction(S, by, on, lvl, why) {
  ensure(S);
  if (by === on || !S.nat[by]?.alive || !S.nat[on]?.alive) return;
  const s = S.sanctions.find(x => x.by === by && x.on === on);
  if (s && s.lvl >= lvl) return;
  if (s) Object.assign(s, { lvl, why, t: S.t }); else S.sanctions.push({ id: S.nextId++, by, on, lvl, t: S.t, why });
  if (lvl >= 2) cutDeals(S, by, on);
  const t = S.nat[on];
  if (lvl === 3 && !(t.frozeT > S.t)) { // assets frozen, not again every time the same sanctions are lifted and put back
    t.res.gold = Math.round(t.res.gold * 0.9);
    t.frozeT = S.t + 72 * H;
  }
  tell(S, on, { kind: 'diplo', text: `${name(S, by)} put ${['', 'tariffs', 'a trade embargo', 'full sanctions'][lvl]} on you over ${why || 'a quarrel'}.` });
}
export function removeSanction(S, by, on) {
  if (!S.sanctions.some(x => x.by === by && x.on === on)) return false;
  S.sanctions = S.sanctions.filter(x => x.by !== by || x.on !== on);
  tell(S, on, { kind: 'diplo', text: `${name(S, by)} lifted its sanctions on you.` });
  return true;
}

// ---- agreements ----
export function cutDeals(S, a, b) { if (between(S.deals, a, b).length) S.deals = S.deals.filter(d => !pairOf(d, a, b)); }
export const KINDS = { free: 'free trade', goods: 'goods contract', arms: 'arms sale', transit: 'transit', aid: 'development aid', basing: 'basing', relief: 'disaster relief', climate: 'climate' };
const HOURLY = { goods: 1, aid: 1 };
const DAYS = { goods: 3, aid: 3, arms: 1, relief: 1, climate: 10 };
// a may move troops through b
export const hasTransit = (S, a, b) => allied(S, a, b) || S.puppets?.[b] === a ||
  (S.deals || []).some(d => (d.kind === 'transit' && pairOf(d, a, b)) || (d.kind === 'basing' && d.a === b && d.b === a));
export const worth = o => Object.entries(o || {}).reduce((s, [k, v]) => s + v * (WORTH[k] ?? (UNITS[k] ? Object.entries(UNITS[k].cost).reduce((t, [r, n]) => t + n * WORTH[r], 0) : 0)), 0);
const stock = (S, nid, o) => {
  for (const k in o) {
    if (UNITS[k]) { const c = S.nat[nid].cap; if (!c || !(S.prov[c].units[k] >= o[k])) return `${name(S, nid)} does not have ${o[k]} ${UNITS[k].name} at its capital.`; }
    else if (!(S.nat[nid].res[k] >= o[k])) return `${name(S, nid)} does not have ${o[k]} ${k}.`;
  }
  return null;
};
const move = (S, from, to, o) => {
  for (const k in o) {
    if (UNITS[k]) { S.prov[S.nat[from].cap].units[k] -= o[k]; S.prov[S.nat[to].cap].units[k] += o[k]; }
    else { S.nat[from].res[k] -= o[k]; S.nat[to].res[k] = (S.nat[to].res[k] || 0) + o[k]; }
  }
};
const scale = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.max(1, Math.ceil(v * f))]));
// judged from `to`'s side. give is what `from` hands over, get is what it wants back.
export function dealEval(S, from, to, kind, give = {}, get = {}) {
  ensure(S);
  const no = why => ({ yes: false, why, counter: null }), yes = why => ({ yes: true, why, counter: null });
  if (kind === 'relief') return yes('Help in a bad hour is never refused.');
  if (!isRelevant(S, from, to)) return no('We are too far apart for this to be worth it.');
  if (atWar(S, from, to)) return no('We are at war.');
  if (sanctionLevel(S, from, to) >= 2) return no('Sanctions stand between us. Lift them first.');
  const rel = score(S, from, to) - (mood.meddler?.(S, from) ? 15 : 0); // a known meddler is dealt with warily
  if (rel < -50) return no('We do not trust you.');
  const great = isGreat(S, from) ? 5 : 0;
  if (kind === 'free') {
    if (rel + great < -10) return no('Relations are too cold.');
    return grossValue(S, from, to) < 0.3 ? no('There is too little to trade.') : yes('It is good for business.');
  }
  if (kind === 'climate') return rel > -30 ? yes('The air does not stop at borders.') : no('We will not be lectured by you.');
  if (kind === 'transit') return rel + great >= 35 || worth(give) >= 600 * Math.max(1, (70 - rel) / 20) ? yes('You may pass.') : no('We do not let strangers march through our land.');
  if (kind === 'aid') return rel > -40 ? yes('Help is welcome.') : no('We will not take your money.');
  let ask = worth(get);
  if (kind === 'basing') ask += Math.max(0, 50 - rel) * 30; // the price of hosting foreign troops
  else ask *= 1.1 - rel / 500 + (kind === 'arms' ? 0.2 : 0);
  if (kind === 'arms' && rel < 10) return no('We only sell weapons to friends.');
  const offer = worth(give);
  if (offer >= ask && offer + ask > 0) return yes(rel > 30 ? 'A fair deal between friends.' : 'The price is right.');
  if (offer >= ask * 0.6 && offer > 0) return { yes: false, why: 'Close. Raise your offer a little.', counter: { give: scale(give, (ask / offer) * 1.02), get } };
  return no(offer ? 'That is nowhere near enough.' : 'You are offering nothing.');
}
export function addDeal(S, a, b, kind, give = {}, get = {}, endT) {
  // these kinds are about a promise: nothing is taken (the screen may still hold amounts typed for another kind)
  if (kind === 'free' || kind === 'climate') give = get = {};
  if (kind === 'transit') get = {};
  if (!HOURLY[kind]) {
    if (stock(S, a, give) || stock(S, b, get) || (kind === 'arms' && (!S.nat[a].cap || !S.nat[b].cap))) return null;
    move(S, a, b, give); move(S, b, a, get); // one-off payment
  }
  S.deals = S.deals.filter(d => !(d.kind === kind && d.a === a && d.b === b));
  const d = { id: S.nextId++, a, b, kind, give: { ...give }, get: { ...get }, t: S.t, endT: endT ?? (DAYS[kind] ? S.t + DAYS[kind] * 24 * H : null) };
  S.deals.push(d);
  link(S, a, b);
  adjust(S, a, b, kind === 'relief' ? 10 + Math.min(10, worth(give) / 200) : 5, 'deal', kind === 'relief' ? `${name(S, a)} helped after a disaster` : `We signed a ${KINDS[kind]} agreement`);
  return d;
}

const cleanBag = o => o === undefined || (!!o && typeof o === 'object' && Object.entries(o).every(([k, v]) => (Object.hasOwn(WORTH, k) || Object.hasOwn(UNITS, k)) && Number.isInteger(v) && v >= 0 && v <= 1e6));
export const checks = {
  // propose{to, kind:'free'|'goods'|'arms'|'transit'|'aid'|'basing'|'relief'|'climate', give:{res or unit:n}, get:{...}}  give = you hand over, get = you receive.
  // goods and aid repeat every hour for 72 hours; the rest happen once. relief is disaster aid, always accepted.
  propose: (S, nid, { to, kind, give, get }) => {
    ensure(S);
    if (to === nid || !S.nat[to]?.alive) return 'Pick another country.';
    if (!Object.hasOwn(KINDS, kind)) return 'Pick a kind of agreement.';
    if (!cleanBag(give) || !cleanBag(get)) return 'Those amounts make no sense.';
    if (kind === 'free' || kind === 'climate') return between(S.deals, nid, to).some(d => d.kind === kind) ? 'You already have that agreement.' : S.demands.some(d => d.from === nid && d.to === to && d.state === 'open') ? 'They have not answered your last message.' : null;
    if (kind === 'transit' && worth(get)) return 'Passage is all you get for it. Clear "You get".';
    if (kind !== 'arms' && [...Object.keys(give || {}), ...Object.keys(get || {})].some(k => UNITS[k])) return 'Only an arms sale can move troops.';
    if ((kind === 'goods' || kind === 'aid' || kind === 'relief') && !worth(give) && !worth(get)) return 'Name what changes hands.';
    if ((kind === 'relief' || kind === 'aid') && worth(get)) return 'Aid asks for nothing in return.';
    if (between(S.deals, nid, to).some(d => d.kind === kind)) return 'You already have that agreement.';
    if (S.demands.some(d => d.from === nid && d.to === to && d.state === 'open')) return 'They have not answered your last message.';
    return stock(S, nid, give || {});
  },
  // cancelDeal{id}
  cancelDeal: (S, nid, { id }) => {
    const d = S.deals?.find(d => d.id === id && (d.a === nid || d.b === nid));
    // relief is already delivered; cancelling it only to send it again farmed goodwill
    return !d ? 'That agreement is gone.' : d.kind === 'relief' ? 'That help has already arrived.' : null;
  },
  // sanction{on, lvl:1|2|3}
  sanction: (S, nid, { on, lvl }) => {
    ensure(S);
    if (on === nid || !S.nat[on]?.alive) return 'Pick another country.';
    if (![1, 2, 3].includes(lvl)) return 'Pick a level from 1 to 3.';
    if (S.sanctions.some(s => s.by === nid && s.on === on && s.lvl === lvl)) return 'That is already in force.';
    return null;
  },
  // liftSanction{on}
  liftSanction: (S, nid, { on }) => (S.sanctions?.some(s => s.by === nid && s.on === on) ? null : 'You have no sanctions on them.'),
};
export const actions = {
  propose(S, nid, { to, kind, give = {}, get = {} }) {
    if (kind === 'free' || kind === 'climate') give = get = {};
    if (isHuman(S, to) && kind !== 'relief') return { accepted: false, pending: makeDemand(S, nid, to, { type: 'deal', kind, give, get }).id };
    const e = dealEval(S, nid, to, kind, give, get);
    const lack = e.yes && stock(S, to, get);
    if (!e.yes || lack) return { accepted: false, why: lack || e.why, counter: lack ? null : e.counter };
    const d = addDeal(S, nid, to, kind, give, get);
    tell(S, nid, { kind: 'diplo', text: `${name(S, to)} agreed. ${e.why}` });
    if (kind === 'relief') { tell(S, to, { kind: 'diplo', text: `${name(S, nid)} sent you disaster aid.` }); addNews(S, { kind: 'diplo', text: `${name(S, nid)} sent disaster aid to ${name(S, to)}.`, nids: [nid, to] }); }
    return { accepted: true, why: e.why, id: d?.id };
  },
  cancelDeal(S, nid, { id }) {
    const d = S.deals.find(x => x.id === id), o = d.a === nid ? d.b : d.a;
    S.deals = S.deals.filter(x => x !== d);
    adjust(S, nid, o, -8, 'deal', `${name(S, nid)} cancelled an agreement`);
    tell(S, o, { kind: 'diplo', text: `${name(S, nid)} cancelled the ${KINDS[d.kind]} agreement.` });
    return {};
  },
  sanction(S, nid, { on, lvl }) {
    const s = S.sanctions.find(x => x.by === nid && x.on === on);
    if (s && s.lvl > lvl) { s.lvl = lvl; return {}; }
    hostile(S, nid, on, 'sanction', { pid: String(lvl) });
    setSanction(S, nid, on, lvl, 'a quarrel');
    adjust(S, nid, on, -6 * lvl, 'sanction', `${name(S, nid)} put sanctions on ${name(S, on)}`);
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} put sanctions on ${name(S, on)}.`, nids: [nid, on] });
    return {};
  },
  liftSanction(S, nid, { on }) {
    removeSanction(S, nid, on);
    adjust(S, nid, on, 6, 'sanction', `${name(S, nid)} lifted sanctions`);
    return {};
  },
};

// Goods and aid change hands ten minutes at a time, both directions in the same instant, so that exactly what
// one side sends the other receives; if either cannot pay, nothing moves.
const SLICE = 10;
const part = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * SLICE / H]));
const flowing = (S, d) => HOURLY[d.kind] && (d.endT == null || S.t <= d.endT) && S.nat[d.a]?.alive && S.nat[d.b]?.alive &&
  !atWar(S, d.a, d.b) && !stock(S, d.a, part(d.give)) && !stock(S, d.b, part(d.get));
// per hour, for the income figures; economy.js shows it but does not pay it a second time
export function dealFlow(S, nid) {
  const out = {};
  for (const d of S.deals || []) {
    if ((d.a !== nid && d.b !== nid) || !flowing(S, d)) continue;
    const [gives, gets] = d.a === nid ? [d.give, d.get] : [d.get, d.give];
    for (const k in gives) out[k] = (out[k] || 0) - gives[k];
    for (const k in gets) out[k] = (out[k] || 0) + gets[k];
  }
  return out;
}

// trade is redone for every nation every four hours, a few each minute, and for the player every hour
export function tick(S) {
  ensure(S);
  for (const d of S.deals) if (S.t > d.t && (S.t - d.t) % SLICE === 0 && flowing(S, d)) { move(S, d.a, d.b, part(d.give)); move(S, d.b, d.a, part(d.get)); }
  const due = [];
  for (let i = S.t % (4 * H); i < S.order.length; i += 4 * H) due.push(S.order[i]);
  if (S.t % H === 1) for (const h of humans(S)) if (!due.includes(h)) due.push(h);
  for (const nid of due) {
    const n = S.nat[nid];
    if (!n?.alive) continue;
    // per hour; the economy pays it out. Toll money and sea lane losses come from passages.
    const inc = { gold: tradeIncome(S, nid) + passages.tollIncome(S, nid) };
    const lost = passages.oilLoss(S, nid);
    if (lost) inc.oil = -lost;
    for (const d of S.deals) if (d.kind === 'aid' && d.a === nid && flowing(S, d)) adjust(S, d.a, d.b, 0.6, 'aid', 'Aid keeps arriving');
    n.tradeInc = inc;
    // stale sanctions fade once the cause is gone
    if (!isHuman(S, nid)) {
      // sanctions imposed during play lapse after three days unless there is still a war or a menace
      const s = S.sanctions.find(s => s.by === nid && s.t > 0 && S.t - s.t > 72 * H && !atWar(S, nid, s.on) && (S.nat[s.on]?.threat || 0) < 40);
      if (s) removeSanction(S, nid, s.on);
    }
  }
}
