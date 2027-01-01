// Pick any country on the map, by search or from suggested starts, then name the game.
import { newGame } from '../core/state.js';
import { W } from '../sim/world.js';
import { P } from '../map/data.js';
import { createMap } from '../map/renderer.js';
import { h, Binder } from './dom.js';
import { open, back, closeAll, toast } from './sheets.js';
import { btn, row, rows, choose } from './widgets.js';
import { menu } from './menu.js';
import { play, screen } from './app.js';
import { flagSvg } from './flags.js';
import { ratings } from './extras.js';
import { num, cap1 } from './fmt.js';

const DIFF = [['easy', 'Easy', 'Rivals are slower and gentler'], ['normal', 'Normal', 'A fair fight'], ['hard', 'Hard', 'Richer, sharper rivals'], ['brutal', 'Brutal', 'They do not forgive']];
const LENGTHS = [[30, '30 days'], [90, '90 days'], [0, 'Endless']];
const CHAOS = [['calm', 'Calm', 'Fewer surprises'], ['normal', 'Normal', 'A lively world'], ['wild', 'Wild', 'Something is always on fire']];
const STARTS = [['Superpower', ['USA', 'CHN']], ['Rising power', ['IND', 'BRA', 'TUR', 'IDN']], ['Underdog', ['PAK', 'UKR', 'CUB', 'FJI']]];

let map = null;
export function leavePicker() {
  map?.destroy();
  map = null;
  document.getElementById('map').hidden = true;
}

const nation = id => W.nations[id];
function faces(id) {
  const r = W.rivalries.filter(x => x.a === id || x.b === id).sort((a, b) => b.heat - a.heat)[0];
  if (r) return `${nation(r.a === id ? r.b : r.a).short}: ${r.about}`;
  const c = W.conflicts.find(x => x.a === id || x.b === id);
  return c ? c.about : `${cap1(nation(id).tier)} power, ${num(nation(id).pop)} million people`;
}

export function newGameScreen() {
  closeAll();
  const b = Binder(), seed = Date.now() % 4294967296;
  const preview = newGame({ seed, player: 'USA', difficulty: 'normal' });
  preview.player = null; // nobody is the player yet, so no country takes the player's tone
  let pick = null;
  const canvas = document.getElementById('map');
  canvas.hidden = false;
  document.body.classList.add('nonav');
  const bar = h('div', { class: 'pickbar', hidden: true });
  screen().replaceChildren(
    h('div', { class: 'picktop' },
      h('button', { class: 'btn', style: 'width:auto', onclick: () => { leavePicker(); closeAll(); menu(); } }, 'Back'),
      h('button', { class: 'btn', onclick: searchSheet }, 'Search or suggested starts')),
    bar);
  map = createMap(canvas, { onTap: pid => pid && select(P[pid].c, false) });
  map.setState(preview);

  function select(id, focus = true) {
    pick = id;
    preview.player = id;
    const n = nation(id);
    const pids = Object.keys(preview.prov).filter(p => P[p].c === id);
    map.highlight(pids, '#eae4d4');
    if (focus) map.focus(preview.nat[id].cap || pids[0], 3);
    bar.hidden = false;
    bar.replaceChildren(
      h('div', { class: 'row' }, h('span', { html: flagSvg(preview.nat[id].flag, 'flag', id) }), h('span', { class: 'grow' }, h('span', { class: 't' }, n.name), h('span', { class: 's' }, faces(id)))),
      h('button', { class: 'btn primary', style: 'margin-top:12px', onclick: () => setup(id) }, 'Choose ' + n.short));
  }

  function searchSheet() {
    open({ id: 'search', title: 'Choose a country', tall: true }, (body, sheetB) => {
      const q = h('input', { type: 'search', placeholder: 'Search every country', 'aria-label': 'Search countries', autocomplete: 'off' });
      const item = (id, sub) => row(sheetB, { lead: flagSvg(preview.nat[id].flag, 'flag', id), title: nation(id).name, sub, onTap: () => { back(); select(id); } });
      const starts = h('div', {}, STARTS.flatMap(([label, ids]) => [h('h3', {}, label), rows(ids.filter(nation).map(id => item(id, faces(id))))]));
      const all = preview.order.slice().filter(nation).sort((x, y) => nation(x).name.localeCompare(nation(y).name));
      const found = rows(all.map(id => { const pre = preview.nat[id]; const el = item(id, `${cap1(nation(id).tier)} power. Resources ${pre.resRating || 0}, geography ${pre.geoRating || 0} of 5`); el.dataset.id = id; el.dataset.q = (nation(id).name + ' ' + nation(id).short + ' ' + id).toLowerCase(); return el; }));
      const none = h('p', { class: 'empty', hidden: true }, 'No country by that name.');
      const SORT = [['name', 'By name'], ['resRating', 'Most resources first'], ['geoRating', 'Best geography first']];
      let by = 0;
      const sorter = row(sheetB, { title: 'Order', trail: () => SORT[by][1], onTap: () => {
        by = (by + 1) % SORT.length;
        const key = SORT[by][0], v = el => preview.nat[el.dataset.id][key] || 0;
        found.append(...[...found.children].sort((x, y) => (key === 'name' ? nation(x.dataset.id).name.localeCompare(nation(y.dataset.id).name) : v(y) - v(x))));
        sheetB.run();
      } });
      const everything = h('div', {}, h('h3', {}, 'All countries'), rows(sorter), found, none);
      q.addEventListener('input', () => {
        const s = q.value.trim().toLowerCase();
        starts.hidden = !!s;
        let n = 0;
        for (const el of found.children) { el.hidden = !el.dataset.q.includes(s); n += !el.hidden; }
        none.hidden = n > 0;
      });
      body.append(q, starts, everything);
    });
  }

  function setup(id) {
    const n = nation(id), pre = preview.nat[id];
    const cfg = { name: n.name, leader: '', difficulty: 'normal', maxDays: 90, chaos: 'normal' };
    open({ id: 'setup', title: 'Lead ' + n.short, tall: true }, (body, sb) => {
      const field = (label, key, attrs) => {
        const input = h('input', { type: 'text', maxlength: 60, autocomplete: 'off', ...attrs });
        input.value = cfg[key];
        input.addEventListener('input', () => { cfg[key] = input.value; });
        return h('label', { class: 'field' }, h('span', {}, label), input);
      };
      body.append(
        h('div', { html: flagSvg(pre.flag, 'flag big', id) }),
        h('p', { class: 'muted small' }, faces(id)),
        ratings(pre),
        field('Nation name', 'name'),
        field(n.leaderTitle ? `Your name, ${n.leaderTitle}` : 'Leader name', 'leader', { placeholder: 'Commander' }),
        rows(
          row(sb, { title: 'Difficulty', trail: () => DIFF.find(d => d[0] === cfg.difficulty)[1], onTap: () => choose('Difficulty', DIFF.map(([value, title, sub]) => ({ value, title, sub })), cfg.difficulty, v => { cfg.difficulty = v; }) }),
          row(sb, { title: 'Length', trail: () => LENGTHS.find(d => d[0] === cfg.maxDays)[1], onTap: () => choose('Length', LENGTHS.map(([value, title]) => ({ value, title })), cfg.maxDays, v => { cfg.maxDays = v; }) }),
          row(sb, { title: 'Chaos', trail: () => CHAOS.find(d => d[0] === cfg.chaos)[1], onTap: () => choose('Chaos', CHAOS.map(([value, title, sub]) => ({ value, title, sub })), cfg.chaos, v => { cfg.chaos = v; }) })),
        h('div', { class: 'foot' }, btn(sb, 'Start', { cls: 'primary', onTap: () => {
          let S;
          try {
            S = newGame({ seed, player: id, name: cfg.name.trim() || n.name, leader: cfg.leader.trim() || undefined, difficulty: cfg.difficulty, maxDays: cfg.maxDays, chaos: cfg.chaos });
          } catch (e) { toast('Could not start: ' + e.message); return; }
          leavePicker();
          play(S, 'g-' + Date.now().toString(36), { fresh: true });
        } })));
    });
  }
}
