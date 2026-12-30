// Trade agreements, votes, sanctions, demands and spies.
import * as trade from '../sim/trade.js';
import * as blocsSim from '../sim/blocs.js';
import * as intel from '../sim/intel.js';
import { SPY } from '../core/config.js';
import { oddsLine } from './extras.js';
import { h } from './dom.js';
import { open, back, confirmSheet, toast } from './sheets.js';
import { btn, row, rows, stepper, facts, choose } from './widgets.js';
import { G, me, order, whyNot, refresh } from './game.js';
import { nname, flag, living } from './common.js';
import { countrySheet, LEVELS } from './country.js';
import { demandSheet } from './dialogs.js';
import { num, dur, cap1 } from './fmt.js';

const bag = o => Object.entries(o || {}).map(([k, v]) => `${num(v)} ${k}`).join(', ') || 'nothing';

export function dealsSheet() {
  open({ id: 'deals', title: 'Trade agreements', tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    const mine = () => (G.S.deals || []).filter(d => d.a === G.me || d.b === G.me);
    b.list(el, mine, d => d.id, (get, cb) => {
      const d = get(), other = d.a === G.me ? d.b : d.a;
      return row(cb, {
        lead: flag(other), title: `${cap1(trade.KINDS[d.kind] || d.kind)} with ${nname(other)}`,
        sub: () => { const x = get(); const [give, got] = x.a === G.me ? [x.give, x.get] : [x.get, x.give]; return `${Object.keys(give).length || Object.keys(got).length ? `You give ${bag(give)}, get ${bag(got)}. ` : ''}${x.endT ? `${dur(x.endT - G.S.t)} left` : 'No end date'}`; },
        onTap: () => confirmSheet('Cancel this agreement?', 'They will not thank you for it.', 'Cancel agreement', () => order('cancelDeal', { id: get().id })),
      });
    }, 'You have no agreements. Find a partner on a country page.');
    body.append(facts(b, [['Trade income an hour', () => num(trade.tradeIncome(G.S, G.me))]]), el,
      h('h3', {}, 'Best partners'), rows(trade.tradeLines(G.S, G.me).slice(0, 8).map(l => row(b, { lead: flag(l.nid), title: nname(l.nid), trail: num(l.value), onTap: () => dealBuilder(l.nid) }))));
  });
}

const GOODS = ['gold', 'food', 'steel', 'oil'];
const KIND_SUB = { free: 'Both sides trade more freely', goods: 'Goods every hour for three days', arms: 'Sell or buy troops from stock', transit: 'March through their land', aid: 'Send help, ask nothing', basing: 'Station troops there', relief: 'Disaster help', climate: 'Cut smog together' };
export function dealBuilder(to) {
  const cfg = { kind: 'free' };
  open({ id: 'build-deal:' + to, title: 'Agreement with ' + nname(to), tall: true }, (body, b) => {
    const side = (label, units) => Object.fromEntries((units ? ['gold', 'inf', 'tank', 'art'] : GOODS).map(k => [k, stepper(b, { label: `${label} ${k}`, value: 0, max: () => (k in me().res ? Math.floor(me().res[k]) : G.S.prov[me().cap]?.units[k] || 0) })]));
    const give = side('give'), get = side('get'), gArms = side('give', true), getArms = side('get', true);
    const block = (title, set) => h('div', {}, h('h3', {}, title), Object.entries(set).map(([k, s]) => h('div', {}, h('p', {}, k === 'inf' ? 'Infantry' : k === 'art' ? 'Artillery' : k === 'tank' ? 'Tanks' : cap1(k)), s.el)));
    const values = set => Object.fromEntries(Object.entries(set).map(([k, s]) => [k, s.get()]).filter(([, v]) => v));
    // send only what is on screen: amounts typed for another kind stay out of sight and out of the offer
    const shown = () => !['free', 'climate'].includes(cfg.kind);
    const args = () => ({ to, kind: cfg.kind, give: shown() ? values(cfg.kind === 'arms' ? gArms : give) : {}, get: !shown() || ['aid', 'relief', 'transit'].includes(cfg.kind) ? {} : values(cfg.kind === 'arms' ? getArms : get) });
    const answer = h('p', { class: 'speech', 'aria-live': 'polite' });
    const has = k => () => !['free', 'climate'].includes(cfg.kind) && k();
    body.append(
      rows(row(b, { title: 'Kind of agreement', sub: () => KIND_SUB[cfg.kind], trail: () => cap1(trade.KINDS[cfg.kind]), onTap: () => choose('Kind of agreement', Object.entries(trade.KINDS).map(([value, t]) => ({ value, title: cap1(t), sub: KIND_SUB[value] })), cfg.kind, v => { cfg.kind = v; answer.textContent = ''; }) })),
      b.show(block('You give', give), has(() => cfg.kind !== 'arms')),
      b.show(block('You get', get), has(() => !['arms', 'aid', 'relief', 'transit'].includes(cfg.kind))),
      b.show(block('You give', gArms), () => cfg.kind === 'arms'),
      b.show(block('You get', getArms), () => cfg.kind === 'arms'),
      answer,
      btn(b, 'Propose it', { cls: 'primary', why: () => whyNot('propose', args()), onTap: () => {
        const r = order('propose', args(), 'coin');
        if (!r.ok) return;
        if (r.accepted) { toast(`${nname(to)} agreed. ${r.why || ''}`); back(); return; }
        answer.textContent = r.pending ? 'Sent. They will answer.' : `${nname(to)}: ${r.why || 'No.'}${r.counter ? ` They would accept if you give ${bag(r.counter.give)}.` : ''}`;
        if (r.counter) for (const [k, v] of Object.entries(r.counter.give || {})) (cfg.kind === 'arms' ? gArms : give)[k]?.set(v);
        refresh();
      } }));
  });
}

const MOTIONS = { condemn: 'condemn', sanction: 'sanctions on', recognise: 'recognise', aid: 'aid for', ceasefire: 'a ceasefire for', climate: 'a climate deal', dispute: 'calm over', admit: 'admit', expel: 'expel', war: 'war on', budget: 'a shared budget', freeTrade: 'free trade' };
const voteTitle = v => `${cap1(MOTIONS[v.kind] || v.kind)}${G.S.nat[v.on] ? ' ' + nname(v.on) : ''}`;
export function voteRows(b, filter) {
  const el = h('div', { class: 'rows' });
  b.list(el, () => (G.S.votes || []).filter(v => filter(v)).slice(-12).reverse(), v => v.id, (get, cb) => row(cb, {
    title: () => voteTitle(get()),
    sub: () => { const v = get(); const who = v.body === 'UN' ? 'UN' : G.S.blocs[v.body]?.name || 'Bloc'; return v.done ? `${who}: ${v.pass ? 'passed' : 'rejected'}` : `${who}: closes in ${dur(v.until - G.S.t)}`; },
    trail: () => { const v = get(); return v.yes.includes(G.me) ? 'You: yes' : v.no.includes(G.me) ? 'You: no' : ''; },
    onTap: () => voteSheet(get().id),
  }), 'Nothing is being voted on.');
  return el;
}

function voteSheet(id) {
  const first = G.S.votes.find(v => v.id === id);
  if (!first) return;
  open({ id: 'vote:' + id, title: voteTitle(first), tall: true }, (body, b) => {
    let v = first;
    const get = () => (v = G.S.votes.find(x => x.id === id) || v);
    const count = () => (get().done ? get() : blocsSim.tally(G.S, get()));
    const cast = yes => btn(b, yes ? 'Vote yes' : 'Vote no', { cls: yes ? 'primary' : '', why: () => whyNot('castVote', { id, yes }), onTap: () => order('castVote', { id, yes }) });
    body.append(
      h('p', { class: 'muted' }, `Called by ${nname(first.by)}.`),
      facts(b, [['Yes', () => String(count().yes.length)], ['No', () => String(count().no.length)], ['Veto', () => count().veto?.map(nname).join(', ') || 'None'], ['Outcome', () => (get().done ? (get().pass ? 'Passed' : 'Rejected') : count().pass ? 'Passing' : 'Failing')]]),
      b.show(h('div', {}, cast(true), cast(false), rows(row(b, { title: 'Lobby a voter', sub: 'Spend influence to win them over', onTap: () => lobbySheet(id) }))), () => !get().done));
  });
}

function lobbySheet(id) {
  open({ id: 'lobby:' + id, title: 'Lobby', tall: true }, (body, b) => {
    const list = living().filter(n => !whyNot('lobby', { vote: id, nid: n })).slice(0, 40);
    body.append(list.length ? rows(list.map(n => row(b, { lead: flag(n), title: nname(n), onTap: () => order('lobby', { vote: id, nid: n }) }))) : h('p', { class: 'empty' }, 'Nobody can be won over right now.'));
  });
}

const UN = [['condemn', 'Condemn them'], ['sanction', 'Sanction them'], ['ceasefire', 'Call a ceasefire'], ['recognise', 'Recognise them'], ['aid', 'Send them aid']];
export function voteOnSheet(on) {
  open({ id: 'un-on:' + on, title: 'United Nations: ' + nname(on), tall: true }, (body, b) => {
    body.append(rows(UN.map(([kind, title]) => {
      const args = { body: 'UN', kind, on };
      return row(b, { title, sub: () => whyNot('proposeVote', args) || 'Put it to a vote', onTap: () => order('proposeVote', args) });
    })));
  });
}

export function unSheet() {
  open({ id: 'un', title: 'United Nations', tall: true }, (body, b) => {
    const climate = { body: 'UN', kind: 'climate' };
    body.append(h('p', { class: 'muted small' }, 'To move against a country, open its page. Five permanent members can veto the Security Council.'),
      rows(row(b, { title: 'Propose a climate deal', sub: () => whyNot('proposeVote', climate) || 'Cut smog together', onTap: () => order('proposeVote', climate) })),
      h('h3', {}, 'Votes'), voteRows(b, v => v.body === 'UN'));
  });
}

export function sanctionsSheet() {
  open({ id: 'sanctions', title: 'Sanctions', tall: true }, (body, b) => {
    const section = (title, filter, empty) => {
      const el = h('div', { class: 'rows' });
      b.list(el, () => (G.S.sanctions || []).filter(filter), s => s.id, (get, cb) => row(cb, {
        lead: flag(get().by === G.me ? get().on : get().by), title: () => `${nname(get().by)} on ${nname(get().on)}`,
        sub: () => `${LEVELS[get().lvl]}. ${get().why || ''}`, onTap: () => countrySheet(get().by === G.me ? get().on : get().by),
      }), empty);
      return [h('h3', {}, title), el];
    };
    body.append(...section('Against you', s => s.on === G.me, 'Nobody is sanctioning you.'), ...section('Yours', s => s.by === G.me, 'You are sanctioning nobody.'),
      ...section('Elsewhere', s => s.by !== G.me && s.on !== G.me && ['super', 'great'].includes(G.S.nat[s.by]?.tier), 'The great powers are behaving.'));
  });
}

const stateWords = d => ({ open: 'Waiting for an answer', ladder: 'Refused. Pressure is rising', accepted: 'Agreed to', countered: 'Settled with money', dropped: 'Blocked by friends', refused: 'Turned down' }[d.state] || 'Over');
export function demandsSheet() {
  open({ id: 'demands', title: 'Demands', tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => (G.S.demands || []).filter(d => d.to === G.me || d.from === G.me).slice().reverse(), d => d.id, (get, cb) => {
      const d = get(), other = d.from === G.me ? d.to : d.from;
      return row(cb, { lead: flag(other), title: d.from === G.me ? `To ${nname(other)}` : `From ${nname(other)}`, sub: () => stateWords(get()), onTap: () => demandSheet(get().id) });
    }, 'No demands either way. To make one, open a country page.');
    body.append(el);
  });
}

export function spiesSheet() {
  open({ id: 'spies', title: 'Spies', tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    const STATE = { train: 'Training', travel: 'Travelling', ready: 'Ready', recon: 'Watching', rest: 'Lying low' };
    b.list(el, () => Object.values(G.S.spies).filter(s => s.own === G.me), s => s.id, (get, cb) => row(cb, {
      title: () => (get().target ? 'Agent in ' + nname(get().target) : 'Agent at home'),
      sub: () => STATE[get().state] + (get().until > G.S.t ? `, ${dur(get().until - G.S.t)} left` : ''),
      onTap: () => spySheet(get().id),
    }), 'You have no spies.');
    body.append(btn(b, `Train a spy for ${SPY.cost} gold`, { cls: 'primary', why: () => whyNot('trainSpy'), onTap: () => order('trainSpy') }), el);
  });
}

function spySheet(id) {
  open({ id: 'spy:' + id, title: 'Agent', tall: true }, (body, b) => {
    const spy = () => G.S.spies[id];
    const send = () => choose('Send the agent to', living().filter(n => n !== G.me).sort((x, y) => nname(x).localeCompare(nname(y))).map(n => ({ value: n, title: nname(n), lead: flag(n) })), spy()?.target, nid => order('sendSpy', { spy: id, nid }));
    const ops = intel.spyOps();
    body.append(
      b.text('p', 'muted', () => (spy() ? (spy().target ? 'Posted to ' + nname(spy().target) : 'Waiting for a posting') : 'This agent is gone.')),
      rows(row(b, { title: 'Send somewhere', sub: () => whyNot('sendSpy', { spy: id, nid: spy()?.target || G.S.order.find(n => n !== G.me) }) || 'Choose a country', onTap: send })),
      h('h3', {}, 'Operations'),
      rows(Object.entries(ops).map(([op, title]) => {
        const args = { spy: id, op };
        return row(b, { title, sub: () => whyNot('spyOp', args) || (op === 'recon' ? 'See their army' : oddsLine(spy().target, op)), onTap: () => { const r = order('spyOp', args); if (r.ok && (r.text || r.caught)) toast(r.text || 'Your agent was caught.'); } });
      })));
  });
}
