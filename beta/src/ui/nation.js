// Your nation: condition, research, policies, choices, inbox, records and the game menu.
import { markRead, isGuest } from './mp.js';
import * as nationSim from '../sim/nation.js';
import * as research from '../sim/research.js';
import * as events from '../sim/events.js';
import { TECHS, SPECS, POLICIES, GROUPS } from '../core/config.js';
import * as store from '../core/save.js';
import { h } from './dom.js';
import { open, back, confirmSheet, toast, count } from './sheets.js';
import { btn, row, rows, facts, meter, choose, hero } from './widgets.js';
import { G, me, order, whyNot, myProvs, showOnMap, myIncome } from './game.js';
import { flag, pname, costText, living } from './common.js';
import { countrySheet } from './country.js';
import { chronicleSheet, achievementsSheet } from './records.js';
import { settingsSheet, howToSheet } from './prefs.js';
import { exportSheet } from './menu.js';
import { showMenu } from './app.js';
import { num, dur, stamp, cap1, signed, flow } from './fmt.js';

const avg = key => { const p = myProvs(); return p.length ? Math.round(p.reduce((s, id) => s + (G.S.prov[id][key] ?? 0), 0) / p.length) : 0; };

export function nationSheet() {
  open({ id: 'nation', title: 'Your nation', root: true, tall: true }, (body, b) => {
    body.append(
      hero(b, { lead: flag(G.me, true), title: () => me().name, sub: () => `${me().leader}, power ${Math.round(me().pow || 0)} of 100` }),
      h('div', { class: 'stats' }, [
        ['Power in the world', () => ordinal(rank())],
        ['Stability', () => `${avg('stab')}%`],
        ['Mood', () => `${avg('mood')}`],
        ['Gold an hour', () => signed(flow(myIncome().prod.gold, myIncome().upkeep.gold)[2])],
      ].map(([label, fn]) => h('div', {}, b.text('b', '', fn), h('small', {}, label)))),
      rows(
        row(b, { title: 'Choices waiting', sub: () => (choices().length ? choices()[0].title : 'Nothing needs you'), onTap: decisionSheet }),
        row(b, { title: 'Research', sub: () => (me().rs ? `${TECHS[me().rs.id].name}, ${dur(me().rs.done - G.S.t)} left` : 'Nothing being researched'), onTap: researchSheet }),
        row(b, { title: 'Policies and groups', sub: () => me().policies.map(p => POLICIES[p].name).join(', ') || 'No policies', onTap: policySheet }),
        row(b, { title: 'Specialisation', sub: () => SPECS[me().spec]?.name || 'None chosen', onTap: specSheet }),
        row(b, { title: 'Country page', sub: 'How the world sees you', onTap: () => countrySheet(G.me) }),
        row(b, { title: 'Inbox', sub: () => `${me().inbox.filter(m => !m.read).length} unread`, onTap: inboxSheet }),
        row(b, { title: 'Chronicle', sub: 'The story so far', onTap: chronicleSheet }),
        row(b, { title: 'Home security and climate', sub: 'Spy hunting and clean industry', onTap: homeSheet }),
        row(b, { title: 'Achievements', sub: () => `${Object.keys(me().ach).length} earned`, onTap: achievementsSheet }),
        row(b, { title: 'All figures', sub: 'Government, reputation, weariness, food', onTap: figuresSheet }),
        row(b, { title: 'Game', sub: 'Save, settings, help, main menu', onTap: gameSheet })));
  });
}

const CHAOS = [{ value: 'calm', title: 'Calm', sub: 'Fewer surprises' }, { value: 'normal', title: 'Normal', sub: 'A lively world' }, { value: 'wild', title: 'Wild', sub: 'Something is always on fire' }];
function homeSheet() {
  open({ id: 'home', title: 'Home security and climate' }, (body, b) => {
    body.append(rows(
      row(b, { title: 'Counter intelligence', sub: () => whyNot('counterIntel') || `Level ${me().counter || 0}. Tap to raise it.`, onTap: () => order('counterIntel') }),
      row(b, { title: 'Clean industry', sub: () => whyNot('cleanIndustry', { on: !me().clean }) || 'Less smog, a little less output', trail: () => (me().clean ? 'On' : 'Off'), onTap: () => order('cleanIndustry', { on: !me().clean }) })),
    facts(b, [['World climate strain', () => String(Math.round(G.S.climate || 0))]]));
  });
}

const rank = () => living().filter(id => (G.S.nat[id].pow || 0) > (me().pow || 0)).length + 1;
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
function figuresSheet() {
  open({ id: 'figures', title: 'All figures', tall: true }, (body, b) => {
    body.append(facts(b, [
      ['Government', () => cap1(me().gov || '')],
      ['Power', () => `${Math.round(me().pow || 0)} of 100`],
      ['Provinces', () => String(myProvs().length)],
      ['War weariness', () => `${Math.round(me().weary || 0)} of 100`],
      ['How feared you are', () => `${Math.round(me().threat || 0)} of 100`],
      ['Reputation', () => `${Math.round(me().rep)} of 100`],
      ['Score', () => num(nationSim.score(G.S, G.me))],
      ['Food', () => (me().famine ? 'Famine' : 'Fed')],
    ]));
  });
}

function gameSheet() {
  open({ id: 'gamemenu', title: 'Game' }, (body, b) => {
    body.append(rows(
      row(b, { title: 'Save a copy', sub: 'Keeps this moment as its own save', onTap: () => isGuest() ? toast('Only the host can save.') : store.save('g-' + Date.now().toString(36), G.S).then(() => toast('Saved a copy.'), e => toast(e.message)) }),
      row(b, { title: 'Export save', onTap: () => exportSheet(G.S) }),
      row(b, { title: 'Chaos', trail: () => CHAOS.find(c => c.value === G.S.chaos)?.title || 'Normal', onTap: () => choose('Chaos', CHAOS, G.S.chaos, level => order('setChaos', { level })) }),
      row(b, { title: 'Settings', onTap: settingsSheet }),
      row(b, { title: 'How to play', onTap: howToSheet })),
    h('div', { class: 'apart' }, btn(b, 'Main menu', { onTap: showMenu })));
  });
}

// decisions of state (nation.js) and event choice cards (events.js) in one shape
function choices() {
  const out = [];
  const d = nationSim.decisionView(G.S, G.me);
  if (d) out.push({ ...d, key: 'd' + d.id + d.until, pick: i => order('decide', { choice: i }) });
  for (const e of events.pendingFor(G.S, G.me) || []) out.push({
    ...e, key: 'e' + e.id,
    pick: i => order('eventChoice', { id: e.id, choice: e.choices[i].id }),
  });
  return out;
}

export function decisionSheet() {
  open({ id: 'decision', title: 'Choices', tall: true }, (body, b) => {
    const el = h('div');
    b.list(el, choices, c => c.key, (get, cb) => h('article', { class: 'card' },
      h('h2', {}, get().title || get().name),
      h('p', {}, get().text),
      cb.text('p', 'muted small', () => (get().until ? `Answer within ${dur(get().until - G.S.t)}` : '')),
      get().pid ? h('div', { class: 'rows' }, row(cb, { title: pname(get().pid), sub: 'Show on the map', onTap: () => showOnMap(get().pid) })) : null,
      h('div', { class: 'rows' }, (get().choices || []).map((c, i) => {
        const why = () => get().choices[i]?.why || null;
        const line = row(cb, { title: c.label, sub: () => why() || c.hint || c.text || '', onTap: () => { if (why()) toast(why()); else get().pick(i); } });
        cb.attr(line, 'aria-disabled', () => (why() ? 'true' : null));
        return line;
      }))), 'Nothing needs your answer.');
    body.append(el);
  });
}

function researchSheet() {
  open({ id: 'research', title: 'Research', tall: true }, (body, b) => {
    const doing = () => me().rs;
    const current = h('div', {},
      b.text('p', 'head', () => (doing() ? `${TECHS[doing().id].name}: ${dur(doing().done - G.S.t)} left` : '')),
      meter(b, () => (doing() ? (G.S.t - doing().start) / (doing().done - doing().start) : 0)),
      btn(b, () => `Speed up for ${research.speedCost(G.S, G.me)} influence`, { cls: 'primary', why: () => whyNot('speedResearch'), onTap: () => order('speedResearch') }),
      h('div', { class: 'rows' }, row(b, { title: 'Cancel this research', onTap: () => confirmSheet('Cancel research?', 'Time already spent is lost.', 'Cancel research', () => order('cancelResearch')) })));
    body.append(b.show(current, () => !!doing()),
      b.text('p', 'muted', () => (me().rq ? `Next: ${TECHS[me().rq].name}` : '')),
      b.text('p', 'muted small', () => `Your best Research Centre is level ${research.researchLevel(G.S, G.me)}.`));
    const levels = [...new Set(Object.values(TECHS).map(t => t.research))].sort((a, c) => a - c);
    body.append(b.text('p', 'muted small', () => `${me().techs.length} of ${Object.keys(TECHS).length} technologies done.`), meter(b, () => me().techs.length / Object.keys(TECHS).length));
    for (const lvl of levels) body.append(h('h3', {}, `Research Centre level ${lvl}`), rows(Object.entries(TECHS).filter(([, t]) => t.research === lvl).map(([id, t]) => row(b, {
      title: t.name, sub: () => `${t.text}. ${dur(research.researchMinutes(G.S, G.me, id))}${t.needs && !me().techs.includes(id) ? `, after ${t.needs.map(n => TECHS[n].name).join(' and ')}` : ''}`,
      trail: () => (me().techs.includes(id) ? 'Done' : doing()?.id === id ? 'Under way' : me().rq === id ? 'Next' : whyNot('research', { id }) ? '' : 'Ready'),
      onTap: () => techSheet(id),
    }))));
  });
}

function techSheet(id) {
  const t = TECHS[id];
  open({ id: 'tech:' + id, title: t.name }, (body, b) => {
    body.append(h('p', {}, t.text), facts(b, [
      ['Cost', costText(t.cost)],
      ['Time', () => dur(research.researchMinutes(G.S, G.me, id))],
      t.needs ? ['Needs', t.needs.map(n => TECHS[n].name).join(', ')] : null,
      t.pick ? ['Choice', `Only one ${t.pick} technology`] : null,
    ]), btn(b, 'Research', { cls: 'primary', why: () => whyNot('research', { id }), onTap: () => order('research', { id }) }));
  });
}

function policySheet() {
  open({ id: 'policies', title: 'Policies', tall: true }, (body, b) => {
    const on = id => me().policies.includes(id);
    body.append(
      b.text('p', 'muted', () => `${me().policies.length} of ${nationSim.maxPolicies(G.S, G.me)} in force. Changing one costs ${nationSim.COSTS.policy.influence} influence.`),
      rows(Object.entries(POLICIES).sort(([x], [y]) => on(y) - on(x)).map(([id, p]) => {
        const args = () => ({ id, on: !on(id) });
        const el = row(b, { title: p.name, sub: () => (whyNot('policy', args()) && !on(id) ? `${p.text}. ${whyNot('policy', args())}` : p.text), trail: () => (on(id) ? 'On' : 'Off'), onTap: () => order('policy', args()) });
        return b.attr(el, 'aria-pressed', () => String(on(id)));
      })),
      h('h3', {}, 'How the groups feel'),
      ...Object.entries(GROUPS).flatMap(([k, name]) => [b.text('p', 'small', () => `${name}: ${Math.round(me().groups[k])}`), meter(b, () => me().groups[k] / 100)]));
  });
}

function specSheet() {
  open({ id: 'spec', title: 'Specialisation', tall: true }, (body, b) => {
    body.append(h('p', { class: 'muted' }, 'A lasting strength for your nation.'), rows(Object.entries(SPECS).map(([id, s]) => {
      const el = row(b, {
        title: s.name, sub: () => (me().spec === id ? s.text : whyNot('setSpec', { id }) ? `${s.text}. ${whyNot('setSpec', { id })}` : s.text),
        trail: () => (me().spec === id ? 'Chosen' : ''),
        onTap: () => (whyNot('setSpec', { id }) ? toast(whyNot('setSpec', { id })) : confirmSheet(`Become ${s.name}?`, s.text, 'Choose it', () => order('setSpec', { id }))),
      });
      return b.attr(el, 'aria-pressed', () => String(me().spec === id));
    })));
  });
}

export function inboxSheet() {
  open({ id: 'inbox', title: 'Inbox', tall: true, root: count() === 0 }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => [...me().inbox].reverse(), m => m.id, (get, cb) => {
      const m = get();
      const line = row(cb, { title: m.text, sub: stamp(m.t) + (m.read ? '' : ', new'), onTap: m.pid ? () => showOnMap(m.pid) : m.kind === 'decision' ? decisionSheet : undefined });
      return line;
    }, 'No messages yet. Enjoy the quiet.');
    body.append(el);
    b.on(() => { markRead(); for (const m of me().inbox) m.read = true; });
  });
}
