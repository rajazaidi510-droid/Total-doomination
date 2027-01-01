// Foreign companies here, your companies abroad, and one offer dialogue used from both sides.
import * as invest from '../sim/invest.js';
import * as economy from '../sim/economy.js';
import * as geo from '../sim/geo.js';
import { INVEST } from '../core/config.js';
import { P } from '../map/data.js';
import { h } from './dom.js';
import { open, back, confirmSheet, toast } from './sheets.js';
import { btn, row, rows, stepper, facts, choose } from './widgets.js';
import { G, me, order, whyNot, myProvs } from './game.js';
import { nname, flag, pname, living } from './common.js';
import { oddsBlock } from './extras.js';
import { hostile } from './dialogs.js';
import { provsOf } from '../core/state.js';
import { num, dur, cap1 } from './fmt.js';

const pc = v => Math.round(v * 100) + '%';
const RES = ['food', 'steel', 'oil', 'gold'];
const site = id => (G.S.sites || []).find(s => s.id === id);
const bid = id => (G.S.bids || []).find(b => b.id === id);
const siteTitle = s => `${s.name}: ${s.res} in ${pname(s.pid)}`;

// the split as one slider: what the company keeps, and so what the host keeps
function split(b, value, label, onInput) {
  const input = h('input', { type: 'range', min: Math.round(INVEST.min * 100), max: Math.round(INVEST.max * 100), step: 1, 'aria-label': label });
  input.value = Math.round(value * 100);
  const get = () => +input.value / 100;
  input.addEventListener('input', () => { onInput?.(); b.run(); });
  return { el: h('div', {}, b.text('p', 'head', () => `Company ${pc(get())}, host ${pc(1 - get())}`), input), get, set: v => { input.value = Math.round(v * 100); b.run(); } };
}
const gain = (pid, res, boost, part) => `About ${num(economy.output(G.S, pid).res[res] * boost * part)} ${res} an hour`;

export function companiesSheet() {
  open({ id: 'companies', title: 'Companies', root: false, tall: true }, (body, b) => {
    const section = (title, items, build, empty) => { const el = h('div', { class: 'rows' }); b.list(el, items, x => x.id, build, empty); return [h('h3', {}, title), el]; };
    body.append(...[
      section('Offers waiting', () => invest.bidsFor(G.S, G.me), (get, cb) => row(cb, { lead: flag(get().home), title: () => `${get().name}, ${get().res}`, sub: () => `${pname(get().pid)}. They ask ${pc(get().share)}`, onTap: () => bidSheet(get().id) }), 'No offers on the table.'),
      section('Foreign companies here', () => invest.sitesIn(G.S, G.me), (get, cb) => row(cb, { lead: flag(get().home), title: () => siteTitle(get()), sub: () => invest.stopped(G.S, get()) || `Company keeps ${pc(get().share)}`, onTap: () => hostSheet(get().id) }), 'No foreign company works your land.'),
      section('Your companies abroad', () => invest.sitesAbroad(G.S, G.me), (get, cb) => row(cb, { lead: flag(G.S.prov[get().pid].own), title: () => siteTitle(get()), sub: () => invest.stopped(G.S, get()) || `${invest.STEPS[get().step - 1]}, grip ${Math.round(get().grip)}`, onTap: () => abroadSheet(get().id) }), 'You work no land abroad. Offer a site from a foreign province.'),
    ].flat(), rows(
      row(b, { title: 'Invite bids', sub: 'Ask companies to work one of your provinces', onTap: tenderSheet }),
      row(b, { title: 'Your own companies', sub: () => invest.firmsOf(G.S, G.me).map(f => f.name).join(', ') || 'Found one to work abroad', onTap: firmsSheet })));
  });
}

function tenderSheet() {
  open({ id: 'tender', title: 'Invite bids', tall: true }, (body, b) => {
    body.append(rows(myProvs().map(pid => row(b, { title: pname(pid), sub: 'Choose the resource', onTap: () => choose('What should they work?', RES.map(r => ({ value: r, title: cap1(r), sub: whyNot('tender', { pid, res: r }) || 'Ask for offers' })), null, res => { if (order('tender', { pid, res }).ok) toast('Offers are in.'); }) }))));
  });
}

function bidSheet(id) {
  const first = bid(id);
  if (!first) return;
  open({ id: 'bid:' + id, title: first.name + ' offers', tall: true }, (body, b) => {
    let x = first;
    const get = () => (x = bid(id) || x);
    const s = split(b, Math.max(INVEST.min, first.share - 0.05), 'company share you ask for');
    const answer = h('p', { class: 'speech', 'aria-live': 'polite' });
    const extras = Object.keys(first.extras || {}).filter(k => first.extras[k]);
    body.append(
      h('div', { html: flag(first.home, true) }),
      h('p', { class: 'speech' }, `We will ${invest.WORK[first.res]} in ${pname(first.pid)}.`),
      facts(b, [
        ['They keep', () => pc(get().share)],
        ['Money up front', () => num(get().upfront) + ' gold'],
        ['Output rises by', () => pc(get().boost)],
        ['You gain', () => gain(first.pid, first.res, get().boost, 1 - get().share)],
        ['Lasts', `${first.days} days`],
        ['Also brings', extras.join(', ') || 'Nothing extra'],
        ['Rounds left', () => (get().final ? 'Final offer' : String(get().rounds))],
      ]),
      answer,
      btn(b, () => `Accept at ${pc(get().share)}`, { cls: 'primary', why: () => whyNot('acceptBid', { bid: id }), onTap: () => { if (order('acceptBid', { bid: id }, 'coin').ok) back(); } }),
      h('h3', {}, 'Counter'), s.el,
      btn(b, 'Ask for this split', { why: () => whyNot('counterBid', { bid: id, share: s.get() }), onTap: () => {
        const r = order('counterBid', { bid: id, share: s.get() });
        if (r.ok && !r.pending) answer.textContent = r.walked ? 'They have walked away.' : r.agreed ? 'Agreed. Accept when ready.' : `They come down to ${pc(r.share)}.`;
      } }),
      h('div', { class: 'apart' }, btn(b, 'Turn them down', { cls: 'danger', why: () => whyNot('rejectBid', { bid: id }), onTap: () => { if (order('rejectBid', { bid: id }, 'refuse').ok) back(); } })));
  });
}

function hostSheet(id) {
  const first = site(id);
  if (!first) return;
  open({ id: 'site:' + id, title: siteTitle(first), tall: true }, (body, b) => {
    let x = first;
    const get = () => (x = site(id) || x);
    const s = split(b, Math.max(INVEST.min, first.share - 0.05), 'new company share');
    const answer = h('p', { class: 'speech', 'aria-live': 'polite' });
    body.append(facts(b, [
      ['From', () => nname(get().home)], ['State', () => invest.stopped(G.S, get()) || 'Working'],
      ['They keep', () => pc(get().share)], ['Their cut an hour', () => `${num(invest.siteExtra(G.S, get().pid)?.cut || 0)} ${get().res}`], ['Your extra an hour', () => `${num(invest.siteExtra(G.S, get().pid)?.kept || 0)} ${get().res}`],
      ['Their grip', () => { const g = invest.gripView(G.S, G.me, get()); return g == null ? 'You cannot tell' : `${g} of 100`; }],
      ['Ends in', () => dur(get().endT - G.S.t)],
    ]), h('h3', {}, 'Renegotiate'), s.el, answer,
    btn(b, 'Ask for this split', { cls: 'primary', why: () => whyNot('renegotiate', { site: id, share: s.get() }), onTap: () => {
      const r = order('renegotiate', { site: id, share: s.get() });
      if (r.ok && !r.pending) answer.textContent = r.walked ? 'They packed up and left.' : r.agreed ? 'Agreed.' : 'They refused.';
    } }),
    h('div', { class: 'apart' }, btn(b, 'Nationalise', { cls: 'danger', why: () => whyNot('nationalise', { site: id }), onTap: () => hostile('nationalise', { site: id }, `Take over ${first.name}`, () => { if (order('nationalise', { site: id }, 'march').ok) back(); }, () => {
      const list = geo.plan(G.S, G.me, 'nationalise', get().home).slice(0, 6);
      return { summary: `You keep it all. ${nname(get().home)} will not forget, and the experts leave.`, list: list.map(y => ({ ...y, text: `${nname(y.nid)}: ${y.reaction}` })) };
    }) })));
  });
}

const SQUEEZE = ['Fair dealing', 'Press hard', 'Squeeze them dry'];
function abroadSheet(id) {
  const first = site(id);
  if (!first) return;
  open({ id: 'abroad:' + id, title: siteTitle(first), tall: true }, (body, b) => {
    let x = first;
    const get = () => (x = site(id) || x);
    const odds = h('div');
    b.list(odds, () => (site(id) && get().step < 4 ? [get().step] : []), k => k, (_, cb) => oddsBlock(cb, G.S.prov[first.pid].own, [null, 'monopoly', 'guards', 'rule'][get().step]));
    body.append(facts(b, [
      ['Host', () => nname(G.S.prov[get().pid].own)], ['State', () => invest.stopped(G.S, get()) || 'Working'],
      ['Step', () => `${get().step} of 4, ${invest.STEPS[get().step - 1]}`], ['Your grip', () => `${Math.round(get().grip)} of 100`],
      ['Your income an hour', () => `${num(invest.siteExtra(G.S, get().pid)?.cut || 0)} ${get().res}`],
    ]), b.show(h('div', {},
      b.text('p', 'muted small', () => (get().step < 4 ? `Next step: ${invest.STEPS[get().step]}. Costs ${num(invest.stepCost(G.S, get()))} gold.` : '')), odds,
      btn(b, () => invest.STEPS[get().step] || 'No further step', { cls: 'primary', why: () => whyNot('raiseStep', { site: id }), onTap: () => confirmSheet('Take this step?', 'It can fail, and it can be traced back to you.', 'Do it', () => {
        const r = order('raiseStep', { site: id }, 'march');
        if (r.ok && !r.pending) toast((r.success ? 'It worked.' : 'It failed.') + (r.caught ? ' And you were caught.' : ''));
      }) })), () => get().step < 4),
    rows(row(b, { title: 'How hard you press', trail: () => SQUEEZE[get().squeeze || 0], sub: 'More pays now and breeds anger', onTap: () => choose('How hard?', SQUEEZE.map((title, value) => ({ value, title })), get().squeeze, level => order('squeeze', { site: id, level })) })),
    h('div', { class: 'apart' }, btn(b, 'Withdraw', { cls: 'danger', why: () => whyNot('withdrawSite', { site: id }), onTap: () => confirmSheet('Leave this site?', 'The company packs up for good.', 'Withdraw', () => { if (order('withdrawSite', { site: id }).ok) back(); }) })));
  });
}

const KIND = { oil: 'Oil and gas', mining: 'Mining', farming: 'Farming', ports: 'Ports', industry: 'Industry' };
function firmsSheet() {
  open({ id: 'firms', title: 'Your companies', tall: true }, (body, b) => {
    const list = h('div', { class: 'rows' });
    b.list(list, () => invest.firmsOf(G.S, G.me), f => f.id, (get, cb) => row(cb, { title: get().name, sub: KIND[get().kind] }), 'You have founded none.');
    const cfg = { kind: 'oil' };
    const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Company name', 'aria-label': 'Company name' });
    name.addEventListener('input', () => b.run());
    const args = () => ({ name: name.value, kind: cfg.kind });
    body.append(list, h('h3', {}, 'Found a company'), h('label', { class: 'field' }, h('span', {}, 'Name'), name),
      rows(row(b, { title: 'Speciality', trail: () => KIND[cfg.kind], onTap: () => choose('Speciality', Object.entries(KIND).map(([value, title]) => ({ value, title })), cfg.kind, v => { cfg.kind = v; }) })),
      btn(b, 'Found it', { cls: 'primary', why: () => whyNot('foundCompany', args()), onTap: () => { if (order('foundCompany', args(), 'coin').ok) name.value = ''; } }),
      h('p', { class: 'muted small' }, 'Then open a province in another country and offer them a site.'));
  });
}

export function offerSheet(pid) {
  open({ id: 'offer-site:' + pid, title: 'Offer a site in ' + pname(pid), tall: true }, (body, b) => {
    const firms = () => invest.firmsOf(G.S, G.me);
    const cfg = { co: firms()[0]?.id, res: null, extras: {} };
    const firm = () => firms().find(f => f.id === cfg.co) || firms()[0];
    const res = () => (invest.KINDS[firm()?.kind]?.includes(cfg.res) ? cfg.res : invest.KINDS[firm()?.kind]?.[0]);
    const s = split(b, INVEST.companyShare, 'share your company keeps');
    const cash = stepper(b, { label: 'gold up front', value: 0, max: () => Math.floor(me().res.gold) });
    const answer = h('p', { class: 'speech', 'aria-live': 'polite' });
    const args = () => ({ co: firm()?.id, pid, res: res(), share: s.get(), cash: cash.get(), extras: cfg.extras });
    const quote = () => (firm() ? invest.offerQuote(G.S, G.me, pid, res(), cfg.extras) : null);
    if (!firms().length) { body.append(h('p', { class: 'empty' }, 'Found a company first.'), btn(b, 'Found a company', { cls: 'primary', onTap: firmsSheet })); return; }
    body.append(
      rows(
        row(b, { title: 'Company', trail: () => firm().name, onTap: () => choose('Company', firms().map(f => ({ value: f.id, title: f.name, sub: KIND[f.kind] })), cfg.co, v => { cfg.co = v; }) }),
        row(b, { title: 'Resource', trail: () => cap1(res()), onTap: () => choose('Resource', invest.KINDS[firm().kind].map(r => ({ value: r, title: cap1(r) })), res(), v => { cfg.res = v; }) })),
      s.el, h('p', { class: 'small muted' }, 'Money up front to the host'), cash.el,
      rows(Object.keys(invest.EXTRAS).map(k => row(b, { title: `Add a ${k === 'jobs' ? 'jobs programme' : k}`, sub: `${invest.EXTRAS[k][0]} gold, they will give a little more`, trail: () => (cfg.extras[k] ? 'Yes' : 'No'), onTap: () => { cfg.extras[k] = !cfg.extras[k]; b.run(); } }))),
      facts(b, [
        ['Going in costs', () => num(quote().cost + cash.get()) + ' gold'],
        ['Output rises by', () => pc(quote().boost)],
        ['You gain', () => gain(pid, res(), quote().boost, s.get())],
      ]),
      answer,
      btn(b, 'Make the offer', { cls: 'primary', why: () => whyNot('offerSite', args()), onTap: () => {
        const r = order('offerSite', args(), 'coin');
        if (!r.ok) return;
        if (r.pending) answer.textContent = 'Sent. They will answer.';
        else if (r.answer === 'accept') { toast('They agreed.'); back(); }
        else if (r.answer === 'counter') { answer.textContent = `${r.why} We would take ${pc(r.share)}.`; s.set(r.share); }
        else answer.textContent = 'No. ' + r.why;
      } }));
  });
}
