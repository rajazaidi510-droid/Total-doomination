// Map views. The renderer draws some itself; the rest are painted through {fill, hatch}.
import * as diplomacy from '../sim/diplomacy.js';
import * as trade from '../sim/trade.js';
import { P } from '../map/data.js';
import { h } from './dom.js';
import { closeAll } from './sheets.js';
import { choose } from './widgets.js';
import { G, refresh } from './game.js';

const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const BAD = '#b4483c', MID = '#4a5668', GOOD = '#4f8a5b', HOT = '#d1aa52', NONE = '#2b3440';
const scale = v => (v < 0 ? mix(MID, BAD, Math.min(1, -v)) : mix(MID, GOOD, Math.min(1, v)));
const owner = pid => G.S.prov[pid]?.own;
let bloc = null;
const cache = new Map();
const memo = (key, fn) => (cache.has(key) ? cache.get(key) : (cache.set(key, fn()), cache.get(key)));

const BLOC_COL = ['#4f7fbf', '#3f8f6b', '#a8602f', '#8b6bb1', '#c2a03c', '#b0475a', '#4b97a3', '#7d8a46'];
const blocColour = id => G.S.blocs[id].color || BLOC_COL[Object.keys(G.S.blocs).indexOf(id) % BLOC_COL.length];
const mainBloc = nid => G.S.nat[nid]?.blocs?.find(x => G.S.blocs[x]?.type === 'defence') || G.S.nat[nid]?.blocs?.find(x => G.S.blocs[x]);

const PAINT = {
  blocs: {
    legend: () => (bloc && G.S.blocs[bloc] ? [[blocColour(bloc), G.S.blocs[bloc].name]] : [[BLOC_COL[0], 'Each colour is a main bloc'], [NONE, 'No bloc']]),
    fill: pid => { const o = owner(pid); if (bloc && G.S.blocs[bloc]) return G.S.blocs[bloc].members.includes(o) ? blocColour(bloc) : NONE; const m = mainBloc(o); return m ? blocColour(m) : NONE; },
    hatch: pid => (bloc && G.S.blocs[bloc]?.lead === owner(pid) ? '#eae4d4' : null),
  },
  opinion: {
    legend: () => [[GOOD, 'Like you'], [MID, 'Indifferent'], [BAD, 'Dislike you'], [HOT, 'You']],
    fill: pid => { const o = owner(pid); return !o ? NONE : o === G.me ? HOT : memo('o' + o, () => scale(diplomacy.opinion(G.S, o, G.me).score / 60)); },
  },
  threat: {
    legend: () => [[MID, 'Unremarkable'], [BAD, 'Feared']],
    fill: pid => { const o = owner(pid); return o ? mix(MID, BAD, Math.min(1, (G.S.nat[o].threat || 0) / 100)) : NONE; },
  },
  trade: {
    legend: () => [[HOT, 'Worth most to you'], [NONE, 'Little or nothing']],
    fill: pid => { const o = owner(pid); if (!o) return NONE; if (o === G.me) return '#eae4d4'; const max = memo('max', () => Math.max(1, ...G.S.order.filter(x => x !== G.me && G.S.nat[x]?.alive).map(x => memo('t' + x, () => trade.tradeValue(G.S, G.me, x))))); return mix(NONE, HOT, Math.sqrt(memo('t' + o, () => trade.tradeValue(G.S, G.me, o)) / max)); },
  },
  mood: {
    legend: () => [[GOOD, 'Calm'], [HOT, 'Restless'], [BAD, 'Close to revolt']],
    fill: pid => { const m = G.S.prov[pid].mood ?? 70; return m >= 45 ? mix(HOT, GOOD, Math.min(1, (m - 45) / 30)) : mix(BAD, HOT, Math.max(0, (m - 18) / 27)); },
    hatch: pid => ((G.S.prov[pid].mood ?? 70) < 28 ? '#14100a' : null),
  },
  disputes: {
    legend: () => [[BAD, 'Disputed'], [HOT, 'Valuable']],
    fill: pid => (G.S.disputes && Object.values(G.S.disputes).some(d => d.provs?.includes(pid)) ? BAD : P[pid].val?.w >= 3 ? HOT : NONE),
  },
};

const MODES = [['political', 'Countries'], ['relations', 'Friends and enemies'], ['blocs', 'Blocs'], ['opinion', 'What they think of you'], ['threat', 'Who is feared'], ['trade', 'Your trade'],
  ['disputes', 'Disputes and prizes'], ['mood', 'Mood'], ['economy', 'Economy'], ['stability', 'Stability'], ['army', 'Armies'], ['supply', 'Supply'], ['terrain', 'Terrain']];

export function setMode(mode) {
  G.mode = mode;
  cache.clear();
  G.map.setMode(PAINT[mode] ? { fill: PAINT[mode].fill, hatch: PAINT[mode].hatch || (() => null) } : mode);
  paintMode();
}
// painted views are worked out afresh each time the map is redrawn, with their legend
export function paintMode() {
  const el = document.getElementById('legend');
  if (!el) return;
  const p = PAINT[G.mode];
  cache.clear();
  el.hidden = !p;
  if (p) el.replaceChildren(h('b', {}, MODES.find(m => m[0] === G.mode)[1]), ...p.legend().map(([c, t]) => h('div', {}, h('i', { style: 'background:' + c }), t)));
}

export function modeSheet() {
  choose('Map view', MODES.map(([value, title]) => ({ value, title })), G.mode, v => { bloc = null; setMode(v); refresh(); });
}
export function showBloc(id) {
  bloc = id;
  closeAll();
  setMode('blocs');
  const lead = G.S.nat[G.S.blocs[id]?.lead]?.cap;
  if (lead) G.map.focus(lead, 1.5);
}
