// Blocs, their votes and defence calls, and the United Nations.
import { humans, isHuman } from '../core/util.js';

import { addNews, tell } from '../core/state.js';
import { H } from '../core/config.js';
import { chance } from '../core/rng.js';
import { P5, GEO_H } from './geo_config.js';
import { ensure, score, adjust, atWar, neighbours, relevant, isRelevant, isGreat, link, allied, recognise, makeDemand, need, spend, peace } from './geo.js';
import * as diplomacy from './diplomacy.js';
import { setSanction } from './trade.js';

const name = (S, n) => S.nat[n]?.name || n;
const alive = (S, n) => !!S.nat[n]?.alive;
const TYPES = ['defence', 'economic', 'forum'];
const cleanRules = (type, r = {}) => ({
  mutualDefence: r.mutualDefence ?? type === 'defence', freeTrade: r.freeTrade ?? type === 'economic', jointSanctions: !!r.jointSanctions,
  openTo: r.openTo === 'region' ? 'region' : 'invite', vote: r.vote === 'unanimous' ? 'unanimous' : 'majority',
});

export function addBloc(S, b) {
  ensure(S);
  const bloc = { id: b.id, name: b.name, type: b.type || 'forum', color: b.color || '#8899aa', members: [], lead: b.lead, rules: cleanRules(b.type, b.rules), made: !!b.made, t: S.t };
  if (b.open) bloc.open = b.open.join(' '); // a text, not a list: it names no country the bloc depends on
  S.blocs[bloc.id] = bloc;
  for (const m of b.members) addMember(S, bloc.id, m);
  // addMember hands the lead to the first seat while the real leader is not yet in its own
  if (bloc.members.includes(b.lead)) bloc.lead = b.lead;
  return bloc;
}
export function addMember(S, id, nid) {
  const b = S.blocs[id], n = S.nat[nid];
  // an admit vote or an old invitation must never make allies of two countries at war, nor seat the dead
  if (!b || !n || n.alive === false || b.members.includes(nid) || b.members.some(m => atWar(S, m, nid))) return;
  b.members.push(nid);
  (n.blocs ||= []).push(id);
  if (!b.members.includes(b.lead)) b.lead = b.members[0];
  S.bv++;
}
export function removeMember(S, id, nid) {
  const b = S.blocs[id];
  if (!b) return;
  b.members = b.members.filter(m => m !== nid);
  const n = S.nat[nid];
  if (n?.blocs) n.blocs = n.blocs.filter(x => x !== id);
  S.bv++;
  if (b.members.length < 2) {
    for (const m of b.members) if (S.nat[m]) S.nat[m].blocs = S.nat[m].blocs.filter(x => x !== id);
    delete S.blocs[id];
    S.votes = S.votes.filter(v => v.body !== id);
  } else if (b.lead === nid) b.lead = b.members.reduce((a, m) => ((S.nat[m]?.pow || 0) > (S.nat[a]?.pow || 0) ? m : a));
}

// ---- mutual defence ----
// would `member` really fight for `target` against `attacker`?
export function honour(S, member, attacker, target, w = 1) {
  if (member === attacker || member === target || !alive(S, member)) return { join: false, why: 'Not involved' };
  if (atWar(S, member, attacker)) return { join: false, why: 'Already fighting them' };
  if (allied(S, member, attacker)) return { join: false, why: `It is tied to ${name(S, attacker)} too` };
  if ((S.pacts || []).some(p => (p.a === member && p.b === attacker) || (p.b === member && p.a === attacker))) return { join: false, why: `It has a pact with ${name(S, attacker)}` };
  const near = neighbours(S, member).has(attacker) || neighbours(S, member).has(target) || isGreat(S, member) || relevant(S, target).includes(member);
  if (!near) return { join: false, why: 'Too far to help' };
  const lev = (S.nat[member].pow || 0.1) / (S.nat[attacker]?.pow || 0.1);
  const will = 40 * w + score(S, member, target) * 0.6 - score(S, member, attacker) * 0.5 + Math.min(20, lev * 20) - (S.nat[member].weary || 0) * 0.4;
  return will >= 40 ? { join: true, why: `It stands by ${name(S, target)}` } : { join: false, why: will >= 25 ? 'It is wavering and will stay out' : `It fears ${name(S, attacker)}` };
}
export function defenders(S, attacker, target) {
  ensure(S);
  const out = new Set();
  for (const id of S.nat[target]?.blocs || []) {
    const b = S.blocs[id];
    if (b?.rules.mutualDefence) for (const m of b.members) if (honour(S, m, attacker, target).join) out.add(m);
  }
  for (const g of S.guar) if (g.of === target && honour(S, g.by, attacker, target, 1.2).join) out.add(g.by);
  return [...out];
}
// a war that only exists because somebody was called to defend an ally
export const isCallUp = (S, w) => (w.root && w.root !== w.id) || S.wars.some(o => o !== w && o.a === w.a && allied(S, w.b, o.b));

// ---- joining ----
// A bloc taken from the real world keeps its sense: the EU stays European, a defence pact takes no stranger.
// Blocs founded in play follow their own rules only. Returns the reason for a no.
export function misfit(S, id, nid) {
  const b = S.blocs[id];
  if (!b?.open || b.made) return null;
  // a country born in play counts as the one it came out of
  if (!b.open.includes(nid) && !b.open.includes(S.nat[nid]?.from)) return `${b.name} is not for a country like ${name(S, nid)}.`;
  if (b.type !== 'defence') return null;
  const foe = b.members.find(m => m !== nid && (score(S, m, nid) <= -40 || S.rivals.some(r => (r.a === m && r.b === nid) || (r.b === m && r.a === nid))));
  if (foe) return `${name(S, foe)} will not sit beside ${name(S, nid)}.`;
  return score(S, b.lead, nid) < 20 ? `Relations with ${name(S, b.lead)} are not warm enough.` : null;
}
// would nid like to be in the bloc?
export function willJoin(S, nid, id) {
  const b = S.blocs[id];
  if (!b) return { yes: false, why: 'That bloc is gone.' };
  if (b.members.some(m => atWar(S, m, nid))) return { yes: false, why: 'We are at war with a member.' };
  if (misfit(S, id, nid)) return { yes: false, why: misfit(S, id, nid) };
  // a bloc founded in play grows among neighbours, partners and real friends, not across the globe
  if (b.made && score(S, nid, b.lead) < 30 && !(isRelevant(S, nid, b.lead) && b.members.filter(m => isRelevant(S, nid, m)).length * 2 >= b.members.length)) return { yes: false, why: 'We have little to do with that part of the world.' };
  const avg = b.members.reduce((s, m) => s + score(S, nid, m), 0) / (b.members.length || 1);
  const want = avg * 0.6 + score(S, nid, b.lead) * 0.4 + (b.type === 'economic' ? 15 : b.type === 'forum' ? 15 : 0);
  return want >= 20 ? { yes: true, why: 'We see friends there.' } : { yes: false, why: 'We do not see enough friends there.' };
}
// would the members take nid?
export function willAdmit(S, id, nid) {
  const b = S.blocs[id];
  if (!b) return { yes: false, why: 'That bloc is gone.' };
  if (misfit(S, id, nid)) return { yes: false, why: misfit(S, id, nid) };
  const likes = b.members.filter(m => score(S, m, nid) >= (b.type === 'defence' ? 15 : 0)).length;
  const min = b.rules.vote === 'unanimous' ? b.members.length : Math.floor(b.members.length / 2) + 1;
  if (likes < min) return { yes: false, why: `Only ${likes} of ${b.members.length} members would say yes. ${min} are needed.` };
  return { yes: true, why: `${likes} of ${b.members.length} members welcome you.` };
}

// ---- votes ----
const UN_GA = ['condemn', 'recognise', 'aid', 'climate', 'dispute'], UN_SC = ['sanction', 'ceasefire'];
export const BLOC_KINDS = ['admit', 'expel', 'sanction', 'war', 'budget', 'freeTrade'];
const electors = (S, v) => (v.body === 'UN' ? S.order.filter(n => alive(S, n)) : (S.blocs[v.body]?.members || []).filter(n => alive(S, n)));
// how an AI nation votes, by interest
export function voteInterest(S, nid, v) {
  if (v.lobby?.includes(nid) || nid === v.by) return true;
  if (nid === v.on) return v.kind === 'aid' || v.kind === 'recognise';
  const master = S.puppets[nid];
  if (master && master !== nid && S.nat[master]?.alive) return voteInterest(S, master, v); // a puppet follows
  let s = score(S, nid, v.by) * 0.5;
  const on = S.nat[v.on] ? v.on : null;
  if (on) s += score(S, nid, on) * (v.kind === 'condemn' || v.kind === 'sanction' || v.kind === 'expel' || v.kind === 'war' ? -1 : 0.8);
  if ((v.kind === 'condemn' || v.kind === 'sanction') && on) s += (S.nat[on].aggro || 0) * 1.2;
  if (v.kind === 'war') s -= 25; // nobody likes being asked to fight
  if (v.kind === 'climate' || v.kind === 'ceasefire' || v.kind === 'freeTrade') s += 20;
  if (v.kind === 'budget') s += (S.nat[nid].pow || 0) < 20 ? 30 : -15;
  return s > 0;
}
export function tally(S, v) {
  const yes = [], no = [];
  for (const nid of electors(S, v)) {
    const cast = v.yes.includes(nid) ? true : v.no.includes(nid) ? false : isHuman(S, nid) ? null : voteInterest(S, nid, v);
    if (cast !== null) (cast ? yes : no).push(nid);
  }
  const veto = v.body === 'UN' && UN_SC.includes(v.kind) ? no.filter(n => P5.includes(n)) : [];
  const unanimous = v.body !== 'UN' && S.blocs[v.body]?.rules.vote === 'unanimous' && v.kind !== 'expel';
  const pass = !veto.length && (unanimous ? !no.length && yes.length > 0 : yes.length > no.length);
  return { yes, no, veto, pass };
}
const WHAT = { condemn: 'condemning', sanction: 'sanctions on', recognise: 'recognising', aid: 'aid for', ceasefire: 'a ceasefire for', climate: 'a climate deal', dispute: 'a call for calm', admit: 'admitting', expel: 'expelling', war: 'war on', budget: 'a shared budget', freeTrade: 'free trade' };
function resolve(S, v) {
  const { yes, no, veto, pass } = tally(S, v);
  Object.assign(v, { yes, no, veto, pass, done: true });
  const b = S.blocs[v.body], body = v.body === 'UN' ? (UN_SC.includes(v.kind) ? 'The Security Council' : 'The General Assembly') : b?.name;
  const who = S.nat[v.on] ? ` ${name(S, v.on)}` : '';
  const text = veto.length ? `${veto.map(n => name(S, n)).join(' and ')} vetoed ${WHAT[v.kind]}${who}.` : `${body} ${pass ? 'passed' : 'rejected'} ${WHAT[v.kind]}${who}, ${yes.length} to ${no.length}.`;
  addNews(S, { kind: 'diplo', text, nids: [v.by, ...(S.nat[v.on] ? [v.on] : [])] });
  tell(S, v.by, { kind: 'diplo', text });
  if (!pass) return;
  const on = v.on;
  switch (v.kind) {
    case 'condemn':
      S.nat[on].aggro = Math.min(100, (S.nat[on].aggro || 0) + 8);
      for (const n of yes) if (n !== on && relevant(S, on).includes(n)) adjust(S, n, on, -5, 'un');
      break;
    case 'sanction':
      for (const n of yes) if (!isHuman(S, n) && n !== on && relevant(S, n).includes(on)) setSanction(S, n, on, 2, v.body === 'UN' ? 'a UN resolution' : `a ${b.name} vote`);
      break;
    case 'recognise': for (const n of yes) if (S.nat[on]) recognise(S, n, on); break;
    case 'aid':
      for (const n of yes) { if (n === on || S.nat[n].res.gold < 50) continue; S.nat[n].res.gold -= 20; S.nat[on].res.gold += 20; }
      break;
    case 'ceasefire':
      for (const w of S.wars.filter(w => w.a === on || w.b === on)) if (S.wars.includes(w)) peace(S, w.a, w.b);
      break;
    case 'climate': S.climateDeal = { t: S.t, until: S.t + 240 * H, members: yes }; break;
    case 'dispute': { const d = S.disputes.find(x => x.id === on); if (d) d.heat = Math.max(1, d.heat - 1); break; }
    case 'admit': addMember(S, v.body, on); break;
    case 'expel':
      removeMember(S, v.body, on);
      for (const n of yes) adjust(S, n, on, -10, 'bloc');
      break;
    case 'war':
      for (const n of yes) if (!isHuman(S, n) && !atWar(S, n, on) && !diplomacy.checks?.declareWar?.(S, n, { nid: on })) diplomacy.actions?.declareWar?.(S, n, { nid: on });
      break;
    case 'budget': {
      const poor = [...b.members].sort((x, y) => S.nat[x].pow - S.nat[y].pow).slice(0, Math.ceil(b.members.length / 3));
      let pot = 0;
      for (const m of b.members) if (!poor.includes(m)) { const g = Math.min(200, S.nat[m].res.gold); S.nat[m].res.gold -= g; pot += g; }
      for (const m of poor) S.nat[m].res.gold += Math.floor(pot / poor.length);
      break;
    }
    case 'freeTrade': b.rules.freeTrade = true; break;
  }
}
export function startVote(S, by, body, kind, on) {
  const v = { id: S.nextId++, body, kind, by, on: on || null, yes: [by], no: [], until: S.t + GEO_H.vote * H };
  S.votes.push(v);
  (S.acted ||= {})[voteKey(body, kind, on)] = S.t;
  const b = S.blocs[body];
  // only trouble close to home reaches the player's inbox
  for (const h of humans(S)) if (h !== by && (body === 'UN' ? on === h || neighbours(S, h).has(on) : b?.members.includes(h)))
    tell(S, h, { kind: 'vote', text: `${name(S, by)} has called a vote ${body === 'UN' ? 'at the UN' : `in ${b.name}`} on ${WHAT[kind] || kind}${S.nat[on] ? ` ${name(S, on)}` : ''}.`, ref: v.id });
  return v;
}

export function tick(S) {
  ensure(S);
  if (S.t % 5) return;
  const v = S.votes.find(v => !v.done && S.t >= v.until);
  if (v) resolve(S, v);
  const done = S.votes.filter(v => v.done);
  if (done.length > 4) S.votes = S.votes.filter(v => !v.done || done.indexOf(v) >= done.length - 4);
  // a member fighting another member walks out
  if (S.t % H === 0) for (const id of Object.keys(S.blocs)) {
    const b = S.blocs[id];
    const w = b.members.find(m => !isHuman(S, m) && m !== b.lead && b.members.some(o => atWar(S, m, o)));
    if (w && chance(S, 0.2)) { addNews(S, { kind: 'diplo', text: `${name(S, w)} is out of ${b.name} after fighting a member.`, nids: [w] }); removeMember(S, id, w); }
  }
}

const hex = c => /^#[0-9a-fA-F]{6}$/.test(c);
const voteKey = (body, kind, on) => `vote|${body}|${kind}|${['climate', 'budget', 'freeTrade'].includes(kind) ? '' : on || ''}`;
const voteOf = (S, id) => S.votes?.find(v => v.id === id && !v.done);
export const checks = {
  // foundBloc{name, type:'defence'|'economic'|'forum', rules:{mutualDefence,freeTrade,jointSanctions,openTo,vote}, color}
  foundBloc: (S, nid, { name: nm, type, color }) => {
    ensure(S);
    if (typeof nm !== 'string' || nm.trim().length < 3 || nm.length > 30) return 'Give it a name of 3 to 30 letters.';
    if (!TYPES.includes(type)) return 'Pick a type of bloc.';
    if (color !== undefined && !hex(color)) return 'Pick a colour.';
    if (Object.values(S.blocs).some(b => b.name.toLowerCase() === nm.trim().toLowerCase())) return 'That name is taken.';
    if (Object.values(S.blocs).some(b => b.made && b.lead === nid)) return 'You already lead a bloc you founded.';
    return need(S, nid, { influence: 100, gold: 500 });
  },
  // inviteBloc{bloc, nid}
  inviteBloc: (S, nid, { bloc, nid: x }) => {
    const b = S.blocs?.[bloc];
    if (!b?.members.includes(nid)) return 'You are not a member.';
    if (b.lead !== nid && b.rules.vote === 'unanimous') return 'Only the leader can invite.';
    if (!alive(S, x)) return 'That country no longer exists.';
    if (b.members.includes(x)) return 'They are already a member.';
    if (b.members.some(m => atWar(S, m, x))) return 'A member is at war with them.';
    if (misfit(S, bloc, x)) return misfit(S, bloc, x);
    if (S.demands.some(d => d.to === x && d.state === 'open' && d.want.bloc === bloc)) return 'They have an invitation already.';
    return need(S, nid, { influence: 20 });
  },
  // joinBloc{bloc}
  joinBloc: (S, nid, { bloc }) => {
    ensure(S);
    const b = S.blocs[bloc];
    if (!b) return 'That bloc is gone.';
    if (b.members.includes(nid)) return 'You are already a member.';
    if (b.members.some(m => atWar(S, m, nid))) return 'You are at war with a member.';
    if (b.rules.openTo === 'invite' && !b.made) return 'You need an invitation.';
    if (b.rules.openTo === 'region' && !b.members.some(m => neighbours(S, nid).has(m) || relevant(S, m).includes(nid))) return 'It is not open to your part of the world.';
    if (S.humans && b.lead !== nid && isHuman(S, b.lead)) return 'A friend leads it. Ask them for an invitation.';
    const a = willAdmit(S, bloc, nid);
    return a.yes ? null : a.why;
  },
  // leaveBloc{bloc}
  leaveBloc: (S, nid, { bloc }) => (S.blocs?.[bloc]?.members.includes(nid) ? null : 'You are not a member.'),
  // proposeVote{body:'UN'|blocId, kind, on}  UN: condemn, recognise, aid, climate, sanction, ceasefire. Bloc: admit, expel, sanction, war, budget, freeTrade.
  proposeVote: (S, nid, { body, kind, on }) => {
    ensure(S);
    if (body === 'UN' ? ![...UN_GA, ...UN_SC].includes(kind) || kind === 'dispute' : !BLOC_KINDS.includes(kind)) return 'That is not a motion.';
    if (body !== 'UN' && !S.blocs[body]?.members.includes(nid)) return 'You are not a member.';
    if (!['climate', 'budget', 'freeTrade'].includes(kind)) {
      if (!alive(S, on)) return 'Pick a country.';
      if (on === nid && !['aid', 'recognise'].includes(kind)) return 'You cannot move against yourself.';
      if (kind === 'recognise' && !S.recog[on]) return 'Everyone already recognises them.';
      if (kind === 'ceasefire' && !S.wars.some(w => w.a === on || w.b === on)) return 'They are not at war.';
      if (kind === 'admit' && S.blocs[body].members.includes(on)) return 'They are already a member.';
      if (kind === 'admit' && misfit(S, body, on)) return misfit(S, body, on);
      if (kind === 'admit' && S.blocs[body].members.some(m => atWar(S, m, on))) return 'A member is at war with them.';
      if (kind === 'expel' && !S.blocs[body].members.includes(on)) return 'They are not a member.';
    }
    if (S.votes.some(v => !v.done && v.body === body && v.by === nid)) return 'Your last motion is still open.';
    // one hearing a day for each motion, or two hundred nations table the same one in turn
    if (S.t - (S.acted[voteKey(body, kind, on)] ?? -1e9) < 24 * H) return 'They voted on that today already.';
    return need(S, nid, { influence: body === 'UN' ? 40 : 20 });
  },
  // castVote{id, yes:true|false}
  castVote: (S, nid, { id, yes }) => {
    const v = voteOf(S, id);
    if (!v) return 'That vote is over.';
    if (typeof yes !== 'boolean') return 'Vote yes or no.';
    return electors(S, v).includes(nid) ? null : 'You have no vote there.';
  },
  // lobby{vote, nid}
  lobby: (S, nid, { vote, nid: x }) => {
    const v = voteOf(S, vote);
    if (!v) return 'That vote is over.';
    if (x === nid || !electors(S, v).includes(x)) return 'They have no vote there.';
    if (v.lobby?.includes(x)) return 'They have already promised their vote.';
    if (score(S, nid, x) < -40) return 'They will not listen to you.';
    return need(S, nid, { influence: 30 });
  },
};
export const actions = {
  foundBloc(S, nid, { name: nm, type, rules, color }) {
    spend(S, nid, { influence: 100, gold: 500 });
    const id = 'B' + S.nextId++;
    addBloc(S, { id, name: nm.trim(), type, color, members: [nid], lead: nid, rules, made: true });
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} founded ${nm.trim()}.`, nids: [nid] });
    return { id };
  },
  inviteBloc(S, nid, { bloc, nid: x }) {
    spend(S, nid, { influence: 20 });
    link(S, nid, x);
    if (isHuman(S, x)) return { pending: makeDemand(S, nid, x, { type: 'joinBloc', bloc }).id };
    const y = willJoin(S, x, bloc);
    if (y.yes) { addMember(S, bloc, x); addNews(S, { kind: 'diplo', text: `${name(S, x)} joined ${S.blocs[bloc].name}.`, nids: [x, nid] }); }
    tell(S, nid, { kind: 'diplo', text: `${name(S, x)} ${y.yes ? 'joined' : 'declined'}. ${y.why}` });
    return { joined: y.yes, why: y.why };
  },
  joinBloc(S, nid, { bloc }) {
    addMember(S, bloc, nid);
    for (const m of S.blocs[bloc].members) adjust(S, nid, m, 4, 'bloc');
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} joined ${S.blocs[bloc].name}.`, nids: [nid] });
    return {};
  },
  leaveBloc(S, nid, { bloc }) {
    const b = S.blocs[bloc];
    for (const m of b.members) adjust(S, nid, m, -8, 'bloc');
    addNews(S, { kind: 'diplo', text: `${name(S, nid)} left ${b.name}.`, nids: [nid] });
    removeMember(S, bloc, nid);
    return {};
  },
  proposeVote(S, nid, { body, kind, on }) {
    spend(S, nid, { influence: body === 'UN' ? 40 : 20 });
    return { id: startVote(S, nid, body, kind, ['climate', 'budget', 'freeTrade'].includes(kind) ? null : on).id };
  },
  castVote(S, nid, { id, yes }) {
    const v = voteOf(S, id);
    v.yes = v.yes.filter(n => n !== nid); v.no = v.no.filter(n => n !== nid);
    (yes ? v.yes : v.no).push(nid);
    return {};
  },
  lobby(S, nid, { vote, nid: x }) {
    spend(S, nid, { influence: 30 });
    const v = voteOf(S, vote);
    (v.lobby ||= []).push(x);
    v.no = v.no.filter(n => n !== x);
    if (!v.yes.includes(x)) v.yes.push(x);
    return {};
  },
};
