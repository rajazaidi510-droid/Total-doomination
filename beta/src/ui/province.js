import * as economy from '../sim/economy.js';
import * as build from '../sim/build.js';
import * as unrest from '../sim/unrest.js';
import { BUILDINGS, UNITS, TERRAIN, RES, MAX_LEVEL } from '../core/config.js';
import { P } from '../map/data.js';
import { h } from './dom.js';
import { open, back, confirmSheet } from './sheets.js';
import { btn, row, rows, stepper, facts, meter, most } from './widgets.js';
import { G, order, whyNot } from './game.js';
import { nat, nname, flag, pname, seen, costText } from './common.js';
import { countrySheet } from './country.js';
import { planSheet, strikeSheet } from './planner.js';
import { hostile } from './dialogs.js';
import { disputeRows } from './disputes.js';
import { companiesSheet, offerSheet } from './companies.js';
import * as invest from '../sim/invest.js';
import { passageAt, passageRow, stars } from './extras.js';
import { num, dur, signed, cap1, pct } from './fmt.js';

export function provinceSheet(pid) {
  open({ id: 'prov:' + pid, title: pname(pid), root: true, half: true }, (body, b) => {
    const p = () => G.S.prov[pid], host = h('div');
    // the content is rebuilt only if the province changes hands
    b.list(host, () => [p().own ?? '-'], k => k, (get, cb) => (get() === G.me ? ownView(cb, pid) : foreignView(cb, pid)));
    body.append(host);
  });
}

// who holds it, why it matters, troops and mood: one line each
function header(b, pid) {
  const p = () => G.S.prov[pid], val = P[pid].val;
  const who = h('button', { class: 'row', type: 'button', onclick: () => p().own && countrySheet(p().own) },
    h('span', { html: flag(p().own) }),
    h('span', { class: 'grow' }, b.text('span', 't', () => nname(p().own)), val ? h('span', { class: 's brass' }, val.why) : null),
    val ? h('span', { class: 'r' }, stars(val.w)) : null);
  return h('div', {}, who,
    facts(b, [
      ['Troops', () => (p().own === G.me ? troopsLine(p().units) : seen(pid))],
      p().own === G.me ? ['Mood', () => { const w = unrest.moodWhy(G.S, pid); return `${cap1(w.stage)}, ${w.mood} of 100`; }] : null,
    ]));
}

// one line: the two largest kinds, then the rest as a count (the full list is under Garrison)
function troopsLine(u) {
  const have = Object.keys(UNITS).filter(k => u[k] > 0).sort((a, b) => u[b] - u[a]);
  const rest = have.slice(2).reduce((s, k) => s + u[k], 0);
  return have.length ? have.slice(0, 2).map(k => `${num(u[k])} ${UNITS[k].name}`).join(', ') + (rest ? ` and ${num(rest)} others` : '') : 'No troops';
}

const landFacts = (b, pid) => {
  const d = P[pid], p = () => G.S.prov[pid];
  return facts(b, [
    ['Terrain', `${cap1(d.ter)}, defence x${TERRAIN[d.ter]}`],
    ['Economy', cap1(d.eco)],
    ['Population', `${d.pop < 1 ? d.pop : num(d.pop)} million`],
    ['Development', () => `Level ${p().dev}`],
    ['Education', () => `${Math.round(p().edu ?? 50)} of 100`],
  ]);
};

function ownView(b, pid) {
  const p = () => G.S.prov[pid], lane = passageAt(pid);
  const troubled = () => unrest.moodWhy(G.S, pid).stage !== 'calm';
  return h('div', {},
    header(b, pid),
    b.show(moodBlock(b, pid), troubled),
    btn(b, 'Move or attack from here', { cls: 'primary', onTap: () => planSheet({ from: pid }) }),
    rows(
      row(b, { title: 'Build', sub: () => (p().q.length ? `${p().q.length} in the queue` : 'Farms, factories, schools, forts'), onTap: () => buildSheet(pid) }),
      row(b, { title: 'Recruit', sub: () => (p().rq.length ? `${p().rq.length} in training` : 'Raise troops'), onTap: () => recruitSheet(pid) }),
      row(b, { title: 'Garrison', onTap: () => garrisonSheet(pid) }),
      row(b, { title: 'Output', sub: () => outputLine(pid), onTap: () => outputSheet(pid) }),
      lane ? passageRow(b, lane) : null,
      row(b, { title: 'Companies', sub: () => `${invest.sitesIn(G.S, G.me).filter(s => s.pid === pid).length} working here`, onTap: companiesSheet }),
      row(b, { title: 'Calm and support', sub: 'Invest, concede, speak or police', onTap: () => calmSheet(pid) }),
      row(b, { title: 'More orders', sub: 'Capital, give up, air transport, allies', onTap: () => ordersSheet(pid) })),
    disputeRows(b, pid),
    h('h3', {}, 'The land'), landFacts(b, pid),
    h('p', { class: 'muted small' }, 'Education raises gold and research. Schools and the Education Drive policy build it.'),
    facts(b, [
      ['Readiness', () => `${Math.round(p().ready)}%`],
      ['Stability', () => `${Math.round(p().stab)}%`],
      ['Entrenched', () => pct(p().entrench)],
      ['Supply', () => (p().supplied ? 'Connected' : 'Cut off')],
      ['Occupation', () => (p().occUntil > G.S.t ? `${dur(p().occUntil - G.S.t)} left` : 'None')],
    ]));
}

function foreignView(b, pid) {
  const lane = passageAt(pid);
  return h('div', {},
    header(b, pid),
    btn(b, 'Plan an attack', { cls: 'primary', onTap: () => planSheet({ to: pid }) }),
    rows(
      lane ? passageRow(b, lane) : null,
      row(b, { title: 'Offer a company site', sub: 'Work their resources for a share', onTap: () => offerSheet(pid) }),
      row(b, { title: 'Air strike or airborne landing', sub: 'Needs aircraft in range', onTap: () => strikeSheet(pid) }),
      row(b, { title: 'Fund rebels here', sub: 'Hostile. You see the cost first.', onTap: () => hostile('fundRebels', { pid }, `Fund rebels in ${pname(pid)}`) })),
    disputeRows(b, pid),
    h('h3', {}, 'The land'), landFacts(b, pid));
}

function moodBlock(b, pid) {
  const why = () => unrest.moodWhy(G.S, pid);
  const tip = () => why().advice?.text || '';
  const fix = () => { const a = why().advice; return a ? { name: a.act, args: a.args } : null; };
  const reasons = h('ul', { class: 'plain' });
  b.list(reasons, () => why().reasons.slice(0, 3), r => r.text, (get, cb) => h('li', {}, h('span', {}, get().text), cb.text('span', 'muted', () => signed(get().v))));
  return h('div', { class: 'mood' },
    b.text('p', 'head bad', () => { const w = why(); return `${cap1(w.stage)}` + (w.inH ? `, ${w.stage === 'revolt' ? 'it breaks out' : 'revolt'} in ${dur(w.inH * 60)}` : ''); }),
    meter(b, () => why().mood / 100),
    reasons,
    b.show(btn(b, () => tip() || 'Act', { why: () => (fix() ? whyNot(fix().name, fix().args) : null), onTap: () => { const o = fix(); if (o) order(o.name, o.args); } }), () => !!fix()));
}

const CALM = [
  ['concede', 'Meet their demands', 'Gold and food for goodwill'],
  ['invest', 'Invest here', 'Repairs and jobs'],
  ['autonomy', 'Grant self rule', 'Lasting calm, less output'],
  ['speech', 'Give a speech', 'Cheap, small lift'],
  ['police', 'Send police', 'Buys time against revolt'],
];
function calmSheet(pid) {
  open({ id: 'calm:' + pid, title: 'Calm ' + pname(pid), tall: true }, (body, b) => {
    const item = (name, title, sub) => row(b, {
      title, sub: () => whyNot(name, { pid }) || `${sub}. Costs ${costText(unrest.responseCost(name, pid))}`,
      onTap: () => order(name, { pid }),
    });
    body.append(rows(CALM.map(c => item(...c))),
      h('div', { class: 'apart' }, rows(row(b, {
        title: 'Crack down', sub: () => whyNot('crackdown', { pid }) || 'Fast, ugly, and the world notices',
        onTap: () => (whyNot('crackdown', { pid }) ? order('crackdown', { pid }) : hostile('crackdown', { pid }, `Crack down in ${pname(pid)}`)),
      }))));
  });
}

const outputLine = pid => { const r = economy.output(G.S, pid).res; return RES.filter(k => r[k] >= 1).slice(0, 3).map(k => `${Math.round(r[k])} ${k}`).join(', ') + ' an hour'; };
function outputSheet(pid) {
  open({ id: 'out:' + pid, title: 'Output of ' + pname(pid), tall: true }, (body, b) => {
    const factors = h('ul', { class: 'plain' });
    b.list(factors, () => economy.output(G.S, pid).factors, f => f.name, (get, cb) => h('li', {}, h('span', {}, get().name), cb.text('span', '', () => (get().mult != null ? 'x' + +get().mult.toFixed(2) : signed(get().add)))), 'Nothing changes the base output.');
    body.append(facts(b, RES.map(r => [cap1(r), () => signed(economy.output(G.S, pid).res[r] || 0) + ' an hour'])), h('h3', {}, 'Why'), factors);
  });
}

const pendingLevel = (pid, id) => G.S.prov[pid].b[id] + G.S.prov[pid].q.filter(x => x.b === id).length;

function queue(b, pid, key, label, cancel) {
  const el = h('div', { class: 'rows' });
  b.list(el, () => G.S.prov[pid][key].map((x, i) => ({ x, i })), e => e.i + ':' + label(e.x), (get, cb) => row(cb, {
    title: () => label(get().x),
    sub: () => { const x = get().x; return x.done != null ? `Ready in ${dur(x.done - G.S.t)}` : 'Waiting'; },
    trail: 'Cancel',
    onTap: () => { const { i, x } = get(); confirmSheet('Cancel this order?', `${label(x)}. You get the unfinished part of the cost back.`, 'Cancel order', () => order(cancel, { pid, i }, 'coin')); },
  }), 'The queue is empty.');
  return el;
}

export function buildSheet(pid) {
  open({ id: 'build:' + pid, title: 'Build in ' + pname(pid), tall: true }, (body, b) => {
    body.append(queue(b, pid, 'q', x => `${BUILDINGS[x.b].name} ${x.lvl}`, 'cancelBuild'), h('h3', {}, 'Buildings'),
      rows(Object.entries(BUILDINGS).filter(([, d]) => !d.coastal || P[pid].coast).map(([id, d]) => row(b, {
        title: () => `${d.name}, level ${G.S.prov[pid].b[id]}`,
        sub: d.per,
        trail: () => (whyNot('build', { pid, b: id }) ? '' : 'Ready'),
        onTap: () => buildingSheet(pid, id),
      }))));
  });
}

function buildingSheet(pid, id) {
  const d = BUILDINGS[id];
  open({ id: `bld:${pid}:${id}`, title: d.name }, (body, b) => {
    const next = () => Math.min(MAX_LEVEL, pendingLevel(pid, id) + 1);
    body.append(h('p', {}, d.per), facts(b, [
      ['Built', () => `Level ${G.S.prov[pid].b[id]} of ${MAX_LEVEL}`],
      ['Cost', () => costText(build.cost(G.S, G.me, 'build', id, next()))],
      ['Time', () => dur(build.minutes(G.S, G.me, 'build', id, next(), pid))],
    ]), btn(b, () => `Build level ${next()}`, { cls: 'primary', why: () => whyNot('build', { pid, b: id }), onTap: () => order('build', { pid, b: id }) }));
  });
}

export function recruitSheet(pid) {
  open({ id: 'recruit:' + pid, title: 'Recruit in ' + pname(pid), tall: true }, (body, b) => {
    body.append(queue(b, pid, 'rq', x => `${x.n} ${UNITS[x.u].name}`, 'cancelRecruit'), h('h3', {}, 'Units'),
      rows(Object.entries(UNITS).filter(([, d]) => !d.coastal || P[pid].coast).map(([u, d]) => row(b, {
        title: d.name,
        sub: `Attack ${d.att}, defence ${d.def}`,
        trail: () => `${num(G.S.prov[pid].units[u])} here`,
        onTap: () => unitSheet(pid, u),
      }))));
  });
}

function unitSheet(pid, u) {
  const d = UNITS[u];
  open({ id: `unit:${pid}:${u}`, title: d.name }, (body, b) => {
    const s = stepper(b, { label: 'number of ' + d.name, value: 10, max: () => most(n => !whyNot('recruit', { pid, u, n })) });
    const args = () => ({ pid, u, n: s.get() });
    body.append(
      h('p', { class: 'muted small' }, `Attack ${d.att}, defence ${d.def}. Upkeep each hour: ${Object.entries(d.upkeep).map(([k, v]) => v + ' ' + k).join(', ')}.`),
      s.el,
      facts(b, [
        ['Cost', () => (s.get() ? costText(build.cost(G.S, G.me, 'recruit', u, s.get())) : 'Enter a number')],
        ['Time', () => (s.get() ? dur(build.minutes(G.S, G.me, 'recruit', u, s.get(), pid)) : '-')],
      ]),
      btn(b, 'Recruit', { cls: 'primary', why: () => (s.get() ? whyNot('recruit', args()) : 'Enter a number above zero.'), onTap: () => order('recruit', args(), 'march') }));
  });
}

function garrisonSheet(pid) {
  open({ id: 'gar:' + pid, title: 'Garrison of ' + pname(pid), tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => Object.keys(UNITS).filter(k => G.S.prov[pid].units[k] > 0), k => k, (get, cb) => row(cb, { title: UNITS[get()].name, trail: () => num(G.S.prov[pid].units[get()]), sub: 'Tap to disband some', onTap: () => disbandSheet(pid, get()) }), 'No troops here.');
    const guests = h('div', { class: 'rows' });
    b.list(guests, () => Object.keys(G.S.prov[pid].guests || {}), k => k, (get, cb) => row(cb, { lead: flag(get()), title: () => nname(get()), sub: () => Object.entries(G.S.prov[pid].guests[get()] || {}).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${UNITS[k].name}`).join(', ') }));
    body.append(btn(b, 'Move or attack from here', { cls: 'primary', onTap: () => planSheet({ from: pid }) }), el, guests);
  });
}

function disbandSheet(pid, u) {
  open({ id: `disband:${pid}:${u}`, title: 'Disband ' + UNITS[u].name }, (body, b) => {
    const s = stepper(b, { label: 'number to disband', value: 1, max: () => G.S.prov[pid].units[u] });
    const args = () => ({ pid, units: { [u]: s.get() } });
    body.append(h('p', {}, 'Disbanded troops are gone for good.'), s.el,
      h('div', { class: 'apart' }, btn(b, 'Disband', { cls: 'danger', why: () => (s.get() ? whyNot('disband', args()) : 'Enter a number above zero.'), onTap: () => confirmSheet('Disband them?', `${s.get()} ${UNITS[u].name} will be gone for good.`, 'Disband', () => { order('disband', args()); back(); }) })));
  });
}

function ordersSheet(pid) {
  open({ id: 'orders:' + pid, title: pname(pid) + ': orders', tall: true }, (body, b) => {
    const item = (title, sub, name, confirm) => row(b, {
      title, sub: () => whyNot(name, { pid }) || sub,
      onTap: () => (whyNot(name, { pid }) || !confirm ? order(name, { pid }) : confirmSheet(title + '?', confirm, title, () => order(name, { pid }))),
    });
    body.append(rows(
      item('Campaign here', 'Spend to raise stability', 'campaign'),
      item('Move the capital here', 'The government moves in', 'moveCapital'),
      item('Bring planes here', 'Airlift from elsewhere', 'airlift'),
      row(b, { title: 'Send troops to an ally', sub: 'Guard their land', onTap: () => planSheet({ from: pid, ally: true }) })),
    h('div', { class: 'apart' }, rows(item('Give up this province', 'You leave it for good', 'abandon', `${pname(pid)} will no longer be yours. This cannot be undone.`))));
  });
}
