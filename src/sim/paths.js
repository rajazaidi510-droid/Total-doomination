// Routes over the province graph. The graph is indexed once and every search reuses the same buffers.
import { UNITS, WAR } from '../core/config.js';
import { MAP, P, IDS } from '../map/data.js';
import { provsOf } from '../core/state.js';
import { rel } from './diplomacy.js';
import { fx } from './research.js';
import { passageOpen, crosses, shutBetween, LANES } from './passages.js';
import { hasTransit } from './trade.js';

// may nid's troops cross or stay in a province: its own, an ally's, or through a transit or basing deal
export function passes(S, nid, pid) {
  const own = S.prov[pid].own;
  if (own === null) return false;
  if (own === nid) return true;
  const r = rel(S, nid, own);
  return r === 'ally' || (r !== 'war' && hasTransit(S, nid, own));
}

const LAND = 0, SEA = 1, OCEAN = 2;
const AIR_KM_PER_STEP = 875; // range 4 = 3500 km
let G = null, airCache = new Map();

export function resetPaths() { G = null; airCache = new Map(); }

export function km(a, b) {
  const w = MAP?.w || 10000, A = P[a], B = P[b];
  let dx = Math.abs(A.x - B.x);
  dx = Math.min(dx, w - dx);
  return Math.hypot(dx, A.y - B.y) * 40075 / w;
}

const legMin = (type, d) => type === LAND ? Math.min(60, 10 + d / 40) : type === SEA ? Math.min(180, 20 + d / 50) : Math.min(300, 30 + d / 50);

// S.links are land or sea links built by projects; the graph is rebuilt when they change
function graph(S) {
  const links = S?.links, nl = links?.length || 0;
  if (G && G.n === IDS.length && G.links === links && G.nl === nl) return G;
  const n = IDS.length, idx = new Map(IDS.map((id, i) => [id, i]));
  const edges = IDS.map(() => []);
  const add = (a, b, type, d) => { if (idx.has(a) && idx.has(b)) edges[idx.get(a)].push({ to: idx.get(b), type, km: d, min: legMin(type, d) }); };
  for (const id of IDS) {
    for (const to of P[id].land || []) add(id, to, LAND, km(id, to));
    for (const [to, d] of P[id].sea || []) add(id, to, SEA, d);
    for (const [to, d] of P[id].ocean || []) add(id, to, OCEAN, d);
  }
  for (const [a, b] of LANES) if (P[a] && P[b]) { const d = 1.3 * km(a, b); add(a, b, SEA, d); add(b, a, SEA, d); }
  for (const l of links || []) {
    const type = l.kind === 'land' ? LAND : SEA;
    add(l.a, l.b, type, l.km); add(l.b, l.a, type, l.km);
  }
  const m = 2 * n; // state = node + n while still at sea
  return G = { n, idx, edges, links, nl, key: new Float64Array(m), steps: new Int16Array(m), prev: new Int32Array(m), type: new Int8Array(m), done: new Uint8Array(m), heap: [] };
}

function push(g, s) {
  const h = g.heap, k = g.key;
  let i = h.length;
  h.push(s);
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (k[h[up]] <= k[s]) break;
    h[i] = h[up]; i = up;
  }
  h[i] = s;
}
function pop(g) {
  const h = g.heap, k = g.key, top = h[0], last = h.pop();
  if (h.length) {
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= h.length) break;
      if (c + 1 < h.length && k[h[c + 1]] < k[h[c]]) c++;
      if (k[h[c]] >= k[last]) break;
      h[i] = h[c]; i = c;
    }
    h[i] = last;
  }
  return top;
}

// mode 'land': fewest steps over land. mode 'sea': quickest by land and water. free: ignore who owns what.
// a toll with banned countries shuts them out as well
const anyShut = S => !!S.pass && Object.values(S.pass).some(x => x.mode === 'closed' || x.banned?.length);

function search(S, nid, from, mode, maxSteps, free, ignoreClosed = false) {
  // fleets already on their way (free) are never stopped by a closure
  const closed = !free && !ignoreClosed && anyShut(S);
  const open = new Map(); // owner -> may pass; asking diplomacy once per owner keeps reachable() quick
  const g = graph(S), { n, edges, key, steps, prev, type, done, heap } = g;
  key.fill(Infinity); done.fill(0); heap.length = 0;
  const src = g.idx.get(from);
  key[src] = 0; steps[src] = 0; prev[src] = -1;
  push(g, src);
  while (heap.length) {
    const s = pop(g);
    if (done[s]) continue;
    done[s] = 1;
    const atSea = s >= n, i = atSea ? s - n : s;
    let passable = free || i === src;
    if (!passable) {
      const own = S.prov[IDS[i]].own;
      passable = open.get(own);
      if (passable === undefined) open.set(own, passable = passes(S, nid, IDS[i]));
    }
    for (const e of edges[i]) {
      let to = e.to, st = steps[s];
      if (e.type === LAND) {
        if (!passable || ++st > maxSteps) continue;
      } else {
        // fleets may sail past a coast they cannot land on
        if (mode === 'land' || (!atSea && !passable)) continue;
        if (closed && !passageOpen(S, nid, [IDS[i], IDS[e.to]])) continue;
        to += n;
      }
      const k = key[s] + e.min + (mode === 'land' ? 1e6 : 0);
      if (k < key[to]) { key[to] = k; steps[to] = st; prev[to] = s; type[to] = e.type; push(g, to); }
    }
  }
  return g;
}

function usesSea(g, s) {
  for (; g.prev[s] >= 0; s = g.prev[s]) if (g.type[s] !== LAND) return true;
  return false;
}
// state that reaches node i, or -1. A sea voyage may not finish inland.
function reached(g, i) {
  const sea = i + g.n, coast = P[IDS[i]].coast;
  let s = g.key[i] < Infinity ? i : -1;
  if (s >= 0 && !coast && usesSea(g, s)) s = -1;
  if (coast && g.key[sea] < (s < 0 ? Infinity : g.key[s])) s = sea;
  return s;
}
function pathTo(g, s) {
  const path = [];
  let seaKm = 0;
  const landing = g.prev[s] >= 0 && g.type[s] !== LAND;
  for (; s >= 0; s = g.prev[s]) {
    path.push(IDS[s % g.n]);
    const p = g.prev[s];
    if (p >= 0 && g.type[s] !== LAND) seaKm += g.edges[p % g.n].find(e => e.to === s % g.n && e.type === g.type[s]).km;
  }
  path.reverse();
  return { path, seaKm, landing };
}

function closedOn(S, nid, path) {
  for (let i = 1; i < path.length; i++) {
    const d = (S.passDef || []).find(d => crosses(d, path[i - 1], path[i]) && !passageOpen(S, nid, d.id));
    if (d) return d.name;
  }
  return null;
}

export function seatsOf(units) {
  let s = 0;
  for (const u in units) s += units[u] * UNITS[u].seats;
  return s;
}
export function speedOf(units) {
  let v = Infinity;
  for (const u in units) if (units[u] > 0 && UNITS[u].speed < v) v = UNITS[u].speed;
  return v === Infinity ? 1 : v;
}
const bonus = (S, nid, key) => (S.nat[nid] && fx(S, nid, key)) || 0;

export function marchMinutes(S, nid, path, units) {
  const g = graph(S), march = bonus(S, nid, 'march'), crossing = bonus(S, nid, 'crossing');
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const to = g.idx.get(path[i]);
    const e = g.edges[g.idx.get(path[i - 1])].find(e => e.to === to);
    if (!e) { total += 10 + km(path[i - 1], path[i]) / 40; continue; }
    let m = e.min;
    if (e.type !== LAND) m *= 1 - Math.min(0.6, crossing + Math.min(0.4, 0.08 * (S.prov[path[i - 1]].b?.port || 0)));
    total += m;
  }
  return Math.max(1, Math.ceil(total * Math.max(0.3, 1 - march) / speedOf(units || {})));
}

// kind: 'attack' (step limit), 'move', or 'return' (ignores permissions and fleets)
export function route(S, nid, from, to, { units = null, kind = 'move' } = {}) {
  if (!P[from] || !P[to] || from === to) return null;
  const free = kind === 'return', max = kind === 'attack' ? WAR.maxOverland : 32000;
  let g, s = -1;
  if (!free) {
    g = search(S, nid, from, 'land', max, false);
    const i = g.idx.get(to);
    if (g.key[i] < Infinity) s = i;
  }
  if (s < 0) {
    g = search(S, nid, from, 'sea', max, free);
    s = reached(g, g.idx.get(to));
  }
  let shutBy = null;
  // fleets shut in behind a strait cannot slip out along the shore
  const wall = !free && units?.fleet > 0 && anyShut(S) ? shutBetween(S, nid, from, to) : null;
  if (wall && s >= 0 && g.type[s] === LAND && !usesSea(g, s)) {
    g = search(S, nid, from, 'sea', max, false);
    s = reached(g, g.idx.get(to));
    if (s < 0 || !usesSea(g, s)) { s = -1; shutBy = wall.name; }
  }
  if (s < 0 && !shutBy && !free) {
    // would there be a way if nothing were closed? then say what is in the way
    g = search(S, nid, from, 'sea', max, false, true);
    s = reached(g, g.idx.get(to));
    if (s >= 0) shutBy = closedOn(S, nid, pathTo(g, s).path);
    if (!shutBy) return null;
  }
  if (s < 0 && shutBy) return { path: [from, to], min: 0, sea: true, landing: false, fleetsNeeded: 0, why: `The ${shutBy.replace(/^The /, '')} is closed to you.` };
  if (s < 0) return null;
  const { path, seaKm, landing } = pathTo(g, s);
  const sea = seaKm > 0;
  const out = { path, min: marchMinutes(S, nid, path, units), sea, landing, fleetsNeeded: 0, why: null };
  if (free) return out;
  if (shutBy) return { ...out, why: `The ${shutBy.replace(/^The /, '')} is closed to you.` };
  const seats = units ? seatsOf(units) : 0;
  // fleets carry the troops and also set how far an army can sail
  if (sea && (seats > 0 || !units)) out.fleetsNeeded = Math.max(1, Math.ceil(seats / UNITS.fleet.holds), Math.ceil((seaKm - 2000) / 1000));
  if (units) {
    const fleets = units.fleet || 0;
    if (out.fleetsNeeded > fleets) out.why = `This crossing needs ${out.fleetsNeeded} Fleets. This army has ${fleets}.`;
    else if (fleets && !(P[from].coast && P[to].coast)) out.why = 'Fleets cannot travel inland.';
  }
  return out;
}

export function nearestOwn(S, nid, from) {
  const all = provsOf(S, nid);
  if (!all.length) return null;
  const free = all.filter(p => !S.holds[p] || S.holds[p].by === nid);
  const list = free.length ? free : all;
  if (list.includes(from)) return from;
  const g = search(S, nid, from, 'sea', 32000, true);
  let best = null, bestK = Infinity;
  for (const pid of list) {
    const i = g.idx.get(pid), k = Math.min(g.key[i], g.key[i + g.n]);
    if (k < bestK) { bestK = k; best = pid; }
  }
  return best ?? list.reduce((a, b) => km(from, b) < km(from, a) ? b : a);
}

// Steps over land and short crossings, stretched when the real distance is longer.
// Base map only: project links never change how far a plane flies.
export function airDist(a, b) {
  if (a === b) return 0;
  let d = airCache.get(a);
  if (!d) {
    d = new Map([[a, 0]]);
    for (const q = [a]; q.length;) {
      const x = q.shift(), next = d.get(x) + 1;
      for (const y of P[x].land || []) if (P[y] && !d.has(y)) { d.set(y, next); q.push(y); }
      for (const [y] of P[x].sea || []) if (P[y] && !d.has(y)) { d.set(y, next); q.push(y); }
    }
    airCache.set(a, d);
  }
  const steps = d.get(b) ?? 999;
  return steps <= 1 ? steps : Math.max(steps, Math.ceil(km(a, b) / AIR_KM_PER_STEP));
}

// kind: 'attack' | 'move' | 'ally' | 'strike' | 'airborne'
export function reachable(S, nid, pid, kind = 'attack') {
  const rels = new Map();
  const atWar = o => { let r = rels.get(o); if (r === undefined) rels.set(o, r = rel(S, nid, o) === 'war'); return r; };
  const foe = q => {
    const h = S.holds[q];
    if (h && h.by !== nid) return atWar(h.by);
    const o = S.prov[q].own;
    return o === null || (o !== nid && atWar(o));
  };
  if (kind === 'strike' || kind === 'airborne') {
    const units = S.prov[pid].own === nid ? S.prov[pid].units : S.prov[pid].guests[nid];
    let range = UNITS.transport.range;
    if (kind === 'strike') {
      const have = ['air', 'drone'].filter(u => units?.[u] > 0);
      range = Math.max(...(have.length ? have : ['air']).map(u => UNITS[u].range));
    }
    range += bonus(S, nid, 'airRange');
    return IDS.filter(q => q !== pid && airDist(pid, q) <= range && foe(q));
  }
  const want = q => q !== pid && (kind === 'attack' ? foe(q) || (!!S.holds[q] && S.prov[q].own === nid)
    : kind === 'ally' ? S.prov[q].own !== nid && passes(S, nid, q)
    : passes(S, nid, q));
  const max = kind === 'attack' ? WAR.maxOverland : 32000;
  const out = new Set();
  let g = search(S, nid, pid, 'land', max, false);
  for (let i = 0; i < g.n; i++) if (g.key[i] < Infinity && want(IDS[i])) out.add(IDS[i]);
  g = search(S, nid, pid, 'sea', max, false);
  for (let i = 0; i < g.n; i++) if (want(IDS[i]) && reached(g, i) >= 0) out.add(IDS[i]);
  return [...out];
}
