import * as economy from '../sim/economy.js';
import * as build from '../sim/build.js';
import * as research from '../sim/research.js';
import * as market from '../sim/market.js';
import * as nation from '../sim/nation.js';
import * as invest from '../sim/invest.js';
import * as trade from '../sim/trade.js';
import * as passages from '../sim/passages.js';
import * as armies from '../sim/armies.js';
import * as battle from '../sim/battle.js';
import * as air from '../sim/air.js';
import * as intel from '../sim/intel.js';
import * as diplomacy from '../sim/diplomacy.js';
import * as blocs from '../sim/blocs.js';
import * as geo from '../sim/geo.js';
import * as disputes from '../sim/disputes.js';
import * as unrest from '../sim/unrest.js';
import * as events from '../sim/events.js';
import * as projects from '../sim/projects.js';
import * as ai from '../sim/ai.js';
import * as victory from '../sim/victory.js';

// market and nation are settled from inside economy.tick
const TICKS = [economy, build, research, invest, trade, passages, armies, battle, air, intel, diplomacy, blocs, geo, disputes, unrest, events, projects, ai, victory];
export const ACTIONS = {};
for (const m of [...TICKS, market, nation])
  for (const name in m.actions || {}) ACTIONS[name] = { run: m.actions[name], check: m.checks?.[name] };

export function step(S) {
  if (S.over) return;
  S.t++;
  for (const m of TICKS) {
    m.tick(S);
    if (S.over) return;
  }
}

export function can(S, nid, name, args = {}) {
  const a = Object.hasOwn(ACTIONS, name) && ACTIONS[name];
  if (!a) return 'Unknown order.';
  if (S.over) return 'The game is over.';
  if (!S.nat[nid]?.alive) return 'That nation no longer exists.';
  try { return a.check?.(S, nid, args || {}) ?? null; }
  catch { return 'That order makes no sense.'; } // hostile arguments, e.g. an id that cannot be turned into text
}

export function act(S, nid, name, args = {}) {
  const why = can(S, nid, name, args);
  return why ? { ok: false, why } : { ok: true, ...ACTIONS[name].run(S, nid, args || {}) };
}
