// Plays whole games headless. node tests/sim_fast.mjs [--seed 1] [--days 30] [--policy idle|trader|bully_usa|bully_small|conqueror] [--difficulty normal] [--quiet]
import { fileURLToPath } from 'node:url';
import { loadMap } from '../src/map/data.js';
import { newGame, provsOf } from '../src/core/state.js';
import { step, act } from '../src/core/game.js';
import { think } from '../src/sim/ai.js';
import { conflicts, enemies } from '../src/sim/diplomacy.js';
import { relevant, neighbours } from '../src/sim/geo.js';
import { gdp } from '../src/sim/economy.js';
import { strength } from '../src/sim/intel.js';
import { DAY, H } from '../src/core/config.js';

await loadMap();
export const POLICY_NATION = { idle: 'PAK', trader: 'NLD', bully_usa: 'USA', bully_small: 'PRY', conqueror: 'PAK' };

const answer = (S, me, yes) => {
  for (const o of [...S.offers]) if (o.to === me) act(S, me, 'answerOffer', { id: o.id, yes });
  for (const d of [...S.demands]) if (d.to === me && d.state === 'open') act(S, me, 'answerDemand', { id: d.id, how: yes ? 'accept' : 'refuse' });
};
const weakest = (S, list) => list.filter(x => S.nat[x]?.alive).sort((a, b) => (S.nat[a].pow || 0) - (S.nat[b].pow || 0));

const POLICIES = {
  idle() {},
  trader(S, me) {
    answer(S, me, true);
    if (S.t % (3 * H)) return;
    for (const x of relevant(S, me)) if (act(S, me, 'propose', { to: x, kind: 'free', give: {}, get: {} }).ok) break;
    for (const x of neighbours(S, me)) if (act(S, me, 'offerPact', { nid: x }).ok) break;
  },
  bully_usa(S, me) {
    answer(S, me, false);
    if (S.t % (12 * H)) return;
    const small = weakest(S, ['CUB', 'PAN', 'VEN', 'MEX', 'HTI', 'NIC', 'HND', 'CAN', 'IRN']);
    for (const x of small.slice(0, 4)) if (act(S, me, 'demand', { to: x, want: { type: 'money', gold: 300 } }).ok) break;
    if (act(S, me, 'sanction', { on: small[(S.t / (12 * H)) % small.length], lvl: 2 }).ok && S.t === DAY) act(S, me, 'declareWar', { nid: 'CUB' });
  },
  bully_small(S, me) {
    answer(S, me, false);
    if (S.t % (6 * H)) return;
    for (const x of ['USA', 'BRA', 'CHN']) { act(S, me, 'denounce', { nid: x }); if (act(S, me, 'sanction', { on: x, lvl: 3 }).ok) break; }
    for (const x of weakest(S, [...neighbours(S, me)])) if (act(S, me, 'declareWar', { nid: x }).ok) break;
    if (enemies(S, me).length) think(S, me);
  },
  conqueror(S, me) {
    answer(S, me, false);
    const n = S.nat[me];
    // test-only war chest, so that the conquest actually happens and the world has something to answer
    if (S.t % (6 * H) === 1) {
      for (const r in n.res) n.res[r] = Math.max(n.res[r], 3000);
      const u = S.prov[n.cap].units;
      u.inf += 150; u.tank += 60; u.sf += 12;
    }
    if (S.t % 30) return;
    if (!enemies(S, me).length) for (const x of weakest(S, [...neighbours(S, me)])) if (act(S, me, 'declareWar', { nid: x }).ok) break;
    think(S, me);
    for (const x of enemies(S, me)) if (strength(S, me, x) < 20) act(S, me, 'offerPeace', { nid: x, terms: {} });
  },
};

export function check(S) {
  const bad = [];
  const walk = (v, path, seen) => {
    if (typeof v === 'number') { if (!Number.isFinite(v)) bad.push(path + ' = ' + v); return; }
    if (v === undefined || typeof v === 'function') bad.push(path + ' is ' + typeof v);
    if (!v || typeof v !== 'object') return;
    if (seen.has(v)) return void bad.push(path + ' is shared or cyclic');
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== Array.prototype) bad.push(path + ' is not plain');
    seen.add(v);
    for (const k in v) walk(v[k], path + '.' + k, seen);
    seen.delete(v);
  };
  walk(S, 'S', new Set());
  const live = n => !!S.nat[n]?.alive;
  const units = (u, at) => { for (const k in u) if (!(u[k] >= 0) || !Number.isInteger(u[k])) bad.push(`${at}.${k} = ${u[k]}`); };
  for (const pid in S.prov) {
    const p = S.prov[pid];
    if (p.own !== null && !S.nat[p.own]) bad.push(pid + ' owner ' + p.own);
    units(p.units, pid);
    for (const g in p.guests) units(p.guests[g], pid + ' guest ' + g);
  }
  for (const n of S.order) for (const r in S.nat[n].res) if (S.nat[n].res[r] < -0.01) bad.push(`${n}.${r} = ${S.nat[n].res[r]}`);
  for (const w of S.wars) if (!live(w.a) || !live(w.b)) bad.push(`war with the dead ${w.a} ${w.b}`);
  for (const p of S.pacts) { if (!live(p.a) || !live(p.b)) bad.push('pact with the dead'); if (S.wars.some(w => (w.a === p.a && w.b === p.b) || (w.a === p.b && w.b === p.a))) bad.push(`pact and war ${p.a} ${p.b}`); }
  for (const x of [...S.offers, ...S.demands]) if (!S.nat[x.from] || !S.nat[x.to]) bad.push('message from nowhere');
  for (const a of Object.values(S.armies)) { units(a.units, 'army ' + a.id); if (!S.nat[a.own]) bad.push('army of nobody'); }
  for (const b of Object.values(S.blocs)) if (b.members.some(m => !S.nat[m])) bad.push('bloc ' + b.name + ' has a ghost');
  for (const m of S.coalition?.members || []) if (!S.nat[m]) bad.push('coalition ghost');
  return bad;
}

export function run({ seed = 1, days = 30, policy = 'idle', difficulty = 'normal', nation = POLICY_NATION[policy], quiet = true } = {}) {
  const S = newGame({ seed, player: nation, difficulty, maxDays: days });
  const me = nation, rows = [], start = { gdp: gdp(S, me), provs: provsOf(S, me).length };
  const before = new Set(S.sanctions.map(s => s.by + s.on));
  let max = 0, sum = 0, dayMax = 0, daySum = 0, first = {};
  const note = k => { first[k] ??= +(S.t / DAY).toFixed(2); };
  while (!S.over && S.t < days * DAY) {
    const a = performance.now();
    step(S);
    const d = performance.now() - a;
    sum += d; daySum += d; if (d > dayMax) dayMax = d; if (d > max) max = d;
    if (!S.over && S.nat[me]?.alive) POLICIES[policy](S, me);
    if (S.t % H === 0 || S.over) {
      const bad = check(S);
      if (bad.length) throw new Error(`seed ${seed} t ${S.t}: ${bad.slice(0, 5).join('; ')}`);
      if (S.sanctions.some(s => s.on === me && !before.has(s.by + s.on))) note('sanctioned');
      if (S.wars.some(w => w.b === me)) note('attacked');
      if (S.coalition?.target === me) { if (first.coalition === undefined) first.coalitionAtProvs = provsOf(S, me).length; note('coalition'); }
    }
    if (S.t % DAY === 0 || S.over) {
      const alive = S.order.filter(n => S.nat[n].alive), top = alive.reduce((a, b) => provsOf(S, b).length > provsOf(S, a).length ? b : a);
      const row = {
        day: +(S.t / DAY).toFixed(1), alive: alive.length, wars: conflicts(S), pairs: S.wars.length, sanc: S.sanctions.length, deals: S.deals.length, pacts: S.pacts.length,
        blocs: Object.keys(S.blocs).length, coal: S.coalition ? `${S.coalition.target}:${S.coalition.members.length}` : '-',
        top: `${top}:${provsOf(S, top).length}`, me: S.nat[me]?.alive ? `${provsOf(S, me).length}p gdp${Math.round(100 * gdp(S, me) / start.gdp)}%` : 'dead',
        avgMs: +(daySum / DAY).toFixed(2), maxMs: Math.round(dayMax),
      };
      rows.push(row); daySum = dayMax = 0;
      if (!quiet) console.log(JSON.stringify(row));
    }
  }
  return { S, rows, first, over: S.over, avgMs: sum / S.t, maxMs: max, saveMB: JSON.stringify(S).length / 1e6 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
  const opts = { quiet: process.argv.includes('--quiet') };
  for (const k of ['seed', 'days', 'policy', 'difficulty', 'nation']) if (arg(k) !== undefined) opts[k] = k === 'seed' || k === 'days' ? +arg(k) : arg(k);
  const r = run(opts);
  console.log(JSON.stringify({ policy: opts.policy || 'idle', seed: opts.seed || 1, first: r.first, over: r.over, avgMs: +r.avgMs.toFixed(2), maxMs: Math.round(r.maxMs), saveMB: +r.saveMB.toFixed(2) }));
}
