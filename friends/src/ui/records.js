// Rankings, victory progress, achievements, great projects, news, chronicle and the end of the game.
import * as victory from '../sim/victory.js';
import * as projects from '../sim/projects.js';
import * as economy from '../sim/economy.js';
import * as nationSim from '../sim/nation.js';
import { WIN, H } from '../core/config.js';
import { h } from './dom.js';
import { open, closeAll, toast } from './sheets.js';
import { btn, row, rows, facts, meter } from './widgets.js';
import { G, me, order, whyNot, myProvs, showOnMap, saveNow } from './game.js';
import { nname, flag, living, pname, costText } from './common.js';
import { P } from '../map/data.js';
import { countrySheet } from './country.js';
import { showMenu } from './app.js';
import { num, dur, stamp, day, cap1 } from './fmt.js';

const scores = () => living().map(id => ({ id, v: nationSim.score(G.S, id) })).sort((a, b) => b.v - a.v);
const mapShare = () => myProvs().length / Object.keys(G.S.prov).length;
const gdpShare = () => economy.gdp(G.S, G.me) / (economy.worldGdp(G.S) || 1);

// how far along an ambition is, read straight from the state
function progress(id) {
  const S = G.S, n = me();
  if (id === 'amb:region') {
    const reg = x => P[S.nat[x].cap]?.reg, near = living().filter(x => reg(x) === reg(G.me));
    const rank = near.filter(x => (S.nat[x].pow || 0) > (n.pow || 0)).length + 1;
    return { text: `You are ${rank} of ${near.length} in your region`, part: (near.length - rank) / Math.max(1, near.length - 1) };
  }
  if (id === 'amb:rich') {
    const x = n.mind?.gdp0 ? economy.gdp(S, G.me) / n.mind.gdp0 : 1;
    return { text: `Your economy is ${x.toFixed(2)} times its starting size, 2 needed`, part: x - 1 };
  }
  if (id === 'amb:friends') {
    const most = Math.max(0, ...Object.values(S.blocs).filter(x => x.lead === G.me).map(x => x.members.length));
    return { text: most ? `Your biggest bloc has ${most} of 6` : 'You lead no bloc', part: most / 6 };
  }
  const provs = Object.values(S.disputes || {}).find(d => 'amb:' + d.id === id)?.provs || [];
  const held = provs.filter(p => S.prov[p]?.own === G.me).length;
  return { text: provs.length ? `You hold ${held} of ${provs.length} provinces` : 'Settled by talks or votes', part: held / Math.max(1, provs.length) };
}

export function rankingsSheet() {
  open({ id: 'rank', title: 'Rankings and victory', tall: true }, (body, b) => {
    const goal = (label, share, need) => [b.text('p', 'small', () => `${label}: ${(share() * 100).toFixed(1)}% of ${need * 100}% needed`), meter(b, () => share() / need)];
    let cache = null, at = 0;
    const top = () => {
      if (!cache || performance.now() - at > 3000) {
        at = performance.now();
        const all = scores().map((x, i) => ({ ...x, i }));
        cache = all.slice(0, 10);
        const mine = all.find(x => x.id === G.me);
        if (mine && mine.i >= 10) cache.push(mine);
      }
      return cache;
    };
    const list = h('div', { class: 'rows' });
    b.list(list, top, x => x.id, (get, cb) => row(cb, { lead: flag(get().id), title: () => `${get().i + 1}. ${nname(get().id)}`, sub: () => `${get().id === G.me ? 'That is you. ' : ''}Resources ${G.S.nat[get().id]?.resRating || 0}, geography ${G.S.nat[get().id]?.geoRating || 0} of 5`, trail: () => num(get().v), onTap: () => countrySheet(get().id) }));
    const amb = h('div', { class: 'rows' });
    b.list(amb, () => victory.ambitions(G.S, G.me), a => a.id, (get, cb) => h('div', {},
      row(cb, { title: () => get().text, sub: () => (get().done ? '' : progress(get().id).text), trail: () => (get().done ? 'Done' : '') }),
      meter(cb, () => (get().done ? 1 : progress(get().id).part))));
    body.append(
      b.text('p', 'muted', () => (G.S.maxDays ? `Day ${day(G.S.t)} of ${G.S.maxDays}. Best score wins at the end.` : G.S.humans ? 'No time limit. It ends when one of the players wins, or only one player still has a country.' : 'No time limit.')),
      ...goal('Map you hold', mapShare, WIN.mapShare), ...goal('World wealth you hold', gdpShare, WIN.gdpShare),
      b.text('p', 'brass', () => (G.S.race ? `${nname(G.S.race.who)} is closing on victory. ${dur(G.S.race.startT + G.S.race.needT - G.S.t)} left to stop it.` : '')),
      b.text('p', 'brass', () => (G.S.project ? `The Meridian Project: ${nname(G.S.project.nid)}, ${dur(G.S.project.startT + WIN.projectH * H - G.S.t)} left.` : '')),
      h('h3', {}, 'Your ambitions'), amb,
      h('h3', {}, 'Score'), list,
      h('h3', {}, 'The Meridian Project'), h('p', { class: 'muted small' }, `Research it, then start it in a strong province and hold it for ${WIN.projectH} hours. Cost: ${costText(WIN.project.cost)}.`),
      rows(row(b, { title: 'Start the project', sub: () => (me().techs.includes('project') ? 'Choose the province' : 'Research The Meridian Project first'), onTap: startProjectSheet })));
  });
}

function startProjectSheet() {
  open({ id: 'startproj', title: 'Start the project', tall: true }, (body, b) => {
    body.append(rows(myProvs().map(pid => row(b, { title: pname(pid), sub: () => whyNot('startProject', { pid }) || 'Ready', onTap: () => order('startProject', { pid }) }))));
  });
}

export function achievementsSheet() {
  open({ id: 'ach', title: 'Achievements', tall: true }, (body, b) => {
    body.append(b.text('p', 'muted', () => `${Object.keys(victory.ACHIEVEMENTS).filter(k => me().ach[k]).length} of ${Object.keys(victory.ACHIEVEMENTS).length} earned`), rows(Object.entries(victory.ACHIEVEMENTS).sort(([x], [y]) => !!me().ach[y] - !!me().ach[x]).map(([k, [name, text]]) => row(b, { title: name, sub: text, trail: () => (me().ach[k] ? 'Earned' : 'Not yet') }))));
  });
}

export function projectsSheet() {
  open({ id: 'projects', title: 'Great projects', tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => projects.projectList(G.S, G.me) || [], p => p.id, (get, cb) => row(cb, {
      title: () => get().name, sub: () => get().text || get().desc || '', trail: () => projectState(get()), onTap: () => projectSheet(get().id),
    }), 'No projects are open yet.');
    body.append(el);
  });
}
const projectState = p => ({ done: 'Done', running: `Under way, ${p.pct}%`, taken: 'Taken', locked: '', open: 'Ready' })[p.state] ?? '';

function projectSheet(id) {
  const find = () => (projects.projectList(G.S, G.me) || []).find(p => p.id === id);
  open({ id: 'project:' + id, title: find()?.name || 'Project' }, (body, b) => {
    const p = find();
    body.append(h('p', {}, p.text || p.desc || ''), facts(b, [
      p.cost ? ['Cost', () => costText(find()?.cost)] : null,
      ['State', () => String(projectState(find() || p))],
    ]));
    const act = (name, title, hint) => row(b, { title, sub: () => whyNot(name, { id }) || hint, onTap: () => order(name, { id }) });
    body.append(rows(
      b.show(act('beginProject', 'Begin project', 'Pay the cost and start work'), () => ['open', 'locked'].includes(find()?.state)),
      b.show(act('cancelProject', 'Cancel project', 'Half the cost comes back'), () => !whyNot('cancelProject', { id }))));
  });
}

export function newsSheet() {
  open({ id: 'news', title: 'News', tall: true }, (body, b) => {
    let all = false;
    const near = n => !n.nids || n.nids.includes(G.me) || n.nids.some(id => ['super', 'great'].includes(G.S.nat[id]?.tier) || G.S.rel?.[id < G.me ? `${id}|${G.me}` : `${G.me}|${id}`]);
    const el = h('div', { class: 'rows' });
    b.list(el, () => G.S.news.filter(n => all || near(n)).slice(-60).reverse(), n => n.t + n.text, (get, cb) => row(cb, { title: get().text, sub: stamp(get().t), onTap: get().pid ? () => showOnMap(get().pid) : undefined }), 'Nothing has happened yet.');
    body.append(rows(row(b, { title: 'News from', trail: () => (all ? 'The whole world' : 'What concerns you'), onTap: () => { all = !all; b.run(); } })), el);
  });
}

export function chronicleSheet() {
  open({ id: 'chron', title: 'Chronicle', tall: true }, (body, b) => {
    const el = h('div', { class: 'rows' });
    b.list(el, () => [...(G.S.chron || [])].reverse(), c => c.t + (c.text || ''), (get, cb) => row(cb, { title: get().text, sub: stamp(get().t), onTap: get().pid ? () => showOnMap(get().pid) : undefined }), 'History has not started yet.');
    body.append(el);
  });
}

const HOW = { map: 'held half the map', gdp: 'held the world’s wealth', project: 'completed the Meridian Project', last: 'is the last nation standing', rivals: 'outlived every other player', score: 'had the best score when time ran out', diplomacy: 'leads half the world’s power' };
export function endSheet() {
  open({ id: 'end', title: G.S.over?.winner === G.me ? 'Victory. Total Doomination.' : 'The game is over', tall: true, root: true }, (body, b) => {
    const { winner, how } = G.S.over, st = me().st;
    body.append(
      h('p', { class: 'head' }, how === 'defeat' || !winner ? `${me().name} is no more. The world carries on, rudely.` : `${nname(winner)} ${HOW[how] || 'won'}.`),
      facts(b, [
        ['Lasted', dur(G.S.over.t ?? G.S.t)],
        ['Provinces', String(myProvs().length)],
        ['Score', num(nationSim.score(G.S, G.me))],
        ['Battles won', String(st.battlesWon)], ['Battles lost', String(st.battlesLost)],
        ['Provinces taken', String(st.captured)], ['Provinces lost', String(st.lost)],
        ['Enemy troops destroyed', num(st.killed)], ['Your dead', num(st.casualties)],
        ['Achievements', String(Object.keys(me().ach).length)],
      ]),
      ...(victory.canCarryOn(G.S) ? [btn(b, 'Keep playing', { cls: 'primary', onTap: () => { victory.carryOn(G.S); closeAll(); saveNow(); toast('The game goes on until one player is left.'); } })] : G.S.humans && !G.S.mp ? [h('p', { class: 'muted' }, 'The host can tap Keep playing to go on.')] : []),
      rows(row(b, { title: 'Read the chronicle', onTap: chronicleSheet }), row(b, { title: 'Main menu', onTap: showMenu })));
  });
}
