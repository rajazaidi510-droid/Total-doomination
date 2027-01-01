// Sheet stack tied to browser history, so Android back and iOS swipe back close the top sheet.
import { h, Binder } from './dom.js';
import { icon } from './icons.js';
import { born } from './feel.js';

const stack = [];
let host = null;
// `at` is how many history entries deep we are. Going back is asynchronous, so only one move is ever in flight.
let at = 0, moving = false;
function sync() {
  if (moving) return;
  if (at > stack.length) { moving = true; history.go(stack.length - at); }
  else while (at < stack.length) { arm(); history.pushState({ ui: ++at }, ''); }
}
// One spare history entry under the game, so a stray swipe back with nothing open does not leave the page.
// Made on a tap: browsers skip entries a page adds on its own.
function arm() {
  if (moving || at || history.state?.floor) return;
  history.replaceState({ ui: 0, exit: true }, '');
  history.pushState({ ui: 0, floor: true }, '');
}
export const onChange = new Set();

export function initSheets(el) {
  host = el;
  addEventListener('popstate', e => {
    at = e.state?.ui || 0;
    if (moving) moving = false; // our own step back
    else {
      while (stack.length > at) drop(stack.pop());
      changed();
      if (e.state?.exit) return toast('Go back again to leave.');
    }
    sync();
  });
  addEventListener('pointerup', arm, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) { e.preventDefault(); back(); } });
  at = history.state?.ui || 0; // reloaded with sheets open: step back down to the game
  sync();
}
export const top = () => stack[stack.length - 1];
export const count = () => stack.length;
export const refreshSheet = () => top()?.b.run();

function changed(fresh) {
  stack.forEach((s, i) => { const under = i < stack.length - 1; s.el.inert = under; s.el.classList.toggle('under', under); });
  if (!fresh) top()?.b.run(); // a sheet just built is already up to date
  document.getElementById('toast').classList.remove('on');
  for (const f of onChange) f();
}

// view(body, b, ctl) builds the content once. opts: {id, title|()=>string, tall, root, onClose}
export function open(opts, view) {
  if (top()?.id === opts.id) { top().b.run(); return top(); }
  if (opts.root) { // a bottom-nav destination replaces whatever is open
    while (stack.length) drop(stack.pop());
  }
  const b = Binder();
  const body = h('div', { class: 'sheet-body' });
  const title = typeof opts.title === 'function' ? b.text('h2', '', opts.title) : h('h2', {}, opts.title);
  const head = h('header', { class: 'sheet-head' }, h('div', { class: 'grab', 'aria-hidden': 'true' }), title,
    h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: () => back(), html: icon('close') }));
  const el = h('section', { class: 'sheet' + (opts.tall ? ' tall' : opts.half ? ' half' : ''), role: 'dialog', 'aria-label': typeof opts.title === 'string' ? opts.title : null }, head, body);
  const s = { id: opts.id, el, b, body, onClose: opts.onClose, returnTo: document.activeElement };
  stack.push(s);
  view(body, b, s);
  host.append(el);
  el.getBoundingClientRect(); // commit the start position so the slide transitions
  el.classList.add('in');
  born(el);
  drag(el, head);
  sync();
  changed(true);
  head.lastChild.focus({ preventScroll: true });
  return s;
}

function drop(s) {
  s.el.classList.remove('in');
  if (s.el.contains(document.activeElement)) document.activeElement.blur(); // Space must reach the game at once
  s.el.classList.add('out'); // .out takes no taps; inert here restyled every row and was slow
  setTimeout(() => s.el.remove(), 220);
  s.onClose?.();
  s.returnTo?.isConnected && s.returnTo.focus({ preventScroll: true });
}

export function back() {
  if (!stack.length) return;
  drop(stack.pop());
  changed();
  sync();
}

export function closeAll() {
  while (stack.length) drop(stack.pop());
  changed();
  sync();
}

function drag(el, head) {
  let y0 = null, dy = 0, t0 = 0;
  head.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || innerWidth > 900) return;
    y0 = e.clientY; dy = 0; t0 = e.timeStamp;
    head.setPointerCapture(e.pointerId);
    el.style.transition = 'none';
  });
  head.addEventListener('pointermove', e => {
    if (y0 == null) return;
    dy = e.clientY - y0;
    el.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`;
  });
  const end = e => {
    if (y0 == null) return;
    y0 = null;
    el.style.transition = el.style.transform = '';
    if (dy < -30) el.classList.add('full');
    else if (dy > 90 || (dy > 24 && dy / (e.timeStamp - t0) > 0.5)) back();
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

let toastTimer = 0;
export function toast(text, onTap) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.onclick = onTap ? () => { t.classList.remove('on'); onTap(); } : () => t.classList.remove('on');
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
}

export function confirmSheet(title, text, yes, fn) {
  open({ id: 'confirm:' + title, title }, body => {
    body.append(h('p', {}, text), h('div', { class: 'row2' },
      h('button', { class: 'btn', onclick: () => back() }, 'Cancel'),
      h('button', { class: 'btn danger', onclick: () => { back(); fn(); } }, yes)));
  });
}
