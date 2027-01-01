// Small shared readers. Names and flags come from S.nat: countries can appear, merge and vanish.
import * as intel from '../sim/intel.js';
import * as diplomacy from '../sim/diplomacy.js';
import { UNITS, RES } from '../core/config.js';
import { P } from '../map/data.js';
import { G } from './game.js';
import { flagSvg } from './flags.js';
import { short, cap1 } from './fmt.js';

export const nat = id => G.S.nat[id];
export const nname = id => (id ? G.S.nat[id]?.name ?? 'A vanished country' : 'Rebel land');
export const flag = (id, big) => flagSvg(G.S.nat[id]?.flag, big ? 'flag big' : 'flag', id);
export const pname = pid => P[pid]?.name ?? pid;
export const living = () => G.S.order.filter(id => G.S.nat[id]?.alive);
const RELS = { self: 'You', ally: 'Ally', pact: 'Pact', truce: 'Truce', war: 'At war', neutral: 'Neutral' };
// without a treaty or a war, the word follows what they think of you
const feel = v => (v <= -50 ? 'Rival' : v <= -20 ? 'Cold' : v >= 40 ? 'Friend' : v >= 15 ? 'Warm' : 'Neutral');
export const relWord = id => { const r = diplomacy.rel(G.S, G.me, id); return r === 'neutral' ? feel(diplomacy.opinion(G.S, id, G.me).score) : RELS[r] ?? cap1(r); };
export const costText = c => RES.filter(r => c?.[r]).map(r => `${short(c[r])} ${r}`).join(', ');
export const unitsText = u => Object.keys(UNITS).filter(k => u?.[k] > 0).map(k => `${short(u[k])} ${UNITS[k].name}`).join(', ') || 'No troops';
// what the player may know about the troops in a province
export function seen(pid) {
  const p = G.S.prov[pid];
  if (p.own === G.me) return unitsText(p.units);
  const v = intel.view(G.S, G.me, pid);
  if (v.exact) return unitsText(v.units);
  if (Array.isArray(v.range)) return `About ${short(v.range[0])} to ${short(v.range[1])} troops`;
  if (v.range?.min != null) return `About ${short(v.range.min)} to ${short(v.range.max)} troops`;
  return Object.entries(v.range || {}).filter(([, r]) => (r[1] ?? r.max) > 0).map(([k, r]) => `${UNITS[k]?.name ?? k} ${short(r[0] ?? r.min)} to ${short(r[1] ?? r.max)}`).join(', ') || 'Unknown';
}
