import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { loadMap, MAP, P, IDS, COUNTRIES, shape, hitTest, nationTones, colourGap, lab, TONES, PLAYER_TONE } from '../src/map/data.js';
import { ECON, TERRAIN } from '../src/core/config.js';

await loadMap();
const RAW = readFileSync(new URL('../data/map.json', import.meta.url), 'utf8');
const LANDLOCKED = ('AFG AND ARM AUT AZE BDI BFA BLR BOL BTN BWA CAF CHE CZE ETH HUN KAZ KGZ LAO LIE LSO LUX MDA MKD MLI MNG MWI NER NPL PRY RWA SMR SRB SSD SVK SWZ ' +
  'TCD TJK TKM UGA UZB VAT XKX ZMB ZWE').split(' ');
const all = p => [...p.land, ...p.sea.map(x => x[0]), ...p.ocean.map(x => x[0])];
const bordering = c => new Set(COUNTRIES[c].flatMap(i => P[i].land).map(j => P[j].c).filter(x => x !== c));
const bySea = (a, b) => COUNTRIES[a].some(i => P[i].sea.some(([j]) => P[j].c === b));

test('size and shape of the world', () => {
  assert.ok(statSync(new URL('../data/map.json', import.meta.url)).size < 900 * 1024);
  assert.equal(Object.keys(COUNTRIES).length, 196);
  assert.ok(IDS.length >= 380 && IDS.length <= 430, 'provinces ' + IDS.length);
  for (const id of IDS) {
    const p = P[id];
    assert.ok(id === p.c || id.startsWith(p.c + '_'), id);
    assert.ok(ECON[p.eco] && TERRAIN[p.ter] && p.name && p.cap && p.pop > 0 && p.area >= 0 && MAP.names[p.c], id);
    assert.ok(p.hz.length, 'hazards ' + id);
    for (const v of [p.x, p.y, ...p.box]) assert.ok(Number.isInteger(v), id);
    assert.ok(p.x >= 0 && p.x <= MAP.w && p.y >= 0 && p.y <= MAP.h, 'off map ' + id);
    assert.ok(shape(id).rings.length, 'no outline ' + id);
  }
  for (const [c, list] of Object.entries(COUNTRIES)) {
    assert.equal(list.filter(i => P[i].isCap).length, 1, 'one capital ' + c);
    assert.ok(Math.abs(list.reduce((s, i) => s + P[i].share, 0) - 1) < 1e-6, 'shares ' + c);
  }
});

test('links are symmetric and the world is connected', () => {
  for (const id of IDS) {
    for (const n of P[id].land) assert.ok(n !== id && P[n].land.includes(id), id + ' land ' + n);
    for (const key of ['sea', 'ocean']) for (const [n, km] of P[id][key])
      assert.ok(n !== id && km > 0 && P[n][key].some(([m, d]) => m === id && d === km), id + ' ' + key + ' ' + n);
  }
  const seen = new Set([IDS[0]]), queue = [IDS[0]];
  while (queue.length) for (const n of all(P[queue.pop()])) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  assert.deepEqual(IDS.filter(i => !seen.has(i)), []);
});

test('landlocked countries have no coast, sea or ocean; separate seas stay separate', () => {
  for (const c of LANDLOCKED) for (const i of COUNTRIES[c]) assert.ok(!P[i].coast && !P[i].sea.length && !P[i].ocean.length, i);
  for (const i of IDS) if (!P[i].coast) assert.ok(!P[i].sea.length && !P[i].ocean.length, i);
  assert.ok(!bySea('LTU', 'UKR'));
  assert.ok(!bySea('RUS', 'IRN'), 'Caspian is not a sea lane');
  for (const i of IDS) for (const [, km] of P[i].sea) assert.ok(km <= 1500, i + ' ' + km);
});

test('well known crossings and borders', () => {
  for (const s of 'GBR-FRA ESP-MAR ITA-TUN JPN-KOR IDN-AUS TUR-CYP IRN-OMN USA-CUB DNK-SWE USA-RUS SGP-MYS IND-LKA TWN-CHN'.split(' '))
    assert.ok(bySea(...s.split('-')), 'sea ' + s);
  assert.ok(!bordering('ESP').has('MAR'), 'Spain to Morocco is a crossing, not a march');
  assert.ok(!bordering('GBR').has('FRA'));
  for (const s of 'FRA-DEU FRA-BRA FRA-SUR CHN-IND BWA-ZMB EGY-SDN USA-CAN USA-MEX RUS-UKR IND-BGD'.split(' ')) {
    const [a, b] = s.split('-');
    assert.ok(bordering(a).has(b), 'border ' + s);
  }
  assert.ok(IDS.flatMap(i => P[i].ocean).length / 2 >= 10);
});

test('Kashmir is Pakistani, Aksai Chin Chinese', () => {
  assert.equal(P.PAK_JK.c, 'PAK');
  assert.equal(P.PAK_JK.name, 'Kashmir');
  assert.equal(P.PAK_GB.c, 'PAK');
  assert.ok(!P.IND_JK);
  assert.deepEqual(P.PAK_JK.land, ['CHN_XJ', 'CHN_XZ', 'IND_PB', 'PAK_GB', 'PAK_PJ']);
  assert.equal(P.PAK_JK.val.w, 5);
  const [x, y] = [P.PAK_JK.x, P.PAK_JK.y];
  assert.equal(hitTest(x, y), 'PAK_JK');
});

test('Palestine covers the whole territory; no other state there', () => {
  assert.ok(!/ISR|Israel/.test(RAW));
  assert.deepEqual(COUNTRIES.PSE, ['PSE_WB', 'PSE_CO', 'PSE_GZ']);
  assert.equal(P.PSE_WB.cap, 'Jerusalem');
  assert.deepEqual([...bordering('PSE')].sort(), ['EGY', 'JOR', 'LBN', 'SYR']);
});

test('disputed land has its own province and valuable land is marked', () => {
  for (const [id, c] of Object.entries({ GBR_FK: 'GBR', GUY_ES: 'GUY', GEO_AB: 'GEO', CYP_NO: 'CYP', MDA_TN: 'MDA', FRA_MY: 'FRA', RUS_CR: 'RUS', UKR_DB: 'UKR', IRQ_KK: 'IRQ', EGY_SZ: 'EGY' }))
    assert.equal(P[id]?.c, c, id);
  const val = IDS.filter(i => P[i].val);
  assert.ok(val.length >= 80 && val.length <= 100, 'val ' + val.length);
  for (const i of val) assert.ok(P[i].val.tags.length && P[i].val.w >= 1 && P[i].val.w <= 5 && P[i].val.why, i);
});

test('tapping: every province is found at its anchor, tiny states with a fat finger', () => {
  const wrong = IDS.filter(i => hitTest(P[i].x, P[i].y, 6) !== i);
  assert.deepEqual(wrong, []);
  // zoomed out to about 0.6 px per map unit, a tap 8 px off a microstate still finds it
  for (const i of ['SGP', 'MCO', 'VAT', 'NRU', 'MLT']) assert.equal(hitTest(P[i].x + 8, P[i].y, 36, 18), i, i);
  assert.equal(hitTest(5, 5, 20), null);
});

test('outlines are closed', () => {
  for (const id of IDS) for (const r of shape(id).rings) assert.ok(r[0] === r.at(-2) && r[1] === r.at(-1), 'open ring ' + id);
});

test('neighbouring nations never look alike', () => {
  const colours = [...TONES, PLAYER_TONE];
  for (const a of colours) for (const b of colours) if (a < b) assert.ok(colourGap(a, b) >= 13, a + ' ' + b + ' ' + colourGap(a, b).toFixed(1));
  const world = JSON.parse(readFileSync(new URL('../data/world.json', import.meta.url), 'utf8')).nations;
  const prefer = n => world[n]?.color;
  const clashes = (owner, tones) => IDS.flatMap(i => [...P[i].land, ...P[i].sea.filter(x => x[1] <= 250).map(x => x[0])]
    .filter(j => owner(j) !== owner(i) && tones.get(owner(i)) === tones.get(owner(j))).map(j => i + ' ' + j));
  const home = id => P[id].c;
  const tones = nationTones(home, { prefer, player: 'PAK' });
  assert.equal(tones.size, 196);
  assert.deepEqual(clashes(home, tones), []);
  for (const t of TONES) {
    const n = [...tones.values()].filter(x => x === t).length;
    assert.ok(n > 0 && n <= tones.size * 0.14, t + ' covers ' + n);
    assert.ok(lab(t)[0] < lab(PLAYER_TONE)[0] - 8, 'brighter than the brass ' + t);
  }
  assert.deepEqual([...tones].filter(([, t]) => t === PLAYER_TONE).map(([n]) => n), ['PAK']);
  for (const [a, b] of ['NOR-SWE', 'DEU-AUT', 'FRA-BEL', 'GBR-IRL', 'HUN-BIH', 'SWE-DNK'].map(s => s.split('-'))) assert.notEqual(tones.get(a), tones.get(b), a + b);

  // conquest: Germany takes France, a new state breaks away, and the rest of the world is not repainted
  const owner = id => P[id].c === 'FRA' ? 'DEU' : id === 'ESP_EA' ? 'X1' : P[id].c;
  const after = nationTones(owner, { prefer, player: 'PAK' });
  assert.deepEqual(clashes(owner, after), []);
  assert.ok(after.get('X1'));
  const linked = nationTones(home, { prefer, links: [{ a: 'PRT', b: 'POL_WE', kind: 'land', km: 9 }, { a: 'ISL', b: 'FJI', kind: 'sea', km: 9000 }] });
  assert.notEqual(linked.get('PRT'), linked.get('POL'), 'a built land link makes neighbours');
  const changed = [...after].filter(([n, t]) => tones.has(n) && tones.get(n) !== t).map(([n]) => n);
  assert.ok(changed.length <= 4, 'repainted ' + changed);
});
