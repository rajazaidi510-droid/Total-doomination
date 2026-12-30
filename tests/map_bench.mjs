// Pan, zoom and repaint timings at 390x844 with the CPU slowed 4x. usage: node tests/map_bench.mjs [screenshot dir]
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = new URL('..', import.meta.url), SHOTS = process.argv[2];
const PAGE = `<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden}canvas{width:100%;height:100%;display:block}</style><canvas id="c"></canvas>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
page.on('pageerror', e => { console.error('page error:', e.message); process.exitCode = 1; });
await page.route('http://map.test/**', async route => {
  const path = new URL(route.request().url()).pathname.slice(1);
  if (!path) return route.fulfill({ contentType: 'text/html', body: PAGE });
  try {
    await route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : 'application/json', body: await readFile(new URL(path, ROOT)) });
  } catch { await route.fulfill({ status: 404, body: '' }); }
});
await page.goto('http://map.test/');
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

// What this machine's compositor does with three canvases of the map's size moved by a transform, and no map at all.
// Headless Chromium composites in software and drops frames on its own, so the map is judged against this.
const baseline = await page.evaluate(async () => {
  const cs = [1, 2, 3].map(() => {
    const c = document.createElement('canvas');
    c.width = 1014; c.height = 2194; c.getContext('2d').fillRect(0, 0, 900, 900);
    c.style.cssText = 'position:absolute;left:0;top:0;width:507px;height:1097px;will-change:transform';
    document.body.append(c);
    return c;
  });
  const gaps = [];
  let last = await new Promise(requestAnimationFrame);
  for (let i = 0; i < 90; i++) {
    for (const c of cs) c.style.transform = `translate(${-50 + Math.sin(i / 9) * 40}px,-50px)`;
    const t = await new Promise(requestAnimationFrame);
    gaps.push(t - last); last = t;
  }
  for (const c of cs) c.remove();
  return gaps.sort((a, b) => a - b)[85];
});
const boot = await page.evaluate(async () => {
  await (await import('/src/sim/world.js')).loadWorld(); // as the app does before any map
  const t0 = performance.now();
  const { createMap } = await import('/src/map/renderer.js');
  const data = await import('/src/map/data.js');
  await new Promise(ready => { window.map = createMap(document.querySelector('#c'), { onTap: id => { window.tapped = id; window.map.select(id); }, onReady: ready }); });
  const ms = performance.now() - t0;
  // a small fake game: every country a nation, a war, armies on the march, a battle
  const { P, IDS, COUNTRIES, MAP } = data;
  const S = { seed: 1, t: 100, player: 'PAK', prov: {}, nat: {}, wars: [{ a: 'PAK', b: 'IND' }], pacts: [{ a: 'PAK', b: 'CHN', endT: null }], truces: [], blocs: {}, armies: {}, battles: {}, holds: {} };
  for (const c in COUNTRIES) S.nat[c] = { name: MAP.names[c], cap: COUNTRIES[c][0], techs: [] };
  for (const id of IDS) S.prov[id] = { own: P[id].c, dev: 2, stab: 60 + id.length, supplied: true, units: { inf: 100, tank: 5 }, guests: {} };
  const march = (id, own, from, to, path) => { S.armies[id] = { id, own, from, to, path, units: { inf: 50 }, dep: 90, arr: 160 }; };
  march('a1', 'PAK', 'PAK_PJ', 'IND_PB', ['IND_PB']);
  march('a2', 'IND', 'IND_DL', 'PAK_JK', ['IND_PB', 'PAK_JK']);
  march('a3', 'PAK', 'PAK_SD', 'PAK_JK', ['PAK_PJ', 'PAK_JK']);
  S.battles.b = { id: 'b', pid: 'PAK_JK' };
  S.passDef = []; S.pass = { suez: { mode: 'toll' }, bosphorus: { mode: 'open' }, hormuz: { mode: 'closed' }, mandeb: { mode: 'open' } };
  S.links = [{ a: 'EGY_SZ', b: 'SAU_HJ', kind: 'land', km: 30 }, { a: 'CYP', b: 'SYR_AL', kind: 'sea', km: 120 }];
  window.S = S;
  window.map.setState(S);
  return ms;
});

const wait = ms => page.waitForTimeout(ms);
// Drive pointer events once per frame and record the frame gaps and the script time per frame.
const gesture = (kind, frames) => page.evaluate(async ([kind, frames]) => {
  const c = document.querySelector('#c'), gaps = [], work = [];
  const raf = window.requestAnimationFrame.bind(window);
  let spent = 0;
  window.requestAnimationFrame = f => raf(t => {
    const a = performance.now(); f(t);
    spent += performance.now() - a;
  });
  const send = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', bubbles: true }));
  const frame = () => new Promise(r => raf(r));
  const at = i => kind === 'pan' ? [[195 + Math.sin(i / 14) * 150, 420 + Math.sin(i / 23) * 120]]
    : [[195 - 30 - (1 - Math.cos(i / 18)) * 60, 420], [195 + 30 + (1 - Math.cos(i / 18)) * 60, 420]];
  at(0).forEach((p, id) => send('pointerdown', id + 1, ...p));
  let last = await frame();
  for (let i = 1; i <= frames; i++) {
    spent = 0;
    at(i).forEach((p, id) => send('pointermove', id + 1, ...p));
    const now = await frame();
    gaps.push(now - last); work.push(spent); last = now;
  }
  at(frames).forEach((p, id) => send('pointerup', id + 1, ...p));
  window.requestAnimationFrame = raf;
  const p95 = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
  return { gap95: p95(gaps), work95: p95(work), workMax: Math.max(...work) };
}, [kind, frames]);

// time from a call until the next painted frame, including the raster
const timed = code => page.evaluate(code => new Promise(done => {
  const a = performance.now();
  eval(code);
  requestAnimationFrame(() => {
    document.querySelectorAll('canvas')[2].getContext('2d').getImageData(0, 0, 1, 1); // force the raster so it is counted
    done(performance.now() - a);
  });
}), code);
const shot = async name => { if (SHOTS) { await wait(900); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const r = {};
await wait(1500);
await shot('world');
r.panWorld = await gesture('pan', 90);
await wait(900);
r.pinchWorld = await gesture('pinch', 90);
await wait(900);
r.repaintWorld = await timed('map.setMode("terrain")');
await timed('map.setMode("political")');
await wait(900);
r.tap = await page.evaluate(() => new Promise(done => {
  const c = document.querySelector('#c'), [x, y] = map.locate('EGY_CA');
  const a = performance.now();
  for (const type of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, pointerType: 'touch' }));
  requestAnimationFrame(() => { window.tapMs = performance.now() - a; done({ ms: window.tapMs, hit: window.tapped }); });
}));
await page.evaluate(() => { map.select(null); map.focus('DEU_NW', 4.5); });
await shot('europe');
r.panEurope = await gesture('pan', 90);
await wait(900);
r.pinchEurope = await gesture('pinch', 90);
await wait(900);
r.repaintEurope = await timed('map.setMode("relations")');
await page.evaluate(() => { map.setMode('relations'); map.focus('PAK_PJ', 9); map.select('PAK_JK'); map.effect('IND_DL', 'quake'); });
await shot('kashmir-relations');
await page.evaluate(() => { map.setMode('political'); map.select(null); map.focus('PSE_WB', 22); });
await shot('levant');
await page.evaluate(() => map.focus('IRN_HZ', 9));
await shot('passages');
await page.evaluate(() => map.focus('EGY_SZ', 9));
await shot('suez');
await page.evaluate(() => { map.focus('MYS_MA', 7); });
await shot('seasia');
await page.evaluate(() => { map.focus('USA_PL', 3.5); map.setMode('economy'); });
await shot('namerica-economy');
r.idleFrames = await page.evaluate(async () => {
  S.armies = {}; S.battles = {}; map.setState(S);
  await new Promise(f => setTimeout(f, 1500));
  let n = 0; const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = f => { n++; return raf.call(window, f); };
  await new Promise(f => setTimeout(f, 1000));
  window.requestAnimationFrame = raf;
  return n;
});
await browser.close();

const fix = v => typeof v === 'number' ? Math.round(v * 10) / 10 : v;
console.log('compositor baseline frame gap p95', fix(baseline), 'ms');
console.log('cold start to first map frame', fix(boot), 'ms');
for (const [k, v] of Object.entries(r)) console.log(k, typeof v === 'object' ? JSON.stringify(v, (_, x) => fix(x)) : fix(v));
const bad = [];
// work95 is the script time per frame; a dropped frame at 60 Hz shows up as a 33 ms gap
for (const k of ['panWorld', 'pinchWorld', 'panEurope', 'pinchEurope']) if (r[k].work95 > 16 || r[k].gap95 > Math.max(18, baseline + 2)) bad.push(k + ' ' + JSON.stringify(r[k]));
if (r.repaintWorld > 100 || r.repaintEurope > 100) bad.push('mode change');
if (r.tap.ms > 100 || r.tap.hit !== 'EGY_CA') bad.push('tap ' + JSON.stringify(r.tap));
if (boot > 2000) bad.push('boot');
if (r.idleFrames) bad.push('idle redraws ' + r.idleFrames);
console.log(bad.length ? 'OVER BUDGET: ' + bad.join(', ') : 'within budget');
if (bad.length) process.exitCode = 1;
