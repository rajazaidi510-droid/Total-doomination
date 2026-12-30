// Geopolitics numbers (worker G). Shared rules live in core/config.js.
export const TRADE = { k: 0.015, pow: 0.45, kmHalf: 3000, border: 1.4, free: 1.35, bloc: 1.25, partners: 12, minor: 0.25, natural: 30, mult: [1, 0.65, 0.15, 0], smuggle: 0.2 };
// resource worth in gold, used to judge deals and demands
export const WORTH = { gold: 1, food: 1, steel: 2, oil: 4, influence: 5, manpower: 3 };
export const LEV = { low: 0.55, high: 1.3 };
// outrage a hostile act starts with, before closeness and justification
export const OUTRAGE = { war: 55, annex: 65, brokenPact: 30, nuke: 120, strike: 35, coup: 50, fundRebels: 30, subversion: 30, demand: 20, sanction: 18, denounce: 10, puppet: 55, strait: 45, water: 40, nationalise: 30, spy: 15, passage: 45, toll: 25 };
export const AGGRO = { war: 10, annex: 14, brokenPact: 8, nuke: 45, strike: 4, coup: 8, fundRebels: 3, subversion: 3, spy: 1, passage: 8, toll: 1, demand: 1, puppet: 12, strait: 6, water: 4, nationalise: 1 };
// price: how much a demand asks of the other side (0..100)
export const WANT = { money: 25, resources: 20, basing: 40, endDeal: 30, leaveBloc: 50, liftSanction: 25, stopWar: 35, cede: 90, joinBloc: 20, openPassage: 65, deal: 10 };
export const RUNGS = ['cold words', 'tariffs', 'sanctions', 'a military exercise on the border', 'a border clash', 'war'];
export const P5 = ['USA', 'CHN', 'RUS', 'GBR', 'FRA'];
export const GEO_H = { demandOpen: 12, rung: 6, vote: 6, summitAgain: 72 };
export const AGGRO_FADE_H = 0.25; // points per game hour
