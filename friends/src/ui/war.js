import { UNITS } from '../core/config.js';
import { h } from './dom.js';
import { open } from './sheets.js';
import { btn, row, facts, hero } from './widgets.js';
import { G, me, order, whyNot } from './game.js';
import { nname, flag, pname, unitsText } from './common.js';
import { countrySheet } from './country.js';
import { dur, stamp, num, cap1 } from './fmt.js';

const mine = () => Object.values(G.S.armies).filter(a => a.own === G.me);
const coming = () => Object.values(G.S.armies).filter(a => a.own !== G.me && G.S.prov[a.to]?.own === G.me);
const fights = () => Object.values(G.S.battles).filter(x => x.att === G.me || x.def === G.me || x.extra?.some(e => e.nid === G.me));
const enemies = () => G.S.wars.filter(w => w.a === G.me || w.b === G.me).map(w => (w.a === G.me ? w.b : w.a));
const count = v => (v == null ? 0 : typeof v === 'number' ? Math.round(v) : Math.round(Object.values(v).reduce((s, n) => s + n, 0)));

export function warSheet() {
  open({ id: 'war', title: 'War', root: true, tall: true }, (body, b) => {
    const section = (title, items, key, build, empty) => { const el = h('div', { class: 'rows' }); b.list(el, items, key, build, empty); return [h('h3', {}, title), el]; };
    const top = hero(b, { title: () => (enemies().length ? `${enemies().length} ${enemies().length === 1 ? 'war' : 'wars'}` : 'At peace'), sub: () => { const n = coming().length; return n ? `${n === 1 ? '1 enemy army' : n + ' enemy armies'} marching on you` : mine().length ? `${mine().length} of your armies on the move` : 'Your troops are at home'; } });
    // the sheet paints first, the lists a moment later
    const fill = () => body.append(...[
      section('At war with', enemies, x => x, (get, cb) => row(cb, { lead: flag(get()), title: () => nname(get()), sub: 'Open to talk peace', onTap: () => countrySheet(get()) }), 'You are at peace.'),
      section('Battles', fights, x => x.id, (get, cb) => row(cb, { title: () => `Battle of ${pname(get().pid)}`, sub: () => `Round ${get().round}. ${nname(get().att)} attacks ${nname(get().def)}`, onTap: () => battleSheet(get().id) }), 'No fighting right now.'),
      section('Armies on the march', () => [...coming(), ...mine()], a => a.id, (get, cb) => row(cb, {
        lead: flag(get().own),
        title: () => `${get().own === G.me ? cap1(get().kind) : 'Incoming: ' + nname(get().own)}: ${pname(get().from)} to ${pname(get().to)}`,
        sub: () => `Arrives in ${dur(get().arr - G.S.t)}`,
        onTap: () => armySheet(get().id),
      }), 'No armies are moving.'),
      section('Reports', () => me().reports.slice(-15).reverse(), r => r.id, (get, cb) => row(cb, { title: get().title || cap1(get().kind), sub: stamp(get().t), onTap: () => reportSheet(get()) }), 'Nothing to report yet.'),
    ].flat());
    body.append(top);
    requestAnimationFrame(() => setTimeout(fill));
  });
}

function armySheet(id) {
  open({ id: 'army:' + id, title: 'Army' }, (body, b) => {
    let a = G.S.armies[id];
    const get = () => (a = G.S.armies[id] || a);
    const own = a.own === G.me;
    body.append(b.text('p', 'muted', () => (G.S.armies[id] ? '' : 'This army has arrived or turned back.')), facts(b, [
      ['From', () => pname(get().from)], ['To', () => pname(get().to)],
      ['Arrives in', () => (G.S.armies[id] ? dur(get().arr - G.S.t) : '-')],
      ['Route', () => get().path.map(pname).join(', ')],
      ['Troops', () => (own ? unitsText(get().units) : 'Unknown')],
    ]));
    if (own) body.append(btn(b, 'Recall', { cls: 'primary', why: () => whyNot('recall', { army: id }), onTap: () => order('recall', { army: id }, 'march') }));
  });
}

function battleSheet(id) {
  open({ id: 'battle:' + id, title: () => (G.S.battles[id] ? 'Battle of ' + pname(G.S.battles[id].pid) : 'Battle over'), tall: true }, (body, b) => {
    let x = G.S.battles[id];
    const get = () => (x = G.S.battles[id] || x);
    const log = h('tbody');
    b.list(log, () => [...get().log].reverse(), r => r.r, getRow => {
      const r = getRow();
      return h('tr', {}, [r.r, count(r.aS), count(r.dS), count(r.aL), count(r.dL)].map(v => h('td', {}, String(v))));
    });
    body.append(
      b.text('p', 'head', () => (G.S.battles[id] ? `Round ${get().round}, next in ${dur(get().nextT - G.S.t)}` : 'This battle has ended. See the reports.')),
      facts(b, [
        ['Attacker', () => nname(get().att)], ['Attacking troops', () => unitsText(get().sides.att)],
        ['Defender', () => nname(get().def)], ['Defending troops', () => (get().def === G.me ? unitsText(G.S.prov[get().pid].units) : num(count(get().log.at(-1)?.dS)))],
      ]),
      h('table', {}, h('thead', {}, h('tr', {}, ['Round', 'Attack left', 'Defence left', 'Att. lost', 'Def. lost'].map(t => h('th', {}, t)))), log),
      h('div', { class: 'apart' }, btn(b, 'Withdraw', { cls: 'danger', why: () => whyNot('withdraw', { battle: id }), onTap: () => order('withdraw', { battle: id }, 'march') })));
  });
}

function reportSheet(r) {
  open({ id: 'report:' + r.id, title: r.title || cap1(r.kind), tall: true }, body => {
    const show = (k, v) => {
      if (v == null || ['id', 't', 'kind', 'title', 'text'].includes(k)) return null;
      const label = cap1(k.replace(/([A-Z])/g, ' $1').toLowerCase());
      if (k === 'pid') return ['Province', pname(v)];
      if (typeof v === 'string') return [label, G.S.nat[v]?.name ?? v];
      if (typeof v === 'number') return [label, num(v)];
      if (typeof v === 'boolean') return [label, v ? 'Yes' : 'No'];
      if (Object.keys(v).some(u => u in UNITS)) return [label, unitsText(v)];
      return null;
    };
    body.append(h('p', {}, r.text || ''), h('dl', { class: 'facts' }, [['When', stamp(r.t)], ...Object.entries(r).map(e => show(...e)).filter(Boolean)].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
  });
}
