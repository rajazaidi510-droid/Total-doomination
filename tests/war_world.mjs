import './war_hooks.mjs';
const src = f => import('../src/' + f);
export const [state, paths, armies, battle, air, data] = await Promise.all(
  ['core/state.js', 'sim/paths.js', 'sim/armies.js', 'sim/battle.js', 'sim/air.js'].map(src).concat(import('./war_fix_data.mjs')));
export const { P, IDS } = data;
const { BUILDINGS } = await src('core/config.js');
export const units = o => ({ ...state.emptyUnits(), ...o });
export const key = (a, b) => [a, b].sort().join('|');

const nation = (id, cap) => ({ id, name: id, alive: true, cap, protUntil: 0, nuke: 0, fx: { sat: 1 }, reports: [], inbox: [], res: {},
  st: { battlesWon: 0, battlesLost: 0, captured: 0, lost: 0, killed: 0, casualties: 0 } });

// own: { nid: [pids] }. The first province listed is the capital.
export function world(own = { A: ['L0', 'L1', 'M0', 'M1'], B: ['L2', 'M2', 'L3', 'M3'], C: ['L4', 'M4', 'L5', 'M5'] }, { seed = 1, wars = ['A|B'], allies = [] } = {}) {
  const S = { t: 100, rng: seed >>> 0, nextId: 1, player: 'A', difficulty: 'normal', prov: {}, nat: {}, order: [], armies: {}, battles: {}, holds: {},
    wars: [...wars], allies: [...allies], news: [], stats: {}, coalition: null, links: [] };
  for (const id of IDS) S.prov[id] = { own: null, core: null, b: Object.fromEntries(Object.keys(BUILDINGS).map(k => [k, 0])), q: [], rq: [],
    units: units({}), guests: {}, ready: 100, stab: 100, dev: 1, occUntil: 0, capT: 0, entrench: 0, supplied: true, superiority: null, strikeT: 0 };
  for (const nid in own) {
    S.nat[nid] = nation(nid, own[nid][0]);
    S.order.push(nid);
    for (const pid of own[nid]) S.prov[pid].own = S.prov[pid].core = nid;
  }
  return S;
}
export const addNation = (S, id) => (S.nat[id] = nation(id, null), S.order.push(id), S.nat[id]);

export function act(S, nid, mod, name, args) {
  const why = mod.checks[name](S, nid, args);
  return why ? { ok: false, why } : { ok: true, ...mod.actions[name](S, nid, args) };
}
export function run(S, minutes) {
  for (let i = 0; i < minutes; i++) { S.t++; armies.tick(S); battle.tick(S); air.tick(S); }
}
export const settle = S => { for (let i = 0; i < 20000 && (Object.keys(S.armies).length || Object.keys(S.battles).length || Object.keys(S.holds).length); i++) run(S, 1); };

// every unit that is alive somewhere, plus every unit written off
export function census(S) {
  const sum = units({}), add = u => { for (const k in u) { if (!Number.isInteger(u[k]) || u[k] < 0) throw new Error(`bad count ${k}=${u[k]} at t=${S.t}`); sum[k] += u[k]; } };
  for (const p of Object.values(S.prov)) { add(p.units); Object.values(p.guests).forEach(add); }
  for (const a of Object.values(S.armies)) add(a.units);
  for (const b of Object.values(S.battles)) { add(b.sides.att); b.extra.forEach(c => add(c.units)); }
  for (const h of Object.values(S.holds)) add(h.units);
  add(S.stats.lost || {});
  return sum;
}
