// The page for any country: who they are, how they see you, and everything you can do with them.
import * as diplomacy from '../sim/diplomacy.js';
import * as trade from '../sim/trade.js';
import { SUBVERT } from '../sim/chaos_config.js';
import { RES } from '../core/config.js';
import { h } from './dom.js';
import { open, confirmSheet, closeAll, toast } from './sheets.js';
import { btn, row, rows, facts, stepper, hero } from './widgets.js';
import { G, me, order, whyNot, showOnMap } from './game.js';
import { nat, nname, flag, relWord, costText } from './common.js';
import { hostile, peaceSheet, demandComposer } from './dialogs.js';
import { dealBuilder, voteOnSheet } from './affairs.js';
import { disputesSheet } from './disputes.js';
import { ratings, oddsLine } from './extras.js';
import * as invest from '../sim/invest.js';
import { provsOf } from '../core/state.js';
import { num, signed, cap1, plural } from './fmt.js';

const atWar = id => G.S.wars.some(w => (w.a === G.me && w.b === id) || (w.b === G.me && w.a === id));
const between = (list, key1, key2, id) => (list || []).filter(x => x[key1] === id || x[key2] === id);

export function countrySheet(id) {
  const first = nat(id)?.name || 'A vanished country';
  open({ id: 'country:' + id, title: 'Country', tall: true }, (body, b) => {
    const host = h('div');
    // the country can vanish while its page is open
    b.list(host, () => [nat(id)?.alive ? 'live' : 'gone'], k => k, (get, cb) => (get() === 'live' ? page(cb, id) : h('p', { class: 'empty' }, `${first} is no more. It has been merged, split or wiped from the map.`)));
    body.append(host);
  });
}

function page(b, id) {
  const n = () => nat(id) || {}, self = id === G.me;
  return h('div', {},
    hero(b, { lead: flag(id, true), title: () => n().name || '', sub: () => (self ? 'Your country' : `${relWord(id)}. Their view of you ${signed(Math.round(diplomacy.opinion(G.S, id, G.me).score))}`) }),
    facts(b, [
      ['Led by', () => { const t = n().leaderTitle || 'Leader', l = n().leader || ''; return l && !l.startsWith(t) ? `${t} ${l}` : l || t; }],
      ['Government', () => cap1(n().gov || '')],
      ['Power', () => `${Math.round(n().pow || 0)} of 100, ${n().tier || ''}`],
      ['Education', () => `${Math.round(invest.eduOf(G.S, id))} of 100`],
      ['Provinces', () => String(provsOf(G.S, id).length)],
    ]),
    ratings(n()),
    h('p', { class: 'muted small' }, 'Education lifts gold and research, and makes people harder to fool.'),
    self ? null : b.show(btn(b, 'Offer peace', { cls: 'primary', onTap: () => peaceSheet(id) }), () => atWar(id)),
    self ? null : b.show(btn(b, 'Propose a trade agreement', { cls: 'primary', onTap: () => dealBuilder(id) }), () => !atWar(id)),
    rows(
      self ? null : row(b, { title: 'How they see you, and why', onTap: () => opinionSheet(id) }),
      row(b, { title: 'Friends, rivals and blocs', sub: () => (n().blocs || []).map(x => G.S.blocs[x]?.name).filter(Boolean).join(', ') || 'No blocs', onTap: () => tiesSheet(id) }),
      self ? null : row(b, { title: 'Trade between you', sub: () => `Worth ${num(trade.tradeValue(G.S, G.me, id))}`, onTap: () => tradeSheet(id) }),
      row(b, { title: 'Wars and sanctions', sub: () => `${plural(between(G.S.wars, 'a', 'b', id).length, 'war')}, ${plural(between(G.S.sanctions, 'by', 'on', id).length, 'sanction')}`, onTap: () => troubleSheet(id) }),
      row(b, { title: 'Show on the map', onTap: () => showOnMap(n().cap) }),
      self ? null : row(b, { title: 'Diplomacy', sub: 'Summit, pact, aid, guarantee, demand', onTap: () => diplomacySheet(id) })),
    self ? null : h('div', { class: 'apart' }, rows(row(b, { title: 'Hostile acts', sub: 'You see the consequences before anything happens', cls: 'hostile', onTap: () => hostileSheet(id) }))));
}

function opinionSheet(id) {
  open({ id: 'opinion:' + id, title: `What ${nname(id)} thinks`, tall: true }, (body, b) => {
    const op = () => diplomacy.opinion(G.S, id, G.me);
    const el = h('ul', { class: 'plain' });
    b.list(el, () => op().reasons, r => r.text, (get, cb) => h('li', {}, h('span', {}, get().text), cb.text('span', '', () => signed(get().v))), 'They have no strong feelings. Yet.');
    body.append(b.text('p', 'head', () => `Overall ${signed(Math.round(op().score))}`), el);
  });
}

function tiesSheet(id) {
  open({ id: 'ties:' + id, title: nname(id) + ': ties', tall: true }, (body, b) => {
    const ties = Object.entries(G.S.rel || {}).filter(([k, r]) => k.split('|').includes(id) && Math.abs(r.v) >= 25)
      .map(([k, r]) => ({ other: k.split('|').find(x => x !== id), r })).filter(x => nat(x.other)?.alive).sort((a, c) => c.r.v - a.r.v);
    const line = x => row(b, { lead: flag(x.other), title: nname(x.other), sub: x.r.g?.at(-1)?.text || '', trail: signed(x.r.v), onTap: () => countrySheet(x.other) });
    const friends = ties.filter(x => x.r.v > 0).slice(0, 8), foes = ties.filter(x => x.r.v < 0).reverse().slice(0, 8);
    body.append(
      h('h3', {}, 'Blocs'),
      (nat(id)?.blocs || []).length ? rows((nat(id).blocs).filter(x => G.S.blocs[x]).map(x => row(b, { title: G.S.blocs[x].name, sub: cap1(G.S.blocs[x].type), onTap: () => blocLink(x) }))) : h('p', { class: 'empty' }, 'They belong to no bloc.'),
      h('h3', {}, 'Friends'), friends.length ? rows(friends.map(line)) : h('p', { class: 'empty' }, 'No close friends.'),
      h('h3', {}, 'Rivals'), foes.length ? rows(foes.map(line)) : h('p', { class: 'empty' }, 'No bitter rivals.'),
      rows(row(b, { title: 'Disputes they are part of', onTap: () => disputesSheet(id) })));
  });
}
const blocLink = bid => import('./blocs.js').then(m => m.blocSheet(bid));

function tradeSheet(id) {
  open({ id: 'trade:' + id, title: 'Trade with ' + nname(id), tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => (G.S.deals || []).filter(d => (d.a === G.me && d.b === id) || (d.b === G.me && d.a === id)), d => d.id, (get, cb) => row(cb, {
      title: cap1(get().kind) + ' agreement', sub: 'Tap to cancel it', onTap: () => confirmSheet('Cancel this agreement?', 'They will not thank you for it.', 'Cancel agreement', () => order('cancelDeal', { id: get().id })),
    }), 'No agreements between you.');
    body.append(facts(b, [['Trade worth', () => num(trade.tradeValue(G.S, G.me, id))]]), el, btn(b, 'Propose an agreement', { cls: 'primary', onTap: () => dealBuilder(id) }));
  });
}

function troubleSheet(id) {
  open({ id: 'trouble:' + id, title: nname(id) + ': wars and sanctions', tall: true }, (body, b) => {
    const wars = h('div', { class: 'rows' });
    b.list(wars, () => between(G.S.wars, 'a', 'b', id), w => w.id, (get, cb) => { const o = get().a === id ? get().b : get().a; return row(cb, { lead: flag(o), title: nname(o), sub: 'At war', onTap: () => countrySheet(o) }); }, 'At peace.');
    const sanc = h('div', { class: 'rows' });
    b.list(sanc, () => between(G.S.sanctions, 'by', 'on', id), s => s.id, (get, cb) => row(cb, { title: () => `${G.S.blocs[get().by]?.name || nname(get().by)} on ${nname(get().on)}`, sub: () => `${LEVELS[get().lvl]}${get().why ? '. ' + get().why : ''}` }), 'No sanctions.');
    body.append(h('h3', {}, 'Wars'), wars, h('h3', {}, 'Sanctions'), sanc);
  });
}
export const LEVELS = [null, 'Tariffs', 'Trade embargo', 'Full sanctions'];

function diplomacySheet(id) {
  open({ id: 'diplo:' + id, title: 'Diplomacy with ' + nname(id), tall: true }, (body, b) => {
    const item = (title, name, sub, args = { nid: id }) => row(b, { title, sub: () => whyNot(name, args) || sub, onTap: () => order(name, args) });
    body.append(rows(
      item('Hold a summit', 'summit', 'Warm things up'),
      item('Offer a non-aggression pact', 'offerPact', 'Neither side attacks'),
      item('Guarantee their safety', 'guarantee', 'You answer if they are attacked'),
      row(b, { title: 'Unite our countries', sub: () => whyNot('uniteWith', { nid: id }) || 'They join yours for good',
        onTap: () => (whyNot('uniteWith', { nid: id }) ? order('uniteWith', { nid: id }) : confirmSheet('Unite with ' + nname(id) + '?', 'Their land, troops and treasury become yours. Their country is gone for good.', 'Unite', () => { const name = nname(id); if (order('uniteWith', { nid: id }, 'victory').ok) { closeAll(); toast(`${name} has joined you.`); } })) }),
      row(b, { title: 'Send aid', sub: 'Gold, food, steel or oil', onTap: () => aidSheet(id) }),
      row(b, { title: 'Make a demand', sub: 'They may not like it', onTap: () => demandComposer(id) })),
    h('h3', {}, 'Invite to your blocs'), rows(...(me().blocs || []).filter(x => G.S.blocs[x]).map(x => item(G.S.blocs[x].name, 'inviteBloc', 'Send an invitation', { bloc: x, nid: id }))),
    (me().blocs || []).length ? '' : h('p', { class: 'empty' }, 'You have no bloc. Found one from the Blocs screen.'),
    h('div', { class: 'apart' }, rows(item('Break your pact', 'breakPact', 'Costs reputation'))));
  });
}

function aidSheet(id) {
  open({ id: 'aid:' + id, title: 'Aid to ' + nname(id), tall: true }, (body, b) => {
    const send = {};
    for (const r of RES.filter(x => x !== 'manpower' && x !== 'influence')) {
      send[r] = stepper(b, { label: r + ' to send', value: 0, max: () => Math.floor(me().res[r]) });
      body.append(h('p', {}, cap1(r)), send[r].el);
    }
    const args = () => ({ nid: id, res: Object.fromEntries(Object.entries(send).map(([r, s]) => [r, s.get()]).filter(([, v]) => v)) });
    body.append(btn(b, 'Send aid', { cls: 'primary', why: () => whyNot('sendAid', args()), onTap: () => order('sendAid', args(), 'coin') }));
  });
}

function hostileSheet(id) {
  open({ id: 'hostile:' + id, title: 'Against ' + nname(id), tall: true }, (body, b) => {
    const item = (title, name, args, sub) => row(b, {
      title, sub: () => whyNot(name, args) || sub,
      onTap: () => (whyNot(name, args) ? order(name, args) : hostile(name, args, `${title}: ${nname(id)}`)),
    });
    body.append(rows(
      item('Denounce them', 'denounce', { nid: id }, 'Words only'),
      row(b, { title: 'Sanctions', sub: 'Tariffs, embargo or everything', onTap: () => sanctionSheet(id) }),
      row(b, { title: 'Stir unrest', sub: 'Needs a spy there', onTap: () => subvertSheet(id) }),
      item('Back a coup', 'coup', { nid: id }, 'Replace their government'),
      row(b, { title: 'Put them before the United Nations', onTap: () => voteOnSheet(id) }),
      item('Declare war', 'declareWar', { nid: id }, 'Open war')));
  });
}

function sanctionSheet(id) {
  open({ id: 'sanction:' + id, title: 'Sanction ' + nname(id), tall: true }, (body, b) => {
    const has = () => (G.S.sanctions || []).find(s => s.by === G.me && s.on === id);
    body.append(rows([1, 2, 3].map(lvl => {
      const args = { on: id, lvl };
      const el = row(b, { title: LEVELS[lvl], sub: () => whyNot('sanction', args) || 'You pay part of the price too', trail: () => (has()?.lvl === lvl ? 'In force' : ''), onTap: () => (whyNot('sanction', args) ? order('sanction', args) : hostile('sanction', args, `${LEVELS[lvl]} on ${nname(id)}`)) });
      return el;
    })), b.show(btn(b, 'Lift your sanctions', { cls: 'primary', why: () => whyNot('liftSanction', { on: id }), onTap: () => order('liftSanction', { on: id }) }), () => !!has()));
  });
}

function subvertSheet(id) {
  open({ id: 'subvert:' + id, title: 'Stir unrest in ' + nname(id), tall: true }, (body, b) => {
    body.append(h('p', { class: 'muted small' }, 'Works on angry people. A content country shrugs it off. If you are caught they have a just cause against you.'),
      rows(Object.entries(SUBVERT).map(([kind, k]) => {
        const args = { target: id, kind };
        return row(b, { title: k.name, sub: () => `${oddsLine(id, kind)}. ${whyNot('subvert', args) || costText(k.cost)}`, onTap: () => (whyNot('subvert', args) ? order('subvert', args) : hostile('subvert', args, `${k.name} in ${nname(id)}`)) });
      })), rows(row(b, { title: 'Your spies', onTap: () => import('./affairs.js').then(m => m.spiesSheet()) })));
  });
}
