import { MARKET, LOAN, TRADABLE, H } from '../core/config.js';
import { provsOf } from '../core/state.js';
import { clamp } from '../core/util.js';
import { fx } from './research.js';
import { caps } from './economy.js';

const BOUND = 4, MAX_ORDER = 0.2;

// units of a resource that move its price by a factor of e; grows with the world economy
export const depth = (S, res) => Math.max(2000, 0.5 * S.market.depth / MARKET.base[res]);
export const maxOrder = (S, res) => Math.floor(MAX_ORDER * depth(S, res));
export function feeRate(S, nid) {
  let lv = 0;
  for (const id of provsOf(S, nid)) lv += S.prov[id].b.market;
  return Math.max(MARKET.minFee, (MARKET.fee - MARKET.feePerLevel * lv) * (1 + fx(S, nid, 'fee')));
}

// Price follows p*e^(n/D), so splitting an order changes nothing and buying back costs what selling earned, before fees.
export function quote(S, nid, res, n, side) {
  const D = depth(S, res), p = S.market.price[res], rate = feeRate(S, nid);
  const raw = side === 'buy' ? p * D * Math.expm1(n / D) : -p * D * Math.expm1(-n / D);
  const total = side === 'buy' ? Math.ceil(raw * (1 + rate)) : Math.floor(raw * (1 - rate));
  return { total, avg: n ? total / n : 0, fee: Math.round(Math.abs(total - raw)), rate };
}

export const owed = (S, nid) => { const d = S.nat[nid].debt; return d ? Math.ceil(d.amt + d.due - 1e-6) : 0; };
export const interest = (S, nid) => { const d = S.nat[nid].debt; return d ? (d.amt + d.due) * d.rate / 24 : 0; }; // per hour
export const loanLimit = (S, nid) => Math.max(0, Math.floor(S.nat[nid].outAvg * 12) - owed(S, nid));

export const actions = {
  trade(S, nid, { res, n, side }) {
    const q = quote(S, nid, res, n, side), r = S.nat[nid].res, buy = side === 'buy';
    r.gold += buy ? -q.total : q.total;
    r[res] += buy ? n : -n;
    S.market.price[res] *= Math.exp((buy ? n : -n) / depth(S, res));
    return { total: q.total, fee: q.fee };
  },
  loan(S, nid, { amt }) {
    const n = S.nat[nid], full = Math.max(1, n.outAvg * 12);
    const [lo, hi] = LOAN.interestDay;
    const rate = lo + (hi - lo) * clamp((owed(S, nid) + amt) / full, 0, 1);
    const d = n.debt || { amt: 0, due: 0, rate, t: S.t };
    d.rate = (d.rate * d.amt + rate * amt) / (d.amt + amt);
    d.amt += amt;
    n.debt = d;
    n.res.gold += amt;
    n.loanT = S.t + LOAN.cooldownH * H;
    return { rate: d.rate };
  },
  repay(S, nid, { amt }) {
    const n = S.nat[nid], d = n.debt, all = owed(S, nid), paid = Math.min(amt, all);
    n.res.gold -= paid;
    if (paid >= all) n.debt = null;
    else { // overdue money first
      const toDue = Math.min(paid, d.due);
      d.due -= toDue;
      d.amt -= paid - toDue;
    }
    return { paid };
  },
};

const whole = v => Number.isInteger(v) && v > 0;

export const checks = {
  trade(S, nid, { res, n, side }) {
    if (!TRADABLE.includes(res) || (side !== 'buy' && side !== 'sell')) return 'That is not traded here.';
    if (!whole(n)) return 'Enter a whole amount.';
    if (n > maxOrder(S, res)) return `The market can take ${maxOrder(S, res)} ${res} in one order.`;
    const p = S.market.price[res] * Math.exp((side === 'buy' ? n : -n) / depth(S, res)), base = MARKET.base[res];
    if (side === 'buy' && p > base * BOUND) return 'Sellers have nothing left at any sane price.';
    if (side === 'sell' && p < base / BOUND) return 'Nobody is buying at this price.';
    const have = S.nat[nid].res, q = quote(S, nid, res, n, side);
    if (side === 'sell') return have[res] < n ? `You do not have that much ${res}.` : q.total < 1 ? 'Too small to be worth a coin.' : null;
    if (have.gold < q.total) return 'Not enough gold.';
    return have[res] + n > caps(S, nid)[res] ? `Your ${res} stores cannot hold that.` : null;
  },
  loan(S, nid, { amt }) {
    const n = S.nat[nid];
    if (!whole(amt)) return 'Enter a whole amount.';
    if (S.sanctions.some(s => s.on === nid && s.lvl >= 3)) return 'No bank will lend to you under full sanctions.';
    if (S.t < n.loanT) return `The bank wants ${Math.ceil((n.loanT - S.t) / H)} more hours before lending again.`;
    return amt > loanLimit(S, nid) ? `The bank will lend ${loanLimit(S, nid)} gold at most.` : null;
  },
  repay(S, nid, { amt }) {
    if (!S.nat[nid].debt) return 'You owe nothing.';
    if (!whole(amt)) return 'Enter a whole amount.';
    return S.nat[nid].res.gold < Math.min(amt, owed(S, nid)) ? 'Not enough gold.' : null;
  },
};

// called once a minute from economy.tick
export function marketTick(S) {
  const m = S.market;
  if (S.t % 10 === 5) for (const r of TRADABLE) m.price[r] = MARKET.base[r] * (m.price[r] / MARKET.base[r]) ** 0.95;
  if (S.t % 60 === 0) {
    let world = 0;
    for (const nid of S.order) world += S.nat[nid].outAvg; // already smoothed, so depth cannot be gamed
    m.depth = Math.round(world);
    m.hist.push({ t: S.t, ...m.price });
    if (m.hist.length > 168) m.hist.shift();
  }
}
