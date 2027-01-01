// Disputes: the file on each one, and what can be done about it.
import * as sim from '../sim/disputes.js';
import * as geo from '../sim/geo.js';
import { P } from '../map/data.js';
import { h } from './dom.js';
import { open, confirmSheet, toast } from './sheets.js';
import { row, rows, facts, meter, choose } from './widgets.js';
import { G, order, whyNot, showOnMap } from './game.js';
import { nname, flag, pname } from './common.js';
import { countrySheet } from './country.js';
import { voteOnSheet } from './affairs.js';
import { demandComposer, hostile } from './dialogs.js';
import { cap1 } from './fmt.js';

const all = () => Object.values(G.S.disputes || {});
const byId = id => all().find(d => d.id === id);
const HEAT = ['Quiet', 'Simmering', 'Tense', 'Hot'];
const heatWord = v => HEAT[Math.min(3, Math.max(0, Math.round(v > 3 ? v / 34 : v)))];
const involved = (d, nid) => d.holder === nid || d.claimants?.includes(nid);

const line = (b, id) => row(b, {
  title: () => byId(id)?.name ?? 'Settled', sub: () => { const d = byId(id); return d ? `Held by ${nname(d.holder)}. Claimed by ${d.claimants.map(nname).join(', ')}` : ''; },
  trail: () => (byId(id) ? heatWord(byId(id).heat) : ''), onTap: () => disputeSheet(id),
});

export const disputeRows = (b, pid) => {
  const list = all().filter(d => d.provs?.includes(pid));
  return list.length ? rows(list.map(d => line(b, d.id))) : '';
};

const WATER = { release: ['Let it flow', 'Normal water. Nothing changes hands.', 'Flowing'], share: ['Share the river', 'They grow 5% more food and like you better.', 'Shared'], restrict: ['Hold it back', 'They grow 20% less food. A hostile act.', 'Held back'] };
const waterRow = (b, to) => {
  const now = () => G.S.water?.[`${G.me}|${to}`] || 'release';
  return row(b, { title: `Water to ${nname(to)}`, sub: 'Let it flow, share it or hold it back', trail: () => WATER[now()][2], onTap: () => choose(`Water to ${nname(to)}`, Object.entries(WATER).map(([value, [title, sub]]) => ({ value, title, sub })), now(), mode => {
    const args = { to, mode }, why = whyNot('water', args);
    if (why) return toast(why);
    const go = () => { order('water', args, mode === 'restrict' ? 'march' : 'confirm'); };
    if (mode !== 'restrict') return confirmSheet(`${WATER[mode][0]}?`, WATER[mode][1], WATER[mode][0], go);
    hostile('water', args, `Hold back water from ${nname(to)}`, go, () => ({
      summary: `${nname(to)} grows 20% less food for as long as you hold the water back.`,
      list: geo.plan(G.S, G.me, 'water', to).slice(0, 6).map(y => ({ ...y, text: `${nname(y.nid)}: ${y.reaction}` })),
    }));
  }) });
};

export function disputesSheet(nid) {
  open({ id: 'disputes:' + (nid || ''), title: nid ? `${nname(nid)}: disputes` : 'Disputes', tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => all().filter(d => !nid || involved(d, nid)).sort((x, y) => involved(y, G.me) - involved(x, G.me) || y.heat - x.heat).map(d => d.id), id => id, (get, cb) => line(cb, get()), 'No disputes. Enjoy it while it lasts.');
    body.append(el);
  });
}

function disputeSheet(id) {
  const first = byId(id);
  if (!first) return;
  open({ id: 'dispute:' + id, title: first.name, tall: true }, (body, b) => {
    const d = () => byId(id) || first;
    const people = (title, list) => [h('h3', {}, title), rows(list.map(n => row(b, { lead: flag(n), title: nname(n), onTap: () => countrySheet(n) })))];
    const worth = (first.provs || []).map(p => P[p]?.val?.why).filter(Boolean);
    const backers = Object.entries(first.backers || {}).filter(([, v]) => v.length);
    const acts = Object.keys(sim.actions || {}).filter(n => n !== 'water'); // water has a row per country below
    // the tap over the people downstream, on a water quarrel or any quarrel with one of them
    const downstream = sim.waterTargets(G.S, G.me).filter(n => first.type === 'water' || involved(first, n));
    body.append(
      h('p', {}, first.about),
      b.text('p', 'head', () => heatWord(d().heat)), meter(b, () => (d().heat > 3 ? d().heat / 100 : d().heat / 3)),
      ...people('Holds it', [first.holder]), ...people('Claims it', first.claimants),
      facts(b, [
        worth.length ? ['Worth', worth.join('. ')] : null,
        ...backers.map(([n, v]) => [`Backing ${nname(n)}`, v.map(nname).join(', ')]),
      ]),
      rows((first.provs || []).filter(p => P[p]).map(p => row(b, { title: pname(p), sub: 'Show on the map', onTap: () => showOnMap(p) }))),
      downstream.length ? h('h3', {}, 'The water you control') : null,
      downstream.length ? rows(downstream.map(n => waterRow(b, n))) : null,
      h('h3', {}, 'What can be done'),
      rows(...acts.map(name => {
        const info = sim.INFO?.[name] || {};
        const args = { id };
        return row(b, { title: info.name || cap1(name.replace(/([A-Z])/g, ' $1').toLowerCase()), sub: () => whyNot(name, args) || info.text || 'Tap to order it', onTap: () => order(name, args) });
      }),
      row(b, { title: 'Raise it at the United Nations', onTap: () => voteOnSheet(d().holder === G.me ? d().claimants[0] : d().holder) }),
      d().holder !== G.me ? row(b, { title: 'Demand it', sub: 'From ' + nname(d().holder), onTap: () => demandComposer(d().holder) }) : null));
  });
}
