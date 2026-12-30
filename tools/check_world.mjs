// Checks data/world.json. usage: node tools/check_world.mjs  (exit 1 on any problem)
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const at = f => new URL('../data/' + f, import.meta.url);

export function checkWorld() {
  const bad = [], need = (ok, msg) => ok || bad.push(msg);
  const text = readFileSync(at('world.json'), 'utf8'), W = JSON.parse(text);
  const ids = Object.keys(W.nations), has = c => Object.hasOwn(W.nations, c);
  const list = (v, what) => (need(Array.isArray(v) && v.length, what + ' missing'), v || []);
  const codes = (cs, what) => cs.forEach(c => need(has(c), `${what}: unknown code ${c}`));
  need(Buffer.byteLength(text) < 350 * 1024, 'over 350 KB');
  need(ids.length === 196, `expected 196 nations, got ${ids.length}`);
  need(!/\bISR\b|israel/i.test(text), 'ISR or its name appears (owner decision)');
  need(has('PSE') && W.nations.PSE.nuke === 0, 'PSE missing or has nukes');
  const enums = { gov: ['democracy', 'hybrid', 'autocracy', 'monarchy', 'junta'], tier: ['super', 'great', 'regional', 'middle', 'small', 'micro'] };
  for (const [id, n] of Object.entries(W.nations)) {
    need(/^[A-Z]{3}$/.test(id), 'bad code ' + id);
    for (const k of ['name', 'short', 'adj', 'leaderTitle']) need(n[k], `${id}.${k}`);
    for (const k in enums) need(enums[k].includes(n[k]), `${id}.${k}=${n[k]}`);
    for (const [k, lo, hi] of [['pop', 0.0005, 1500], ['gdp', 0.01, 40000], ['mil', 0, 100], ['army', 0, 2500], ['air', 0, 100], ['navy', 0, 100], ['nuke', 0, 3], ['stab', 0, 100], ['edu', 0, 100]])
      need(typeof n[k] === 'number' && n[k] >= lo && n[k] <= hi, `${id}.${k}=${n[k]}`);
    for (const k of ['exports', 'imports']) need(n[k].every(r => ['food', 'steel', 'oil'].includes(r)), `${id}.${k}`);
    need(/^#[0-9a-f]{6}$/.test(n.color), id + '.color');
    for (const k of ['food', 'steel', 'oil', 'gold']) need(Number.isInteger(n.rich?.[k]) && n.rich[k] >= 0 && n.rich[k] <= 5, `${id}.rich.${k}`);
    for (const k of ['resRating', 'geoRating']) need(Number.isInteger(n[k]) && n[k] >= 1 && n[k] <= 5, `${id}.${k}=${n[k]}`);
    need(n.geoWhy && n.geoWhy.length < 60, `${id}.geoWhy`);
    need(n.flag?.layout && n.flag.emblem && n.flag.colours.length >= 2 && n.flag.colours.every(Boolean), id + '.flag');
  }
  const seen = new Set(), count = Object.fromEntries(ids.map(c => [c, 0]));
  need(W.relations.length >= 900 && W.relations.length <= 1500, `relations ${W.relations.length}`);
  for (const [a, b, v, why] of W.relations) {
    codes([a, b], 'relation');
    need(a < b, `relation not sorted ${a} ${b}`);
    need(!seen.has(a + b), `duplicate ${a} ${b}`); seen.add(a + b);
    need(Number.isInteger(v) && Math.abs(v) <= 100, `score ${a} ${b} ${v}`);
    need(why && why.length < 60 && !why.includes('\u2014'), `reason ${a} ${b}`);
    count[a]++; count[b]++;
  }
  for (const c of ids) need(count[c] >= 4, `${c} has only ${count[c]} relations`);
  const pair = (a, b) => seen.has(a < b ? a + b : b + a);

  const blocIds = new Set();
  for (const b of list(W.blocs, 'blocs')) {
    need(!blocIds.has(b.id), 'duplicate bloc ' + b.id); blocIds.add(b.id);
    codes(b.members, 'bloc ' + b.id);
    need(new Set(b.members).size === b.members.length, 'repeated member ' + b.id);
    need(b.members.includes(b.lead), 'lead not a member ' + b.id);
    need(['defence', 'economic', 'forum'].includes(b.type) && b.rules, 'bloc shape ' + b.id);
  }
  for (const r of list(W.rivalries, 'rivalries')) { codes([r.a, r.b], 'rivalry'); need(pair(r.a, r.b) && r.heat >= 1 && r.heat <= 3, `rivalry ${r.a} ${r.b}`); }
  for (const c of list(W.claims, 'claims')) codes([c.by, c.on.slice(0, 3)], 'claim');
  for (const g of list(W.guarantees, 'guarantees')) codes([g.by, g.of], 'guarantee');
  for (const g of list(W.bases, 'bases')) codes([g.by, g.in], 'base');
  for (const s of list(W.sanctions, 'sanctions')) { need(has(s.by) || blocIds.has(s.by), 'sanction by ' + s.by); codes([s.on], 'sanction'); need([1, 2, 3].includes(s.level), 'sanction level'); }
  for (const c of list(W.conflicts, 'conflicts')) { codes([c.a, c.b], 'conflict'); need(['war', 'frozen'].includes(c.kind), 'conflict kind'); }

  const map = existsSync(at('map.json')) ? JSON.parse(readFileSync(at('map.json'))).p : [];
  const ready = map.some(p => p.c), P = new Set(map.map(p => p.id));
  const prov = (id, what) => need(!ready || P.has(id), `${what}: no province ${id}`);
  need(list(W.disputes, 'disputes').length >= 30 && W.disputes.length <= 45, 'disputes count');
  for (const d of W.disputes) {
    codes([d.holder, ...d.claimants, ...Object.keys(d.backers), ...Object.values(d.backers).flat()], 'dispute ' + d.id);
    need(['territory', 'water', 'sea', 'recognition'].includes(d.type) && [1, 2, 3].includes(d.heat) && d.about && d.about.length < 160, 'dispute shape ' + d.id);
    need(d.provs.length, 'dispute without provinces ' + d.id);
    d.provs.forEach(p => prov(p, 'dispute ' + d.id));
  }
  need(list(W.passages, 'passages').length >= 8 && W.passages.length <= 12, 'passages count');
  for (const s of W.passages) {
    need(s.id && s.name && s.alt && s.prov.length, 'passage shape ' + s.id);
    [...s.prov, ...s.shores].forEach(p => { prov(p, 'passage ' + s.id); });
    need(s.share >= 0 && s.share <= 1 && s.oil >= 0 && s.oil <= 1, 'passage shares ' + s.id);
    need(['open', 'toll', 'closed'].includes(s.start.mode) && s.start.toll >= 0 && s.start.toll <= 30, 'passage start ' + s.id);
    codes(s.start.banned, 'passage ' + s.id);
  }
  need(list(W.separatism, 'separatism').length >= 40, 'separatism count');
  for (const s of W.separatism) {
    if (s.prov) prov(s.prov, 'separatism ' + s.name); else codes([s.country], 'separatism ' + s.name);
    if (s.kin) codes([s.kin], 'kin');
    need([1, 2, 3].includes(s.heat) && s.name, 'separatism shape ' + s.name);
  }
  if (ready) {
    const of = Object.fromEntries(map.map(p => [p.id, p.c]));
    for (const p of map) {
      need(has(p.c), `map province ${p.id} belongs to unknown ${p.c}`);
      for (const q of p.land) if (of[q] !== p.c && has(p.c) && has(of[q])) need(pair(p.c, of[q]), `neighbours without relation ${p.c} ${of[q]}`);
    }
  }
  return [...new Set(bad)];
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const bad = checkWorld();
  console.log(bad.length ? bad.join('\n') : 'world.json ok');
  process.exitCode = bad.length ? 1 : 0;
}
