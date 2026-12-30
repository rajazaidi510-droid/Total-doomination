import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from './sim_fast.mjs';

test('AI plays a day without breaking an invariant, and the same seed gives the same world', () => {
  const a = run({ seed: 3, days: 1 }), b = run({ seed: 3, days: 1 });
  assert.equal(JSON.stringify(a.S), JSON.stringify(b.S));
  assert.ok(a.rows[0].alive >= 180);
  assert.ok(a.rows[0].deals > 0 && a.rows[0].pacts > 0);
});
