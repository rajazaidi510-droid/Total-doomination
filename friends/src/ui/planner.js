// Attack and move planner: route, time and the sim's own forecast with its named factors.
import * as paths from '../sim/paths.js';
import * as battle from '../sim/battle.js';
import * as air from '../sim/air.js';
import { UNITS } from '../core/config.js';
import { P } from '../map/data.js';
import { h } from './dom.js';
import { open, closeAll } from './sheets.js';
import { btn, row, rows, stepper, facts, meter } from './widgets.js';
import { G, order, whyNot, myProvs, pickOnMap } from './game.js';
import { nname, flag, pname, seen, unitsText } from './common.js';
import { hostile } from './dialogs.js';
import { dur, signed } from './fmt.js';

const have = pid => Object.keys(UNITS).filter(k => G.S.prov[pid].units[k] > 0);

function pickProvince(id, title, pids, sub, onPick, empty) {
  open({ id, title, tall: true }, (body, b) => {
    const q = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search provinces' });
    const list = rows(pids.map(pid => {
      const own = G.S.prov[pid].own, el = row(b, { lead: own ? flag(own) : null, title: pname(pid), sub: () => sub(pid), onTap: () => onPick(pid) });
      el.dataset.q = (pname(pid) + ' ' + nname(own)).toLowerCase();
      return el;
    }));
    q.addEventListener('input', () => { const s = q.value.trim().toLowerCase(); for (const el of list.children) el.hidden = !el.dataset.q.includes(s); });
    body.append(pids.length ? h('div', {}, q, list) : h('p', { class: 'empty' }, empty));
  });
}

// never 100 or 0: war is not that tidy
const odds = v => (v > 0.99 ? 'over 99%' : v < 0.01 ? 'under 1%' : Math.round(v * 100) + '%');
const chanceText = f => (f.chanceLow != null && odds(f.chanceLow) !== odds(f.chanceHigh) ? `${odds(f.chanceLow)} to ${odds(f.chanceHigh)}` : odds(f.chance));

export function planSheet({ from, to, ally }) {
  if (from && to) return orderSheet(from, to, ally);
  if (from) {
    const reach = kind => paths.reachable(G.S, G.me, from, kind);
    // neighbours you are at peace with are listed too: the next screen offers to declare war
    const next = ally ? [] : [...(P[from].land || []), ...(P[from].sea || []).map(x => x[0])].filter(p => G.S.prov[p]?.own);
    const pids = [...new Set([...reach('move'), ...(ally ? [] : reach('attack')), ...next])]
      .filter(p => p !== from && (!ally || (G.S.prov[p].own && G.S.prov[p].own !== G.me)))
      ;
    const near = new Set(next), war = new Set(G.S.wars.flatMap(w => (w.a === G.me ? [w.b] : w.b === G.me ? [w.a] : [])));
    const rank = p => (war.has(G.S.prov[p].own) ? 0 : G.S.prov[p].own === G.me ? 1 : near.has(p) ? 2 : 3);
    const far = p => (P[p].x - P[from].x) ** 2 + (P[p].y - P[from].y) ** 2;
    pids.sort((x, y) => rank(x) - rank(y) || far(x) - far(y));
    const list = () => pickProvince('to:' + from, 'Where to from ' + pname(from), pids, p => nname(G.S.prov[p].own), p => orderSheet(from, p, ally), 'Nowhere is in reach from here.');
    return pids.length ? pickOnMap(`Tap where to go from ${pname(from)}.`, pids, p => orderSheet(from, p, ally), list) : list();
  }
  const pids = myProvs().filter(p => have(p).length && paths.route(G.S, G.me, p, to, { units: G.S.prov[p].units, kind: 'attack' }));
  pickProvince('from:' + to, 'Attack ' + pname(to) + ' from', pids, p => unitsText(G.S.prov[p].units), p => orderSheet(p, to), 'None of your provinces with troops can reach it. You may need a fleet or a way through.');
}

function chooseUnits(b, from, start, changed) {
  const picks = {};
  const el = h('div', {}, have(from).map(u => {
    const s = stepper(b, { label: UNITS[u].name, value: start(u), max: () => G.S.prov[from].units[u], onInput: changed });
    picks[u] = s;
    return h('div', {}, b.text('p', '', () => `${UNITS[u].name}, ${G.S.prov[from].units[u]} here`), s.el);
  }));
  return { el, units: () => Object.fromEntries(Object.entries(picks).map(([u, s]) => [u, s.get()]).filter(([, n]) => n > 0)) };
}

function orderSheet(from, to, ally) {
  open({ id: `order:${from}:${to}`, title: `${pname(from)} to ${pname(to)}`, tall: true }, (body, b) => {
    const owner = G.S.prov[to].own, kind = ally ? 'sendAlly' : owner === G.me ? 'move' : 'attack';
    let cache = null, at = 0;
    const picks = chooseUnits(b, from, u => (kind === 'attack' ? G.S.prov[from].units[u] : 0), () => { at = 0; });
    const args = () => ({ from, to, units: picks.units() });
    // the forecast runs the real battle, so it is worked out at most every two seconds
    const plan = () => {
      const now = performance.now();
      if (cache && now - at < 2000) return cache;
      at = now;
      const units = picks.units(), any = Object.keys(units).length > 0;
      const route = paths.route(G.S, G.me, from, to, { units, kind: kind === 'attack' ? 'attack' : 'move' });
      return (cache = { any, route, f: any && kind === 'attack' && route && !route.why ? battle.forecast(G.S, G.me, args()) : null });
    };
    const chance = b.show(h('div', {},
      b.text('p', 'head', () => (plan().f ? `Chance to win: ${chanceText(plan().f)}` : '')),
      b.text('p', 'muted small', () => (plan().f?.chanceHigh - plan().f?.chanceLow > 0.5 ? 'You cannot see them well. A spy or a border post would narrow this.' : '')),
      meter(b, () => plan().f?.chance ?? 0)), () => !!plan().f);
    const factors = h('ul', { class: 'plain' });
    b.list(factors, () => plan().f?.factors || [], f => f.name || f.text, (get, cb) => h('li', {},
      h('span', {}, get().name || get().text),
      cb.text('span', '', () => { const f = get(); return f.mult != null ? 'x' + +f.mult.toFixed(2) : f.add != null ? signed(f.add) : f.value ?? ''; })));
    const act = () => order(kind, args(), 'march').ok && closeAll();
    const why = () => (plan().any ? whyNot(kind, args()) : 'Choose at least one unit.');
    const needWar = () => kind === 'attack' && !!owner && !G.S.wars.some(w => (w.a === G.me && w.b === owner) || (w.b === G.me && w.a === owner));
    const info = facts(b, [
      ['Route', () => plan().route?.path?.map(pname).join(', ') || plan().route?.why || 'No way through'],
      ['Time', () => (plan().route?.min != null ? dur(plan().route.min) : '-')],
      ['Likely losses', () => (plan().f ? `${Math.round(plan().f.lossLow)} to ${Math.round(plan().f.lossHigh)}` : '-')],
    ]);
    const sea = b.show(b.text('p', 'muted small', () => { const r = plan().route; return r?.sea ? `${r.landing ? 'Sea landing' : 'By sea'}. Fleets needed: ${r.fleetsNeeded || 0}.` : ''; }), () => !!plan().route?.sea);
    body.append(
      h('p', { class: 'muted' }, owner === G.me ? 'Your land.' : `${nname(owner)}. Defenders: ${seen(to)}.`),
      h('h3', {}, 'Troops to send'), picks.el,
      info, sea,
      h('h3', {}, 'What decides it'), factors,
      h('div', { class: 'foot' }, chance,
        b.show(btn(b, 'Declare war first', { cls: 'danger', onTap: () => hostile('declareWar', { nid: owner }, `Declare war on ${nname(owner)}`) }), needWar),
        btn(b, kind === 'attack' ? 'Attack' : kind === 'move' ? 'March' : 'Send troops', { cls: 'primary', why, onTap: act })));
  });
}

export function strikeSheet(to) {
  const pids = myProvs().filter(p => ['air', 'drone', 'transport'].some(u => G.S.prov[p].units[u] > 0));
  pickProvince('strikefrom:' + to, 'Fly to ' + pname(to) + ' from', pids, p => unitsText(G.S.prov[p].units), from => {
    open({ id: `strike:${from}:${to}`, title: `${pname(from)} to ${pname(to)}`, tall: true }, (body, b) => {
      const picks = chooseUnits(b, from, u => (u === 'air' || u === 'drone' ? G.S.prov[from].units[u] : 0));
      const args = () => ({ from, to, units: picks.units() });
      const fc = () => (whyNot('strike', args()) ? null : air.strikeForecast(G.S, G.me, args()));
      const result = facts(b, [
        ['Expected to destroy', () => (fc() ? `${fc().killLow} to ${fc().killHigh} units` : '-')],
        ['Likely losses', () => (fc() ? `${fc().lossLow} to ${fc().lossHigh}` : '-')],
      ]);
      const land = () => (whyNot('airborne', args()) ? null : battle.forecast(G.S, G.me, { ...args(), airborne: true }));
      body.append(picks.el, result,
        btn(b, 'Order the air strike', { cls: 'primary', why: () => whyNot('strike', args()), onTap: () => hostile('strike', args(), `Bomb ${pname(to)}`, () => order('strike', args(), 'march').ok && closeAll()) }),
        h('div', { class: 'apart' }, b.show(b.text('p', 'head', () => (land() ? `Chance to win a landing: ${chanceText(land())}` : '')), () => !!land()), btn(b, 'Airborne landing', { why: () => whyNot('airborne', args()), onTap: () => hostile('airborne', args(), `Land in ${pname(to)}`, () => order('airborne', args(), 'march').ok && closeAll()) })));
    });
  }, 'You have no planes or drones yet.');
}
