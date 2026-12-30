// Disputed land and water. Runs right after geo.
// A proxy dispute (tiny islands or sea areas drawn on a home province) never moves land.
import { humans, isHuman } from '../core/util.js';

import { P } from '../map/data.js';
import { provsOf, addNews, tell, setOwner } from '../core/state.js';
import { H } from '../core/config.js';
import { rand, chance } from '../core/rng.js';
import { ensure, link, adjust, score, leverage, atWar, relevant, hostile, need, spend } from './geo.js';
import { startVote } from './blocs.js';
import * as mood from './unrest.js';
import * as passages from './passages.js';

const name = (S, n) => S.nat[n]?.name || n;
const alive = (S, n) => !!S.nat[n]?.alive;

export function seedDisputes(S, list = []) {
  ensure(S);
  for (const d of list) {
    const provs = (d.provs || []).filter(p => S.prov[p]);
    const claimants = (d.claimants || []).filter(n => S.nat[n] && n !== d.holder);
    if (!S.nat[d.holder] || !claimants.length) continue;
    const proxy = d.proxy ?? (d.type === 'sea' || provs.includes(S.nat[d.holder].cap));
    S.disputes.push({ id: d.id, name: d.name, provs, holder: d.holder, claimants, type: d.type || 'territory', heat: d.heat || 1, about: d.about || '', backers: d.backers || {}, joint: false, proxy });
    for (const c of claimants) {
      link(S, c, d.holder);
      if (!proxy) for (const pid of provs) if (!S.claims.some(x => x.by === c && x.on === pid)) S.claims.push({ by: c, on: pid, over: d.name });
    }
  }
  // a claim copied from the data onto a proxy province must not survive either
  S.claims = S.claims.filter(c => claimable(S, c.by, c.on));
}
// may `nid` ask for, or be handed, this province on the strength of a quarrel? D: check before demanding.
export function claimable(S, nid, pid) {
  const about = (S.disputes || []).filter(d => d.provs.includes(pid) && d.claimants.includes(nid));
  return !about.length || about.some(d => !d.proxy);
}
export const disputesOf = (S, nid) => (S.disputes || []).filter(d => d.holder === nid || d.claimants.includes(nid));
export const worthOf = d => Math.max(1, ...d.provs.map(p => P[p]?.val?.w || 1));

// ---- water ----
// S.water['holder|down'] = 'share'|'restrict' (release is the default). B multiplies food by waterFactor.
export function waterTargets(S, holder) {
  const out = new Set();
  for (const d of S.disputes) if (d.type === 'water' && d.holder === holder) for (const c of d.claimants) out.add(c);
  for (const pid of provsOf(S, holder)) if (P[pid]?.val?.tags?.includes('water'))
    for (const q of P[pid].land || []) { const o = S.prov[q]?.own; if (o && o !== holder) out.add(o); }
  return [...out].filter(n => alive(S, n));
}
// food multiplier the economy reads: held back water hurts, shared water helps a little
export function waterFactor(S, nid) {
  let f = 1;
  for (const k in S.water) {
    const [holder, down] = k.split('|');
    if (down === nid && alive(S, holder)) f *= S.water[k] === 'restrict' ? 0.8 : 1.05;
  }
  return Math.round(f * 100) / 100;
}

const over = d => !d.claimants.length;
// ---- tick: each dispute about hourly ----
export function tick(S) {
  ensure(S);
  for (let i = S.t % H; i < S.disputes.length; i += H) {
    const d = S.disputes[i];
    // the holder is whoever really holds the first province now
    const now = !d.proxy && S.prov[d.provs[0]]?.own;
    if (now && now !== d.holder) {
      const old = d.holder;
      d.holder = now;
      d.claimants = [...new Set([...d.claimants.filter(c => c !== now), old])];
      for (const pid of d.provs) if (!S.claims.some(x => x.by === old && x.on === pid)) S.claims.push({ by: old, on: pid, over: d.name });
      d.heat = 3; d.joint = false;
      cheer(S, now, 6); cheer(S, old, -10);
      addNews(S, { kind: 'diplo', text: `${d.name}: ${name(S, now)} now holds it.`, pid: d.provs[0], nids: [now, old] });
    }
    d.claimants = d.claimants.filter(c => alive(S, c));
    if (d.proxy && !alive(S, d.holder)) d.claimants = [];
    if (!alive(S, d.holder) || !d.claimants.length) continue;
    const c = d.claimants[0];
    if (atWar(S, d.holder, c)) d.heat = 3;
    else if (chance(S, 0.004 * d.heat)) {
      adjust(S, d.holder, c, -3, 'dispute', `Trouble over ${d.name}`);
      if ([d.holder, ...d.claimants].some(n => humans(S).some(h => n === h || relevant(S, h).includes(n))))
        addNews(S, { kind: 'diplo', text: `Tempers are rising over ${d.name}.`, pid: d.provs[0], nids: [d.holder, c] });
    } else if (chance(S, 0.003)) d.heat = Math.max(1, Math.min(3, d.heat + (score(S, d.holder, c) < -50 ? 1 : -1)));
    for (const x of d.claimants) if (S.water?.[`${d.holder}|${x}`] === 'restrict') adjust(S, d.holder, x, -0.5, 'water', 'They are holding back our water');
  }
  for (const k in S.water) {
    const [holder, down] = k.split('|');
    // land that carried the river may be lost: the tap goes with it, or nobody could ever open it again
    if (!alive(S, holder) || !waterTargets(S, holder).includes(down)) delete S.water[k];
  }
  // a quarrel with nobody left to quarrel is over
  if (S.disputes.some(over)) S.disputes = S.disputes.filter(d => !over(d));
  passages.tick(S);
}
function cheer(S, nid, v) {
  const n = S.nat[nid];
  if (n) n.happy = Math.max(0, Math.min(100, (n.happy ?? 60) + v));
}

// ---- actions ----
const get = (S, id) => S.disputes?.find(d => d.id === id);
const side = (d, nid) => (d.holder === nid ? d.claimants[0] : d.claimants.includes(nid) ? d.holder : null);
const party = (S, nid, id, cost) => {
  const d = get(S, id);
  if (!d) return 'That dispute is over.';
  if (!side(d, nid)) return 'You are not part of this dispute.';
  if (!alive(S, side(d, nid))) return 'The other side is gone.';
  if (S.t - (d.acted?.[nid] ?? -1e9) < 12 * H) return 'Wait before trying again.';
  return need(S, nid, cost);
};
const COST = { talks: { influence: 25 }, un: { influence: 40 }, mediate: { influence: 30 }, referendum: { influence: 80 }, joint: { influence: 60 }, fortify: { gold: 400, steel: 200 }, separatists: { gold: 400, influence: 40 } };
// will the other side agree? returns a plain reason when it will not
export function agrees(S, d, asker, what) {
  const other = side(d, asker);
  const rel = score(S, asker, other), lev = leverage(S, asker, other);
  const min = { talks: -75, joint: 0, referendum: 20 }[what];
  if (rel + Math.min(40, lev * 10) - d.heat * 5 >= min) return { yes: true, why: 'They are willing to try.' };
  return { yes: false, why: rel < -40 ? 'There is too much bad blood.' : 'They see no reason to give ground.' };
}
// what the dispute screen calls each order
export const INFO = {
  disputeTalks: { name: 'Offer talks', text: '25 influence. Cools things down if they agree' },
  disputeUN: { name: 'Ask the UN to calm it', text: '40 influence. The General Assembly votes' },
  mediate: { name: 'Mediate', text: '30 influence' },
  referendum: { name: 'Hold a referendum', text: '80 influence. The people decide' },
  jointControl: { name: 'Share control', text: '60 influence' },
  buyLand: { name: 'Buy the land', text: 'Pay the asking price in gold' },
  fortifyDispute: { name: 'Fortify it', text: '400 gold and 200 steel' },
  backSeparatists: { name: 'Back separatists', text: '400 gold and 40 influence. Risky' },
};
const askPrice = d => Math.round(3000 * worthOf(d) * Math.max(1, d.heat));
export const checks = {
  // disputeTalks{id}
  disputeTalks: (S, nid, { id }) => party(S, nid, id, COST.talks),
  // disputeUN{id}
  disputeUN: (S, nid, { id }) => party(S, nid, id, COST.un) || (S.votes.some(v => !v.done && v.on === id) ? 'It is already before the UN.' : null),
  // mediate{id}: a third country steps in
  mediate: (S, nid, { id }) => {
    const d = get(S, id);
    if (!d) return 'That dispute is over.';
    if (side(d, nid)) return 'A party cannot mediate its own quarrel.';
    if (!alive(S, d.holder) || !d.claimants.some(c => alive(S, c))) return 'The other side is gone.';
    if (score(S, nid, d.holder) < -20 || d.claimants.some(c => score(S, nid, c) < -20)) return 'Both sides must trust you.';
    if (S.t - (d.acted?.[nid] ?? -1e9) < 24 * H) return 'Wait before trying again.';
    return need(S, nid, COST.mediate);
  },
  // referendum{id}
  referendum: (S, nid, { id }) => party(S, nid, id, COST.referendum) || (get(S, id).provs.length ? null : 'There is no land to vote on.'),
  // jointControl{id}
  jointControl: (S, nid, { id }) => party(S, nid, id, COST.joint) || (get(S, id).joint ? 'It is already shared.' : null),
  // buyLand{id, gold?}: a claimant buys it from the holder, at the asking price unless another is named
  buyLand: (S, nid, { id, gold }) => {
    const d = get(S, id);
    if (!d?.claimants.includes(nid)) return 'Only a claimant can buy it.';
    if (d.proxy) return 'This quarrel is over islands and waters. No land changes hands.';
    if (!d.provs.length || d.provs.includes(S.nat[d.holder]?.cap)) return 'This is not for sale.';
    gold ??= askPrice(d);
    if (!Number.isInteger(gold) || gold <= 0) return 'Name a price.';
    return need(S, nid, { gold });
  },
  // fortifyDispute{id}
  fortifyDispute: (S, nid, { id }) => (get(S, id)?.holder !== nid ? 'You do not hold it.' : need(S, nid, COST.fortify)),
  // backSeparatists{id}
  backSeparatists: (S, nid, { id }) => {
    const d = get(S, id);
    if (!d?.claimants.includes(nid) || !d.provs.length) return 'Only a claimant can do that.';
    return d.proxy ? 'Nobody lives there to back.' : need(S, nid, COST.separatists);
  },
  // water{to, mode:'release'|'share'|'restrict'}
  water: (S, nid, { to, mode }) => {
    ensure(S);
    if (!['release', 'share', 'restrict'].includes(mode)) return 'Choose what to do with the water.';
    if (!waterTargets(S, nid).includes(to)) return 'Their water does not come through your land.';
    return (S.water?.[`${nid}|${to}`] || 'release') === mode ? 'That is already so.' : null;
  },
};
const mark = (S, d, nid) => ((d.acted ||= {})[nid] = S.t);
// the only way a settlement moves land
function handOver(S, d, to) {
  if (d.proxy) return false;
  for (const pid of d.provs) if (S.prov[pid].own === d.holder) { S.prov[pid].core = to; setOwner(S, pid, to); }
  return true;
}
export const actions = {
  disputeTalks(S, nid, { id }) {
    const d = get(S, id), o = side(d, nid);
    spend(S, nid, COST.talks); mark(S, d, nid);
    const y = agrees(S, d, nid, 'talks');
    if (y.yes) { adjust(S, nid, o, 8, 'dispute', `Talks on ${d.name}`); d.heat = Math.max(1, d.heat - 1); }
    tell(S, o, { kind: 'diplo', text: `${name(S, nid)} offered talks on ${d.name}.` });
    return { accepted: y.yes, why: y.why };
  },
  disputeUN(S, nid, { id }) {
    const d = get(S, id);
    spend(S, nid, COST.un); mark(S, d, nid);
    d.heat = Math.min(3, d.heat + 1);
    return { vote: startVote(S, nid, 'UN', 'dispute', id).id };
  },
  mediate(S, nid, { id }) {
    const d = get(S, id);
    spend(S, nid, COST.mediate); mark(S, d, nid);
    const ok = chance(S, 0.6 - d.heat * 0.1);
    if (ok) {
      d.heat = Math.max(1, d.heat - 1);
      for (const c of d.claimants) { adjust(S, d.holder, c, 10, 'dispute', `${name(S, nid)} mediated on ${d.name}`); adjust(S, nid, c, 5, 'mediate', 'They helped make peace'); }
      adjust(S, nid, d.holder, 5, 'mediate', 'They helped make peace');
      S.nat[nid].rep = Math.min(100, (S.nat[nid].rep ?? 60) + 4);
    }
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} tried to mediate on ${d.name}. ${ok ? 'It helped.' : 'It went nowhere.'}`, nids: [nid, d.holder] });
    return { success: ok };
  },
  referendum(S, nid, { id }) {
    const d = get(S, id), o = side(d, nid);
    spend(S, nid, COST.referendum); mark(S, d, nid);
    const y = agrees(S, d, nid, 'referendum');
    if (!y.yes) return { accepted: false, why: y.why };
    const c = d.claimants.includes(nid) ? nid : o, holder = d.holder, p = S.prov[d.provs[0]];
    // the unhappier people are, the likelier they vote to leave
    const win = rand(S) * 100 > (p.mood ?? p.stab ?? 60);
    d.heat = 1;
    if (win && !handOver(S, d, c)) for (const x of [holder, c]) cheer(S, x, x === c ? 6 : -6);
    addNews(S, { kind: 'diplo', text: `${d.name} held a vote. The result favoured ${name(S, win ? c : holder)}.`, pid: d.provs[0], nids: [c, holder] });
    return { accepted: true, winner: win ? c : holder };
  },
  jointControl(S, nid, { id }) {
    const d = get(S, id), o = side(d, nid);
    spend(S, nid, COST.joint); mark(S, d, nid);
    const y = agrees(S, d, nid, 'joint');
    if (y.yes) {
      d.joint = true; d.heat = 1;
      adjust(S, nid, o, 20, 'dispute', `We share ${d.name}`);
      addNews(S, { kind: 'diplo', text: `${name(S, nid)} and ${name(S, o)} agreed to share control of ${d.name}.`, nids: [nid, o] });
    }
    return { accepted: y.yes, why: y.why };
  },
  buyLand(S, nid, { id, gold }) {
    const d = get(S, id), o = d.holder, ask = askPrice(d);
    gold ??= ask;
    if (isHuman(S, o) || gold < ask || score(S, nid, o) < -20) {
      return { accepted: false, ask, why: isHuman(S, o) ? 'Use a demand to ask the player.' : gold < ask ? `They would want at least ${ask} gold.` : 'They will not sell to an enemy.' };
    }
    spend(S, nid, { gold }); S.nat[o].res.gold += gold;
    handOver(S, d, nid);
    cheer(S, o, -10);
    d.heat = 1;
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} bought ${d.name} from ${name(S, o)}.`, nids: [nid, o] });
    return { accepted: true };
  },
  fortifyDispute(S, nid, { id }) {
    const d = get(S, id);
    spend(S, nid, COST.fortify);
    for (const pid of d.provs) { const p = S.prov[pid]; if (p.own === nid && p.b) p.b.fortress = Math.min(10, (p.b.fortress || 0) + 1); }
    for (const c of d.claimants) adjust(S, nid, c, -6, 'dispute', `Forts are going up in ${d.name}`);
    return {};
  },
  backSeparatists(S, nid, { id }) {
    const d = get(S, id), pid = d.provs[0];
    spend(S, nid, COST.separatists);
    d.heat = 3;
    const r = mood.subvert(S, nid, pid, 'separatists');
    if (r.exposed) hostile(S, nid, d.holder, 'fundRebels', { pid: String(S.t) });
    return { success: !!r.success, caught: !!r.exposed };
  },
  water(S, nid, { to, mode }) {
    S.water ||= {};
    const k = `${nid}|${to}`;
    if (mode === 'release') delete S.water[k];
    else {
      if (mode === 'restrict') hostile(S, nid, to, 'water', { pid: String(S.t) });
      else adjust(S, nid, to, 12, 'water', 'We share the river');
      S.water[k] = mode;
    }
    const text = `${name(S, nid)} ${mode === 'restrict' ? 'is holding back water from' : mode === 'share' ? 'agreed to share water with' : 'let the water flow again to'} ${name(S, to)}.`;
    addNews(S, { kind: 'diplo', text, nids: [nid, to] });
    tell(S, to, { kind: 'diplo', text });
    return {};
  },
};
