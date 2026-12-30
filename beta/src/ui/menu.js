import * as store from '../core/save.js';
import { h, Binder } from './dom.js';
import { open, back, toast, confirmSheet } from './sheets.js';
import { btn, rows, row, choose } from './widgets.js';
import { play, loadSlot, local, screen, settings } from './app.js';
import { newGameScreen } from './newgame.js';
import { settingsSheet, howToSheet } from './prefs.js';
import { stamp } from './fmt.js';
import { friendsSheet } from './mp.js';
import { MAP, IDS, shape } from '../map/data.js';
import { W } from '../sim/world.js';
import { flagSvg } from './flags.js';

export async function menu() {
  const b = Binder();
  let saves = [];
  try { saves = await store.listSaves(); } catch { /* storage blocked: the menu still works */ }
  const last = local.get('doomination-beta-last');
  const cont = saves.find(s => s.slot === last) || saves[0];
  document.body.classList.add('nonav');
  const nation = cont && W.nations[cont.player];
  screen().replaceChildren(h('div', { class: 'menu' }, backdrop(), h('div', { class: 'page' }, h('div', { class: 'col' },
    h('h1', {}, 'Total Doomination'),
    h('p', { class: 'muted' }, 'Beta: play with friends'),
    h('p', { class: 'tag' }, 'Every government on Earth, awake and with opinions about you. Please doominate responsibly.'),
    h('div', { class: 'stack' },
      cont ? h('div', { class: 'row' }, nation ? h('span', { html: flagSvg(nation.flag, 'flag', cont.player) }) : null, h('span', { class: 'grow' }, h('span', { class: 't' }, cont.name), h('span', { class: 's' }, `Day ${Math.floor(cont.t / 1440) + 1}, ${when(cont)}`))) : null,
      cont ? btn(b, 'Continue', { cls: 'primary', onTap: () => loadSlot(cont.slot) }) : null,
      btn(b, 'New game', { cls: cont ? '' : 'primary', onTap: newGameScreen }),
      btn(b, 'Play with friends', { onTap: friendsSheet }),
      btn(b, 'Saved games', { onTap: savesSheet })),
    h('div', { class: 'row2' }, btn(b, 'Settings', { cls: 'quiet', onTap: settingsSheet }), btn(b, 'How to play', { cls: 'quiet', onTap: howToSheet }))))));
}

// the world's coastlines, drawn once and left to drift (CSS does the moving)
function backdrop() {
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const height = Math.round(innerHeight * 0.62), k = height / MAP.h * 1.25, dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(MAP.w * k * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${Math.round(MAP.w * k)}px`;
  canvas.style.height = `${height}px`;
  setTimeout(() => {
    const g = canvas.getContext('2d');
    g.scale(k * dpr, k * dpr);
    g.fillStyle = '#34495f';
    g.strokeStyle = '#6b86a3';
    g.lineWidth = 0.6 / k;
    for (const id of IDS) for (const r of shape(id).rings) {
      g.beginPath();
      g.moveTo(r[0], r[1]);
      for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]);
      g.fill();
      g.stroke();
    }
  }, 30);
  return canvas;
}

const saveLine = s => [s.name || s.slot, s.t != null ? stamp(s.t) : null].filter(Boolean).join(', ');
const when = s => { const d = s.savedAt || s.at || s.time; return d ? new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''; };

async function savesSheet() {
  let saves = [];
  try { saves = await store.listSaves(); } catch (e) { toast(e.message); }
  open({ id: 'saves', title: 'Saved games', tall: true }, (body, b) => {
    body.append(
      saves.length ? rows(saves.map(s => row(b, { title: saveLine(s), sub: when(s), onTap: () => saveSheet(s) })))
        : h('p', { class: 'empty' }, 'No saved games yet. The world is, for now, safe from you.'),
      h('div', { class: 'apart' }, btn(b, 'Import a save', { onTap: importSheet })));
  });
}

function saveSheet(s) {
  open({ id: 'save:' + s.slot, title: saveLine(s) }, (body, b) => {
    body.append(
      btn(b, 'Load this game', { cls: 'primary', onTap: () => loadSlot(s.slot) }),
      btn(b, 'Export', { onTap: async () => { try { exportSheet(await store.load(s.slot)); } catch (e) { toast(e.message); } } }),
      h('div', { class: 'apart' }, btn(b, 'Delete', { cls: 'danger', onTap: () => confirmSheet('Delete this save?', 'This cannot be undone. ' + saveLine(s) + ' will be gone.', 'Delete', async () => {
        await store.remove(s.slot);
        if (local.get('doomination-beta-last') === s.slot) local.set('doomination-beta-last', null);
        back(); back();
        menu();
      }) })));
  });
}

export function exportSheet(S) {
  const text = store.exportText(S);
  const file = `doomination-${S.player}-day${Math.floor(S.t / 1440) + 1}.txt`;
  open({ id: 'export', title: 'Export save', tall: true }, (body, b) => {
    const area = h('textarea', { readonly: true, 'aria-label': 'Save text' });
    area.value = text;
    body.append(
      h('p', {}, 'Keep this file or text somewhere safe. Import it to carry on, on any device.'),
      btn(b, 'Save as a file', { cls: 'primary', onTap: async () => {
        const f = new File([text], file, { type: 'text/plain' });
        if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
        const a = h('a', { href: URL.createObjectURL(f), download: file });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } }),
      btn(b, 'Copy the text', { onTap: () => navigator.clipboard.writeText(text).then(() => toast('Copied.'), () => { area.select(); toast('Select all and copy.'); }) }),
      area);
  });
}

function importSheet() {
  open({ id: 'import', title: 'Import a save', tall: true }, (body, b) => {
    const area = h('textarea', { 'aria-label': 'Paste save text', placeholder: 'Paste save text here' });
    const file = h('input', { type: 'file', accept: '.txt,.json,text/plain,application/json', class: 'vh' });
    const take = text => {
      let S;
      try { S = store.importText(text); if (S?.ok === false) throw new Error(S.why); S = S?.S || S; } catch (e) { toast(e.message || 'That is not a save.'); return; }
      if (!S?.nat) { toast('That is not an Total Doomination save.'); return; }
      const slot = 'g-' + Date.now().toString(36);
      store.save(slot, S).then(() => play(S, slot), e => toast(e.message));
    };
    file.addEventListener('change', () => {
      file.files[0]?.text().then(take);
      file.value = ''; // so the same file can be picked again
    });
    body.append(
      h('label', { class: 'filebtn' }, 'Choose a file', file),
      h('label', { class: 'field' }, h('span', {}, 'Or paste the text'), area),
      btn(b, 'Import', { cls: 'primary', why: () => (area.value.trim() ? null : 'Paste some text first.'), onTap: () => take(area.value) }));
    area.addEventListener('input', () => b.run());
  });
}
