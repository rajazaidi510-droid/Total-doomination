// Consequences before a hostile act, demands as conversations, and peace terms.
import * as geo from '../sim/geo.js';
import { WANT, WORTH } from '../sim/geo_config.js';
import { UNITS } from '../core/config.js';
import { h } from './dom.js';
import { open, back, confirmSheet, toast } from './sheets.js';
import { btn, row, rows, stepper, choose, most } from './widgets.js';
import { G, me, order, whyNot } from './game.js';
import { nname, flag, pname, living, costText } from './common.js';
import { countrySheet } from './country.js';
import { COVERT, oddsBlock } from './extras.js';
import { provsOf } from '../core/state.js';
import { dur, cap1, num } from './fmt.js';

// Every term of a peace in plain words, from your side. `costly` marks what you cannot take back.
export function peaceLines(from, to, t = {}) {
  const me = G.me, them = from === me ? to : from, out = [];
  const add = (text, costly) => out.push({ text, costly: !!costly });
  if (t.amt) add((t.amt > 0 ? from : to) === me ? `You pay them ${num(Math.abs(t.amt))} gold` : `They pay you ${num(Math.abs(t.amt))} gold`);
  if (t.pid) { const mine = G.S.prov[t.pid]?.own === me; add(mine ? `You give them ${pname(t.pid)}` : `They give you ${pname(t.pid)}`, mine); }
  if (t.puppet) add(t.puppet === me ? `You become the puppet of ${nname(them)}` : 'They become your puppet', t.puppet === me);
  if (t.disarm) add(t.disarm === me ? 'You give up half your troops' : 'They give up half their troops', t.disarm === me);
  if (t.leave) add(`${t.leave.nid === me ? 'You' : 'They'} leave ${G.S.blocs[t.leave.bloc]?.name || 'a bloc'}`, t.leave.nid === me);
  return out;
}
export const termList = lines => h('ul', { class: 'plain' }, (lines.length ? lines : [{ text: 'No terms. Everyone goes home.' }]).map(l => h('li', { class: l.costly ? 'bad' : '' }, l.text)));

// what a demand or offered agreement really moves, which its one-line headline leaves out
function wantLines(d) {
  const w = d.want, me = G.me, out = [], who = n => (n === me ? 'You' : nname(n)), verb = (n, v) => `${who(n)} ${n === me ? v : v + 's'}`;
  const bag = o => Object.entries(o || {}).filter(([, v]) => v).map(([k, v]) => `${num(v)} ${UNITS[k]?.name ?? k}`).join(', ');
  const moves = (a, b, give, get, hourly) => {
    const every = hourly ? ' every hour for 3 days' : ' once';
    if (bag(give)) out.push(`${verb(a, 'send')} ${bag(give)}${every}.`);
    if (bag(get)) out.push(`${verb(b, 'send')} ${bag(get)}${every}.`);
  };
  if (w.type === 'resources') moves(d.to, d.from, w.res, { gold: Math.round(Object.entries(w.res || {}).reduce((s, [k, v]) => s + v * (WORTH[k] || 1), 0) / 2) }, true);
  if (w.type === 'deal' && !['free', 'climate'].includes(w.kind)) moves(d.from, d.to, w.give, w.kind === 'transit' ? {} : w.get, w.kind === 'goods' || w.kind === 'aid');
  if (w.type === 'deal' && w.kind === 'transit') out.push('Their troops may march through your land.');
  if (w.type === 'money') out.push(`${verb(d.to, 'pay')} ${num(w.gold)} gold once.`);
  if (w.type === 'cede') out.push(`${pname(w.pid)} changes hands for good.`);
  return out;
}

const certain = c => (typeof c === 'number' ? (c >= 0.75 ? 'Very likely' : c >= 0.45 ? 'Likely' : 'Possible') : cap1(String(c || '')));

// "What happens if I do this": nothing is done until the second, separate button.
export function hostile(name, args, title, run, preview) {
  const go = run || (() => order(name, args, 'march'));
  open({ id: `if:${name}:${JSON.stringify(args)}`, title, tall: true }, (body, b) => {
    let c = null;
    try { c = typeof preview === 'function' ? preview() : geo.consequences(G.S, G.me, ...(preview || [name, args])); } catch (e) { console.error(e); }
    if (COVERT[name]) body.append(oddsBlock(b, ...COVERT[name](args)));
    body.append(h('p', { class: 'head' }, c?.summary || 'The world will notice.'));
    if (c?.damage != null) body.append(h('p', { class: 'muted' }, typeof c.damage === 'number' ? `Trade lost: about ${num(c.damage)} gold an hour.` : `It costs them ${num(c.damage.theirs ?? c.damage.on ?? 0)} and you ${num(c.damage.yours ?? c.damage.by ?? 0)} gold an hour.`));
    if (c?.list?.length) body.append(rows(c.list.map(x => row(b, { lead: flag(x.nid), title: x.text || `${nname(x.nid)}: ${x.reaction}`, sub: `${x.why}. ${certain(x.certainty)}.`, onTap: () => countrySheet(x.nid) }))));
    body.append(h('div', { class: 'foot' },
      btn(b, 'Do it', { cls: 'danger', why: () => whyNot(name, args), onTap: () => { back(); go(); } }),
      btn(b, 'Not now', { onTap: back })));
  });
}

export function peaceSheet(id) {
  const cfg = { gold: 0, pid: null, puppet: false, disarm: false, leave: null };
  open({ id: 'peace:' + id, title: 'Peace with ' + nname(id), tall: true }, (body, b) => {
    const pay = stepper(b, { label: 'gold you pay them', value: 0, max: () => Math.floor(me().res.gold) });
    const get = stepper(b, { label: 'gold they pay you', value: 0, max: () => Math.floor(G.S.nat[id].res.gold) });
    const terms = () => ({
      ...(pay.get() - get.get() && { amt: pay.get() - get.get() }),
      ...(cfg.pid && { pid: cfg.pid }), ...(cfg.puppet && { puppet: id }), ...(cfg.disarm && { disarm: id }), ...(cfg.leave && { leave: { nid: id, bloc: cfg.leave } }),
    });
    const args = () => ({ nid: id, terms: terms() });
    const flip = (title, key) => row(b, { title, trail: () => (cfg[key] ? 'Yes' : 'No'), onTap: () => { cfg[key] = !cfg[key]; b.run(); } });
    const land = () => {
      const list = [...provsOf(G.S, G.me), ...provsOf(G.S, id)].filter(p => p !== G.S.nat[G.S.prov[p].own].cap);
      choose('A province changes hands', [{ value: null, title: 'No land' }, ...list.map(p => ({ value: p, title: pname(p), sub: G.S.prov[p].own === G.me ? 'You give it to them' : 'They give it to you' }))], cfg.pid, v => { cfg.pid = v; });
    };
    const blocs = () => (G.S.nat[id]?.blocs || []).filter(x => G.S.blocs[x]);
    const sum = h('div');
    body.append(
      h('p', { class: 'muted' }, 'With no terms this is a white peace: everyone goes home.'),
      rows(row(b, { title: 'Land', trail: () => (cfg.pid ? pname(cfg.pid) : 'None'), onTap: land }),
        flip('They disarm', 'disarm'), flip('They become your puppet', 'puppet'),
        blocs().length ? row(b, { title: 'They leave a bloc', trail: () => G.S.blocs[cfg.leave]?.name || 'No', onTap: () => choose('Which bloc', [{ value: null, title: 'None' }, ...blocs().map(x => ({ value: x, title: G.S.blocs[x].name }))], cfg.leave, v => { cfg.leave = v; }) }) : null),
      h('h3', {}, 'You pay'), pay.el, h('h3', {}, 'They pay'), get.el,
      h('h3', {}, 'What you are offering'), sum,
      btn(b, 'Offer peace', { cls: 'primary', why: () => whyNot('offerPeace', args()), onTap: () => {
        const send = args(), costly = peaceLines(G.me, id, send.terms).filter(l => l.costly);
        const go = () => { const r = order('offerPeace', send); if (!r.ok) return; toast(r.accepted ? 'They agreed. You are at peace.' : r.accepted === false ? `They refused. ${r.why || ''}` : 'Sent. They will answer.'); back(); };
        costly.length ? confirmSheet('Give this up?', costly.map(l => l.text).join('. ') + '. This cannot be undone.', 'Offer it', go) : go();
      } }));
    let shownTerms;
    b.on(() => {
      const lines = peaceLines(G.me, id, terms()), sig = JSON.stringify(lines);
      if (sig !== shownTerms) { shownTerms = sig; sum.replaceChildren(termList(lines)); }
    });
  });
}

const HOW = [['accept', 'Accept', 'Give them what they ask'], ['refuse', 'Refuse', 'Stand firm. They may push harder.'], ['counter', 'Pay instead', 'Offer gold in place of it'], ['backing', 'Call your friends', 'Ask allies and blocs to stand with you']];
export function demandSheet(id) {
  const d0 = G.S.demands.find(d => d.id === id);
  if (!d0) return;
  open({ id: 'demand:' + id, title: d0.to === G.me ? `${nname(d0.from)} has a demand` : `Your demand to ${nname(d0.to)}`, tall: true }, (body, b) => {
    let d = d0;
    const get = () => (d = G.S.demands.find(x => x.id === id) || d);
    const theirs = d0.to === G.me, other = theirs ? d0.from : d0.to;
    body.append(
      h('div', { html: flag(other, true) }),
      h('p', { class: 'speech' }, theirs ? `We expect you to ${geo.wantText(G.S, d0.want)}.` : `You asked them to ${geo.wantText(G.S, d0.want)}.`),
      ...wantLines(d0).map(text => h('p', {}, text)),
      b.text('p', 'muted', () => { const x = get(); return x.state === 'open' ? `Answer within ${dur(x.until - G.S.t)}.` : x.state === 'ladder' ? 'Refused. The pressure is rising.' : ({ accepted: 'Agreed. It is done.', countered: 'Money changed hands instead.', dropped: 'Friends stepped in and it was dropped.', refused: 'Turned down.' }[x.state] || 'This is over.'); }));
    if (theirs) body.append(b.show(h('div', { class: 'rows' }, HOW.filter(([how]) => !(d0.want.type === 'deal' || d0.want.type === 'joinBloc') || how === 'accept' || how === 'refuse').map(([how, title, sub]) => {
      const args = { id, how };
      const cost = how === 'counter' ? `You pay ${num((WANT[d0.want.type] ?? 30) * 12)} gold in place of it` : sub;
      const go = () => { if (order('answerDemand', args, how === 'refuse' ? 'refuse' : 'confirm').ok) back(); };
      const twice = how === 'accept' && ['cede', 'leaveBloc'].includes(d0.want.type);
      const el = row(b, { title, sub: () => whyNot('answerDemand', args) || cost, onTap: () => (twice && !whyNot('answerDemand', args) ? confirmSheet('Give this up?', `You agree to ${geo.wantText(G.S, d0.want)}. This cannot be undone.`, 'Agree', go) : go()) });
      b.attr(el, 'aria-disabled', () => (whyNot('answerDemand', args) ? 'true' : null));
      return el;
    })), () => get().state === 'open'));
    body.append(rows(row(b, { title: 'Their country page', onTap: () => countrySheet(other) })));
  });
}

const WANTS = [['money', 'Hand over money'], ['resources', 'Sell us goods cheaply'], ['basing', 'Give us bases'], ['cede', 'Hand over a province'], ['endDeal', 'End an agreement'], ['leaveBloc', 'Leave a bloc'], ['liftSanction', 'Lift sanctions'], ['stopWar', 'Stop a war']];
export function demandComposer(to) {
  open({ id: 'compose:' + to, title: 'Demand of ' + nname(to), tall: true }, (body, b) => {
    const S = () => G.S;
    const send = want => hostile('demand', { to, want }, `Demand: ${geo.wantText(G.S, want)}`, () => order('demand', { to, want }));
    const pick = (title, options) => (options.length ? choose(title, options, null, send) : order('demand', { to, want: null }));
    const lands = () => provsOf(S(), to).filter(p => !whyNot('demand', { to, want: { type: 'cede', pid: p } }));
    const nationOpts = (type, ids) => ids.map(n => ({ value: { type, [type === 'endDeal' ? 'with' : 'on']: n }, title: nname(n), lead: flag(n) }));
    const open_ = {
      money: () => amountSheet('Gold to demand', gold => send({ type: 'money', gold }), 500, gold => !whyNot('demand', { to, want: { type: 'money', gold } })),
      resources: () => choose('Which goods', ['food', 'steel', 'oil'].map(r => ({ value: r, title: cap1(r) })), null, r => amountSheet(cap1(r) + ' to demand', n => send({ type: 'resources', res: { [r]: n } }), 200, n => !whyNot('demand', { to, want: { type: 'resources', res: { [r]: n } } }))),
      basing: () => send({ type: 'basing' }),
      cede: () => pick('Which province', lands().map(p => ({ value: { type: 'cede', pid: p }, title: pname(p) }))),
      endDeal: () => pick('Agreement with whom', nationOpts('endDeal', [...new Set(S().deals.filter(d => d.a === to || d.b === to).map(d => (d.a === to ? d.b : d.a)))])),
      leaveBloc: () => pick('Which bloc', (S().nat[to].blocs || []).filter(x => S().blocs[x]).map(x => ({ value: { type: 'leaveBloc', bloc: x }, title: S().blocs[x].name }))),
      liftSanction: () => pick('Sanctions on whom', nationOpts('liftSanction', S().sanctions.filter(s => s.by === to).map(s => s.on))),
      stopWar: () => pick('War on whom', nationOpts('stopWar', living().filter(n => S().wars.some(w => (w.a === to && w.b === n) || (w.b === to && w.a === n))))),
    };
    body.append(h('p', { class: 'muted small' }, 'A demand costs influence. You see how the world takes it before it is sent.'), rows(WANTS.map(([k, title]) => row(b, { title, onTap: open_[k] }))));
  });
}

function amountSheet(title, onOk, start, ok) {
  open({ id: 'amount:' + title, title }, (body, b) => {
    const s = stepper(b, { label: title, value: start, max: () => most(ok, 1e6) });
    body.append(s.el, btn(b, 'Continue', { cls: 'primary', why: () => (s.get() ? null : 'Enter a number above zero.'), onTap: () => { back(); onOk(s.get()); } }));
  });
}
