// Map data: provinces and geometry from data/map.json. Call loadMap() once before reading anything.
export const MAP = {};           // { w, h, names: {country: name}, p: [province], arcs: [[x,y,x,y...]], seam: Set }
export const P = {};             // id -> province
export const IDS = [];           // all province ids, sorted
export const COUNTRIES = {};     // country code -> [province ids], capital province first

let loading = null;
export function loadMap() {
  return loading ||= read().then(init, e => { loading = null; throw e; });
}
async function read() {
  const url = new URL('../../data/map.json', import.meta.url);
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(url, 'utf8'));
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load the map (' + res.status + ')');
  return res.json();
}
function init(raw) {
  for (const a of raw.arcs) for (let i = 2; i < a.length; i++) a[i] += a[i - 2];
  Object.assign(MAP, raw, { seam: new Set(raw.seam) });
  for (const p of raw.p) {
    P[p.id] = p; IDS.push(p.id);
    const list = COUNTRIES[p.c] ||= [];
    if (p.isCap) list.unshift(p.id); else list.push(p.id);
  }
  return MAP;
}

// Points of one ring as a flat [x,y,x,y...] list. A negative index means the arc runs backwards.
export function ringPoints(ring, arcs = MAP.arcs) {
  const out = [];
  for (const i of ring) {
    const a = arcs[i < 0 ? ~i : i], n = a.length;
    for (let k = out.length ? 2 : 0; k < n; k += 2) {
      const j = i < 0 ? n - 2 - k : k;
      out.push(a[j], a[j + 1]);
    }
  }
  return out;
}

const shapes = new Map(); // id -> { rings, box }, built on first use
export function shape(id) {
  let s = shapes.get(id);
  if (!s) {
    const rings = P[id].r.map(r => ringPoints(r));
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) for (let i = 0; i < r.length; i += 2) {
      box[0] = Math.min(box[0], r[i]); box[1] = Math.min(box[1], r[i + 1]);
      box[2] = Math.max(box[2], r[i]); box[3] = Math.max(box[3], r[i + 1]);
    }
    shapes.set(id, s = { rings, box });
  }
  return s;
}

// The province under map point (x, y), or the nearest one within tol map units. A state too small to see
// (smaller than tol) wins over the land around it when the point is within dot units of its centre.
export function hitTest(x, y, tol = 0, dot = tol * 0.6) {
  let inside = null, insideArea = Infinity, near = null, nearD = tol, tiny = null, tinyD = dot;
  for (const id of IDS) {
    const { rings, box } = shape(id), p = P[id];
    const small = Math.max(box[2] - box[0], box[3] - box[1]) < tol;
    if (small) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < tinyD) { tiny = id; tinyD = d; }
    }
    if (x < box[0] - tol || x > box[2] + tol || y < box[1] - tol || y > box[3] + tol) continue;
    let odd = false, d = small ? Math.hypot(x - p.x, y - p.y) : Infinity;
    for (const r of rings) for (let i = 2; i < r.length; i += 2) {
      const ax = r[i - 2], ay = r[i - 1], bx = r[i], by = r[i + 1];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    if (odd) { // enclaves sit inside their neighbour: the smallest wins
      const a = (box[2] - box[0]) * (box[3] - box[1]);
      if (a < insideArea) { inside = id; insideArea = a; }
    } else if (d < nearD) { near = id; nearD = d; }
  }
  return tiny || inside || near;
}

// ---------- political colours ----------
export const PLAYER_TONE = '#d2ab5f'; // brass: the player's alone
// earthy and quiet, all darker than the brass; lightness differs too, which helps red-green colour blindness
export const TONES = ['#8a5a4c', '#6f8a66', '#4f637e', '#77607c', '#3f6e70', '#a07880', '#7c7a4a', '#9a7a52', '#7d80a0', '#645348', '#6d94a0', '#8f8c7c'];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export function lab(h) { // CIE L*a*b*, so "nearly the same colour" can be measured
  const [r, g, b] = rgb(h).map(v => (v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const colourGap = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

const SHORT_SEA = 250; // km: countries this close across water are seen side by side
function neighbourhood(owner, links) {
  const adj = new Map(), size = new Map();
  const of = n => adj.get(n) || adj.set(n, new Set()).get(n);
  const join = (a, b) => { if (a != null && b != null && a !== b) { of(a).add(b); of(b).add(a); } };
  for (const id of IDS) {
    const n = owner(id);
    if (n == null) continue;
    of(n); size.set(n, (size.get(n) || 0) + 1);
    for (const m of P[id].land) join(n, owner(m));
    for (const [m, km] of P[id].sea) if (km <= SHORT_SEA) join(n, owner(m));
  }
  for (const { a, b, kind, km } of links) if (P[a] && P[b] && (kind !== 'sea' || km <= SHORT_SEA)) join(owner(a), owner(b));
  return { adj, size };
}

// nation id -> tone, so that no two nations that touch share one. It depends only on who owns what now:
// every country keeps its tone from the starting map unless a new border would put two alike side by side,
// and then only the smaller one changes. prefer(nid) may give '#rrggbb' to lean towards.
export function nationTones(owner, { prefer = () => null, player = null, links = [] } = {}) {
  // the free tone least used around and in the world, leaning to the nation's own colour when that is a tie
  const tally = new Map(TONES.map(t => [t, 0]));
  const choose = (n, adj, tones, avoid) => {
    const near = new Map();
    for (const m of adj.get(n)) for (const k of adj.get(m)) if (k !== n && tones.has(k)) near.set(tones.get(k), (near.get(tones.get(k)) || 0) + 1);
    const own = prefer(n), gap = /^#[0-9a-f]{6}$/i.test(own) ? t => colourGap(t, own) : () => 0;
    const free = TONES.filter(t => !avoid.has(t));
    return (free.length ? free : TONES).map(t => [t, tally.get(t) + (near.get(t) || 0), gap(t)])
      .sort((a, b) => a[1] - b[1] || a[2] - b[2])[0][0];
  };
  // the starting map: colour the most constrained country first (DSatur)
  const start = neighbourhood(id => P[id].c, []), base = new Map(), used = new Map([...start.adj.keys()].map(n => [n, new Set()]));
  const left = new Set([...start.adj.keys()].sort());
  while (left.size) {
    let n = null;
    for (const c of left) {
      const more = n === null ? 1 : used.get(c).size - used.get(n).size || start.adj.get(c).size - start.adj.get(n).size;
      if (more > 0) n = c;
    }
    left.delete(n);
    const tone = choose(n, start.adj, base, used.get(n));
    base.set(n, tone); tally.set(tone, tally.get(tone) + 1);
    for (const m of start.adj.get(n)) used.get(m).add(tone);
  }
  const { adj, size } = neighbourhood(owner, links), out = new Map();
  if (adj.has(player)) out.set(player, PLAYER_TONE);
  const order = [...adj.keys()].filter(n => n !== player)
    .sort((a, b) => base.has(b) - base.has(a) || size.get(b) - size.get(a) || String(a).localeCompare(String(b)));
  for (const n of order) {
    const taken = new Set([...adj.get(n)].map(m => out.get(m)));
    let tone = base.get(n);
    if (!tone || taken.has(tone)) {
      const coming = new Set([...adj.get(n)].map(m => base.get(m))); // avoid starting a chain of repaints
      const both = new Set([...taken, ...coming]);
      tone = choose(n, adj, out, TONES.every(t => both.has(t)) ? taken : both);
    }
    out.set(n, tone);
  }
  return out;
}
