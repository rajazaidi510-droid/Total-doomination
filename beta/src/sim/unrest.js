/* H: exports
   moodWhy(S,pid) -> {mood 0..100 (100 = content), stage:'calm'|'grumbling'|'protests'|'strikes'|'riots'|'revolt', level:0..5,
                      reasons:[{text,v}], advice:{act,args,text}|null, inH: hours until armed revolt|null}
   subvert(S,by,target,kind) target = pid | nid, kind = key of SUBVERT -> {ok,why?,exposed,success,pid,nid,drop,text}. No cost taken: callers charge.
   covertOdds(S,by,pid|nid,kind) -> {success,caught (0.05..0.9), factors:[{text,v}] (success), caughtFactors}   pure
   covertRoll(S,by,target,kind) -> {success,caught:bool,odds}; noteCovert(S,by,nid) counts a repeat (subvert does both already)
   caught(S,by,targetNid,kind,severity 1..3) exposure; asks the player deny/apologise/own via eventChoice    meddler(S,nid)->bool
   unrestMod(S,pid) -> {output:mult, def:mult}   (economy and battle should multiply by these)
   revolt(S,pid) forces the outcome now -> 'crushed'|'revolution'|'joined'|'returned'|'breakaway'|'civilwar'|'rebels'
   breakaway(S,pids,parentNid,{civil}) -> new nid      govChange(S,nid,'coup'|'revolution'|'election',by?)
   chron(S,{kind,text,pid?,nids?}) S.chron newest last, max 150      bump(S,a,b,v,text) relation change
   actions (all with checks): concede{pid} invest{pid} autonomy{pid} speech{pid} police{pid} crackdown{pid} cede{pid,to}
                              subvert{target,kind} (needs a ready spy in the target) counterIntel{} cleanIndustry{on}
   tick(S) */
import { P } from '../map/data.js';
import * as world from './world.js';
import { gripOn } from './invest.js';
import * as St from '../core/state.js';
import { rand, pick, randInt } from '../core/rng.js';
import { H, DAY, UNITS, SPY } from '../core/config.js';
import { clamp, canPay, pay, short, isHuman } from '../core/util.js';
import { STAGE_AT, REVOLT, SPLIT, RESPONSE, SUBVERT, LEADER_NAMES, NEW_NAMES, CIVIL_NAMES, REGIME_NAMES, SMOGGY } from './chaos_config.js';

export const STAGES = ['calm', 'grumbling', 'protests', 'strikes', 'riots', 'revolt'];
const levelOf = m => STAGE_AT.reduce((l, at, i) => m < at ? i + 1 : l, 0);
const iso = pid => P[pid]?.c || pid.split('_')[0];
export const provName = pid => P[pid]?.name || pid;
export const natName = (S, nid) => S.nat[nid]?.name || 'the rebels';
const size = pid => clamp(Math.sqrt(P[pid]?.pop || 4) / 3, 0.5, 3); // cost scale
const scaled = (cost, m) => Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, Math.round(v * m)]));
export const disputes = S => Object.values(S.disputes || {});

export function chron(S, { kind, text, pid, nids }) {
  (S.chron ||= []).push({ t: S.t, kind, text, ...(pid && { pid }), ...(nids && { nids }) });
  if (S.chron.length > 150) S.chron.splice(0, S.chron.length - 150);
}

export function bump(S, a, b, v, text) {
  if (a === b || !S.nat[a] || !S.nat[b]) return;
  const key = a < b ? `${a}|${b}` : `${b}|${a}`, r = ((S.rel ||= {})[key] ||= { v: 0, g: [] });
  r.v = clamp(Math.round(r.v + v), -100, 100);
  if (text) { (r.g ||= []).push({ k: 'chaos', v: Math.round(v), t: S.t, text }); if (r.g.length > 8) r.g.shift(); }
}
export const relv = (S, a, b) => S.rel?.[a < b ? `${a}|${b}` : `${b}|${a}`]?.v || 0;
export const warring = (S, a, b) => S.wars.some(w => (w.a === a && w.b === b) || (w.a === b && w.b === a));
export function startWar(S, a, b) {
  if (a === b || !S.nat[a]?.alive || !S.nat[b]?.alive || warring(S, a, b)) return false;
  const id = 'W' + S.nextId++;
  S.wars.push({ id, a, b, t: S.t, root: id });
  return true;
}
export const hasBorder = (S, a, b) => St.provsOf(S, a).some(pid => (P[pid]?.land || []).some(q => S.prov[q]?.own === b));

/* ---------- mood ---------- */

const POLICY = { hightax: [-12, 'High taxes'], lowtax: [8, 'Low taxes'], conscription: [-8, 'Conscription'], martial: [-6, 'Martial law'], subsidies: [3, 'Farm subsidies'], propaganda: [4, 'State media'] };
const bsum = p => { let s = 0; for (const k in p.b) s += p.b[k]; return s; };

function reasons(S, pid) {
  const p = S.prov[pid], n = S.nat[p.own], out = [], add = (v, text) => { if (Math.abs(v) >= 1) out.push({ text, v: Math.round(v) }); };
  if (!n) return out;
  for (const k of n.policies || []) if (POLICY[k]) add(POLICY[k][0], POLICY[k][1]);
  if (n.famine) add(-22, 'Food has run out');
  if (n.broke) add(-12, 'Wages unpaid and no work');
  add(-Math.min(18, (n.weary || 0) * 0.25), 'Tired of war');
  const dead = n.st?.casualties || 0;
  if ((n.weary || 0) > 10) add(-Math.min(8, dead / 400), 'Too many soldiers dead');
  add(-(p.dmg || 0) * 0.4, 'Damage not repaired');
  add(-Math.min(12, (p.smog || 0) * 0.2), 'Smog');
  const mine = St.provsOf(S, p.own);
  if (mine.length > 1) add(-Math.min(12, Math.max(0, mine.reduce((t, q) => t + bsum(S.prov[q]), 0) / mine.length - bsum(p)) * 1.2) * (1 + ((p.edu ?? 50) - 50) / 100), 'Neglected compared with the rest of the country');
  if (p.core && p.core !== p.own) add(p.aut ? -10 : -24, 'Ruled by a foreign power');
  if ((p.occUntil || 0) > S.t) add(-10, 'Fresh occupation');
  if (S.disputes) for (const d of disputes(S))
    if (d.type === 'territory' && d.provs?.includes(pid)) for (const c of d.claimants || []) if (c !== p.own && S.nat[c]) add(-3 * clamp(d.heat ?? 1, 0.5, 3), `${natName(S, c)} claims this land`);
  if (p.aut) add(RESPONSE.autonomy.bonus, 'Self rule');
  add(p.grief || 0, 'A local grievance');
  const sep = separatist(pid);
  if (sep) add(-4 * sep.heat, `Separatist feeling: ${sep.name}`);
  add(-(p.inc || 0), 'Foreign agitators');
  add(-(n.wobble || 0), 'A government in trouble');
  add(p.shock || 0, (p.shock || 0) < 0 ? 'A recent blow' : 'Good news lately');
  add(p.good || 0, 'Recent good works');
  const stab = n.stab ?? world.W?.nations?.[p.own]?.stab ?? 60;
  add((stab - 60) * 0.25, stab < 60 ? 'Weak institutions' : 'Solid institutions');
  return out;
}

const separatist = pid => world.W?.separatism?.find(s => (s.prov ? s.prov === pid : s.country === iso(pid)));

const BASE = 72;
const target = (S, pid) => clamp(reasons(S, pid).reduce((s, r) => s + r.v, BASE), 0, 100);
export const moodOf = (S, pid) => S.prov[pid].mood ?? BASE;

// an immediate jolt never lands a province straight into revolt
export function jolt(S, pid, v) {
  const p = S.prov[pid], m = moodOf(S, pid);
  p.shock = clamp((p.shock || 0) + v, -40, 30);
  p.mood = v < 0 ? Math.max(Math.min(m, REVOLT.floor), m + v / 2) : Math.min(100, m + v / 2);
}

const ADVICE = {
  'High taxes': ['policy', { id: 'hightax', on: false }, 'Drop High Taxes'],
  'Conscription': ['policy', { id: 'conscription', on: false }, 'End conscription'],
  'Smog': ['cleanIndustry', { on: true }, 'Start clean industry'],
  'Foreign agitators': ['counterIntel', {}, 'Strengthen counter-intelligence'],
};
export function moodWhy(S, pid) {
  const p = S.prov[pid], mood = Math.round(moodOf(S, pid)), level = levelOf(mood);
  const why = reasons(S, pid).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const worst = why.filter(r => r.v < 0)[0]?.text;
  let advice = null;
  if (level > 0 && p.own) {
    const a = level >= 4 && !((p.police || 0) > S.t) ? ['police', { pid }, 'Send police, then fix the cause']
      : ADVICE[worst] || (worst === 'Damage not repaired' || worst === 'A local grievance' || worst?.startsWith('Neglected') ? ['invest', { pid }, 'Invest here']
        : worst === 'Ruled by a foreign power' || worst?.endsWith('claims this land') ? ['autonomy', { pid }, 'Grant self rule'] : ['concede', { pid }, 'Meet their demands']);
    advice = { act: a[0], args: a[1], text: a[2] };
  }
  const inH = level >= 5 && !((p.police || 0) > S.t) ? Math.max(1, REVOLT.warnH - (p.boil || 0)) : null;
  return { mood, stage: STAGES[level], level, reasons: why, advice, inH };
}

const OUTPUT = [1, 1, 0.96, 0.85, 0.72, 0.6], DEF = [1, 1, 1, 0.95, 0.85, 0.75];
export function unrestMod(S, pid) {
  const p = S.prov[pid], l = levelOf(moodOf(S, pid)), n = S.nat[p.own];
  return {
    output: OUTPUT[l] * (p.hit?.until > S.t ? p.hit.m : 1) * (p.aut ? RESPONSE.autonomy.output : 1) * (n?.clean ? 0.96 : 1),
    def: DEF[l] * (1 - Math.min(0.2, (n?.wobble || 0) / 100)) * (S.proj?.done.shield?.includes(p.own) ? 1.1 : 1),
  };
}

/* ---------- revolt, breakaway, government ---------- */

const flagFrom = S => {
  const flags = Object.values(S.nat).map(n => n.flag).filter(Boolean);
  const a = pick(S, flags) || {}, b = pick(S, flags) || {};
  return a.layout !== undefined
    ? { layout: a.layout, colours: [...(b.colours || a.colours)].reverse(), emblem: b.emblem ?? a.emblem }
    : { pattern: randInt(S, 0, 5), emblem: randInt(S, 0, 5), colors: [...(a.colors || ['#aa3322', '#eeddcc', '#f4efe2'])].reverse() };
};
const hsl = S => '#' + [0, 0, 0].map(() => randInt(S, 50, 210).toString(16).padStart(2, '0')).join('');

export function breakaway(S, pids, parent, { civil = false } = {}) {
  const old = S.nat[parent], lead = [...pids].sort((a, b) => (P[b]?.pop || 0) - (P[a]?.pop || 0) || (a < b ? -1 : 1))[0];
  const taken = new Set(Object.values(S.nat).map(n => n.name));
  const root = old.baseName || old.name;
  const sep = !civil && pids.length === 1 ? separatist(lead) : null;
  const list = civil ? CIVIL_NAMES : sep?.prov && !/reunion/.test(sep.name) ? [sep.name, ...NEW_NAMES] : NEW_NAMES, start = sep?.prov && !/reunion/.test(sep.name) ? 0 : randInt(S, 0, list.length - 1);
  let name = '';
  for (let i = 0; i < list.length && (!name || name.length > 40 || taken.has(name)); i++)
    name = list[(start + i) % list.length].replace('{p}', provName(lead)).replace('{n}', root);
  name = name.slice(0, 40);
  while (taken.has(name)) name = ('New ' + name).slice(0, 40);
  const share = Math.min(0.5, pids.length / Math.max(1, St.provsOf(S, parent).length));
  // createNation moves the matching share of the treasury and sends the old garrisons home
  const id = St.createNation(S, {
    id: 'X' + S.nextId++, name, short: provName(lead), adj: provName(lead), color: hsl(S), flag: flagFrom(S), gov: civil ? 'junta' : pick(S, ['democracy', 'hybrid', 'autocracy']),
    leaderTitle: civil ? 'Chairman' : 'President', cap: lead, provs: pids, from: parent,
  });
  const n = S.nat[id];
  for (const pid of pids) {
    St.setOwner(S, pid, id);
    const p = S.prov[pid];
    p.core = id; p.occUntil = 0; p.boil = 0; p.mood = 62; p.shock = 10; p.inc = 0; p.aut = false; p.police = 0; p.cool = S.t + REVOLT.coolH * H;
  }
  n.leader = pick(S, LEADER_NAMES);
  n.stab = 45; n.pow = n.basePow = Math.round((old.pow || 20) * share);
  n.protUntil = 0;
  bump(S, id, parent, -60, civil ? 'A civil war' : 'They broke away');
  if (old.mind) ((old.mind.g ||= {})[id] = 60);
  return id;
}

export function govChange(S, nid, how, by) {
  const n = S.nat[nid];
  if (!n?.alive || (n.govT || 0) > S.t) return;
  n.govT = S.t + 3 * DAY; // one upheaval at a time
  n.policies = [];
  n.wobble = how === 'election' ? 2 : 6;
  for (const pid of St.provsOf(S, nid)) { const p = S.prov[pid]; p.boil = 0; jolt(S, pid, how === 'coup' ? 6 : 24); p.mood = Math.max(p.mood, how === 'coup' ? 45 : 55); p.cool = S.t + REVOLT.coolH * H; }
  const was = n.name;
  if (!n.ai) {
    n.res.influence = 0;
    const text = how === 'election' ? `A new cabinet takes office in ${was}. Old policies are scrapped.` : `${was} has had a ${how}. You still lead, but every policy is gone and your influence is spent.`;
    St.tell(S, nid, { kind: 'alarm', text });
    St.addNews(S, { kind: 'gov', text, nids: [nid] });
    return chron(S, { kind: 'gov', text, nids: [nid] });
  }
  n.leader = pick(S, LEADER_NAMES);
  if (how === 'coup') n.gov = 'junta';
  if (how === 'revolution') n.gov = n.gov === 'democracy' ? 'hybrid' : 'democracy';
  if (how !== 'election') {
    const blocs = Object.values(S.blocs || {}).filter(b => b.members?.includes(nid) && b.members.length > 2);
    if (blocs.length && rand(S) < 0.4) {
      const b = pick(S, blocs);
      b.members = b.members.filter(m => m !== nid);
      if (b.lead === nid) b.lead = b.members[0];
      if (n.blocs) n.blocs = n.blocs.filter(x => x !== b.id);
    }
    if (rand(S) < 0.35 && nid !== 'PSE') { // the owner's map name stays as he set it
      const base = n.baseName ||= n.name;
      const name = pick(S, REGIME_NAMES).replace('{n}', base);
      if (name !== n.name && !Object.values(S.nat).some(x => x.name === name)) n.name = name;
    }
    for (const key in S.rel || {}) { // old friends and old enemies both reassess
      const [a, b] = key.split('|');
      if ((a === nid || b === nid) && Math.abs(S.rel[key].v) > 20) S.rel[key].v = Math.round(S.rel[key].v * (0.5 + rand(S) * 0.5));
    }
  }
  if (by && by !== nid) bump(S, nid, by, 30, 'They helped us to power');
  const text = how === 'election' ? `${was} votes in a new government under ${n.leader}.`
    : `${how === 'coup' ? 'Coup' : 'Revolution'} in ${was}. ${n.leader} takes power${n.name !== was ? ` and renames it ${n.name}` : ''}.`;
  St.addNews(S, { kind: 'gov', text, nids: [nid] });
  if (how !== 'election' || isHuman(S, nid)) chron(S, { kind: 'gov', text, nids: [nid] });
}

const defence = p => Object.entries(p.units).reduce((s, [u, k]) => s + (UNITS[u]?.def || 0) * k, 0)
  + Object.values(p.guests || {}).reduce((s, g) => s + Object.entries(g).reduce((t, [u, k]) => t + (UNITS[u]?.def || 0) * k, 0), 0);

function claimant(S, pid) {
  const own = S.prov[pid].own, near = new Set((P[pid].land || []).map(q => S.prov[q]?.own));
  for (const d of disputes(S)) if (d.provs?.includes(pid)) for (const c of d.claimants || []) if (c !== own && near.has(c) && S.nat[c]?.alive) return c;
  const kin = separatist(pid)?.kin;
  if (kin && kin !== own && near.has(kin) && S.nat[kin]?.alive) return kin;
  for (const q of P[pid].land || []) { const o = S.prov[q]?.own; if (o && o !== own && o === iso(pid) && S.nat[o]?.alive) return o; }
  return null;
}

export function revolt(S, pid) {
  const p = S.prov[pid], nid = p.own, n = S.nat[nid];
  if (!n) return null;
  const anger = (REVOLT.floor - Math.min(REVOLT.floor, moodOf(S, pid))) / REVOLT.floor;
  const rebels = clamp(Math.round((P[pid].pop || 2) * 4 * (0.8 + anger) * (0.7 + rand(S) * 0.6)) + (p.arms || 0), 20, 600);
  const def = defence(p) * ((p.police || 0) > S.t ? 1.2 : 1);
  const where = provName(pid), mine = St.provsOf(S, nid), human = !n.ai;
  const done = (kind, text, nids = [nid], big = true) => {
    St.addNews(S, { kind: 'revolt', text, pid, nids });
    if (big || human) chron(S, { kind: 'revolt', text, pid, nids });
    St.tell(S, nid, { kind: 'alarm', text, pid });
    return kind;
  };
  p.boil = 0; p.arms = 0; p.cool = S.t + REVOLT.coolH * H;
  const thin = frac => { for (const u in p.units) p.units[u] -= Math.floor(p.units[u] * frac); };
  if (def >= rebels * 0.7) {
    thin(Math.min(0.5, rebels * 0.3 / Math.max(1, def)));
    p.dmg = Math.min(60, (p.dmg || 0) + 12);
    p.inc = 0; jolt(S, pid, 20); p.mood = Math.max(p.mood, 36);
    return done('crushed', `Armed rebels rose in ${where}. The garrison put them down.`, [nid], false);
  }
  thin(0.6);
  // the new owner's troops already stationed there are not guests any more
  const garrison = who => { const g = p.guests[who] || {}; delete p.guests[who]; p.units = { ...St.emptyUnits(), inf: rebels }; for (const k in g) p.units[k] += g[k]; };
  // several angry provinces at once split the country. A country born from a split does not split again.
  const whole = !nid.startsWith('X'), ev = (S.ev ||= {});
  const free = (k, days) => human || (ev[k] || 0) <= S.t && ((ev[k] = S.t + days * DAY), true);
  const angry = mine.filter(q => q === pid || levelOf(moodOf(S, q)) >= 4);
  if (whole && mine.length >= 3 && (angry.length >= 3 || angry.length >= mine.length * 0.4)) {
    const side = angry.filter(q => q !== n.cap).slice(0, human ? Math.floor(mine.length / 2) : mine.length - 1);
    if (side.length > 1 && free('civilT', SPLIT.civilDays)) {
      const id = breakaway(S, side, nid, { civil: true });
      S.prov[id && S.nat[id].cap].units.inf += rebels;
      startWar(S, nid, id);
      const backer = Object.values(S.nat).filter(x => x.alive && x.id !== id && x.id !== nid && x.ai && relv(S, x.id, nid) <= -30)
        .sort((a, b) => (b.pow || 0) - (a.pow || 0) || (a.id < b.id ? -1 : 1))[0];
      if (backer) { bump(S, backer.id, id, 40, 'We back them'); S.nat[id].res.gold += 600; S.prov[S.nat[id].cap].units.inf += 40; }
      return done('civilwar', `Civil war in ${n.name}. ${S.nat[id].name} holds ${side.length} provinces${backer ? `, with money from ${backer.name}` : ''}.`, [nid, id]);
    }
  }
  const to = claimant(S, pid);
  if (to && pid !== n.cap && mine.length > 1 && rand(S) < 0.6) {
    St.setOwner(S, pid, to);
    garrison(to); p.mood = 66; p.core = to;
    bump(S, nid, to, -35, `They took in ${where}`);
    return done('joined', `${where} has risen and joined ${natName(S, to)}.`, [nid, to]);
  }
  if (p.core && p.core !== nid && S.nat[p.core] && mine.length > 1 && pid !== n.cap) {
    const back = p.core;
    St.setOwner(S, pid, back);
    garrison(back); p.mood = 66;
    return done('returned', `${where} has thrown out its occupiers and returned to ${natName(S, back)}.`, [nid, back]);
  }
  if (pid === n.cap || mine.length === 1) {
    done('revolution', `Rebels have stormed the government quarter in ${where}.`);
    govChange(S, nid, 'revolution');
    return 'revolution';
  }
  if (whole && rand(S) < 0.7 && free('splitT', SPLIT.breakawayDays)) {
    const id = breakaway(S, [pid], nid);
    p.units.inf += rebels;
    return done('breakaway', `${where} has declared independence as ${S.nat[id].name}.`, [nid, id]);
  }
  St.setOwner(S, pid, null);
  p.units = { ...St.emptyUnits(), inf: rebels }; p.mood = 50; p.aut = false;
  return done('rebels', `${where} has fallen to armed rebels.`);
}

/* ---------- subversion ---------- */

/* Covert odds: one rule for spies, subversion, coups and company dirty work. covertOdds is pure; the numbers shown are the numbers rolled. */
const COVERT = { // [success base, caught base, severity 1..3]
  propaganda: [0.65, 0.26, 1], scandal: [0.55, 0.34, 1], protests: [0.55, 0.32, 2], bribe: [0.65, 0.32, 2], separatists: [0.5, 0.4, 2], coup: [0.25, 0.5, 3],
  monopoly: [0.55, 0.2, 2], guards: [0.5, 0.3, 2], rule: [0.3, 0.4, 3],
};
const ALIAS = { arm: 'separatists', fundRebels: 'separatists' };
const covertOf = kind => COVERT[ALIAS[kind] || kind] || [0.5, 0.25, 2];
const state = S => (S.covert ||= { tries: {}, seen: {} });
// repeated acts against one country are noticed; the memory cools by one every two days
const repeats = (S, by, nid) => { const r = S.covert?.tries[`${by}|${nid}`]; return r ? Math.max(0, r.n - (S.t - r.t) / (2 * DAY)) : 0; };
export function noteCovert(S, by, nid) { state(S).tries[`${by}|${nid}`] = { n: repeats(S, by, nid) + 1, t: S.t }; }
export const meddler = (S, nid) => (S.nat[nid]?.meddler || 0) > S.t;

export function covertOdds(S, by, tgt, kind) {
  const pid = S.prov[tgt] ? tgt : null, nid = pid ? S.prov[pid].own : tgt, n = S.nat[nid], a = S.nat[by];
  const [sBase, cBase] = covertOf(kind);
  const list = pid ? [pid] : n ? St.provsOf(S, nid) : [];
  const avg = (f, d) => list.length ? list.reduce((s, q) => s + (f(S.prov[q], q) ?? d), 0) / list.length : d;
  // order on the streets and the strength of the state behind it, in equal parts
  const state = n?.stab ?? world.W?.nations?.[nid]?.stab ?? 60;
  const edu = avg(p => p.edu, 50), stab = (avg(p => p.stab, 60) + state) / 2, mood = avg(p => p.mood, BASE);
  const factors = [], hidden = [];
  let success = sBase, caught = cBase;
  // v moves the chance of success, c the chance of being caught
  const add = (text, v, c = 0) => {
    success += v; caught += c;
    if (Math.abs(v) >= 0.01) factors.push({ text, v: Math.round(v * 100) / 100 });
    if (Math.abs(c) >= 0.01) hidden.push({ text, v: Math.round(c * 100) / 100 });
  };
  add(edu >= 50 ? 'Educated public' : 'Low schooling', -(edu - 50) * 0.006, (edu - 50) * 0.003);
  add(stab >= 60 ? 'Stable government' : 'Weak and corrupt government', -(stab - 60) * 0.004, (stab - 60) * 0.0015);
  if (state > 70) add('Strong institutions', -(state - 70) * 0.027, (state - 70) * 0.003);
  add(mood >= 65 ? 'Content people' : 'Angry people', (65 - mood) * 0.009);
  if (n) {
    add((n.happy ?? 60) >= 60 ? 'Trust in government' : 'No trust in government', -((n.happy ?? 60) - 60) * 0.002);
    if (n.famine) add('Famine', 0.18);
    if (n.broke) add('Empty treasury', 0.1);
    if (n.debt) add('Deep in debt', 0.08);
    if ((n.st?.battlesLost || 0) > (n.st?.battlesWon || 0) + 2) add('Lost battles', 0.07);
    const guard = (n.counter || 0) + (S.proj?.done.ai?.includes(nid) ? 1 : 0);
    if (guard) add('Counter-intelligence', -0.1 * guard, 0.1 * guard);
  }
  const agents = Object.values(S.spies || {}).filter(x => x.own === by && x.target === nid).length;
  if (agents > 1) add('Agents on the ground', 0.04 * (agents - 1));
  if (S.puppets?.[nid] === by) add('We already have a grip on them', 0.12);
  // company grip and guards, 0..100 on the site, worth at most 10 points
  const hold = gripOn(S, by, nid);
  if (hold > 0) add('Our companies hold a grip here', Math.min(0.1, hold * 0.0015));
  if (list.some(q => separatist(q)?.kin === by)) add('Kin across the border', 0.1);
  const again = repeats(S, by, nid);
  if (again >= 0.5) add('We have done this here before', -0.02 * again, 0.12 * again);
  if (a && meddler(S, by)) add('Known meddler', -0.1, 0.15);
  // even the weakest target is never a sure thing
  if (success > 0.55) add('Nothing is ever certain', (0.55 - success) * 0.8);
  return {
    success: Math.round(clamp(success, 0.05, 0.9) * 100) / 100, caught: Math.round(clamp(caught, 0.05, 0.9) * 100) / 100,
    factors, caughtFactors: hidden,
  };
}

// For callers who do not use subvert: rolls both chances and remembers the attempt.
export function covertRoll(S, by, tgt, kind) {
  const odds = covertOdds(S, by, tgt, kind), nid = S.prov[tgt] ? S.prov[tgt].own : tgt;
  const success = rand(S) < odds.success, seen = rand(S) < odds.caught;
  noteCovert(S, by, nid);
  return { success, caught: seen, odds };
}

/* Exposure. severity 1..3. Outrage and sanctions are G's: it watches S.causes. */
export function caught(S, by, nid, kind, severity = covertOf(kind)[2]) {
  const a = S.nat[by], n = S.nat[nid];
  if (!a?.alive || !n?.alive || by === nid) return false;
  const sev = clamp(Math.round(severity), 1, 3), c = state(S);
  a.rep = Math.max(0, (a.rep ?? 60) - 4 * sev);
  bump(S, by, nid, -10 * sev, 'Caught interfering');
  const circle = new Set(Object.values(S.blocs || {}).filter(b => b.members?.includes(nid)).flatMap(b => b.members));
  for (const o of S.order) if (o !== by && o !== nid && S.nat[o]?.alive && (circle.has(o) || relv(S, o, nid) >= 40)) bump(S, by, o, -3 * sev, `Meddled in ${n.name}`);
  // rally round the flag
  for (const q of St.provsOf(S, nid)) { const p = S.prov[q]; p.good = Math.min(40, (p.good || 0) + 3 * sev); p.stab = Math.min(100, p.stab + 2 * sev); }
  if (n.wobble) n.wobble /= 2;
  // educated people at home dislike it too
  for (const q of St.provsOf(S, by)) if ((S.prov[q].edu ?? 50) > 60) jolt(S, q, -sev);
  for (const [id, x] of Object.entries(S.spies || {})) if (x.own === by && x.target === nid && sev >= 2) delete S.spies[id];
  (S.causes ||= {})[`${nid}|${by}`] = S.t + 3 * DAY; // the victim has a just cause for war
  const seen = (c.seen[by] || []).filter(t => S.t - t < 5 * DAY);
  c.seen[by] = [...seen, S.t];
  if (seen.length >= 2) a.meddler = S.t + 7 * DAY;
  const text = `${n.name} has caught ${a.name} interfering inside its borders.${seen.length >= 2 ? ` ${a.name} is now known as a meddler.` : ''}`;
  St.addNews(S, { kind: 'spy', text, nids: [by, nid] });
  St.tell(S, nid, { kind: 'alarm', text });
  if (isHuman(S, by) || isHuman(S, nid)) chron(S, { kind: 'spy', text, nids: [by, nid] });
  // the guilty get one chance to talk their way out; events.js runs the choice
  const ev = { id: S.nextId++, key: 'caught', t: S.t, sev, nid: by, other: nid, pending: [by], until: S.t + 12 * H,
    title: `Caught in ${n.name}`, text: `${n.name} has proof that we were behind it. What do we say?` };
  if (a.ai) answerCaught(S, ev, rand(S) < 0.6 ? 'deny' : 'own');
  else { ((S.ev ||= {}).open ||= []).push(ev); St.tell(S, by, { kind: 'alarm', text: `${ev.title}. ${ev.text}`, ref: ev.id }); }
  return true;
}

export const apology = ev => ({ gold: 200 * ev.sev });
export function answerCaught(S, ev, how) {
  const by = ev.nid, nid = ev.other, a = S.nat[by], n = S.nat[nid];
  ev.pending = [];
  if (!a || !n) return;
  if (how === 'deny') {
    const edu = St.provsOf(S, nid).reduce((s, q, _, l) => s + (S.prov[q].edu ?? 50) / l.length, 0);
    const works = rand(S) < clamp(0.5 - (edu - 50) / 200 - 0.15 * (repeats(S, by, nid) - 1), 0.05, 0.8);
    bump(S, by, nid, works ? 6 * ev.sev : -5, works ? 'Some doubt remains' : 'And then they lied');
    a.rep = clamp(a.rep + (works ? 2 * ev.sev : -3), 0, 100);
    St.tell(S, by, { kind: 'info', text: works ? 'The denial has raised enough doubt.' : 'Nobody believed the denial.' });
  } else if (how === 'apologise') {
    pay(a.res, apology(ev));
    bump(S, by, nid, 8 * ev.sev, 'They apologised and paid');
    n.res.gold += apology(ev).gold;
    if (S.causes) delete S.causes[`${nid}|${by}`];
  } else for (const q of St.provsOf(S, by)) jolt(S, q, 2);
}

export function subvert(S, by, tgt, kind) {
  kind = ALIAS[kind] || kind;
  const k = SUBVERT[kind];
  const isProv = !!S.prov[tgt], nid = isProv ? S.prov[tgt].own : tgt, n = S.nat[nid];
  if (!k || !n?.alive || nid === by) return { ok: false, why: 'Nothing to work on there' };
  const mine = St.provsOf(S, nid);
  const list = isProv ? [tgt] : [...mine].sort((a, b) => moodOf(S, a) - moodOf(S, b) || (a < b ? -1 : 1)).slice(0, k.provs);
  const { success, caught: exposed } = covertRoll(S, by, isProv ? tgt : nid, kind);
  let total = 0;
  if (success) {
    for (const pid of list) {
      const p = S.prov[pid], anger = clamp((75 - moodOf(S, pid)) / 30, 0, 1);
      // a content province shrugs it off; an angry one takes all of it
      const drop = k.drop * (0.12 + 0.88 * anger);
      p.inc = Math.min(30, (p.inc || 0) + drop);
      p.mood = Math.max(Math.min(moodOf(S, pid), REVOLT.floor), moodOf(S, pid) - drop * 0.5);
      if (k.arms) p.arms = (p.arms || 0) + Math.round(k.arms * anger);
      if (k.desert) for (const u in p.units) p.units[u] -= Math.floor(p.units[u] * k.desert * (0.2 + anger));
      total += drop;
    }
    const avg = mine.reduce((s, q) => s + moodOf(S, q), 0) / mine.length, anger = clamp((75 - avg) / 30, 0, 1);
    if (k.wobble) n.wobble = Math.min(20, (n.wobble || 0) + k.wobble * (0.15 + 0.85 * anger));
    if (k.coup) govChange(S, nid, 'coup', by);
  }
  const drop = Math.round(total / list.length * 10) / 10;
  const text = k.coup ? (success ? `The coup in ${n.name} worked.` : `The coup plot in ${n.name} failed.`)
    : !success ? `${k.name} got nowhere in ${n.name}.`
      : drop < 4 ? `People in ${n.name} are content. Little happened.` : `${k.name} is taking hold in ${n.name}.`;
  if (exposed) caught(S, by, nid, kind);
  return { ok: true, exposed, success, pid: list[0], nid, drop, text };
}

/* ---------- actions ---------- */

const own = (S, nid, pid) => S.prov[pid]?.own === nid ? null : 'That province is not yours';
const costOf = (kind, pid) => scaled(RESPONSE[kind].cost, size(pid));
export const responseCost = costOf;
function ready(S, nid, pid, kind) {
  const bad = own(S, nid, pid);
  if (bad) return bad;
  const p = S.prov[pid], cd = RESPONSE[kind].cdH;
  if (cd && (p.cd?.[kind] || 0) > S.t) return 'Too soon to do that again here';
  const cost = costOf(kind, pid), lack = short(S.nat[nid].res, cost);
  return lack.length ? `Not enough ${lack.join(' and ')}` : null;
}
function use(S, nid, pid, kind) {
  const p = S.prov[pid], r = RESPONSE[kind];
  pay(S.nat[nid].res, costOf(kind, pid));
  if (r.cdH) (p.cd ||= {})[kind] = S.t + r.cdH * H;
  if (r.good) { p.good = Math.min(40, (p.good || 0) + r.good); p.mood = Math.min(100, moodOf(S, pid) + r.good / 2); p.boil = 0; }
  return p;
}

const counterCost = n => ({ gold: 500 * ((n.counter || 0) + 1), influence: 20 });
const spyFor = (S, nid, tn) => Object.values(S.spies || {}).find(s => s.own === nid && s.target === tn && (s.state === 'ready' || s.state === 'recon'));

export const checks = {
  concede: (S, nid, { pid }) => ready(S, nid, pid, 'concede'),
  invest: (S, nid, { pid }) => ready(S, nid, pid, 'invest'),
  autonomy: (S, nid, { pid }) => S.prov[pid]?.aut ? 'They already rule themselves' : pid === S.nat[nid].cap ? 'The capital is you' : ready(S, nid, pid, 'autonomy'),
  speech: (S, nid, { pid }) => ready(S, nid, pid, 'speech'),
  police: (S, nid, { pid }) => ready(S, nid, pid, 'police'),
  crackdown: (S, nid, { pid }) => (S.prov[pid]?.own === nid && S.prov[pid].units.inf < RESPONSE.crackdown.troops) ? `Needs ${RESPONSE.crackdown.troops} infantry there` : ready(S, nid, pid, 'crackdown'),
  cede(S, nid, { pid, to }) {
    const bad = own(S, nid, pid);
    if (bad) return bad;
    if (to === nid || !S.nat[to]?.alive) return 'Choose who gets it';
    if (pid === S.nat[nid].cap) return 'You cannot give away your capital';
    if (S.holds[pid] || Object.values(S.battles).some(b => b.pid === pid)) return 'Not while there is fighting there';
    const claims = disputes(S).some(d => d.provs?.includes(pid) && d.claimants?.includes(to));
    return claims || S.prov[pid].core === to || (P[pid].land || []).some(q => S.prov[q]?.own === to) ? null : 'They have no border or claim there';
  },
  subvert(S, nid, { target: tgt, kind }) {
    const k = SUBVERT[kind];
    if (!k) return 'Unknown operation';
    const tn = S.prov[tgt] ? S.prov[tgt].own : tgt;
    if (!S.nat[tn]?.alive || tn === nid) return 'Choose another country';
    if (!spyFor(S, nid, tn)) return `You need a spy ready in ${natName(S, tn)}`;
    const lack = short(S.nat[nid].res, k.cost);
    return lack.length ? `Not enough ${lack.join(' and ')}` : null;
  },
  counterIntel(S, nid) {
    const n = S.nat[nid];
    if ((n.counter || 0) >= 3) return 'Counter-intelligence is at its best';
    return canPay(n.res, counterCost(n)) ? null : `Needs ${counterCost(n).gold} gold and ${counterCost(n).influence} influence`;
  },
  cleanIndustry: (S, nid, { on }) => !!S.nat[nid].clean === !!on ? 'Already so' : null,
};

export const actions = {
  concede(S, nid, { pid }) { use(S, nid, pid, 'concede'); return {}; },
  invest(S, nid, { pid }) { const p = use(S, nid, pid, 'invest'); p.dmg = Math.max(0, (p.dmg || 0) - RESPONSE.invest.repair); return {}; },
  autonomy(S, nid, { pid }) { const p = use(S, nid, pid, 'autonomy'); p.aut = true; p.boil = 0; p.mood = Math.min(100, moodOf(S, pid) + RESPONSE.autonomy.bonus); return {}; },
  speech(S, nid, { pid }) { use(S, nid, pid, 'speech'); return {}; },
  police(S, nid, { pid }) { const p = use(S, nid, pid, 'police'); p.police = S.t + RESPONSE.police.hours * H; p.boil = 0; return {}; },
  crackdown(S, nid, { pid }) {
    const p = use(S, nid, pid, 'crackdown'), r = RESPONSE.crackdown, n = S.nat[nid];
    p.police = S.t + r.hours * H; p.boil = 0; p.arms = 0; p.inc = (p.inc || 0) / 2;
    jolt(S, pid, r.shock * (1 + ((p.edu ?? 50) - 50) / 100));
    n.rep = (n.rep ?? 60) + r.rep;
    for (const q of P[pid].land || []) { const o = S.prov[q]?.own; if (o && S.nat[o]?.gov === 'democracy') bump(S, nid, o, -4, 'Crackdown'); }
    const text = `${n.name} has sent troops against protesters in ${provName(pid)}.`;
    St.addNews(S, { kind: 'revolt', text, pid, nids: [nid] });
    return {};
  },
  cede(S, nid, { pid, to }) {
    const p = S.prov[pid], out = p.units;
    p.units = { ...St.emptyUnits(), ...p.guests[to] }; delete p.guests[to];
    St.setOwner(S, pid, to);
    const home = S.prov[S.nat[nid].cap].units; // our garrison marches home
    for (const k in out) home[k] += out[k];
    p.mood = 60; p.boil = 0; p.core = to; p.aut = false;
    bump(S, nid, to, 30, `Ceded ${provName(pid)}`);
    const text = `${natName(S, nid)} handed ${provName(pid)} to ${natName(S, to)}.`;
    St.addNews(S, { kind: 'diplo', text, pid, nids: [nid, to] });
    chron(S, { kind: 'diplo', text, pid, nids: [nid, to] });
    return {};
  },
  subvert(S, nid, { target: tgt, kind }) {
    const tn = S.prov[tgt] ? S.prov[tgt].own : tgt, spy = spyFor(S, nid, tn);
    pay(S.nat[nid].res, SUBVERT[kind].cost);
    spy.state = 'rest'; spy.until = S.t + SPY.restH * H;
    const r = subvert(S, nid, tgt, kind);
    return { exposed: r.exposed, success: r.success, drop: r.drop, text: r.text };
  },
  counterIntel(S, nid) {
    const n = S.nat[nid];
    pay(n.res, counterCost(n));
    n.counter = (n.counter || 0) + 1;
    return {};
  },
  cleanIndustry(S, nid, { on }) { S.nat[nid].clean = !!on; return {}; },
};

/* ---------- tick ---------- */

const keys = new WeakMap();
const provIds = S => keys.get(S) || keys.set(S, Object.keys(S.prov)).get(S);

function smogFor(S, pid, p) {
  const n = S.nat[p.own], info = P[pid];
  let v = (p.b.factory || 0) * 2.5 + (p.b.mine || 0) + (p.b.refinery || 0) * 1.5
    + (info.pop > 25 ? 8 : 0) + (SMOGGY.includes(iso(pid)) && info.pop > 10 ? 14 : 0) + (info.eco === 'industrial' ? 6 : 0);
  // prevailing wind blows west to east: part of the neighbour's air arrives
  for (const q of info.land || []) if (P[q] && P[q].x < info.x) v = Math.max(v, (S.prov[q]?.smog || 0) * 0.45);
  if (n?.clean) v *= 0.45;
  if (S.proj?.done.greentech?.includes(p.own)) v *= 0.6;
  return Math.min(80, v);
}

function hourProv(S, pid) {
  const p = S.prov[pid];
  p.smog = Math.round((p.smog || 0) + (smogFor(S, pid, p) - (p.smog || 0)) * 0.08);
  // grievances and foreign agitation linger for days, the rest passes in one
  for (const k of ['shock', 'good', 'inc', 'grief']) if (p[k]) p[k] = Math.abs(p[k]) < 0.5 ? 0 : p[k] * (k === 'grief' || k === 'inc' ? 0.99 : 0.96);
  if (p.hit && p.hit.until <= S.t) delete p.hit;
  const n = S.nat[p.own];
  if (!n) return;
  const was = levelOf(moodOf(S, pid));
  const goal = target(S, pid), m = moodOf(S, pid);
  p.mood = Math.round((m + clamp(goal - m, -REVOLT.drift, REVOLT.drift)) * 10) / 10;
  const level = levelOf(p.mood), policed = (p.police || 0) > S.t, human = !n.ai;
  if (human && level > was && level >= 2) {
    const why = moodWhy(S, pid);
    St.tell(S, p.own, {
      kind: level >= 4 ? 'alarm' : 'warn', pid,
      text: level >= 5 ? `${provName(pid)} is on the edge of armed revolt. You have about ${why.inH ?? REVOLT.warnH} hours.`
        : `${provName(pid)}: ${STAGES[level]}. ${why.reasons.find(r => r.v < 0)?.text || 'People are unhappy'}.`,
    });
  }
  if (n.ai && level >= 3 && rand(S) < 0.2) aiCalm(S, p.own, pid, level);
  if (level < 5 || policed) { if (p.boil) p.boil = Math.max(0, p.boil - 1); return; }
  p.boil = (p.boil || 0) + 1;
  if (p.boil < REVOLT.warnH || S.t < REVOLT.graceH * H || (p.cool || 0) > S.t || (n.revoltT || 0) > S.t) return;
  if (S.battles && Object.values(S.battles).some(b => b.pid === pid)) return;
  if (human) { if ((S.ev?.heavyT || 0) > S.t) return; (S.ev ||= {}).heavyT = S.t + DAY; }
  if (!human) { if ((S.ev?.revoltW || 0) > S.t) return; (S.ev ||= {}).revoltW = S.t + SPLIT.revoltDays * DAY; }
  n.revoltT = S.t + DAY / 2;
  revolt(S, pid);
}

function aiCalm(S, nid, pid, level) {
  const tries = level >= 4 ? ['police', 'concede', 'invest'] : ['concede', 'speech', 'invest'];
  for (const a of tries) if (!checks[a](S, nid, { pid })) return void actions[a](S, nid, { pid });
}

const enemiesNear = (S, nid) => {
  const out = new Set();
  for (const pid of St.provsOf(S, nid)) for (const q of P[pid].land || []) {
    const o = S.prov[q]?.own;
    if (o && o !== nid && (relv(S, nid, o) <= -40 || warring(S, nid, o))) out.add(o);
  }
  for (const w of S.wars) if (w.a === nid) out.add(w.b); else if (w.b === nid) out.add(w.a);
  return [...out];
};

function hourNation(S, nid) {
  const n = S.nat[nid];
  if (!n?.alive) return;
  if (n.wobble) n.wobble = Math.max(0, n.wobble - 0.05);
  if (!n.ai) return;
  // fragile states boil over on their own now and then; the player's troubles come from events he can see
  const stab = n.stab ?? world.W.nations?.[nid]?.stab ?? 60;
  if (S.t > REVOLT.graceH * H && stab < 50 && rand(S) < (50 - stab) * 0.00006) {
    const list = St.provsOf(S, nid);
    if (list.length) {
      const pid = list.reduce((a, b) => moodOf(S, b) < moodOf(S, a) ? b : a);
      S.prov[pid].grief = -(20 + Math.round(rand(S) * 25));
    }
  }
  // AI intrigue: occasional, and the player is a target at most once a day
  if (S.t > REVOLT.graceH * H && rand(S) < 0.004) {
    const foes = enemiesNear(S, nid);
    if (foes.length) {
      const foe = pick(S, foes), kind = pick(S, ['propaganda', 'propaganda', 'protests', 'bribe', 'scandal', 'separatists']);
      const human = isHuman(S, foe);
      if (!human || (S.ev?.subT || 0) <= S.t) {
        if (human) (S.ev ||= {}).subT = S.t + DAY;
        subvert(S, nid, foe, kind);
      }
    }
    if ((n.counter || 0) < 2 && rand(S) < 0.2 && !checks.counterIntel(S, nid)) actions.counterIntel(S, nid);
  }
  // elections and coups, a few a month across the world
  if (S.t > REVOLT.graceH * H && rand(S) < 1 / (60 * 24)) {
    const mine = St.provsOf(S, nid);
    if (!mine.length) return;
    const avg = mine.reduce((s, q) => s + moodOf(S, q), 0) / mine.length;
    if (n.gov === 'democracy' || n.gov === 'hybrid') { if (avg < 55 || rand(S) < 0.15) govChange(S, nid, 'election'); }
    else if (avg < 45) govChange(S, nid, 'coup');
  }
}

export function tick(S) {
  const ids = provIds(S), m = S.t % H;
  for (let i = m; i < ids.length; i += H) hourProv(S, ids[i]);
  for (let i = m; i < S.order.length; i += H) hourNation(S, S.order[i]);
  if (S.t % DAY === 0) {
    let emit = 0, count = 0;
    for (const id of ids) { emit += S.prov[id].smog || 0; count++; }
    const clean = S.order.filter(id => S.nat[id]?.alive && S.nat[id].clean).length / Math.max(1, S.order.length);
    S.climate = Math.round(clamp((S.climate ?? 25) + emit / Math.max(1, count) * 0.05 - 0.4 - clean * 4, 0, 100) * 10) / 10;
  }
}
