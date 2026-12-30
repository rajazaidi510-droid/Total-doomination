// Star ratings, the odds of a hidden act, and the one screen for a strait or canal.
import * as passages from '../sim/passages.js';
import * as unrest from '../sim/unrest.js';
import { h } from './dom.js';
import { open, back, toast } from './sheets.js';
import { btn, row, rows, facts, choose } from './widgets.js';
import { G, me, order, whyNot } from './game.js';
import { nname, flag, living, pname } from './common.js';
import { hostile } from './dialogs.js';
import { num, dur, cap1 } from './fmt.js';

const STAR = 'M8 1l2.100 4.300 4.700.700-3.400 3.300.800 4.700L8 11.800 3.800 14l.800-4.700L1.200 6l4.700-.700z';
export function stars(n) {
  const k = Math.max(0, Math.min(5, Math.round(n || 0)));
  return h('span', { class: 'stars', role: 'img', 'aria-label': `${k} of 5 stars`, html: Array.from({ length: 5 }, (_, i) => `<svg viewBox="0 0 16 16" class="${i < k ? 'on' : ''}"><path d="${STAR}"/></svg>`).join('') });
}
const RICH = { food: 'Farmland and water', steel: 'Iron, coal and minerals', oil: 'Oil and gas', gold: 'Precious metals and gems' };
export function ratings(n) {
  if (!n?.resRating) return '';
  return h('div', {},
    h('dl', { class: 'facts' },
      h('dt', {}, 'Natural resources'), h('dd', {}, stars(n.resRating)),
      Object.entries(RICH).flatMap(([k, t]) => [h('dt', { class: 'small' }, t), h('dd', { class: 'small' }, `${n.rich?.[k] ?? 0} of 5`)]),
      h('dt', {}, 'Geography'), h('dd', {}, stars(n.geoRating))),
    h('p', { class: 'muted small' }, n.geoWhy || ''));
}

export const COVERT = { subvert: a => [a.target, a.kind], spyOp: a => [a.pid, a.op], coup: a => [a.nid, 'coup'], fundRebels: a => [a.pid, 'separatists'] };
// the same two numbers in one line, for a row
export const oddsLine = (target, kind) => { const o = unrest.covertOdds(G.S, G.me, target, kind); return `Works ${Math.round(o.success * 100)}%, caught ${Math.round(o.caught * 100)}%`; };
// the two numbers that will be rolled, with their reasons
export function oddsBlock(b, target, kind) {
  if (!unrest.covertOdds || !target) return '';
  const o = () => unrest.covertOdds(G.S, G.me, target, kind);
  const list = h('ul', { class: 'plain' });
  const all = () => [...o().factors.map(f => ({ ...f, k: 'Success' })), ...(o().caughtFactors || []).map(f => ({ ...f, k: 'Caught' }))];
  b.list(list, all, f => f.k + f.text, (get, cb) => h('li', {}, cb.text('span', '', () => `${get().text} (${get().k.toLowerCase()})`), cb.text('span', 'muted', () => (get().v > 0 ? '+' : '') + Math.round(get().v * 100))));
  return h('div', {}, facts(b, [['Chance it works', () => Math.round(o().success * 100) + '%'], ['Chance you are caught', () => Math.round(o().caught * 100) + '%']]), list);
}

const MODE = { open: 'Open', toll: 'Toll', closed: 'Closed' };
export const passageAt = pid => (G.S.passDef || []).find(d => d.prov.includes(pid));
export const passageState = id => { const s = G.S.pass[id]; return s.mode === 'toll' ? `Toll ${s.toll}%` : s.mode === 'closed' ? (s.banned.length ? `Closed to ${s.banned.length}` : 'Closed') : 'Open'; };

export const passageRow = (b, d) => row(b, {
  title: d.name, sub: () => { const c = passages.control(G.S, d.id); return c.contested ? 'Contested' : `Held by ${nname(c.nid)}`; },
  trail: () => passageState(d.id), onTap: () => passageSheet(d.id),
});

export function passagesSheet() {
  open({ id: 'passages', title: 'Straits and canals', tall: true }, (body, b) => {
    const mine = d => passages.control(G.S, d.id).nid === G.me;
    body.append(rows([...(G.S.passDef || [])].sort((x, y) => mine(y) - mine(x)).map(d => passageRow(b, d))));
  });
}

export function passageSheet(id) {
  const d = G.S.passDef.find(x => x.id === id);
  open({ id: 'passage:' + id, title: d.name, tall: true }, (body, b) => {
    const st = () => G.S.pass[id], mine = passages.control(G.S, id).nid === G.me;
    const cfg = { mode: st().mode, toll: st().toll || 5, banned: [...st().banned] };
    const args = () => ({ id, mode: cfg.mode, toll: cfg.mode === 'toll' ? cfg.toll : 0, banned: cfg.mode === 'closed' ? cfg.banned : [] });
    body.append(
      h('p', { class: 'muted' }, `${Math.round(d.share * 100)}% of sea trade and ${Math.round(d.oil * 100)}% of sea oil pass here. ${d.alt}`),
      facts(b, [['Held by', () => nname(passages.control(G.S, id).nid)], ['Now', () => passageState(id)], ['Ordered', () => (st().next ? `${MODE[st().next.mode]} in ${dur(st().next.at - G.S.t)}` : 'Nothing')]]));
    if (!mine) return;
    const slider = h('input', { type: 'range', min: 1, max: 30, step: 1, 'aria-label': 'Toll percent' });
    slider.value = cfg.toll;
    slider.addEventListener('input', () => { cfg.toll = +slider.value; b.run(); });
    const who = () => (cfg.banned.length ? cfg.banned.map(nname).join(', ') : 'Everyone');
    const pickBanned = () => choose('Closed to', [{ value: null, title: 'Everyone' }, ...living().filter(n => n !== G.me).sort((x, y) => nname(x).localeCompare(nname(y))).map(n => ({ value: n, title: nname(n), lead: flag(n), trail: cfg.banned.includes(n) ? 'Chosen' : '' }))], undefined,
      n => { cfg.banned = n === null ? [] : cfg.banned.includes(n) ? cfg.banned.filter(x => x !== n) : [...cfg.banned, n]; b.run(); });
    body.append(
      h('div', { class: 'row3' }, Object.entries(MODE).map(([m, t]) => b.attr(h('button', { class: 'btn', type: 'button', onclick: () => { cfg.mode = m; b.run(); } }, t), 'aria-pressed', () => String(cfg.mode === m)))),
      b.show(h('div', {}, b.text('p', 'head', () => `Toll ${cfg.toll}%`), slider), () => cfg.mode === 'toll'),
      b.show(h('div', { class: 'rows' }, row(b, { title: 'Closed to', sub: who, onTap: pickBanned })), () => cfg.mode === 'closed'),
      b.text('p', '', () => passages.preview(G.S, G.me, args()).text),
      btn(b, 'Give the order', { cls: 'primary', why: () => whyNot('setPassage', args()), onTap: () => {
        const a = args(), hurt = passages.judge(G.S, G.me, a);
        const go = () => { if (order('setPassage', a).ok) toast('Order given. It takes an hour.'); };
        if (hurt.on) hostile('setPassage', a, `${MODE[a.mode]}: ${d.name}`, go);
        else go();
      } }),
      h('p', { class: 'muted small' }, 'Takes one hour. You can change it again after six.'));
  });
}
