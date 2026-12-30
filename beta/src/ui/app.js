import { loadMap } from '../map/data.js';
import { loadWorld } from '../sim/world.js';
import * as store from '../core/save.js';
import { h } from './dom.js';
import { initSheets, closeAll, toast } from './sheets.js';
import { initFeel, sound } from './feel.js';
import { menu } from './menu.js';
import { startGame, stopGame, saveNow, rescue } from './game.js';
import { initUpdates } from './update.js';

const DEFAULTS = { text: 1, motion: false, fx: true, autosave: true, pause: true, sound: true, vol: 0.6, guide: false };
export const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem('doomination-beta-settings')) || {}); } catch { /* keep defaults */ }

export function applySettings() {
  try { localStorage.setItem('doomination-beta-settings', JSON.stringify(settings)); } catch { /* private mode */ }
  document.documentElement.style.fontSize = 16 * settings.text + 'px';
  document.body.classList.toggle('reduce', settings.motion);
  document.body.classList.toggle('nofx', !settings.fx);
  sound.on = settings.sound;
  sound.vol = settings.vol;
}

export const local = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* full or private */ } },
};

export const screen = () => document.getElementById('screen');

export function showMenu() {
  saveNow();
  stopGame();
  closeAll();
  local.set('doomination-beta-open', null);
  menu();
}

export function play(S, slot, opts) {
  closeAll();
  screen().replaceChildren();
  local.set('doomination-beta-open', slot);
  local.set('doomination-beta-last', slot);
  startGame(S, slot, opts);
}

// a save from the list, or the newer copy written as the page went away
export async function loadSlot(slot) {
  let S = null, why = null;
  try { S = await store.load(slot); } catch (e) { why = e; }
  const r = rescue.read(slot);
  if (r && (!S || r.t > S.t)) S = r;
  if (!S) { toast(why?.message || 'That save could not be read.'); return false; }
  play(S, slot);
  return true;
}

async function boot() {
  applySettings();
  initFeel();
  initSheets(document.getElementById('sheets'));
  addEventListener('error', e => toast('Something went wrong: ' + e.message));
  addEventListener('unhandledrejection', e => toast('Something went wrong: ' + (e.reason?.message || e.reason)));
  screen().replaceChildren(h('div', { class: 'page' }, h('div', { class: 'col' }, h('h1', {}, 'Total Doomination'), h('p', { class: 'tag' }, 'Opening the atlas.'))));
  await Promise.all([loadMap(), loadWorld()]);
  const open = local.get('doomination-beta-open'); // set while a game is on screen, so a reload reopens it
  if (!open || !(await loadSlot(open))) menu();
  initUpdates();
}
boot().catch(e => {
  screen().replaceChildren(h('div', { class: 'page' }, h('div', { class: 'col' }, h('h1', {}, 'Total Doomination'), h('p', {}, 'The game could not start. Reload to try again.'), h('p', { class: 'muted' }, e.message))));
  throw e;
});
