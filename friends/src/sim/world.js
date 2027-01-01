// Loads data/world.json and seeds the living world into a new game.
import { P } from '../map/data.js';
import { provsOf } from '../core/state.js';
import { ensure, key, clampV, armyCount, link } from './geo.js';
import { seedPassages } from './passages.js';
import { addBloc } from './blocs.js';
import { seedDisputes } from './disputes.js';

export const W = { nations: {}, relations: [], rivalries: [], claims: [], guarantees: [], bases: [], sanctions: [], conflicts: [], blocs: [], disputes: [], passages: [] };
const URL_ = new URL('../../data/world.json', import.meta.url);
const NODE = typeof process !== 'undefined' && !!process.versions?.node;
// The browser must await this before newGame. Node loads it on import.
export async function loadWorld() {
  if (W.loaded) return W;
  let d;
  if (NODE) {
    const fs = await import('node:fs');
    if (!fs.existsSync(URL_)) return W; // tests with fixtures
    d = JSON.parse(fs.readFileSync(URL_, 'utf8'));
  } else {
    const r = await fetch(URL_);
    if (!r.ok) throw new Error('world.json did not load');
    d = await r.json();
  }
  return Object.assign(W, d, { loaded: true });
}
if (NODE) await loadWorld();

const TIER_DEV = { super: 5, great: 4, regional: 3, middle: 2, small: 1, micro: 1 };

// scale(S, nid, {econ, mil, dev}) is core's helper that sizes a nation's economy and army
export function seedWorld(S, scale, data = W) {
  ensure(S);
  const has = id => !!S.nat[id];
  for (const nid of S.order) {
    const n = S.nat[nid], d = data.nations?.[nid] || {};
    for (const k of ['name', 'short', 'adj', 'gov', 'leaderTitle', 'color', 'flag', 'rich', 'resRating', 'geoRating', 'geoWhy']) if (d[k] !== undefined) n[k] = d[k];
    Object.assign(n, {
      gov: n.gov || 'hybrid', tier: d.tier || 'small', nuke: d.nuke || 0, gdp: d.gdp ?? 10, mil: d.mil ?? 10, pop: d.pop ?? 5,
      exports: d.exports || [], imports: d.imports || [], threat: 0, aggro: 0, weary: 0, blocs: [],
    });
    // a province carries its own share of the economy, so borders can move and countries can split
    for (const pid of provsOf(S, nid)) {
      S.prov[pid].gdp = n.gdp * (P[pid]?.share ?? 1 / provsOf(S, nid).length);
      S.prov[pid].was = nid;
    }
    S.known[nid] = 1;
    if (data.nations?.[nid]) scale?.(S, nid, { mil: n.mil, dev: TIER_DEV[n.tier] || 1 });
  }
  for (const [a, b, v, why] of data.relations || []) {
    if (!has(a) || !has(b) || a === b) continue;
    S.rel[key(a, b)] = { v: clampV(v), g: [{ k: 'history', v: clampV(v), t: 0, text: why || 'Old history' }] };
    link(S, a, b);
  }
  for (const b of data.blocs || []) addBloc(S, { ...b, members: (b.members || []).filter(has), made: false });
  for (const r of data.rivalries || []) if (has(r.a) && has(r.b)) { S.rivals.push({ a: r.a, b: r.b, heat: r.heat || 1, about: r.about || 'old quarrels' }); link(S, r.a, r.b); }
  for (const c of data.claims || []) {
    const on = S.prov[c.on]?.own || c.on;
    if (has(c.by) && has(on) && c.by !== on) { S.claims.push({ by: c.by, on: c.on, over: c.over || S.nat[on].name }); link(S, c.by, on); }
  }
  for (const g of data.guarantees || []) if (has(g.by) && has(g.of)) { S.guar.push({ by: g.by, of: g.of }); link(S, g.by, g.of); }
  for (const b of data.bases || []) if (has(b.by) && has(b.in) && b.by !== b.in) { S.deals.push({ id: S.nextId++, a: b.in, b: b.by, kind: 'basing', give: {}, get: {}, t: 0, endT: null }); link(S, b.by, b.in); }
  for (const s of data.sanctions || []) {
    const senders = S.blocs[s.by]?.members || (has(s.by) ? [s.by] : []);
    for (const by of senders) if (has(s.on) && by !== s.on && !S.sanctions.some(x => x.by === by && x.on === s.on)) S.sanctions.push({ id: S.nextId++, by, on: s.on, lvl: s.level || 1, t: 0, why: 'old disputes' });
  }
  for (const c of data.conflicts || []) if (c.kind === 'war' && has(c.a) && has(c.b)) { S.wars.push({ id: S.nextId++, a: c.a, b: c.b, t: 0 }); S.acted[`war|${c.a}|${c.b}`] = 0; }
  seedDisputes(S, data.disputes);
  seedPassages(S, data.passages);
  for (const nid of S.order) S.nat[nid].army0 = armyCount(S, nid);
}
