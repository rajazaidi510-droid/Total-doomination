import { EDU } from './config.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const round1 = v => Math.round(v * 10) / 10;
export const richMult = v => (v < 2.5 ? 0.6 + 0.16 * v : 1 + 0.2 * (v - 2.5)); // resource rating 0..5: x0.6, x1 at 2.5, x1.5
export const eduGold = e => EDU.goldAt0 + (EDU.goldAt100 - EDU.goldAt0) * e / 100;
export const sum = o => { let s = 0; for (const k in o) s += o[k]; return s; };
export const canPay = (res, cost) => { for (const k in cost) if (res[k] < cost[k]) return false; return true; };
export const pay = (res, cost) => { for (const k in cost) res[k] -= cost[k]; };
export const refund = (res, cost) => { for (const k in cost) res[k] += cost[k]; };
export const short = (res, cost) => Object.keys(cost).filter(k => res[k] < cost[k]);
export const costText = cost => Object.entries(cost).map(([k, v]) => `${v} ${k}`).join(', ');

// Multiplayer: S.humans lists the nations people play. Solo games have none, and S.player is the only human.
export const humans = S => S.humans || [S.player];
export const isHuman = (S, nid) => (S.humans ? S.humans.includes(nid) : nid === S.player);
