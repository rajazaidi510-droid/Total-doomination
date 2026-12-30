// Is the start fun? A sensible scripted player over the first game days, on the real world.
// Run: node tests/first_day.mjs PAK [days]     (one country per run, so each stays under a minute)
import { loadMap, P } from '../src/map/data.js';
await loadMap();
const world = await import('../src/sim/world.js');
await world.loadWorld?.();
const { newGame, provsOf } = await import('../src/core/state.js');
const { step, act, can } = await import('../src/core/game.js');
const eco = await import('../src/sim/economy.js');
const build = await import('../src/sim/build.js');
const nation = await import('../src/sim/nation.js');
const { TECHS, BUILDINGS, RES, TRADABLE } = await import('../src/core/config.js');

const me = process.argv[2] || 'PAK', days = +process.argv[3] || 3;
const S = newGame({ seed: 11, player: me });
const n = S.nat[me], done = {}, early = {};
const go = (name, args) => {
  const r = act(S, me, name, args);
  if (r.ok) { done[name] = (done[name] || 0) + 1; if (S.t <= 600) early[name] = (early[name] || 0) + 1; }
  return r.ok;
};
const units = () => eco.armyOf(S, me);
const where = () => provsOf(S, me).map(id => [id, units && Object.values(S.prov[id].units).reduce((a, b) => a + b, 0)]);
const cap0 = n.cap, army0 = units(), top = where().sort((a, b) => b[1] - a[1]).slice(0, 4);
const WANT = ['farm', 'market', 'mine', 'infra', 'school', 'research', 'barracks', 'factory', 'refinery', 'fortress', 'port'];
const options = () => {
  const out = [];
  for (const pid of provsOf(S, me)) for (const b of WANT) if (!can(S, me, 'build', { pid, b })) {
    const c = build.cost(S, me, 'build', b, build.nextLevel(S, pid, b));
    if (Object.entries(c).every(([r, v]) => n.res[r] >= v)) out.push({ pid, b, lvl: build.nextLevel(S, pid, b) });
  }
  return out.sort((a, b) => a.lvl - b.lvl || WANT.indexOf(a.b) - WANT.indexOf(b.b));
};
const canRecruit = () => {
  const c = build.cost(S, me, 'unit', 'inf', 10);
  return !can(S, me, 'recruit', { pid: n.cap, u: 'inf', n: 10 }) && Object.entries(c).every(([r, v]) => n.res[r] >= v);
};
const nextTech = () => Object.keys(TECHS).find(id => !can(S, me, 'research', { id }) && !n.rs);

function play() {
  if (n.decision) for (let i = 0; i < 3; i++) if (go('decide', { choice: i })) break;
  const tech = nextTech();
  if (tech) go('research', { id: tech });
  for (let k = 0; k < 3 && build.buildQueue(S, me).length < build.slots(S, me); k++) {
    const o = options()[0];
    if (!o || !go('build', o)) break;
  }
  // spare money becomes soldiers: the best unit on offer, a full batch, in every idle province
  for (const pid of provsOf(S, me)) {
    const inc = eco.income(S, me);
    if (inc.net.food <= 0.1 * inc.prod.food || inc.net.gold <= 0.2 * inc.prod.gold || inc.net.oil < 0) break;
    if (S.prov[pid].rq.length) continue;
    for (const [u, size] of [['tank', build.maxBatch(S, pid) / 4 | 0], ['inf', build.maxBatch(S, pid)], ['inf', 10]]) {
      const c = build.cost(S, me, 'unit', u, size);
      if (n.res.gold > 3 * c.gold && Object.entries(c).every(([r, v]) => n.res[r] >= v) && go('recruit', { pid, u, n: size })) break;
    }
  }
  const cap = eco.caps(S, me);
  for (const r of TRADABLE) {
    if (n.res[r] > 0.8 * cap[r] && n.res.gold < 0.8 * cap.gold) go('trade', { res: r, n: Math.floor(n.res[r] - 0.5 * cap[r]), side: 'sell' });
    else if (n.res[r] < 60 && n.res.gold > 800) go('trade', { res: r, n: 100, side: 'buy' });
    else if (n.res.gold > 0.8 * cap.gold && n.res[r] < 0.5 * cap[r]) go('trade', { res: r, n: Math.floor(0.5 * cap[r] - n.res[r]), side: 'buy' });
  }
}
const deal = () => {
  const near = new Set();
  for (const id of provsOf(S, me)) for (const x of [...P[id].land, ...(P[id].sea || []).map(l => l[0]), ...(P[id].ocean || []).map(l => l[0])]) if (S.prov[x].own !== me) near.add(S.prov[x].own);
  for (const to of [...near, 'CHN', 'USA', 'IND', 'DEU', 'AUS']) if (to !== me && go('propose', { to, kind: 'free', give: {}, get: {} })) return to;
  return null;
};

const gold = [], idle = [], full = {}, sick = { famine: 0, broke: 0, debt: 0 };
let partner = null, t0 = performance.now();
for (let h = 0; h < days * 24; h++) {
  const cap = eco.caps(S, me);
  if (!options().length && !canRecruit() && !nextTech() && build.buildQueue(S, me).length === 0) idle.push(h);
  for (const r of RES) if (n.res[r] >= cap[r] - 1) full[r] = (full[r] || 0) + 1;
  if (n.famine) sick.famine++; if (n.broke) sick.broke++; if (n.debt) sick.debt++;
  gold.push(Math.round(n.res.gold));
  play();
  if (h === 1) partner = deal();
  if (h === 2) for (const id of ['lowtax', 'subsidies', 'schooling']) if (go('policy', { id, on: true })) break;
  for (let m = 0; m < 60; m++) step(S);
  if (performance.now() - t0 > 50000) { console.log('stopped at hour', h, '(time budget)'); break; }
}
const i = eco.income(S, me), a = units(), cap = eco.caps(S, me);
console.log(`== ${n.name}: start army inf ${army0.inf} tank ${army0.tank} art ${army0.art} air ${army0.air} sf ${army0.sf}, top provinces ${top.map(([id, v]) => `${id}${id === cap0 ? '*' : ''}:${v}`).join(' ')}`);
console.log('gold by hour', gold.join(' '));
console.log('first 10 min at 60x (10 game h):', JSON.stringify(early));
console.log('all', days, 'days:', JSON.stringify(done), 'deal with', partner);
console.log('idle hours', idle.length, idle.slice(0, 12).join(), '| full-store hours', JSON.stringify(full), '| sick hours', JSON.stringify(sick));
console.log('end net g/f/s/o', i.net.gold, i.net.food, i.net.steel, i.net.oil, '| gold', Math.round(n.res.gold), 'cap', cap.gold, '| army inf', a.inf, '| ms', Math.round(performance.now() - t0));
