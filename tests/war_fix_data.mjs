// 0..5 a land row, 6..11 the row below it; X* are across water.
const at = (x, y, o = {}) => ({ x, y, land: [], sea: [], ocean: [], coast: false, ter: 'plains', pop: 10, ...o });
export const P = {};
for (let i = 0; i < 6; i++) {
  P['L' + i] = at(1000 + i * 100, 1000);
  P['M' + i] = at(1000 + i * 100, 1100);
}
const link = (a, b) => { P[a].land.push(b); P[b].land.push(a); };
for (let i = 0; i < 6; i++) { link('L' + i, 'M' + i); if (i) { link('L' + (i - 1), 'L' + i); link('M' + (i - 1), 'M' + i); } }
P.X0 = at(1700, 1000, { coast: true }); P.X1 = at(1700, 1100, { coast: false }); P.X2 = at(6000, 1000, { coast: true });
link('X0', 'X1');
for (const id of ['L0', 'L5', 'M5']) P[id].coast = true;
const water = (k, a, b, d) => { P[a][k].push([b, d]); P[b][k].push([a, d]); };
water('sea', 'L5', 'X0', 300);
water('sea', 'M5', 'L0', 500);
water('ocean', 'X0', 'X2', 9000);
P.M2.ter = 'mountains';
for (const id in P) P[id].name = id;
export const IDS = Object.keys(P);
export const MAP = { w: 10000, h: 5000, p: Object.values(P) };
