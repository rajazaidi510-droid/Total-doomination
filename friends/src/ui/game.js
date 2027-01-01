// The game screen: map, resource bar, time, navigation and the clock that drives the sim.
import { step, act, can } from '../core/game.js';
import * as store from '../core/save.js';
import * as economy from '../sim/economy.js';
import * as eventsSim from '../sim/events.js';
import { bidsFor } from '../sim/invest.js';
import { companiesSheet } from './companies.js';
import { createMap } from '../map/renderer.js';
import { RES, SPEEDS, DAY } from '../core/config.js';
import { provsOf } from '../core/state.js';
import { h, Binder } from './dom.js';
import { choose } from './widgets.js';
import { closeAll, toast, top, refreshSheet, onChange, count } from './sheets.js';
import { icon } from './icons.js';
import { play, justPressed } from './feel.js';
import { local, screen, settings, showMenu } from './app.js';
import { short, signed, day, clock, cap1, flow } from './fmt.js';
import { modeSheet, paintMode } from './modes.js';
export { showBloc } from './modes.js';
import { provinceSheet } from './province.js';
import { warSheet } from './war.js';
import { worldSheet } from './world.js';
import { economySheet, resourceSheet } from './economy.js';
import { nationSheet, inboxSheet, decisionSheet } from './nation.js';
import { demandSheet } from './dialogs.js';
import { endSheet } from './records.js';
import * as room from './mp.js';

export const G = { S: null, me: null, slot: null, map: null, speed: 0, last: 4, skip: null, mode: 'political' };
let ver = 0, savedVer = 0, saveLater = 0; // has anything changed since the last save that finished?
let hud = null, raf = 0, prev = 0, acc = 0, uiAt = 0, drawnT = -1, dirty = true, saveAt = 0, seen = null;

export const me = () => G.S.nat[G.me];
// every order the player gives goes through here
export function order(name, args, sfx = 'confirm') {
  if (room.isGuest()) { // the host decides; the answer comes back on its own
    const why = can(G.S, G.me, name, args);
    if (why) { toast(why); play('refuse'); return { ok: false, why }; }
    play(sfx);
    room.sendOrder(name, args);
    return { ok: true, pending: true };
  }
  const r = act(G.S, G.me, name, args);
  if (!r.ok) { toast(r.why); play('refuse'); return r; }
  play(sfx);
  dirty = true;
  ver++;
  // the clock loop sleeps while paused, so an order given then saves itself
  if (settings.autosave) saveLater ||= setTimeout(() => { saveLater = 0; saveNow(); }, 30000);
  refresh();
  return r;
}
export const whyNot = (name, args) => can(G.S, G.me, name, args);
// choose a province by tapping the map, with the reachable ones lit; a list is the other way in
export function pickOnMap(text, pids, onPick, list) {
  closeAll();
  const end = () => { G.pick = null; G.map.highlight([]); bar.remove(); };
  const bar = h('div', { class: 'pickhint' }, h('p', {}, text), h('div', { class: 'row2' },
    h('button', { class: 'btn', onclick: () => { end(); } }, 'Cancel'), h('button', { class: 'btn', onclick: () => { end(); list(); } }, 'Show a list')));
  G.pick = pid => { if (!pids.includes(pid)) return toast('That is out of reach.'); end(); onPick(pid); };
  G.map.highlight(pids);
  screen().append(bar);
}
export const showOnMap = pid => { closeAll(); G.map?.select(pid); G.map?.focus(pid, 4); provinceSheet(pid); };

export function startGame(S, slot, { fresh } = {}) {
  G.S = S; G.me = S.player; G.slot = slot; G.speed = 0; G.skip = null; G.mode = 'political';
  hud = Binder();
  document.body.classList.remove('nonav');
  const canvas = document.getElementById('map');
  canvas.hidden = false;
  build();
  G.map = createMap(canvas, { onTap: pid => {
    if (justPressed()) return; // second tap of a double tap on a close button
    if (G.pick && pid) return G.pick(pid);
    if (pid) { G.map.select(pid); provinceSheet(pid); } else closeAll();
  } });
  G.map.setState(S);
  const cap = me().cap;
  if (cap) G.map.focus(cap, 3);
  seen = events();
  dirty = true; drawnT = -1; prev = performance.now(); acc = 0; saveAt = prev + 120000;
  raf = 0; savedVer = ver;
  if (fresh) saveNow();
  if (!settings.guide) guide();
  room.attach(S);
  if (S.over) endSheet();
}

export function stopGame() {
  room.leave();
  if (!G.S) return;
  cancelAnimationFrame(raf);
  raf = 0;
  clearTimeout(saveLater); saveLater = 0;
  G.map.destroy();
  document.getElementById('map').hidden = true;
  G.S = G.map = G.pick = null;
}

export function setSpeed(i) {
  if (!G.S || G.S.over) return;
  if (room.isGuest()) {
    if (i && G.speed) return toast('The host picks the speed.');
    return room.sendPause(!i);
  }
  i = Math.max(0, Math.min(SPEEDS.length - 1, i));
  if (i === 0 && G.speed) { G.last = G.speed; saveNow(); }
  G.skip = null;
  G.speed = i;
  acc = 0;
  if (i) wake(); else refresh(); // what moved since the last paint shows before the loop sleeps
  hud.run();
}
// The loop runs only while time does: paused costs nothing.
function wake() {
  if (raf || !(G.speed || G.skip) || G.S.over || room.isGuest()) return;
  prev = performance.now();
  raf = requestAnimationFrame(frame);
}
const toggle = () => setSpeed(G.speed || G.skip ? 0 : G.last);

// things worth stopping for: key -> line shown
function events() {
  const S = G.S, out = new Map(), n = me();
  for (const a of Object.values(S.armies)) if (a.own !== G.me && a.kind !== 'return' && S.prov[a.to]?.own === G.me && S.nat[a.own]) out.set('a' + a.id, [`${S.nat[a.own].name} is marching on you.`, 'alarm', true]);
  for (const w of S.wars) if (w.a === G.me || w.b === G.me) out.set('w' + w.id, ['You are at war.', 'alarm', true]);
  for (const d of S.demands || []) if (d.to === G.me && (d.state ?? 'open') === 'open') out.set('d' + d.id, [`${S.nat[d.from]?.name || 'A nation'} has a demand.`, 'alarm', true, () => demandSheet(d.id)]);
  if (n.decision) out.set('c' + n.decision.id + n.decision.until, ['A choice is waiting for you.', 'confirm', true, decisionSheet]);
  for (const e of eventsSim.pendingFor(S, G.me)) out.set('e' + e.id, [e.title, 'alarm', true, decisionSheet]);
  for (const x of bidsFor(S, G.me)) out.set('b' + x.id, [`${x.name} has an offer for you.`, 'coin', false, companiesSheet]);
  for (const o of S.offers) if (o.to === G.me) out.set('o' + o.id, [`${S.nat[o.from]?.name || 'A nation'} made you an offer.`, 'confirm', false]);
  for (const m of n.inbox) out.set('i' + m.id, [m.text, 'confirm', false, inboxSheet]);
  if (S.over) out.set('over', ['The game is over.', 'victory', true, endSheet]);
  return out;
}
// anything Skip should stop on, beyond the above
const progress = () => {
  const n = me();
  let s = n.reports.at(-1)?.id + ':' + n.inbox.at(-1)?.id + ':' + (n.rs?.id || '') + ':';
  for (const a of Object.values(G.S.armies)) if (a.own === G.me) s += a.id;
  let q = 0;
  for (const pid of myProvs()) q += G.S.prov[pid].q.length * 100 + G.S.prov[pid].rq.length;
  return s + ':' + q + ':' + Object.keys(G.S.battles).join();
};
export const myProvs = () => provsOf(G.S, G.me);

export function watch() {
  const now = events();
  let stop = null, line = null;
  for (const [k, v] of now) {
    if (seen.has(k)) continue;
    line = v;
    if (v[2]) stop = v;
  }
  seen = now;
  if (!line) return false;
  const [text, sfx, important, show] = stop || line;
  play(sfx);
  toast(text, show);
  // with friends nothing stops the clock for everyone
  if (important && ((settings.pause && !room.mp.on) || G.S.over)) {
    if (!room.isGuest()) setSpeed(0);
    // the end is never kept back: an open panel used to hide it, and the game looked alive but took no orders
    if (G.S.over) { closeAll(); endSheet(); } else if (show && !count()) show();
  }
  return true;
}

function frame(now) {
  raf = 0;
  const S = G.S, dt = Math.min(now - prev, 250);
  prev = now;
  if (document.hidden) return;
  if (room.held()) acc = 0;
  if (!S.over && (G.speed || G.skip) && !room.held()) {
    if (G.speed) acc = Math.min(acc + dt * SPEEDS[G.speed] / 60000, 12); // never owe more than 12 minutes
    const t0 = performance.now(), from = S.t;
    while ((G.skip || acc >= 1) && !S.over && performance.now() - t0 < 6) {
      step(S);
      acc -= 1;
      if (G.skip && (progress() !== G.skip.sig || S.t - G.skip.t >= DAY)) { G.skip = null; acc = 0; play('confirm'); saveNow(); hud.run(); }
    }
    if (S.t !== from) { dirty = true; ver++; if (watch() && G.skip) { G.skip = null; hud.run(); } }
  }
  const going = !S.over && !!(G.speed || G.skip);
  if (!going || now - uiAt >= 250) refresh();
  if (going) raf ||= requestAnimationFrame(frame);
  if (settings.autosave && now >= saveAt) {
    saveAt = now + 120000;
    (window.requestIdleCallback || setTimeout)(() => saveNow());
  }
}

// a change that came over the network
export function netRefresh() {
  if (!G.S) return;
  dirty = true;
  if (!room.isGuest()) ver++;
  refresh();
  if (seen) watch();
}

export function refresh() {
  if (!G.S) return;
  uiAt = performance.now();
  memo = null;
  hud.run();
  refreshSheet();
  if (dirty || drawnT !== G.S.t) {
    drawnT = G.S.t; dirty = false;
    G.map.setState(G.S);
    paintMode();
  }
}

let memo = null;
export const myIncome = () => (memo ||= economy.income(G.S, G.me));

export async function saveNow() {
  if (!G.S || room.isGuest()) return;
  const v = ver;
  try { await store.save(G.slot, G.S); savedVer = v; } catch (e) { toast('Could not save: ' + e.message); }
}

// written synchronously as the page goes away, so a reload comes back where it was
export const rescue = {
  write() {
    if (!G.S || room.isGuest()) return;
    try { local.set('doomination-beta-rescue', JSON.stringify({ slot: G.slot, data: store.exportText(G.S) })); } catch { /* too big: the autosave still stands */ }
  },
  read(slot) {
    try {
      const r = JSON.parse(local.get('doomination-beta-rescue'));
      if (r?.slot !== slot) return null;
      const S = store.importText(r.data);
      return S?.nat ? S : null;
    } catch { return null; }
  },
};
function leaving() {
  if (!G.S) return;
  const changed = ver !== savedVer; // read first: pausing starts a save that may not finish in time
  if (room.isGuest()) return;
  setSpeed(0);
  room.hidden();
  if (changed) rescue.write();
  saveNow();
}
addEventListener('pagehide', leaving);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leaving();
  else prev = performance.now();
});
addEventListener('keydown', e => {
  if (!G.S || e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
  else if (e.key >= '1' && e.key <= '5') setSpeed(+e.key);
});

const NAV = [['war', 'War', warSheet], ['world', 'World', worldSheet], ['economy', 'Economy', economySheet], ['nation', 'Nation', nationSheet]];

function build() {
  const res = h('button', { class: 'res', 'aria-label': 'Resources. Open the breakdown.', onclick: () => resourceSheet(true) },
    RES.map(r => {
      const stock = hud.text('b', 'roll', () => short(me().res[r]));
      stock.prepend(h('span', { html: icon(r), title: cap1(r) }));
      const net = hud.text('small', '', () => signed(flow(myIncome().prod[r], myIncome().upkeep[r])[2]));
      hud.cls(net, 'bad', () => flow(myIncome().prod[r], myIncome().upkeep[r])[2] < 0);
      return h('span', {}, stock, net, h('span', { class: 'vh' }, r));
    }));
  const tbtn = (label, ic, fn) => h('button', { class: 'iconbtn', 'aria-label': label, onclick: fn, html: ic ? icon(ic) : '' });
  const playBtn = tbtn('Pause or play', 'pause', toggle);
  let running = null;
  hud.on(() => {
    const r = !!(G.speed || G.skip);
    if (r !== running) { running = r; playBtn.innerHTML = r ? icon('pause') : icon('play'); playBtn.setAttribute('aria-label', r ? 'Pause' : 'Play'); }
  });
  const clockEl = h('div', { class: 'clock', 'aria-live': 'off' },
    hud.text('span', '', () => `Day ${day(G.S.t)} ${clock(G.S.t)}`),
    hud.text('small', '', () => (G.S.over ? 'Game over' : G.skip ? 'Skipping ahead' : G.speed ? `${SPEEDS[G.speed]}x speed` : 'Paused')));
  let held = 0;
  // changing the speed never starts the clock: that is Play's job
  const pickSpeed = i => { if (room.isGuest()) return toast('The host picks the speed.'); if (G.speed) return setSpeed(i); G.last = i; hud.run(); };
  const speedBtn = h('button', { class: 'iconbtn speed', 'aria-label': 'Speed. Tap to change, hold to choose.', onclick: () => {
    if (performance.now() - held < 700) return;
    pickSpeed(((G.speed || G.last) % (SPEEDS.length - 1)) + 1);
  } }, hud.text('span', '', () => `${SPEEDS[G.speed || G.last]}x`));
  let timer = 0;
  speedBtn.addEventListener('pointerdown', () => { timer = setTimeout(() => { held = performance.now(); choose('Speed', SPEEDS.slice(1).map((v, i) => ({ value: i + 1, title: `${v}x`, sub: v === 1 ? 'Real time' : `${v} game seconds each second` })), G.speed || G.last, pickSpeed); }, 450); });
  for (const n of ['pointerup', 'pointerleave', 'pointercancel']) speedBtn.addEventListener(n, () => clearTimeout(timer));
  const time = h('div', { class: 'time' }, clockEl,
    playBtn,
    speedBtn,
    tbtn('Skip to the next event', 'skip', () => {
      if (G.S.over) return;
      if (room.mp.on) return toast('No skipping with friends.');
      G.speed = 0;
      G.skip = G.skip ? null : { sig: progress(), t: G.S.t };
      wake();
      hud.run();
    }));
  const unread = () => me().inbox.filter(m => !m.read).length;
  const badge = hud.show(hud.text('span', 'badge', () => Math.min(99, unread())), unread);
  const inbox = tbtn('Inbox', 'inbox', inboxSheet);
  inbox.append(badge);
  const nav = h('nav', { class: 'nav' }, NAV.map(([id, label, fn]) => {
    const el = h('button', { 'aria-pressed': 'false', onclick: () => (top()?.id === id ? closeAll() : fn()), html: icon(id) + `<span>${label}</span>` });
    el.dataset.nav = id;
    return el;
  }));
  screen().replaceChildren(
    h('header', { class: 'top' }, res, time),
    h('div', { class: 'floats' }, inbox,
      tbtn('Map view', 'layers', modeSheet),
      tbtn('Go to my capital', 'target', () => { const c = me().cap; if (c) { closeAll(); G.map.focus(c, 3); } })),
    h('div', { class: 'legend', id: 'legend', hidden: true }),
    nav);
}
onChange.add(() => {
  for (const el of document.querySelectorAll('.nav button')) el.setAttribute('aria-pressed', String(top()?.id === el.dataset.nav));
});

const TIPS = [
  ['Your country', 'Tap one of your provinces. You can build there, raise troops and see how the people feel.'],
  ['Start the clock', 'Press play. At 60x an hour passes every minute; 1x is real time. Tap the speed to change it, hold it to choose. Skip runs until something needs you.'],
  ['The top bar', 'Gold, food, steel, oil, people and influence, with what you gain each hour. Tap it for the full picture.'],
  ['Troops', 'One unit stands for about a thousand soldiers, or a small group of machines.'],
  ['Look around', 'Tap another country and open its page. Trade with it, court it or check what a hostile act would cost.'],
  ['Watch your back', 'War shows armies and battles. The inbox keeps messages. Good luck.'],
];
function guide() {
  let i = 0;
  const title = h('h2', {}), text = h('p', {});
  const next = h('button', { class: 'btn primary' }, 'Next');
  const done = () => { el.remove(); settings.guide = true; local.set('doomination-beta-settings', JSON.stringify(settings)); };
  const show = () => { title.textContent = TIPS[i][0]; text.textContent = TIPS[i][1]; next.textContent = i === TIPS.length - 1 ? 'Done' : 'Next'; };
  next.onclick = () => (++i === TIPS.length ? done() : show());
  const el = h('aside', { class: 'guide' }, title, text, h('div', { class: 'row2' }, h('button', { class: 'btn', onclick: done }, 'Skip guide'), next));
  show();
  screen().append(el);
  onChange.add(() => { if (el.isConnected) el.hidden = count() > 0; });
}
