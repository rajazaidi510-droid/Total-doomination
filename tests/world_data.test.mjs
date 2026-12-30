import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkWorld } from '../tools/check_world.mjs';

const W = JSON.parse(readFileSync(new URL('../data/world.json', import.meta.url)));

test('world.json passes every structural check', () => assert.deepEqual(checkWorld(), []));

test('spot facts and owner map decisions', () => {
  const rel = (a, b) => W.relations.find(r => r[0] === a && r[1] === b)?.[2];
  const members = id => W.blocs.find(b => b.id === id).members;
  assert.equal(members('nato').length, 32);
  assert.equal(members('eu').length, 27);
  assert.ok(members('asean').includes('TLS'));
  assert.ok(!members('ecowas').includes('MLI'));
  assert.ok(rel('IND', 'PAK') <= -70 && rel('CHN', 'PAK') >= 60);
  assert.equal(rel('MOZ', 'PNG'), undefined);
  assert.ok(W.claims.some(c => c.by === 'IND' && c.on.startsWith('PAK')));
  assert.ok(!W.claims.some(c => c.by === 'PAK' && c.on.startsWith('IND')));
});

test('ratings, passages and disputes without their own land', () => {
  const N = W.nations;
  assert.ok(N.JPN.resRating <= 2 && N.NRU.resRating === 1 && N.COD.resRating >= 4 && N.USA.resRating === 5);
  assert.ok(N.PAN.geoRating === 5 && N.TCD.geoRating === 1);
  const hormuz = W.passages.find(p => p.id === 'hormuz');
  assert.deepEqual(hormuz.prov, ['IRN_HZ']);
  assert.equal(hormuz.start.mode, 'toll');
  const d = Object.fromEntries(W.disputes.map(x => [x.id, x]));
  for (const id of ['gibraltar', 'chagos', 'dokdo', 'aegean', 'arctic', 'gulf_islands', 'halaib', 'sabah']) assert.equal(d[id].proxy, true, id);
  for (const [id, p] of [['falklands', 'GBR_FK'], ['essequibo', 'GUY_ES'], ['abkhazia', 'GEO_AB'], ['cyprus', 'CYP_NO'], ['transnistria', 'MDA_TN'], ['mayotte', 'FRA_MY'], ['kashmir', 'PAK_JK']]) {
    assert.deepEqual(d[id].provs, [p]);
    assert.ok(!d[id].proxy, id);
  }
});
