// Where does a sim step spend its time? Real world, fixed seed.
//   node tools/profile_sim.mjs [--days 10] [--seed 1] [--player PAK]   timings, worst steps, state hashes
//   node tools/profile_sim.mjs --ops                                   call counts and CPU samples (slower; counts do not depend on machine load)
// Speed work must not change results: the "hash" lines must match before and after for the same arguments.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PerformanceObserver, performance } from 'node:perf_hooks';
import { Session } from 'node:inspector/promises';
import { loadavg } from 'node:os';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const days = +arg('days', 10), seed = +arg('seed', 1), player = arg('player', 'PAK'), ops = process.argv.includes('--ops');
const src = f => new URL('../src/' + f, import.meta.url);

let session;
if (ops) {
  session = new Session(); session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true });
}

await (await import(src('map/data.js'))).loadMap();
await (await import(src('sim/world.js'))).loadWorld?.();
const state = await import(src('core/state.js'));
// same order as core/game.js, so the run is the same as step()
const names = readFileSync(src('core/game.js'), 'utf8').match(/const TICKS = \[([^\]]+)\]/)[1].split(',').map(s => s.trim());
const mods = await Promise.all(names.map(n => import(src(`sim/${n}.js`))));

const S = state.newGame({ seed, player });
const gcs = [], obs = new PerformanceObserver(() => {});
obs.observe({ entryTypes: ['gc'] });
const steps = days * 1440, took = new Float64Array(steps), per = new Float64Array(names.length), peak = new Float64Array(names.length);
const worst = [], hashes = [], split = new Float64Array(names.length);
let overAt = null;

if (ops) { await session.post('Profiler.takePreciseCoverage'); await session.post('Profiler.setSamplingInterval', { interval: 200 }); await session.post('Profiler.start'); }
const captured = () => { let n = 0; for (const k in S.nat) n += S.nat[k].st?.captured || 0; return n; };

for (let i = 0; i < steps; i++) {
  const c0 = captured(), id0 = S.nextId, t0 = S.news.at(-1);
  const start = performance.now();
  S.t++;
  for (let m = 0; m < mods.length; m++) {
    const a = performance.now();
    mods[m].tick(S);
    split[m] = performance.now() - a;
    if (S.over) { overAt ??= `${S.over.how} at step ${S.t}`; S.over = null; } // keep measuring
  }
  const d = took[i] = performance.now() - start;
  for (let m = 0; m < mods.length; m++) { per[m] += split[m]; if (split[m] > peak[m]) peak[m] = split[m]; }
  if (worst.length < 10 || d > worst[9].d) {
    const news = S.news.slice(S.news.lastIndexOf(t0) + 1);
    worst.push({ d, start, t: S.t, split: [...split], captures: captured() - c0, ids: S.nextId - id0, news: news.map(n => n.kind), text: news[0]?.text, battles: Object.keys(S.battles).length, armies: Object.keys(S.armies).length });
    worst.sort((a, b) => b.d - a.d); worst.length = Math.min(worst.length, 10);
  }
  if (S.t % 1440 === 0 && [1, 2, 5, days].includes(S.t / 1440)) hashes.push(`hash day ${S.t / 1440}: ${createHash('sha1').update(JSON.stringify(S)).digest('hex').slice(0, 16)}`);
  if (i % 500 === 0) gcs.push(...obs.takeRecords());
}
let prof, cov;
if (ops) {
  ({ profile: prof } = await session.post('Profiler.stop'));
  ({ result: cov } = await session.post('Profiler.takePreciseCoverage'));
}
await new Promise(r => setImmediate(r));
gcs.push(...obs.takeRecords());

const sorted = [...took].sort((a, b) => a - b), q = p => sorted[Math.floor((sorted.length - 1) * p)].toFixed(2);
console.log(`days ${days} seed ${seed} player ${player}, load ${loadavg()[0].toFixed(1)}${ops ? ' (instrumented: ignore times)' : ''}${overAt ? ', game would have ended: ' + overAt : ''}`);
console.log(`step ms: avg ${(took.reduce((a, b) => a + b, 0) / steps).toFixed(2)}  p50 ${q(0.5)}  p99 ${q(0.99)}  max ${q(1)}   (targets 0.6 avg, 3.5 max)`);
console.log(`gc: ${gcs.length} pauses, ${gcs.reduce((a, g) => a + g.duration, 0).toFixed(0)} ms, longest ${Math.max(0, ...gcs.map(g => g.duration)).toFixed(1)}`);
console.log('\nmodule       avg ms   max ms');
names.map((n, m) => [n, per[m] / steps, peak[m]]).sort((a, b) => b[1] - a[1]).forEach(([n, a, x]) => console.log(n.padEnd(12), a.toFixed(3).padStart(6), x.toFixed(1).padStart(8)));
console.log('\nworst steps');
for (const w of worst) {
  const gc = gcs.reduce((a, g) => a + Math.max(0, Math.min(g.startTime + g.duration, w.start + w.d) - Math.max(g.startTime, w.start)), 0);
  const parts = w.split.map((v, m) => [names[m], v]).filter(x => x[1] > 0.5).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n} ${v.toFixed(1)}`).join(', ');
  console.log(`t=${w.t} (min of day ${w.t % 1440}) ${w.d.toFixed(1)} ms, gc ${gc.toFixed(1)}: ${parts} | captures ${w.captures}, new ids ${w.ids}, battles ${w.battles}, armies ${w.armies}, news [${w.news.join(' ')}] ${w.text || ''}`);
}
console.log('\n' + hashes.join('\n'));

if (ops) {
  const short = u => u.split('/src/')[1];
  const calls = [];
  for (const s of cov) if (s.url.includes('/src/')) for (const f of s.functions) calls.push([f.ranges[0].count, `${f.functionName || '(anon@' + f.ranges[0].startOffset + ')'} ${short(s.url)}`]);
  console.log('\nmost called (per step)');
  calls.sort((a, b) => b[0] - a[0]).slice(0, 30).forEach(([n, f]) => console.log((n / steps).toFixed(1).padStart(10), f));
  const byId = new Map(prof.nodes.map(n => [n.id, n])), up = new Map();
  for (const n of prof.nodes) for (const c of n.children || []) up.set(c, n.id);
  const self = {}, incl = {};
  let total = 0;
  prof.samples.forEach((s, i) => {
    const ms = prof.timeDeltas[i] / 1000, seen = new Set();
    total += ms;
    for (let id = s; id; id = up.get(id)) {
      const c = byId.get(id).callFrame, k = `${c.functionName || '(anon:' + (c.lineNumber + 1) + ')'} ${short(c.url) || c.url}`;
      if (id === s) self[k] = (self[k] || 0) + ms;
      if (!seen.has(k)) { seen.add(k); incl[k] = (incl[k] || 0) + ms; }
    }
  });
  const top = (title, o, n) => { console.log('\n' + title); Object.entries(o).filter(([k]) => !/profile_sim|^\(root\)|node:/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).forEach(([k, v]) => console.log((100 * v / total).toFixed(1).padStart(5) + '%', k)); };
  top('CPU self', self, 30);
  top('CPU including callees', incl, 40);
}
