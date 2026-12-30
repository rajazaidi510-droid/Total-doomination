// What one player is allowed to hold in memory: the host's state with other people's secrets taken out.
// shortcut: treasuries, buildings and public diplomacy of other nations are sent as they are, like the solo screens show them.
import * as intel from '../sim/intel.js';
import { isAlly } from '../sim/diplomacy.js';
import { isHuman } from '../core/util.js';

const rough = units => {
  const out = {};
  for (const k in units) { const v = units[k], m = 10 ** Math.max(0, String(Math.floor(v)).length - 1); out[k] = Math.round(v / m) * m; }
  return out;
};

export function viewFor(S, me) {
  const ally = n => n === me || isAlly(S, me, n);
  const mine = x => x.from === me || x.to === me;
  const { mp, react, aiHalf, ...rest } = S;
  const out = { ...rest, player: me, seed: 0, rng: 0, nat: {}, prov: {}, armies: {}, battles: {}, spies: {} };
  for (const id of S.order) {
    const n = S.nat[id];
    out.nat[id] = id === me ? n : { ...n, inbox: [], reports: [], mind: {}, decision: null, ...(isHuman(S, id) && { rs: null, rq: null }) };
  }
  for (const pid in S.prov) {
    const p = S.prov[pid];
    if (p.own === me) { out.prov[pid] = p; continue; }
    const v = intel.view(S, me, pid);
    const guests = v.exact ? p.guests : p.guests[me] ? { [me]: p.guests[me] } : {};
    out.prov[pid] = v.exact ? { ...p, q: [], rq: [] } : { ...p, q: [], rq: [], guests, units: v.units, fog: { exact: false, total: v.total, range: v.range } };
  }
  const sat = S.nat[me]?.techs?.includes('satellites');
  for (const id in S.armies) {
    const a = S.armies[id];
    if (ally(a.own)) out.armies[id] = a;
    else if (sat || S.prov[a.to]?.own === me || S.prov[a.from]?.own === me) out.armies[id] = { ...a, units: rough(a.units) };
  }
  for (const id in S.battles) {
    const b = S.battles[id];
    if (b.att === me || b.def === me || b.extra?.some(e => e.nid === me)) { out.battles[id] = b; continue; }
    const sides = {};
    for (const k in b.sides) sides[k] = rough(b.sides[k]);
    out.battles[id] = { ...b, sides, log: [], extra: (b.extra || []).map(e => ({ ...e, units: rough(e.units) })) };
  }
  for (const id in S.spies) if (S.spies[id].own === me) out.spies[id] = S.spies[id];
  out.offers = S.offers.filter(mine);
  out.demands = S.demands.filter(mine);
  out.bids = S.bids.filter(b => b.nid === me || b.home === me);
  if (S.ev) out.ev = { ...S.ev, open: (S.ev.open || []).filter(e => e.pending.includes(me) || e.nid === me || e.other === me) };
  return out;
}
