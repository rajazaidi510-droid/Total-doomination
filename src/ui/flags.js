// Flag drawn from nation.flag = {layout, colours[], emblem} (the data's format; no image files).
const rect = (x, y, w, h, f) => `<path fill="${f}" d="M${x} ${y}h${w}v${h}h-${w}z"/>`;
const path = (d, f) => `<path fill="${f}" d="${d}"/>`;
const star = (x, y, r) => Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, k = i % 2 ? r * 0.4 : r; return `${i ? 'L' : 'M'}${(x + Math.cos(a) * k).toFixed(2)} ${(y + Math.sin(a) * k).toFixed(2)}`; }).join('') + 'Z';
const EMBLEM = {
  star: (x, y, f) => path(star(x, y, 4.5), f),
  stars: (x, y, f) => path(star(x - 5, y, 2.2) + star(x, y - 3, 2.2) + star(x + 5, y, 2.2) + star(x, y + 3, 2.2), f),
  crescent: (x, y, f, under) => `<circle cx="${x - 0.5}" cy="${y}" r="4.6" fill="${f}"/><circle cx="${x + 1}" cy="${y - 0.9}" r="3.8" fill="${under}"/>` + path(star(x + 2.6, y - 1.8, 2), f),
  disc: (x, y, f) => `<circle cx="${x}" cy="${y}" r="4" fill="${f}"/>`,
  sun: (x, y, f) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${f}"/><circle cx="${x}" cy="${y}" r="4.2" fill="none" stroke="${f}" stroke-width="1.6" stroke-dasharray="1.1 1.2"/>`,
  diamond: (x, y, f) => path(`M${x} ${y - 5}l5 5-5 5-5-5z`, f),
  cross: (x, y, f) => path(`M${x - 1.5} ${y - 4.5}h3v3h3v3h-3v3h-3v-3h-3v-3h3z`, f),
  wheel: (x, y, f) => `<circle cx="${x}" cy="${y}" r="3.8" fill="none" stroke="${f}" stroke-width="1"/>` + `<path stroke="${f}" stroke-width=".6" d="M${x - 3.8} ${y}h7.600M${x} ${y - 3.8}v7.600M${x - 2.700} ${y - 2.700}l5.400 5.400M${x + 2.700} ${y - 2.700}l-5.400 5.400"/>`,
  leaf: (x, y, f) => path(`M${x} ${y - 5}l1.500 3 2-1-.8 3.500 2.300.5-3.500 2.500.5 1.500h-2v-2h-1v2h-2l.5-1.500-3.500-2.500 2.300-.5-.8-3.500 2 1z`, f),
  eagle: (x, y, f) => path(`M${x} ${y - 3}l1.500 2 5-2-2 4-3 .5 1 3h-5l1-3-3-.5-2-4 5 2z`, f),
  emblem: (x, y, f) => `<circle cx="${x}" cy="${y}" r="3.5" fill="none" stroke="${f}" stroke-width="1.2"/>` + path(`M${x} ${y - 2}l2 2-2 2-2-2z`, f),
};

const bands = (cols, weights = cols.map(() => 1)) => { const t = weights.reduce((a, b) => a + b, 0); let y = 0; return cols.map((f, i) => { const h = 20 * weights[i] / t, out = rect(0, +y.toFixed(3), 30, +h.toFixed(3), f); y += h; return out; }).join(''); };
const starAt = (x, y, r, f) => path(star(x, y, r), f);
const jack = (w, ht, [blue, white, red]) => rect(0, 0, w, ht, blue) + `<path stroke="${white}" stroke-width="${ht / 5}" d="M0 0L${w} ${ht}M${w} 0L0 ${ht}"/><path stroke="${red}" stroke-width="${ht / 13}" d="M0 0L${w} ${ht}M${w} 0L0 ${ht}"/>` +
  rect(w / 2 - ht / 6, 0, ht / 3, ht, white) + rect(0, ht / 3, w, ht / 3, white) + rect(w / 2 - ht / 10, 0, ht / 5, ht, red) + rect(0, ht * 0.4, w, ht / 5, red);
const moon = (x, y, r, f, under) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/><circle cx="${x + r * 0.28}" cy="${y}" r="${r * 0.8}" fill="${under}"/>`;
const RD = '#c8102e', WH = '#f4f4f0', BK = '#17171a', GR = '#0a7d45';
const SPECIAL = {
  USA: () => bands(Array.from({ length: 13 }, (_, i) => (i % 2 ? WH : '#b22234'))) + rect(0, 0, 13, 10.77, '#0a2458') + [0, 1, 2, 3, 4].flatMap(r => Array.from({ length: r % 2 ? 4 : 5 }, (_, c) => starAt(1.5 + c * 2.5 + (r % 2 ? 1.25 : 0), 1.5 + r * 1.95, 0.75, WH))).join(''),
  GBR: () => jack(30, 20, ['#0a2458', WH, RD]),
  AUS: () => rect(0, 0, 30, 20, '#0a2458') + jack(15, 10, ['#0a2458', WH, RD]) + starAt(7.5, 15, 2.6, WH) + starAt(22.5, 3.5, 1.3, WH) + starAt(19, 9, 1.3, WH) + starAt(26, 8, 1.3, WH) + starAt(22.5, 16.5, 1.3, WH) + starAt(24.5, 11.5, 0.7, WH),
  CHN: () => rect(0, 0, 30, 20, '#de2910') + starAt(5, 5, 3, '#ffde00') + starAt(10, 2, 1, '#ffde00') + starAt(12, 4, 1, '#ffde00') + starAt(12, 7, 1, '#ffde00') + starAt(10, 9, 1, '#ffde00'),
  TUR: () => rect(0, 0, 30, 20, '#e30a17') + moon(10.6, 10, 5, WH, '#e30a17') + starAt(17, 10, 2.5, WH),
  PSE: () => bands([BK, WH, GR]) + path('M0 0L13 10L0 20z', RD),
  JOR: () => bands([BK, WH, GR]) + path('M0 0L15 10L0 20z', RD) + starAt(5, 10, 1.8, WH),
  IND: () => bands(['#ff9933', WH, '#138808']) + EMBLEM.wheel(15, 10, '#000080'),
  BRA: () => rect(0, 0, 30, 20, '#009c3b') + path('M15 2L28 10L15 18L2 10z', '#ffdf00') + '<circle cx="15" cy="10" r="4.6" fill="#002776"/><path fill="none" stroke="#f4f4f0" stroke-width=".8" d="M10.700 8.600q5-1.200 8.800 2.800"/>',
  ZAF: () => rect(0, 0, 30, 10, '#e03c31') + rect(0, 10, 30, 10, '#001489') + '<path fill="none" stroke="#f4f4f0" stroke-width="7" d="M0 0L13 10H31M0 20L13 10"/><path fill="none" stroke="#007749" stroke-width="4.4" d="M0 0L13 10H31M0 20L13 10"/>' + path('M0 3.200L8.800 10L0 16.800z', '#ffb81c') + path('M0 4.800L6.800 10L0 15.200z', BK),
  SAU: () => rect(0, 0, 30, 20, '#006c35') + `<path fill="none" stroke="${WH}" stroke-width="1.6" stroke-linecap="round" d="M7 8q2-4 3 0t3-1 3 1 3-2 4 1M9 6h2M17 5.500h3"/><path fill="none" stroke="${WH}" stroke-width="1" d="M7 14h15M20 12.500v3"/>`,
  KOR: () => rect(0, 0, 30, 20, WH) + '<path fill="#cd2e3a" d="M10 10a5 5 0 0 1 10 0z"/><path fill="#0047a0" d="M10 10a5 5 0 0 0 10 0z"/><circle cx="12.500" cy="10" r="2.500" fill="#cd2e3a"/><circle cx="17.500" cy="10" r="2.500" fill="#0047a0"/>' +
    `<path stroke="${BK}" stroke-width=".8" d="M3 6l4-3.500M3.900 7l4-3.500M4.800 8l4-3.500M22 2.500l4 3.500M21.100 3.500l4 3.500M20.200 4.500l4 3.500M3 14l4 3.500M3.900 13l4 3.500M4.800 12l4 3.500M22 17.500l4-3.500M21.100 16.500l4-3.500M20.200 15.500l4-3.500"/>`,
  CHL: () => bands([WH, '#d52b1e']) + rect(0, 0, 10, 10, '#0039a6') + starAt(5, 5, 3, WH),
  GRC: () => bands(Array.from({ length: 9 }, (_, i) => (i % 2 ? WH : '#0d5eaf'))) + rect(0, 0, 11.11, 11.11, '#0d5eaf') + rect(4.44, 0, 2.22, 11.11, WH) + rect(0, 4.44, 11.11, 2.22, WH),
  CUB: () => bands(['#002a8f', WH, '#002a8f', WH, '#002a8f']) + path('M0 0L17 10L0 20z', '#cb1515') + starAt(5.5, 10, 2.6, WH),
  ARE: () => bands(['#00732f', WH, BK]) + rect(0, 0, 8, 20, '#ff0000'),
  KWT: () => bands(['#007a3d', WH, '#ce1126']) + path('M0 0L8 6.670V13.330L0 20z', BK),
  QAT: () => rect(0, 0, 30, 20, '#8a1538') + path('M0 0H8' + Array.from({ length: 9 }, (_, i) => `L12 ${(i * 20 / 9 + 10 / 9).toFixed(2)}L8 ${((i + 1) * 20 / 9).toFixed(2)}`).join('') + 'H0z', WH),
  NPL: () => rect(0, 0, 30, 20, WH) + '<path fill="#dc143c" stroke="#003893" stroke-width="1.200" d="M5 1L22 10H12L23 19H5z"/>' + moon(10.5, 7, 2.2, WH, '#dc143c') + starAt(10.5, 15, 2.6, WH),
  LBN: () => bands([RD, WH, RD], [1, 2, 1]) + EMBLEM.leaf(15, 10, GR),
  CAN: () => rect(0, 0, 30, 20, WH) + rect(0, 0, 7.5, 20, RD) + rect(22.5, 0, 7.5, 20, RD) + `<g transform="translate(15 10) scale(1.35) translate(-15 -10)">${EMBLEM.leaf(15, 10, RD)}</g>`,
  SYR: () => bands(['#007a3d', WH, BK]) + starAt(9, 10, 2.2, '#ce1126') + starAt(15, 10, 2.2, '#ce1126') + starAt(21, 10, 2.2, '#ce1126'),
  ESP: () => bands(['#aa151b', '#f1bf00', '#aa151b'], [1, 2, 1]) + rect(8, 7.5, 3.5, 5, '#aa151b') + rect(8, 6.5, 3.5, 1, '#8a6d00'),
  THA: () => bands(['#a51931', WH, '#2d2a4a', WH, '#a51931'], [1, 1, 2, 1, 1]),
  PRK: () => bands(['#024fa2', WH, '#ed1c27', WH, '#024fa2'], [6, 2, 18, 2, 6]) + '<circle cx="10" cy="10" r="4" fill="#f4f4f0"/>' + starAt(10, 10, 3.8, '#ed1c27'),
  ARG: () => bands(['#62b0e3', WH, '#62b0e3']) + EMBLEM.sun(15, 10, '#f6b40e'),
  AZE: () => bands(['#00b5e2', '#ef3340', '#509e2f']) + moon(14, 10, 3.2, WH, '#ef3340') + starAt(18, 10, 1.7, WH),
  EGY: () => bands([RD, WH, BK]) + EMBLEM.eagle(15, 10, '#b8860b'),
  PHL: () => bands(['#0038a8', '#ce1126']) + path('M0 0L14 10L0 20z', WH) + EMBLEM.sun(5, 10, '#d9a300'),
};
// the drawing above is used only while the country still flies the flag the data gave it
const KEEP = { ARG: 'h3', AZE: 'h3', EGY: 'h3', USA: 'canton', GBR: 'saltire', AUS: 'canton', CHN: 'plain', TUR: 'plain', PSE: 'triangle', JOR: 'triangle', IND: 'h3', BRA: 'plain', ZAF: 'triangle', SAU: 'plain', KOR: 'plain', CHL: 'canton', GRC: 'canton', CUB: 'triangle', ARE: 'v2', KWT: 'triangle', QAT: 'v2', NPL: 'triangle', LBN: 'h3', CAN: 'v3', SYR: 'h3', ESP: 'h3', THA: 'h3', PRK: 'h3', PHL: 'triangle' };

export function flagSvg(flag, cls = 'flag', id) {
  if (SPECIAL[id] && flag?.layout === KEEP[id]) return `<svg class="${cls}" viewBox="0 0 30 20" aria-hidden="true">${SPECIAL[id]()}</svg>`;
  const c = (flag?.colours || flag?.colors || ['#6b7480']).map(x => (/^#[0-9a-f]{3,8}$/i.test(x) ? x : '#6b7480'));
  const at = i => c[Math.min(i, c.length - 1)];
  const b = c.length > 1 ? c[1] : '#f4efe2', d = c[2] || b;
  let out = rect(0, 0, 30, 20, at(0)), x = 15, y = 10;
  switch (flag?.layout) {
    case 'v2': out += rect(15, 0, 15, 20, b); x = 7.5; break;
    case 'v3': out += rect(10, 0, 10, 20, b) + rect(20, 0, 10, 20, d); break;
    case 'h2': out += rect(0, 10, 30, 10, b); break;
    case 'h3': out += rect(0, 6.67, 30, 6.67, b) + rect(0, 13.33, 30, 6.67, d); break;
    case 'triangle': out = bands(c.slice(0, -1)) + path('M0 0L13 10L0 20z', c.at(-1)); x = 4.5; break;
    case 'hoist': out = rect(0, 0, 30, 20, at(1)) + rect(0, 0, 7.5, 20, at(0)); x = 18.75; break;
    case 'canton': out += rect(0, 4, 30, 4, b) + rect(0, 12, 30, 4, b) + rect(0, 0, 14, 11, d); x = 7; y = 5.5; break;
    case 'diag': out += path('M30 0v20H0z', b) + (c.length > 2 ? path('M0 20L30 0v4L6 20zM24 0h6L0 20v-4z', d) : ''); break;
    case 'saltire': out += `<path stroke="${b}" stroke-width="4" d="M0 0l30 20M30 0L0 20"/>`; break;
    case 'cross': out += rect(12, 0, 6, 20, b) + rect(0, 7, 30, 6, b); break;
    case 'nordic': out += rect(8, 0, 4, 20, b) + rect(0, 8, 30, 4, b); break;
    case 'border': out = rect(0, 0, 30, 20, b) + rect(3, 3, 24, 14, at(0)); break;
  }
  const mid = out.match(/#[0-9a-f]+/gi);
  const under = flag?.layout === 'v3' || flag?.layout === 'h3' || flag?.layout === 'hoist' ? b : flag?.layout === 'canton' ? d : at(0);
  const ink = [c[3], c[2], c[1], c[0], '#f4efe2', '#14100a'].find(v => v && v.toLowerCase() !== under.toLowerCase()) || mid[0];
  const em = flag?.emblem && flag.emblem !== 'none' ? (EMBLEM[flag.emblem] || EMBLEM.emblem)(x, y, ink, under) : '';
  return `<svg class="${cls}" viewBox="0 0 30 20" aria-hidden="true">${out}${em}</svg>`;
}
