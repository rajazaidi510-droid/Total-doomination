import * as economy from '../sim/economy.js';
import * as market from '../sim/market.js';
import * as build from '../sim/build.js';
import * as passages from '../sim/passages.js';
import { passagesSheet } from './extras.js';
import * as invest from '../sim/invest.js';
import { companiesSheet } from './companies.js';
import { RES, TRADABLE, BUILDINGS, MAX_LEVEL, MARKET } from '../core/config.js';
import { P } from '../map/data.js';
import { h } from './dom.js';
import { open } from './sheets.js';
import { btn, row, rows, stepper, facts, most, hero } from './widgets.js';
import { G, me, order, whyNot, myIncome, myProvs, showOnMap } from './game.js';
import { pname, costText } from './common.js';
import { num, short, signed, cap1, flow } from './fmt.js';

export function economySheet() {
  open({ id: 'economy', title: 'Economy', root: true, tall: true }, (body, b) => {
    body.append(
      hero(b, { title: () => `${num(me().res.gold)} gold`, sub: () => `${signed(shown('gold')[2])} an hour` }),
      facts(b, [
        ['National output', () => num(economy.gdp(G.S, G.me))],
        ['Share of the world', () => (100 * economy.gdp(G.S, G.me) / (economy.worldGdp(G.S) || 1)).toFixed(1) + '%'],
      ]),
      rows(
        row(b, { title: 'Production and upkeep', sub: 'What comes in and what it costs', onTap: () => resourceSheet() }),
        row(b, { title: 'Market', sub: () => TRADABLE.map(r => `${r} ${G.S.market.price[r].toFixed(2)}`).join(', '), onTap: marketSheet }),
        row(b, { title: 'Straits and canals', sub: () => `Tolls bring you ${num(passages.tollIncome(G.S, G.me))} gold an hour`, onTap: passagesSheet }),
        row(b, { title: 'Companies', sub: () => `${invest.sitesIn(G.S, G.me).length} foreign here, ${invest.sitesAbroad(G.S, G.me).length} of yours abroad`, onTap: companiesSheet }),
        row(b, { title: 'Loans', sub: () => (me().debt ? `You owe ${num(market.owed(G.S, G.me))} gold` : 'No debt'), onTap: loanSheet }),
        row(b, { title: 'Best next investments', sub: 'Where a building pays back fastest', onTap: investSheet })));
  });
}

export function resourceSheet(root) {
  open({ id: 'resources', title: 'Resources', root: root === true, tall: true }, (body, b) => {
    const cap = () => economy.caps(G.S, G.me);
    body.append(
      h('table', {},
        h('thead', {}, h('tr', {}, ['', 'Stock', 'Made', 'Upkeep', 'Net'].map(t => h('th', {}, t)))),
        h('tbody', {}, RES.map(r => h('tr', {},
          h('td', {}, cap1(r)),
          b.text('td', '', () => short(me().res[r])),
          b.text('td', '', () => signed(shown(r)[0])),
          b.text('td', '', () => String(shown(r)[1] < 10 ? shown(r)[1] : short(shown(r)[1]))),
          b.text('td', '', () => signed(shown(r)[2])))))),
      h('p', { class: 'muted small' }, 'Per hour. Stock stops growing at the storage limit.'),
      extraLines(b),
      h('h3', {}, 'Storage limit'),
      facts(b, RES.map(r => [cap1(r), () => num(cap()[r])])));
  });
}

const shown = r => flow(myIncome().prod[r], myIncome().upkeep[r]);

// what sits inside the table's figures, and what comes on top of or instead of them
function extraLines(b) {
  const list = () => {
    const out = myIncome().lines.map(l => ({ ...l, note: l.forgone ? 'Money you do not get. Not part of the table.' : 'Already counted in the table' }));
    const abroad = {};
    for (const s of invest.sitesAbroad(G.S, G.me)) {
      const x = !invest.stopped(G.S, s) && invest.siteExtra(G.S, s.pid);
      if (x) abroad[x.res] = (abroad[x.res] || 0) + x.cut;
    }
    for (const [res, v] of Object.entries(abroad)) if (v) out.push({ name: 'Your companies abroad', res, v, note: 'On top of the table' });
    return out;
  };
  const el = h('div', { class: 'rows' });
  b.list(el, list, l => l.name + l.res, (get, cb) => row(cb, { title: get().name, sub: () => get().note, trail: () => `${signed(get().v)} ${get().res}` }));
  return h('div', {}, b.show(h('h3', {}, 'What is behind it'), () => list().length), el);
}

function marketSheet() {
  open({ id: 'market', title: 'Market', tall: true }, (body, b) => {
    body.append(rows(TRADABLE.map(r => row(b, { title: cap1(r), sub: () => `You hold ${num(me().res[r])}`, trail: () => G.S.market.price[r].toFixed(2) + ' gold', onTap: () => goodSheet(r) }))),
      h('p', { class: 'muted small' }, 'Every trade moves the price. A fee is taken both ways.'));
  });
}

function chart(b, res) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), line = document.createElementNS(ns, 'polyline'), base = document.createElementNS(ns, 'path');
  for (const [k, v] of [['viewBox', '0 0 300 90'], ['class', 'chart'], ['preserveAspectRatio', 'none'], ['role', 'img'], ['aria-label', 'Price history of ' + res]]) svg.setAttribute(k, v);
  svg.append(base, line);
  let sig = '', range = [0, 0];
  b.on(() => {
    const vals = [...G.S.market.hist.map(x => x[res]), G.S.market.price[res]];
    const s = vals.length + ':' + vals.at(-1) + ':' + vals[0];
    if (s === sig) return;
    sig = s;
    const min = Math.min(...vals, MARKET.base[res]), max = Math.max(...vals, MARKET.base[res]), span = max - min || 1;
    range = [min, max];
    const y = v => (85 - (v - min) / span * 80).toFixed(1);
    line.setAttribute('points', vals.map((v, i) => `${(i / Math.max(1, vals.length - 1) * 300).toFixed(1)},${y(v)}`).join(' '));
    base.setAttribute('d', `M0 ${y(MARKET.base[res])}H300`);
  });
  return h('figure', {}, svg, h('figcaption', { class: 'muted small' }, 'Low ', b.text('span', '', () => range[0].toFixed(2)), ', high ', b.text('span', '', () => range[1].toFixed(2)), '. Dashed line: usual price.'));
}

function goodSheet(res) {
  open({ id: 'good:' + res, title: cap1(res), tall: true }, (body, b) => {
    const s = stepper(b, { label: 'amount of ' + res, value: 100, max: () => most(n => !whyNot('trade', { res, n, side: 'sell' })) });
    const q = side => (s.get() ? market.quote(G.S, G.me, res, s.get(), side) : null);
    const args = side => ({ res, n: s.get(), side });
    const why = side => () => (s.get() ? whyNot('trade', args(side)) : 'Enter a number above zero.');
    body.append(chart(b, res), facts(b, [['Price now', () => G.S.market.price[res].toFixed(2) + ' gold'], ['You hold', () => num(me().res[res])]]), s.el,
      facts(b, [
        ['Buying costs', () => (q('buy') ? num(q('buy').total) + ' gold' : '-')],
        ['Selling brings', () => (q('sell') ? num(q('sell').total) + ' gold' : '-')],
        ['Fee', () => (q('buy') ? `${num(q('buy').fee)} to buy, ${num(q('sell').fee)} to sell` : '-')],
      ]),
      btn(b, 'Buy', { cls: 'primary', why: why('buy'), onTap: () => order('trade', args('buy'), 'coin') }),
      btn(b, 'Sell', { why: why('sell'), onTap: () => order('trade', args('sell'), 'coin') }),
      h('p', { class: 'muted small' }, 'Max fills in the most you can sell.'));
  });
}

function loanSheet() {
  open({ id: 'loans', title: 'Loans', tall: true }, (body, b) => {
    const s = stepper(b, { label: 'gold to borrow', value: 500, max: () => market.loanLimit(G.S, G.me) });
    const r = stepper(b, { label: 'gold to repay', value: 100, max: () => Math.min(market.owed(G.S, G.me), Math.floor(me().res.gold)) });
    const amt = x => ({ amt: x.get() });
    body.append(
      facts(b, [['Debt', () => (me().debt ? num(market.owed(G.S, G.me)) + ' gold' : 'None')], ['Interest an hour', () => { const i = market.interest(G.S, G.me); return (i < 10 && i % 1 ? i.toFixed(1) : num(i)) + ' gold'; }], ['You can borrow', () => num(market.loanLimit(G.S, G.me))], ['Interest a day', () => (me().debt ? (me().debt.rate * 100).toFixed(1) + '%' : '-')]]),
      h('h3', {}, 'Borrow'), s.el,
      btn(b, 'Borrow', { cls: 'primary', why: () => (s.get() ? whyNot('loan', amt(s)) : 'Enter a number above zero.'), onTap: () => order('loan', amt(s), 'coin') }),
      h('h3', {}, 'Repay'), r.el,
      btn(b, 'Repay', { why: () => (r.get() ? whyNot('repay', amt(r)) : 'Enter a number above zero.'), onTap: () => order('repay', amt(r), 'coin') }));
  });
}

// asks the sim what each next level would add, then ranks by hours to pay it back at market prices
function best() {
  const price = r => (r === 'gold' ? 1 : G.S.market.price[r] ?? (r === 'manpower' ? 4 : 10));
  const worth = o => RES.reduce((s, r) => s + (o[r] || 0) * price(r), 0);
  const out = [];
  for (const pid of myProvs()) {
    const p = G.S.prov[pid], before = worth(economy.output(G.S, pid).res);
    for (const id in BUILDINGS) {
      if (p.b[id] >= MAX_LEVEL || p.q.some(x => x.b === id) || (BUILDINGS[id].coastal && !P[pid].coast)) continue;
      p.b[id]++;
      const gain = worth(economy.output(G.S, pid).res) - before;
      p.b[id]--;
      if (gain <= 0.01) continue;
      const cost = build.cost(G.S, G.me, 'build', id, p.b[id] + 1);
      out.push({ pid, id, lvl: p.b[id] + 1, cost, hours: worth(cost) / gain });
    }
  }
  return out.sort((a, b) => a.hours - b.hours).slice(0, 8);
}

function investSheet() {
  open({ id: 'invest', title: 'Best next investments', tall: true }, (body, b) => {
    const list = best();
    body.append(list.length ? rows(list.map(x => row(b, {
      title: `${BUILDINGS[x.id].name} ${x.lvl} in ${pname(x.pid)}`,
      sub: `${costText(x.cost)}. Pays back in about ${Math.ceil(x.hours)} hours.`,
      onTap: () => showOnMap(x.pid),
    }))) : h('p', { class: 'empty' }, 'No building would raise your output right now.'));
  });
}
