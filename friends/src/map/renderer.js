// Canvas war-room atlas. The vector map is painted into a layer larger than the screen; while you pan or zoom
// that bitmap is only moved by a CSS transform (no drawing at all) and it is repainted when the gesture settles.
// Armies, selection and effects live on an overlay above it. The canvas you pass in only receives the touches.
import { MAP, P, IDS, shape, ringPoints, hitTest, loadMap, nationTones } from './data.js';
import { W as WORLD } from '../sim/world.js';

const SEA = '#0d1a27', NEUTRAL = '#57574f', BRASS = '#d2ab5f', INK = '#0a121b', TEXT = '#ece3cf';
const FONT = '"Avenir Next Condensed", "Avenir Next", system-ui, sans-serif';
const LODS = [0, 1.5, 5], LOD_BELOW = [Infinity, 1.1, 0.3]; // simplification in map units, and the zoom it is for
const levelFor = k => k < LOD_BELOW[2] ? 2 : k < LOD_BELOW[1] ? 1 : 0;
const SETTLE_MS = 140, MARGIN = 0.15, MAX_K = 7, TILE = 1250;

// where each strait or canal lies, in map units
const PASSAGES = { hormuz: [6220, 1671], suez: [5567, 1540], panama: [2490, 2234], malacca: [7499, 2443], mandeb: [5892, 2122], bosphorus: [5460, 1201], gibraltar: [4568, 1367], danish: [5000, 748], dover: [4769, 887], taiwan: [7932, 1741] };
const RELATIONS = {
  self: ['You', '#c9a45c'], ally: ['Ally', '#4f9a6b', 'dots'], pact: ['Pact', '#4d86a8', 'flat'],
  truce: ['Truce', '#9a8fbf', 'cross'], war: ['At war', '#b0473c', 'slant'], neutral: ['No ties', NEUTRAL],
};
const ECO = { balanced: ['Balanced', '#7b8069'], farming: ['Farming', '#8c9a4c'], industrial: ['Industry', '#8a6f63'], oil: ['Oil', '#5d5470'], trade: ['Trade', '#b08d45'] };
const TER = { plains: ['Plains', '#7f8a55'], hills: ['Hills', '#8d7c52'], forest: ['Forest', '#456b4a'], desert: ['Desert', '#b39a63'], mountains: ['Mountains', '#7a6a63'], arctic: ['Arctic', '#a9bcc4'] };

const mix = (a, b, t) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const c = s => Math.round((x >> s & 255) * (1 - t) + (y >> s & 255) * t);
  return '#' + (1 << 24 | c(16) << 16 | c(8) << 8 | c(0)).toString(16).slice(1);
};
// stepped, so a slowly drifting number does not repaint the map every time
const ramp = v => { const s = Math.round(v * 10) / 10; return s < 0.5 ? mix('#a8423a', '#b79a45', s * 2) : mix('#b79a45', '#4f8f63', s * 2 - 1); };
const heat = n => n <= 0 ? '#3f4648' : mix('#59605a', '#d2703c', Math.round(Math.min(1, Math.log10(n + 1) / 3.6) * 12) / 12);

// Legend rows for the named modes, so the UI shows exactly what the map draws.
export function legend(mode) {
  const row = ([label, color, pattern = null]) => ({ label, color, pattern });
  if (mode === 'relations') return Object.values(RELATIONS).map(row);
  if (mode === 'economy') return Object.values(ECO).map(row);
  if (mode === 'terrain') return Object.values(TER).map(row);
  if (mode === 'stability') return [['Stable', ramp(1)], ['Uneasy', ramp(0.5)], ['Unstable', ramp(0)]].map(row);
  if (mode === 'supply') return [['Supplied', '#4f9a6b'], ['Cut off', '#b0473c', 'slant']].map(row);
  if (mode === 'army') return [['None', heat(0)], ['Some', heat(200)], ['Large', heat(3000)]].map(row);
  return [];
}
const total = u => u ? Object.values(u).reduce((s, n) => s + n, 0) : 0;
const grow = (box, a) => {
  for (let k = 0; k < a.length; k += 2) { box[0] = Math.min(box[0], a[k]); box[1] = Math.min(box[1], a[k + 1]); box[2] = Math.max(box[2], a[k]); box[3] = Math.max(box[3], a[k + 1]); }
};

// Douglas-Peucker for the zoomed-out level of detail
function thin(a, tol) {
  const n = a.length / 2;
  if (n < 3) return a;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const j = stack.pop(), i = stack.pop(), ax = a[2 * i], ay = a[2 * i + 1], dx = a[2 * j] - ax, dy = a[2 * j + 1] - ay, len = Math.hypot(dx, dy);
    let best = 0, at = 0;
    for (let k = i + 1; k < j; k++) {
      const d = len ? Math.abs((a[2 * k] - ax) * dy - (a[2 * k + 1] - ay) * dx) / len : Math.hypot(a[2 * k] - ax, a[2 * k + 1] - ay);
      if (d > best) { best = d; at = k; }
    }
    if (best > tol) { keep[at] = 1; stack.push(i, at, at, j); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(a[2 * i], a[2 * i + 1]);
  return out;
}
function trace(path, pts, close) {
  path.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
  if (close) path.closePath();
}

export function createMap(canvas, { onTap = () => {}, onReady } = {}) {
  const doc = canvas.ownerDocument, win = doc.defaultView;
  // bottom to top: a small picture of the whole world, the detailed layer, the overlay
  const box = doc.createElement('div'), world = doc.createElement('canvas'), layer = doc.createElement('canvas'), over = doc.createElement('canvas');
  const wctx = world.getContext('2d', { alpha: false }), lctx = layer.getContext('2d', { alpha: false }), octx = over.getContext('2d');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden;background:' + SEA;
  for (const c of [world, layer, over]) c.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform';
  box.append(world, layer, over);
  if (win.getComputedStyle(canvas.parentElement).position === 'static') canvas.parentElement.style.position = 'relative';
  canvas.after(box);
  canvas.width = canvas.height = 1;
  Object.assign(canvas.style, { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none' });
  const still = win.matchMedia('(prefers-reduced-motion: reduce)');

  let W = 0, H = 0, dpr = 1, ready = false, dead = false, S = null, mode = 'political', selected = null, lit = [], litColor = BRASS;
  let view = null, drawn = null;            // screen = map * k + (x, y); `drawn` is the view the layer was painted at
  let lod = [], users = [], fills = [], patterns = {}, borders = null, ownerKey = '', looks = '', labels = [], estimate = null;
  let raf = 0, settleT = 0, repaintT = 0, worldT = 0, armyT = 0, dirty = false, readySent = false, lastPaint = 0;
  let effects = [], shown = new Map(), clock = { t: 0, at: 0, rate: 0, step: 1 };
  const widths = new Map(), queued = [];

  const owner = id => S?.prov ? S.prov[id]?.own ?? null : P[id].c;
  let tones = new Map(); // nation -> colour, neighbours never alike
  const nationColor = n => tones.get(n) || NEUTRAL;
  const nationName = n => S?.nat?.[n]?.name || MAP.names[n] || String(n);
  const hexes = new Map(); // any CSS colour to #rrggbb
  const hex = c => {
    let h = hexes.get(c);
    if (!h) { lctx.fillStyle = '#000'; lctx.fillStyle = c; hexes.set(c, h = lctx.fillStyle[0] === '#' ? lctx.fillStyle : NEUTRAL); }
    return h;
  };

  // ---------- geometry ----------
  function buildGeometry() {
    lod = LODS.map(tol => {
      const arcs = tol ? MAP.arcs.map(a => thin(a, tol)) : MAP.arcs;
      const paths = {};
      for (const id of IDS) {
        const path = paths[id] = new Path2D();
        for (const ring of P[id].r) {
          const pts = ringPoints(ring, arcs);
          trace(path, pts.length < 8 ? ringPoints(ring) : pts, true); // too small to thin
        }
      }
      return { arcs, paths };
    });
    users = MAP.arcs.map(() => []);
    for (const id of IDS) for (const r of P[id].r) for (const i of r) users[i < 0 ? ~i : i].push(id);
  }

  // Borders depend on who owns what. Lines are cut into map tiles so that only visible ones are stroked.
  function buildBorders() {
    tones = nationTones(owner, { player: S?.player, links: S?.links || [], // the colours of world.json never change during a game, so a vanished nation cannot reshuffle the others
      prefer: n => { const c = WORLD.nations[n]?.color || S?.nat?.[n]?.color; return c && hex(c); } });
    borders = lod.map(({ arcs }) => {
      const sets = { coast: new Map(), inner: new Map(), frontier: new Map() };
      arcs.forEach((a, i) => {
        const u = users[i];
        if (!u.length || MAP.seam.has(i)) return;
        const kind = u.length === 1 ? 'coast' : owner(u[0]) === owner(u[1]) ? 'inner' : 'frontier';
        const key = Math.floor(a[0] / TILE) + ':' + Math.floor(a[1] / TILE);
        let tile = sets[kind].get(key);
        if (!tile) sets[kind].set(key, tile = { path: new Path2D(), box: [1e9, 1e9, -1e9, -1e9] });
        trace(tile.path, a);
        grow(tile.box, a);
      });
      return sets;
    });
    // one name per country, over its largest connected piece of land
    const seen = new Set(), best = new Map();
    for (const start of IDS) {
      const n = owner(start);
      if (n == null || seen.has(start)) continue;
      const piece = [start]; seen.add(start);
      for (let i = 0; i < piece.length; i++) for (const m of P[piece[i]].land) if (!seen.has(m) && owner(m) === n) { seen.add(m); piece.push(m); }
      let sum = 0, cx = 0, cy = 0; const box = [1e9, 1e9, -1e9, -1e9];
      for (const id of piece) {
        const b = P[id].box, w = (b[2] - b[0]) * (b[3] - b[1]) + 1;
        sum += w; cx += P[id].x * w; cy += P[id].y * w;
        grow(box, b);
      }
      if (best.get(n)?.sum >= sum) continue;
      const near = id => Math.hypot(P[id].x - cx / sum, P[id].y - cy / sum);
      const at = piece.reduce((a, b) => near(b) < near(a) ? b : a);
      best.set(n, { sum, n, x: P[at].x, y: P[at].y, w: box[2] - box[0] });
    }
    labels = [...best.values()].sort((a, b) => b.sum - a.sum);
  }

  // ---------- colours ----------
  function relation(n) {
    const me = S?.player;
    if (!me || n == null) return 'neutral';
    if (n === me) return 'self';
    const pair = x => (x.a === me && x.b === n) || (x.b === me && x.a === n);
    if (S.wars?.some(pair)) return 'war';
    const blocs = Object.values(S.blocs || {}).filter(b => b.type === 'defence').concat(Object.values(S.alliances || {}));
    if (blocs.some(b => b.members.includes(me) && b.members.includes(n))) return 'ally';
    if (S.pacts?.some(x => pair(x) && (x.endT == null || x.endT > S.t))) return 'pact';
    if (S.truces?.some(x => pair(x) && x.until > S.t)) return 'truce';
    return 'neutral';
  }
  const political = id => { const n = owner(id); return n == null ? NEUTRAL : nationColor(n); };
  function lookOf(id) { // [fill, pattern or null]
    if (typeof mode === 'object') return [mode.fill(id) || NEUTRAL, mode.hatch?.(id) ? 'slant' : null];
    const p = P[id], v = S?.prov?.[id], n = owner(id);
    if (mode === 'relations') { const [, c, pat = null] = RELATIONS[relation(n)]; return [c, pat]; }
    if (mode === 'terrain') return [TER[p.ter][1], null];
    if (mode === 'economy') return [mix('#3f433d', ECO[p.eco][1], 0.55 + 0.11 * (v?.dev || 1)), null];
    if (mode === 'stability') return [v && n != null ? ramp(v.stab / 100) : NEUTRAL, null];
    if (mode === 'supply') {
      if (v && n === S.player) return v.supplied === false ? ['#b0473c', 'slant'] : ['#4f9a6b', null];
      return [mix(political(id), '#262b2c', 0.7), null];
    }
    if (mode === 'army') {
      if (!v) return [heat(0), null];
      const rel = relation(n);
      let troops = 0;
      if (rel === 'self' || rel === 'ally') troops = total(v.units) + Object.values(v.guests || {}).reduce((s, u) => s + total(u), 0);
      else if (estimate) { // other people's strength only as intelligence sees it
        const e = estimate(S, S.player, id);
        troops = e?.units ? total(e.units) : Array.isArray(e?.range) ? (e.range[0] + e.range[1]) / 2 : Number(e?.range) || 0;
      }
      return [heat(troops), null];
    }
    return [political(id), n == null ? 'cross' : null];
  }
  // where the overlay will put a battle or a hold, so that no name is written under it
  const markers = () => [
    ...Object.values(S?.battles || {}).map(b => [b.pid, 12]),
    ...Object.values(S?.holds || {}).map(h => [h.pid, 17]),
  ].filter(([pid]) => P[pid]);

  // true when anything painted into the base map has changed
  function refreshLooks() {
    const next = IDS.map(lookOf);
    const key = next.join(';') + (S?.nat ? Object.values(S.nat).map(n => n.cap + n.name).join() + JSON.stringify(S.links || 0) + markers().map(m => m[0]).join() + Object.entries(S.pass || {}).map(([id, v]) => id + v.mode) : '');
    if (key === looks) return false;
    looks = key; fills = next;
    return true;
  }
  function pattern(kind) {
    if (patterns[kind]) return patterns[kind];
    const c = doc.createElement('canvas'), s = c.width = c.height = Math.round(8 * dpr), g = c.getContext('2d');
    g.strokeStyle = g.fillStyle = 'rgba(8,12,18,0.55)'; g.lineWidth = 1.4 * dpr;
    g.beginPath();
    if (kind === 'dots') { g.arc(s / 2, s / 2, 1.5 * dpr, 0, 7); g.fill(); }
    if (kind === 'flat' || kind === 'cross') { g.moveTo(0, s / 2); g.lineTo(s, s / 2); }
    if (kind === 'cross') { g.moveTo(s / 2, 0); g.lineTo(s / 2, s); }
    if (kind === 'slant') { g.moveTo(0, s); g.lineTo(s, 0); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(s - 2, s + 2); g.lineTo(s + 2, s - 2); }
    g.stroke();
    return patterns[kind] = lctx.createPattern(c, 'repeat');
  }

  // ---------- the vector map ----------
  // v: the view in CSS px of a width x height area; scale: device px per CSS px
  function paint(g, v, width, height, scale, detail) {
    const level = levelFor(v.k), { paths } = lod[level], k = v.k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = SEA; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(k * scale, 0, 0, k * scale, v.x * scale, v.y * scale);
    g.lineJoin = 'bevel'; // round joins cost far more on a hundred thousand points
    const x0 = -v.x / k, y0 = -v.y / k, x1 = x0 + width / k, y1 = y0 + height / k;
    const seen = b => b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
    const visible = [];
    for (let i = 0; i < IDS.length; i++) if (seen(shape(IDS[i]).box)) visible.push(i);
    visible.sort((a, b) => P[IDS[b]].area - P[IDS[a]].area); // enclaves on top of the land around them
    for (const i of visible) {
      const [fill, pat] = fills[i], path = paths[IDS[i]];
      g.fillStyle = fill; g.fill(path, 'evenodd');
      if (pat && detail) {
        const p = pattern(pat);
        p.setTransform(new DOMMatrix().scale(1 / (k * scale)));
        g.fillStyle = p; g.fill(path, 'evenodd');
      }
    }
    const stroke = (kind, style, px) => {
      g.strokeStyle = style; g.lineWidth = px / k;
      for (const t of borders[level][kind].values()) if (seen(t.box)) g.stroke(t.path);
    };
    if (detail && k > 0.22) stroke('inner', 'rgba(10,16,24,0.38)', 0.7);
    stroke('coast', 'rgba(150,176,192,0.5)', 0.8);
    stroke('frontier', INK, detail ? Math.min(2.4, 1.1 + k) : 1);
    if (!detail) return;
    drawLanes(g, k);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    drawMarks(g, v, width, height, visible);
  }

  // a link may be shorter going round the back of the map
  function segments(a, b) {
    const dx = P[b].x - P[a].x;
    if (Math.abs(dx) <= MAP.w / 2) return [[P[a].x, P[a].y, P[b].x, P[b].y]];
    const s = dx > 0 ? -MAP.w : MAP.w;
    return [[P[a].x, P[a].y, P[b].x + s, P[b].y], [P[a].x - s, P[a].y, P[b].x, P[b].y]];
  }
  function drawLink(g, a, b) {
    for (const [x0, y0, x1, y1] of segments(a, b)) {
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - Math.abs(x1 - x0) * 0.08, x1, y1);
    }
  }
  function drawLanes(g, k) {
    g.setLineDash([3 / k, 5 / k]); g.lineWidth = 1 / k; g.strokeStyle = 'rgba(160,190,210,0.22)';
    g.beginPath();
    for (const id of IDS) for (const [to] of P[id].ocean) if (id < to) drawLink(g, id, to);
    g.stroke();
    g.lineWidth = 2 / k; g.strokeStyle = BRASS;
    for (const { a, b, kind } of S?.links || []) { // canals and tunnels built during play; over land they are solid
      if (!P[a] || !P[b]) continue;
      g.setLineDash(kind === 'land' ? [] : [3 / k, 4 / k]);
      g.beginPath(); drawLink(g, a, b); g.stroke();
    }
    g.setLineDash([]);
  }

  // dots for tiny states, capitals, valuable land and names, all in screen pixels
  function drawMarks(g, v, width, height, visible) {
    const k = v.k, taken = [];
    const at = (x, y) => [x * k + v.x, y * k + v.y];
    const free = (x, y, w, h) => {
      if (taken.some(t => x < t[2] && x + w > t[0] && y < t[3] && y + h > t[1])) return false;
      taken.push([x, y, x + w, y + h]);
      return true;
    };
    const marks = []; // drawn after the names, and only where no name is in the way
    const capitals = new Set(S?.nat ? Object.values(S.nat).map(n => n.cap) : IDS.filter(id => P[id].isCap));
    for (const i of visible) {
      const id = IDS[i], p = P[id], b = shape(id).box, size = Math.max(b[2] - b[0], b[3] - b[1]) * k;
      const [x, y] = at(p.x, p.y);
      if (size < 7 && k > 0.14) { // a state too small to draw is a dot you can tap
        g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fillStyle = fills[i][0]; g.fill(); g.lineWidth = 1.2; g.strokeStyle = TEXT; g.stroke();
      }
      if (capitals.has(id) && size > 40 && k > 0.22) marks.push([x, y, 0]);
      if (p.val && size > 30 && k > 0.45) marks.push([x + 11, y, p.val.w]);
    }
    const blocked = markers().map(([pid, r]) => { const [x, y] = at(P[pid].x, P[pid].y); return [x - r, y - r, x + r, y + r]; });
    taken.push(...blocked);
    if (k > 0.45) for (const [id, st] of Object.entries(S?.pass || {})) { // straits and canals
      const p = P[S.passDef?.find(d => d.id === id)?.prov[0]], spot = PASSAGES[id] || (p && [p.x, p.y]);
      if (!spot) continue;
      const [x, y] = at(...spot);
      passage(g, x, y, st.mode);
      taken.push([x - 7, y - 7, x + 7, y + 7]);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const write = (text, x, y, px, weight, color, room) => {
      const font = weight + ' ' + px + 'px ' + FONT, key = font + text;
      let w = widths.get(key);
      if (w === undefined) { g.font = font; widths.set(key, w = g.measureText(text).width); }
      if (w > room || x + w / 2 < 0 || x - w / 2 > width || y < 0 || y > height) return;
      const fits = dy => free(x - w / 2 - 3, y + dy - px * 0.7, w + 6, px * 1.4);
      // under a battle marker if one is in the way, else one line lower, before giving up
      const under = blocked.filter(b => x + w / 2 > b[0] && x - w / 2 < b[2] && y + px * 0.7 > b[1] && y - px * 0.7 < b[3]).map(b => b[3] + px * 0.7 + 1 - y);
      const dy = [0, ...under, px * 1.5].find(fits);
      if (dy === undefined) return;
      y += dy;
      g.font = font; g.lineWidth = 3; g.strokeStyle = 'rgba(8,13,20,0.75)';
      g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
    };
    for (const l of labels) {
      const [x, y] = at(l.x, l.y), span = l.w * k;
      if (span < 24) continue;
      const px = span > 330 ? 17 : span > 170 ? 14 : span > 80 ? 12 : 10;
      write(nationName(l.n).toUpperCase(), x, y - 9, px, 600, TEXT, span * 1.15);
    }
    if (k > 0.55) for (const i of visible) {
      const id = IDS[i], p = P[id];
      if (p.name === nationName(owner(id))) continue;
      const [x, y] = at(p.x, p.y);
      write(p.name, x, y + 9, 10, 500, 'rgba(236,227,207,0.75)', (p.box[2] - p.box[0]) * k);
    }
    for (const [x, y, w] of marks) {
      if (!free(x - 5, y - 5, 10, 10)) continue;
      if (!w) { star(g, x, y, 4.5); continue; }
      const r = 2 + w * 0.5; // valuable land: a brass diamond
      g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
      g.fillStyle = BRASS; g.fill(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke();
    }
  }
  // open: a hollow ring. toll: a brass square with a slot. closed: a red disc with a bar across it.
  function passage(g, x, y, mode) {
    g.beginPath();
    if (mode === 'toll') g.rect(x - 4.5, y - 4.5, 9, 9);
    else g.arc(x, y, mode === 'closed' ? 6 : 4.5, 0, 7);
    g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
    if (mode !== 'open') { g.fillStyle = mode === 'toll' ? BRASS : '#b0473c'; g.fill(); }
    g.lineWidth = 1.5; g.strokeStyle = mode === 'open' ? '#8fc0c4' : TEXT; g.stroke();
    if (mode === 'open') return;
    g.fillStyle = mode === 'toll' ? INK : TEXT;
    if (mode === 'toll') g.fillRect(x - 1, y - 2.5, 2, 5); else g.fillRect(x - 3.5, y - 1.25, 7, 2.5);
  }
  function star(g, x, y, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.closePath(); g.fillStyle = BRASS; g.fill(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke();
  }

  // ---------- compose ----------
  function paintLayer() {
    drawn = { ...view }; dirty = false; lastPaint = performance.now();
    paint(lctx, { k: view.k, x: view.x + W * MARGIN, y: view.y + H * MARGIN }, W * (1 + 2 * MARGIN), H * (1 + 2 * MARGIN), dpr, true);
  }
  const paintWorld = () => paint(wctx, { k: world.width / MAP.w, x: 0, y: 0 }, world.width, world.height, 1, false);
  // move the painted layer and its overlay to where the view is now
  function compose() {
    const s = view.k / drawn.k;
    const x = view.x - (drawn.x + W * MARGIN) * s, y = view.y - (drawn.y + H * MARGIN) * s;
    layer.style.transform = over.style.transform = `translate(${s === 1 ? Math.round(x * dpr) / dpr : x}px,${s === 1 ? Math.round(y * dpr) / dpr : y}px) scale(${s})`;
    const covered = x <= 0 && y <= 0 && x + W * (1 + 2 * MARGIN) * s >= W && y + H * (1 + 2 * MARGIN) * s >= H;
    world.style.visibility = covered ? 'hidden' : 'visible'; // only needed around the edges of a zoom out or a long pan
    if (!covered) world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k * MAP.w / world.width})`;
  }

  // ---------- overlay ----------
  const timeNow = now => clock.t + Math.min(clock.step, clock.rate * (now - clock.at));
  // overlay coordinates: CSS px inside the layer, which starts a margin outside the screen
  const toScreen = (x, y) => [x * drawn.k + drawn.x + W * MARGIN, y * drawn.k + drawn.y + H * MARGIN];
  const toLayer = () => { octx.translate(drawn.x + W * MARGIN, drawn.y + H * MARGIN); octx.scale(drawn.k, drawn.k); };
  function visibleArmy(a) {
    const me = S.player;
    return a.own === me || S.prov[a.to]?.own === me || S.prov[a.from]?.own === me || relation(a.own) === 'ally' || S.nat?.[me]?.techs?.includes('satellites');
  }
  function legs(a) {
    const stops = [a.from, ...(a.path || []), a.to].filter((id, i, l) => P[id] && id !== l[i - 1]);
    const out = []; let len = 0;
    for (let i = 1; i < stops.length; i++) {
      const [x0, y0, x1, y1] = segments(stops[i - 1], stops[i])[0];
      const d = Math.hypot(x1 - x0, y1 - y0);
      out.push([x0, y0, x1, y1, d]); len += d;
    }
    return { out, len };
  }
  function drawArmies(now) {
    let speed = 0; // fastest marker, screen px per ms
    const t = timeNow(now), alive = new Map();
    for (const a of Object.values(S.armies || {})) {
      if (!P[a.from] || !P[a.to] || !visibleArmy(a)) continue;
      const { out, len } = legs(a);
      if (!out.length) continue;
      const span = Math.max(1, a.arr - a.dep), key = a.id + ':' + a.dep + ':' + a.arr;
      const f = Math.max(shown.get(key) || 0, Math.min(1, Math.max(0, (t - a.dep) / span))); // a marker never walks backwards
      alive.set(key, f);
      let d = f * len, i = 0;
      while (i < out.length - 1 && d > out[i][4]) d -= out[i++][4];
      const [x0, y0, x1, y1, l] = out[i], u = l ? Math.min(1, d / l) : 1;
      const [x, y] = toScreen((x0 + (x1 - x0) * u + MAP.w) % MAP.w, y0 + (y1 - y0) * u);
      const mine = a.own === S.player, color = mine ? TEXT : nationColor(a.own);
      octx.setLineDash([4, 4]); octx.lineWidth = 1.5; octx.strokeStyle = mine ? INK : color;
      octx.beginPath(); octx.moveTo(x, y);
      for (let j = i; j < out.length; j++) if (Math.abs(out[j][2] - out[j][0]) <= MAP.w / 2) octx.lineTo(...toScreen(out[j][2], out[j][3]));
      octx.stroke(); octx.setLineDash([]);
      // arrow head pointing along the march
      octx.save(); octx.translate(x, y); octx.rotate(Math.atan2(y1 - y0, x1 - x0));
      octx.beginPath(); octx.moveTo(10, 0); octx.lineTo(-7, -7); octx.lineTo(-3, 0); octx.lineTo(-7, 7); octx.closePath();
      octx.fillStyle = color; octx.fill(); octx.lineWidth = 1.5; octx.strokeStyle = mine ? INK : TEXT; octx.stroke();
      octx.restore();
      if (mine) tag(String(total(a.units)), x, y - 15);
      if (f < 1) speed = Math.max(speed, len * drawn.k / span * clock.rate);
    }
    shown = alive;
    return speed;
  }
  function tag(text, x, y) {
    octx.font = '700 11px ' + FONT; octx.textAlign = 'center'; octx.textBaseline = 'middle';
    const w = octx.measureText(text).width + 8;
    octx.fillStyle = 'rgba(8,13,20,0.82)'; octx.fillRect(x - w / 2, y - 8, w, 16);
    octx.fillStyle = TEXT; octx.fillText(text, x, y);
  }
  function outline(id, color, width) {
    octx.save();
    toLayer();
    octx.lineJoin = 'round'; octx.strokeStyle = color; octx.lineWidth = width / drawn.k;
    octx.stroke(lod[levelFor(drawn.k)].paths[id]);
    octx.restore();
    const b = shape(id).box;
    if (Math.max(b[2] - b[0], b[3] - b[1]) * drawn.k < 7) ring(...toScreen(P[id].x, P[id].y), 7, color, width);
  }
  function ring(x, y, r, color, width = 2) {
    octx.beginPath(); octx.arc(x, y, Math.max(0, r), 0, 7); octx.lineWidth = width; octx.strokeStyle = color; octx.stroke();
  }
  function dots(x, y, f, rgb, drift, r = 4) {
    for (let i = 0; i < 7; i++) {
      octx.beginPath(); octx.arc(x + Math.cos(i * 2.4) * 18, y + Math.sin(i * 2.4) * 12 + drift * f, r * (0.8 + Math.sin(f * 9 + i) * 0.3), 0, 7);
      octx.fillStyle = `rgba(${rgb},${0.8 * (1 - f)})`; octx.fill();
    }
  }
  const FX = {
    quake: (x, y, f) => { const j = Math.sin(f * 60) * 4 * (1 - f); for (let i = 0; i < 3; i++) ring(x + j, y, (f * 1.6 - i * 0.2) * 40, `rgba(230,190,120,${1 - f})`); },
    storm: (x, y, f) => { for (let i = 0; i < 3; i++) { octx.beginPath(); octx.arc(x, y, 8 + i * 8, f * 14 + i * 2, f * 14 + i * 2 + 3.6); octx.lineWidth = 3; octx.strokeStyle = `rgba(190,215,235,${1 - f})`; octx.stroke(); } },
    fire: (x, y, f) => dots(x, y, f, '255,130,50', -26),
    flood: (x, y, f) => { for (let i = -1; i < 2; i++) { octx.beginPath(); for (let dx = -24; dx <= 24; dx += 4) octx.lineTo(x + dx, y + i * 8 + Math.sin(dx / 6 + f * 14) * 3); octx.lineWidth = 2.5; octx.strokeStyle = `rgba(90,170,230,${1 - f})`; octx.stroke(); } },
    smog: (x, y, f) => dots(x, y, f, '170,165,150', -8, 11),
    unrest: (x, y, f) => ring(x, y, (f * 3 % 1) * 30, `rgba(220,80,70,${1 - f})`, 3),
    blast: (x, y, f) => { octx.beginPath(); octx.arc(x, y, 14 + f * 20, 0, 7); octx.fillStyle = `rgba(255,240,200,${Math.max(0, 0.8 - f * 2)})`; octx.fill(); ring(x, y, f * 60, `rgba(255,170,80,${1 - f})`, 4); },
  };
  function drawOverlay(now) {
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, over.width, over.height);
    for (const id of lit) outline(id, litColor, 2.5);
    if (selected) {
      outline(selected, INK, 5); outline(selected, BRASS, 2.5);
      octx.save(); toLayer();
      octx.setLineDash([5 / drawn.k, 4 / drawn.k]); octx.lineWidth = 1.5 / drawn.k; octx.strokeStyle = 'rgba(210,171,95,0.8)';
      octx.beginPath();
      for (const [to] of P[selected].sea) drawLink(octx, selected, to);
      octx.stroke(); octx.restore();
    }
    let speed = 0;
    if (S?.prov) {
      for (const b of Object.values(S.battles || {})) {
        if (!P[b.pid]) continue;
        const [x, y] = toScreen(P[b.pid].x, P[b.pid].y);
        octx.beginPath(); octx.arc(x, y, 11, 0, 7); octx.fillStyle = '#8e2f27'; octx.fill(); ring(x, y, 11, TEXT, 1.5);
        octx.beginPath(); octx.moveTo(x - 5, y - 5); octx.lineTo(x + 5, y + 5); octx.moveTo(x + 5, y - 5); octx.lineTo(x - 5, y + 5);
        octx.lineWidth = 2.5; octx.strokeStyle = TEXT; octx.stroke();
      }
      for (const h of Object.values(S.holds || {})) {
        if (!P[h.pid]) continue;
        const [x, y] = toScreen(P[h.pid].x, P[h.pid].y);
        const left = Math.max(0, Math.min(1, (h.until - S.t) / 60)); // of the last hour
        ring(x, y, 15, 'rgba(8,13,20,0.8)', 5);
        octx.beginPath(); octx.arc(x, y, 15, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); octx.lineWidth = 3; octx.strokeStyle = nationColor(h.by); octx.stroke();
      }
      speed = drawArmies(now);
    }
    effects = effects.filter(e => now - e.at < 1600);
    for (const e of effects) FX[e.kind](...toScreen(P[e.pid].x, P[e.pid].y), Math.max(0, (now - e.at) / 1600));
    // next overlay frame: effects run smoothly, marches only as often as they visibly move
    clearTimeout(armyT);
    if (effects.length) armyT = setTimeout(request, 33);
    else if (speed > 0 && now - clock.at < clock.step / clock.rate) armyT = setTimeout(request, Math.min(1000, Math.max(50, 0.5 / speed)));
  }

  function request() { if (!raf && ready && !dead) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (!W || !H) return;
    if (fling) glide(now);
    const painting = !drawn || (dirty && !busy());
    if (painting) paintLayer();
    compose();
    // while the map moves the overlay just travels with it; it is drawn in the layer's coordinates, so it stays aligned
    if (painting || !busy()) drawOverlay(performance.now());
    if (!readySent) { readySent = true; onReady?.(); }
  }
  // the view moved: show it at once from bitmaps, repaint properly once it rests
  function moved() {
    clamp(); request();
    clearTimeout(settleT);
    settleT = setTimeout(() => {
      if (busy()) return moved();
      if (drawn && (drawn.k !== view.k || drawn.x !== view.x || drawn.y !== view.y)) { dirty = true; request(); }
    }, SETTLE_MS);
  }
  // colours or ownership changed: repaint, but not more than twice a second
  function repaint(now) {
    clearTimeout(repaintT);
    const go = () => { dirty = true; request(); };
    const wait = now ? 0 : lastPaint + 500 - performance.now();
    if (wait > 0) repaintT = setTimeout(go, wait); else go();
    clearTimeout(worldT);
    worldT = setTimeout(function redo() { if (busy()) worldT = setTimeout(redo, 300); else paintWorld(); }, 700);
  }

  // ---------- view ----------
  // furthest out the world fills the height (it is cut just south of the last inhabited land) and pans sideways
  const minK = () => Math.max(W / MAP.w, H / MAP.h);
  const unit = () => Math.max(W / MAP.w, H * 0.55 / MAP.h); // what focus() zoom counts in
  function clamp() {
    view.k = Math.min(MAX_K, Math.max(minK(), view.k));
    const fit = (v, screen, size, pad) => size <= screen ? (screen - size) / 2 : Math.min(pad, Math.max(screen - size - pad, v));
    view.x = fit(view.x, W, MAP.w * view.k, 40);
    view.y = fit(view.y, H, MAP.h * view.k, 140);
  }
  function centre(x, y, k) {
    view = { k, x: W / 2 - x * k, y: H / 2 - y * k };
    clamp();
    fling = null; drawn = null; request();
  }
  function zoomAt(sx, sy, k) {
    k = Math.min(MAX_K, Math.max(minK(), k));
    view.x = sx - (sx - view.x) * k / view.k; view.y = sy - (sy - view.y) * k / view.k; view.k = k;
  }

  // ---------- touch and mouse ----------
  const points = new Map();
  let tap = null, fling = null, trail = [];
  const busy = () => points.size > 0 || !!fling;
  function glide(now) {
    const dt = Math.max(0, Math.min(40, now - fling.t)); fling.t = now;
    view.x += fling.vx * dt; view.y += fling.vy * dt;
    const decay = Math.exp(-dt / 260);
    fling.vx *= decay; fling.vy *= decay;
    const { x, y } = view;
    clamp();
    if (view.x !== x) fling.vx = 0;
    if (view.y !== y) fling.vy = 0;
    if (Math.hypot(fling.vx, fling.vy) < 0.02) { fling = null; moved(); } else request();
  }
  const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = e => {
    if (!view || (e.pointerType === 'mouse' && e.button)) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events have no capture */ }
    const caught = !!fling;
    fling = null;
    const [x, y] = local(e);
    points.set(e.pointerId, [x, y]);
    tap = points.size === 1 && !caught ? { x, y, at: e.timeStamp } : null; // stopping a glide is not a tap
    trail = [[e.timeStamp, x, y]];
  };
  const move = e => {
    const old = points.get(e.pointerId);
    if (!old) return;
    const [x, y] = local(e);
    if (tap && Math.hypot(x - tap.x, y - tap.y) < 9) return;
    tap = null;
    if (points.size === 1) {
      view.x += x - old[0]; view.y += y - old[1];
      trail.push([e.timeStamp, x, y]);
      if (trail.length > 6) trail.shift();
    } else {
      const other = [...points].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(old[0] - other[0], old[1] - other[1]), after = Math.hypot(x - other[0], y - other[1]);
      view.x += (x - old[0]) / 2; view.y += (y - old[1]) / 2;
      if (before > 10 && after > 10) zoomAt((x + other[0]) / 2, (y + other[1]) / 2, view.k * after / before);
      trail = [];
    }
    points.set(e.pointerId, [x, y]);
    moved();
  };
  const up = e => {
    if (!points.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && tap && e.timeStamp - tap.at < 700) {
      const { x, y } = tap;
      tap = null;
      onTap(hitTest((x - view.x) / view.k, (y - view.y) / view.k, 22 / view.k, 11 / view.k));
      return;
    }
    if (!points.size && e.type === 'pointerup' && trail.length > 1) {
      const [t0, x0, y0] = trail[0], [t1, x1, y1] = trail[trail.length - 1];
      const dt = Math.max(16, t1 - t0), vx = (x1 - x0) / dt, vy = (y1 - y0) / dt;
      if (e.timeStamp - t1 < 60 && Math.hypot(vx, vy) > 0.15) { fling = { vx, vy, t: performance.now() }; request(); }
    }
    if (points.size === 1) trail = [];
    moved();
  };
  const wheel = e => {
    e.preventDefault();
    if (!view) return;
    const [x, y] = local(e), unit = e.deltaMode === 1 ? 20 : 1;
    fling = null;
    zoomAt(x, y, view.k * Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0016)));
    moved();
  };
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, lostpointercapture: up };
  for (const [k, f] of Object.entries(events)) canvas.addEventListener(k, f);
  canvas.addEventListener('wheel', wheel, { passive: false });

  // ---------- size ----------
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (dead || !w || !h) return;
    const nextDpr = Math.min(2, win.devicePixelRatio || 1);
    Object.assign(box.style, { left: canvas.offsetLeft + 'px', top: canvas.offsetTop + 'px', width: w + 'px', height: h + 'px' });
    if (w === W && h === H && nextDpr === dpr) return;
    const mid = view && W ? [(W / 2 - view.x) / view.k, (H / 2 - view.y) / view.k] : null;
    W = w; H = h; dpr = nextDpr; patterns = {};
    for (const c of [layer, over]) {
      c.width = Math.round(W * (1 + 2 * MARGIN) * dpr); c.height = Math.round(H * (1 + 2 * MARGIN) * dpr);
      c.style.width = c.width / dpr + 'px'; c.style.height = c.height / dpr + 'px';
    }
    drawn = null;
    if (!ready) return;
    if (mid) centre(mid[0], mid[1], view.k); else centre(MAP.w * 0.55, MAP.h * 0.4, minK());
  }
  const observer = new win.ResizeObserver(() => resize());
  observer.observe(canvas);

  const whenReady = f => ready ? f() : queued.push(f);
  loadMap().then(() => {
    if (dead) return;
    buildGeometry();
    buildBorders(); refreshLooks();
    world.width = 2048; world.height = Math.round(2048 * MAP.h / MAP.w);
    world.style.width = world.width + 'px'; world.style.height = world.height + 'px';
    ready = true;
    W = H = 0; resize();
    for (const f of queued.splice(0)) f();
    paintWorld();
    request();
  });

  function update() {
    const key = IDS.map(owner).join() + S?.player + JSON.stringify(S?.links || 0);
    const owners = key !== ownerKey;
    if (owners) { ownerKey = key; buildBorders(); }
    if (refreshLooks() || owners) repaint(owners);
  }

  return {
    // S may be the game state or null (the new game screen: every province shown as its own country)
    setState(next) {
      const now = performance.now();
      if (!next) S = null;
      else if (!S || next.seed !== S.seed || next.t < clock.t) { clock = { t: next.t, at: now, rate: 0, step: 1 }; shown = new Map(); }
      else if (next.t > clock.t) {
        const rate = (next.t - clock.t) / Math.max(1, now - clock.at);
        clock = { t: next.t, at: now, rate: clock.rate ? clock.rate * 0.5 + rate * 0.5 : rate, step: Math.max(1, next.t - clock.t) };
      }
      S = next;
      whenReady(() => { update(); request(); });
    },
    // a named mode, or a painter { fill(pid) -> colour, hatch?(pid) -> bool }
    setMode(next) {
      mode = next;
      if (next === 'army' && !estimate) {
        import('../sim/intel.js').then(m => { estimate = m.view; if (mode === 'army' && ready) update(); }, () => {});
      }
      whenReady(() => { if (refreshLooks()) repaint(true); });
    },
    select(pid) { whenReady(() => { selected = P[pid] ? pid : null; request(); }); },
    highlight(pids, color = BRASS) { whenReady(() => { lit = (pids || []).filter(id => P[id]); litColor = color; request(); }); },
    // zoom: 1 is the whole world across about half the screen height; without it the province is framed
    focus(pid, zoom) {
      whenReady(() => {
        const p = P[pid];
        if (!p || !W) return;
        const k = zoom ? unit() * zoom : Math.min(2.5, 0.6 * Math.min(W / (p.box[2] - p.box[0] + 1), H / (p.box[3] - p.box[1] + 1)));
        centre(p.x, p.y, Math.min(MAX_K, Math.max(minK(), k)));
      });
    },
    effect(pid, kind) {
      whenReady(() => {
        if (still.matches || !P[pid] || !FX[kind]) return;
        effects.push({ pid, kind, at: performance.now() });
        request();
      });
    },
    // where a province's anchor is on screen, in CSS px of the canvas (for popovers and tests)
    locate(pid) { const p = P[pid]; return p && view ? [p.x * view.k + view.x, p.y * view.k + view.y] : null; },
    resize,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      for (const t of [settleT, repaintT, worldT, armyT]) clearTimeout(t);
      observer.disconnect();
      for (const [k, f] of Object.entries(events)) canvas.removeEventListener(k, f);
      canvas.removeEventListener('wheel', wheel);
      box.remove();
      for (const c of [world, layer, over]) c.width = c.height = 0; // iOS holds canvas memory until resized
    },
  };
}
