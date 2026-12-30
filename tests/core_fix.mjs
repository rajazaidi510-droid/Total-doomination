// B's tests: a fixture map, and every other worker's sim module swapped for a stub. core/ and B's sim files are real.
import { register } from 'node:module';

const stub = `
export const actions = {}, checks = {}, tick = () => {};
export const siteFactor = (S, pid) => (globalThis.__site?.pid === pid ? globalThis.__site : null);
export const waterFactor = () => globalThis.__water ?? 1;
export const tollIncome = () => globalThis.__tolls?.earned || 0;
export const tradeFactor = () => globalThis.__tolls?.factor ?? 1;
export const unrestMod = () => ({ output: 1, def: 1 });
export const seedWorld = S => globalThis.__seed?.(S);`;
const hooks = `
const re = /\\/(world|passages|invest|trade|blocs|geo|disputes|armies|battle|air|intel|diplomacy|events|ai|victory|unrest|projects)\\.js$/;
export async function resolve(spec, ctx, next) {
  if (ctx.parentURL?.includes('/src/') && re.test(spec)) return { url: 'data:text/javascript,' + ${JSON.stringify(encodeURIComponent(stub))}, shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));

export const state = await import('../src/core/state.js');
export const game = await import('../src/core/game.js');
export const save = await import('../src/core/save.js');
export const [economy, build, research, market, nation] = await Promise.all(
  ['economy', 'build', 'research', 'market', 'nation'].map(n => import(`../src/sim/${n}.js`)));
export const { P, IDS } = await import('../src/map/data.js');
export const config = await import('../src/core/config.js');

// SUP: three provinces in a row plus an island. MID: two. S01..S12: single small states in a chain.
const add = (id, c, extra = {}) => {
  P[id] = { id, c, name: id, x: IDS.length * 100, y: 0, eco: 'balanced', ter: 'plains', pop: 10, coast: true, land: [], sea: [], ocean: [], share: 1, ...extra };
  IDS.push(id);
};
const join = (a, b) => { P[a].land.push(b); P[b].land.push(a); };
add('SUP_A', 'SUP', { share: 0.4, isCap: true });
add('SUP_B', 'SUP', { share: 0.3 });
add('SUP_C', 'SUP', { share: 0.2, val: { tags: ['chips', 'oil'], w: 4, why: 'test' } });
add('SUP_I', 'SUP', { share: 0.1 });
add('MID_A', 'MID', { share: 0.6, isCap: true });
add('MID_B', 'MID', { share: 0.4 });
for (let i = 1; i <= 12; i++) add(`S${String(i).padStart(2, '0')}`, `S${String(i).padStart(2, '0')}`);
join('SUP_A', 'SUP_B'); join('SUP_B', 'SUP_C'); join('SUP_C', 'MID_A'); join('MID_A', 'MID_B'); join('MID_B', 'S01');
for (let i = 1; i < 12; i++) join(`S${String(i).padStart(2, '0')}`, `S${String(i + 1).padStart(2, '0')}`);

const { econFromGdp, scaleStart } = state;
export const DATA = { SUP: { gdp: 30000, mil: 100, dev: 5 }, MID: { gdp: 400, mil: 40, dev: 2 } };
globalThis.__seed = S => {
  for (const nid of S.order) {
    const d = DATA[nid] || { gdp: 4, mil: 5, dev: 1 };
    scaleStart(S, nid, { econ: econFromGdp(d.gdp), mil: d.mil, dev: d.dev });
  }
};
export const newGame = (o = {}) => state.newGame({ seed: 7, player: 'MID', ...o });
export const run = (S, min) => { for (let i = 0; i < min; i++) game.step(S); };
export const rich = (S, nid, v = 1e6) => { for (const r of config.RES) S.nat[nid].res[r] = v; };
