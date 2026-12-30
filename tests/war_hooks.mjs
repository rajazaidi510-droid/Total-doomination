// Swaps other workers' modules for small fixtures, so the war code is tested on a known map.
// state.js, rng.js and config.js are the real ones.
import { register } from 'node:module';

const hooks = `
const swap = { '/map/data.js': 'data', '/sim/world.js': 'world', '/sim/economy.js': 'economy', './diplomacy.js': 'diplomacy', './research.js': 'research', './geo.js': 'geo', '/passages.js': 'passages', './trade.js': 'trade', './unrest.js': 'unrest' };
export async function resolve(spec, ctx, next) {
  if (ctx.parentURL?.includes('/src/')) for (const k in swap)
    if (spec.endsWith(k)) return { url: new URL('./war_fix_' + swap[k] + '.mjs', ${JSON.stringify(import.meta.url)}).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
