// "Play with friends": the lobby, the little players button, messages, and the glue between a room and the game screen.
import { createHost, MAX_PLAYERS } from '../net/host.js';
import { createGuest } from '../net/guest.js';
import { transport } from '../net/transport.js';
import { newGame, forgetOwners } from '../core/state.js';
import { W } from '../sim/world.js';
import { h, Binder } from './dom.js';
import { open, back, toast, closeAll } from './sheets.js';
import { btn, row, rows, choose } from './widgets.js';
import { flagSvg } from './flags.js';
import { local, screen, play, showMenu } from './app.js';
import { menu } from './menu.js';
import { play as sound } from './feel.js';
import { G, startGame, stopGame, setSpeed, netRefresh } from './game.js';

export const mp = { on: null }; // the room this device is in: {role, host | guest, ...}

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => CHARS[b % CHARS.length]).join('');
const token = () => { let t = local.get('doomination-beta-token'); if (!t) local.set('doomination-beta-token', t = random(24)); return t; };
const myName = () => local.get('doomination-beta-name') || '';
const nationName = nid => W.nations[nid]?.short || W.nations[nid]?.name || nid;
const flagOf = nid => (nid && W.nations[nid] ? flagSvg(W.nations[nid].flag, 'flag', nid) : null);

export const isGuest = () => mp.on?.role === 'guest';
export const players = () => (isGuest() ? mp.on.guest.clock.players : mp.on?.host?.roster()) || [];
// the clock stands still while a player who just dropped may still come back
export const held = () => mp.on?.role === 'host' && mp.on.host?.waiting().length > 0;
export function statusLine() {
  const M = mp.on;
  if (!M) return null;
  if (M.status) return M.status;
  const c = isGuest() ? M.guest.clock : { waiting: M.host?.waiting() || [], by: M.by };
  if (c.waiting?.length) return `Waiting for ${c.waiting.map(w => `${w.name} (${w.s}s)`).join(', ')}`;
  if (c.by && !G.speed) return `Paused by ${c.by}`;
  return null;
}

// ---- host ----
const clockInfo = () => ({ speed: G.speed, by: mp.on?.by || null });
function makeHost(room) {
  const M = { role: 'host', room, status: null, by: null, seq: 0 };
  M.host = createHost(room, {
    state: () => (mp.on === M && G.S?.mp ? G.S : null),
    clock: clockInfo,
    nations: () => W.nations,
    pause(on, name) {
      if (on && G.speed) { setSpeed(0); M.by = name; toast(`${name} paused the game.`); }
      else if (!on && !G.speed && M.by === name) { setSpeed(G.last); M.by = null; }
      paint();
    },
    changed() {
      if (M.lobby) return lobbyScreen();
      netRefresh();
      paint();
    },
    chat: m => heard(m),
  });
  return M;
}
async function listen(M) {
  try {
    const l = await transport().listen(M.room.code, c => M.host.accept(c));
    if (mp.on !== M) return l.close();
    M.listener = l;
    M.status = null;
  } catch (e) {
    if (mp.on !== M) return;
    M.status = e.message;
    M.retry = setTimeout(() => listen(M), 4000); // a room we just left can hold its code for a few seconds
  }
  if (M.lobby) lobbyScreen(); else paint();
}
// share sheet on a phone (WhatsApp is in it), clipboard anywhere else; the box stays for copying by hand
function sendBlock(b, text, label) {
  const box = h('textarea', { class: 'code', readonly: true, rows: 3, 'aria-label': label });
  box.value = text;
  return [box, btn(b, label, { cls: 'primary', onTap: () => {
    const copy = () => navigator.clipboard?.writeText(text).then(() => toast('Copied. Paste it in WhatsApp.'), () => { box.select(); toast('Hold the box to copy it.'); });
    if (navigator.share) navigator.share({ text }).catch(e => e.name !== 'AbortError' && copy()); else copy();
  } })];
}
const paste = label => h('textarea', { class: 'code', rows: 3, placeholder: label, 'aria-label': label, autocomplete: 'off', spellcheck: 'false' });
function inviteSheet() {
  const M = mp.on;
  let invite = null;
  open({ id: 'invite', title: 'Invite a friend', tall: true }, (body, b) => {
    const reply = paste('Paste their reply here');
    reply.addEventListener('input', () => b.run());
    const mine = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Making an invite.'));
    body.append(h('p', {}, '1. Send this invite to one friend.'), mine, h('p', {}, '2. Paste the reply they send back, then connect. The invite lasts five minutes.'), reply,
      btn(b, 'Connect', { why: () => (!invite ? 'The invite is not ready yet.' : reply.value.trim() ? null : 'Paste their reply first.'), onTap: async () => {
        try { await invite.accept(reply.value); toast('Connecting. They will show up in a few seconds.'); back(); } catch (e) { toast(e.message); }
      } }));
    Promise.resolve(M.listener?.invite()).then(i => {
      if (!i) throw new Error('The room is not open yet. Close this and try again.');
      invite = i;
      mine.replaceChildren(...sendBlock(b, `Total Doomination invite. Copy this whole message and paste it under Join: ${i.text}`, 'Send invite'));
      b.run();
    }).catch(e => mine.replaceChildren(h('p', { role: 'status' }, e.message)));
  });
}
function run(M) {
  mp.on = M;
  awake();
  M.timer = setInterval(() => { if (document.hidden) return; if (G.speed) M.by = null; M.host.tick(); paint(); }, 180);
  listen(M);
}
function hostRoom() {
  leave();
  const room = { code: random(5), list: [{ token: 'host', name: myName() || 'Host', nid: null, ready: true }] };
  const M = makeHost(room);
  M.lobby = true;
  run(M);
  closeAll();
  lobbyScreen();
}
function start() {
  const M = mp.on, list = M.room.list;
  const S = newGame({ seed: Date.now() % 4294967296, player: list[0].nid, difficulty: 'normal', maxDays: 0 });
  S.humans = list.map(p => p.nid);
  for (const p of list) Object.assign(S.nat[p.nid], { ai: false, leader: p.name });
  S.mp = M.room;
  M.lobby = false;
  const slot = 'mp-' + M.room.code;
  play(S, slot, { fresh: true });
  M.host.lobby();
}

// ---- guest ----
function join(code) {
  leave();
  const M = { role: 'guest', status: 'Connecting.', lobby: true, reply: null };
  mp.on = M;
  M.guest = createGuest({ code, name: myName() || 'Friend', token: token() }, {
    reply: text => { if (mp.on !== M) return; M.reply = text; M.status = null; lobbyScreen(); },
    lobby: m => {
      if (M.lobby) { M.started = m.started; lobbyScreen(); } else paint();
    },
    full(S) {
      M.status = null;
      if (G.S && !M.lobby) { for (const k in G.S) delete G.S[k]; Object.assign(G.S, S); forgetOwners(G.S); M.mirror = G.S; return netRefresh(); }
      M.lobby = false;
      M.mirror = S;
      closeAll();
      screen().replaceChildren();
      startGame(S, null);
    },
    changed() {
      if (M.lobby) return;
      // one object for the whole visit: the screens and the map hold on to it
      if (M.guest.S !== M.mirror) { for (const k in M.mirror) if (!(k in M.guest.S)) delete M.mirror[k]; Object.assign(M.mirror, M.guest.S); forgetOwners(M.mirror); }
      G.speed = M.guest.clock.speed;
      netRefresh();
      paint();
    },
    result(name, r) {
      const line = !r.ok || r.accepted === false ? r.why : r.walked ? 'They walked away.' : r.accepted || r.agreed || r.answer === 'accept' ? 'Agreed.' : r.text || (r.answer ? r.why : r.success === false ? 'It failed.' : r.caught ? 'You were caught.' : null);
      if (line) { toast(line); sound(r.ok ? 'confirm' : 'refuse'); }
      paint();
    },
    chat: m => heard(m),
    refused: why => toast(why),
    status(text) { if (M.status === text) return; M.status = text; if (M.lobby) lobbyScreen(); else paint(); },
    ended(why, never) { leave(); toast(why); if (!never && G.S) showMenu(); else if (!G.S) menu(); },
  });
  closeAll();
  lobbyScreen();
}
export function sendOrder(name, args) { mp.on.guest.order(name, args); paint(); }
export const sendPause = on => mp.on.guest.send({ t: 'pause', on });
export function markRead() { if (isGuest() && G.S.nat[G.me].inbox.some(m => !m.read)) mp.on.guest.send({ t: 'read' }); }

// ---- leaving ----
export function leave() {
  const M = mp.on;
  if (!M) return;
  mp.on = null;
  mp.lock?.release().catch(() => {});
  clearInterval(M.timer);
  clearTimeout(M.retry);
  M.guest?.close();
  M.host?.close();
  const l = M.listener;
  if (l) setTimeout(() => l.close(), 500); // let the goodbye leave first
  document.getElementById('players')?.remove();
}
export function hidden() { mp.on?.host?.hidden(); }
// a locked host phone stops the world, so ask it to stay on
const awake = () => navigator.wakeLock?.request('screen').then(l => { mp.lock = l; }, () => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden && mp.on?.role === 'host') { mp.on.listener?.wake?.(); awake(); } });
// a saved game of a room opens the room again, with the same code
export function attach(S) {
  if (mp.on?.role === 'host' && mp.on.room === S.mp) return mountPill();
  if (isGuest()) return mountPill();
  if (!S.mp) return;
  leave();
  const M = makeHost(S.mp);
  run(M);
  mountPill();
}

// ---- screens ----
function lobbyScreen() {
  const M = mp.on;
  if (!M?.lobby) return;
  const b = Binder(), host = M.role === 'host', list = players();
  const me = host ? list[0] : list[M.guest.seat];
  const taken = new Set(list.map(p => p.nid));
  const pick = () => {
    const top = ['PAK', 'IND', 'USA', 'CHN', 'TUR', 'BRA', 'GBR', 'FRA'];
    const ids = [...top, ...Object.keys(W.nations).filter(id => !top.includes(id)).sort((x, y) => nationName(x).localeCompare(nationName(y)))].filter(id => W.nations[id] && !taken.has(id) && (!M.guest?.S || M.guest.S.nat[id]?.alive));
    choose('Choose a country', ids.map(id => ({ value: id, title: nationName(id), lead: flagOf(id) })), me?.nid, nid => {
      if (!host) return M.guest.send({ t: 'pick', nid });
      M.room.list[0].nid = nid;
      M.host.lobby();
    });
  };
  const notReady = list.length < 2 ? 'Wait for a friend to join.' : list.some(p => !p.nid) ? 'Everyone needs a country.' : list.some(p => !p.ready || !p.online) ? 'Waiting for everyone to be ready.' : null;
  screen().replaceChildren(h('div', { class: 'menu lobby' }, h('div', { class: 'page' }, h('div', { class: 'col' },
    h('h1', {}, 'Play with friends'),
    h('p', { class: 'tag' }, host ? `${list.length} of ${MAX_PLAYERS} players. Invite one friend at a time.` : me ? 'You are in.' : 'Send your reply to the host, then stay on this screen.'),
    !host && !me && M.reply ? h('div', { class: 'stack' }, ...sendBlock(b, `Total Doomination reply: ${M.reply}`, 'Send reply')) : null,
    M.status ? h('p', { role: 'status' }, M.status) : null,
    rows(list.map(p => row(b, { lead: flagOf(p.nid), title: p.name, sub: p.nid ? nationName(p.nid) : 'Choosing a country', trail: () => (!p.online ? 'Away' : p.ready ? 'Ready' : ''), onTap: () => (p === me ? pick() : toast(p.ready ? `${p.name} is ready.` : `${p.name} is not ready yet.`)) }))),
    h('div', { class: 'stack' },
      host && list.length < MAX_PLAYERS ? btn(b, 'Invite a friend', { cls: list.length < 2 ? 'primary' : '', onTap: inviteSheet }) : null,
      host || me ? btn(b, me?.nid ? 'Change country' : 'Choose your country', { cls: me?.nid ? '' : 'primary', onTap: pick }) : null,
      host ? btn(b, 'Start the game', { cls: 'primary', why: () => notReady, onTap: start })
        : me && !M.started ? btn(b, me.ready ? 'Not ready' : 'I am ready', { cls: me.ready ? '' : 'primary', why: () => (me.nid ? null : 'Choose a country first.'), onTap: () => M.guest.send({ t: 'ready', on: !me.ready }) }) : null,
      btn(b, 'Leave', { cls: 'quiet', onTap: () => { leave(); menu(); } }))))));
}

export function friendsSheet() {
  open({ id: 'friends', title: 'Play with friends', tall: true }, (body, b) => {
    const name = h('input', { type: 'text', maxlength: 16, placeholder: 'Your name', autocomplete: 'off' });
    name.value = myName();
    name.addEventListener('input', () => local.set('doomination-beta-name', name.value.replace(/[<>]/g, '').trim()));
    const invite = paste('Paste the invite here');
    invite.addEventListener('input', () => b.run());
    body.append(
      h('label', { class: 'field' }, h('span', {}, 'Your name'), name),
      btn(b, 'Host a game', { cls: 'primary', onTap: hostRoom }),
      h('label', { class: 'field' }, h('span', {}, 'Or join a friend'), invite),
      btn(b, 'Join', { why: () => (invite.value.trim() ? null : 'Paste the invite your friend sent.'), onTap: () => join(invite.value) }),
      h('p', { class: 'muted' }, 'The host keeps the game on screen. To carry on another day, the host opens it from Saved games and sends new invites.'));
  });
}

// the small players button over the map
let pill = null;
function mountPill() {
  document.getElementById('players')?.remove();
  pill = h('button', { id: 'players', class: 'players', 'aria-label': 'Players and messages', onclick: playersSheet });
  screen().append(pill);
  paint();
}
let unread = 0, painted = '';
export function paint() {
  if (!pill?.isConnected || !mp.on) return;
  const list = players(), line = statusLine(), pending = mp.on.guest?.pending.size || 0;
  const sig = JSON.stringify([list, line, pending, unread]);
  if (sig === painted && pill.childNodes.length) return;
  painted = sig;
  pill.replaceChildren(...[
    h('span', { class: 'who' }, list.map(p => h('span', { class: p.online ? '' : 'off', html: p.nid ? flagSvg(W.nations[p.nid]?.flag, 'flag', p.nid) : '' })), unread ? h('b', {}, `${unread} new`) : null),
    line ? h('small', { role: 'status' }, line) : null,
    pending ? h('small', {}, `Sending ${pending} ${pending > 1 ? 'orders' : 'order'}`) : null].filter(Boolean));
}

const chatLog = () => (isGuest() ? mp.on.guest.chat : mp.on?.host.chat) || [];
const chatLine = m => (m.to ? `${m.from} to ${m.to}: ${m.text}` : `${m.from}: ${m.text}`);
function heard(m) {
  if (m.from === players()[isGuest() ? mp.on.guest.seat : 0]?.name) return netRefresh();
  unread++;
  sound('confirm');
  toast(chatLine(m), playersSheet);
  paint();
  netRefresh();
}
function playersSheet() {
  unread = 0;
  let to = null;
  const mine = () => (isGuest() ? mp.on.guest.seat : 0);
  open({ id: 'players', title: 'Players', tall: true }, (body, b) => {
    const text = h('input', { type: 'text', maxlength: 140, placeholder: 'Short message', autocomplete: 'off' });
    const send = () => {
      const t = text.value.trim();
      if (!t || !mp.on) return;
      if (isGuest()) mp.on.guest.send({ t: 'chat', to, text: t }); else mp.on.host.say(to, t);
      text.value = '';
    };
    text.addEventListener('keydown', e => e.key === 'Enter' && send());
    const list = h('div', { class: 'rows' }), log = h('div', { class: 'chatlog' });
    b.list(list, () => players().map((p, i) => ({ ...p, i })), p => [p.i, p.name, p.nid, p.online, p.ai].join(), (get, cb) => row(cb, {
      lead: flagOf(get().nid), title: () => get().name + (get().i === mine() ? ' (you)' : ''), sub: () => `${nationName(get().nid)}${get().ai ? ', played by the computer' : get().online ? '' : ', away'}`,
      trail: () => (to === get().i ? 'Writing to' : ''), onTap: () => { if (get().i !== mine()) { to = to === get().i ? null : get().i; b.run(); } },
    }));
    b.list(log, () => chatLog().slice(-20).map((m, i) => ({ m, i })), x => x.i + chatLine(x.m), get => h('p', {}, chatLine(get().m)), 'No messages yet.');
    if (!isGuest()) body.append(btn(b, 'Invite a friend', { onTap: inviteSheet }));
    body.append(
      list,
      b.text('p', 'muted', () => (to == null ? 'Your message goes to everyone. Tap a player to write only to them.' : `Only ${players()[to]?.name} will see it.`)),
      h('label', { class: 'field' }, text),
      btn(b, 'Send', { cls: 'primary', onTap: send }),
      log);
  });
  paint();
}
