import { h } from './dom.js';
import { icon } from './icons.js';
import { play } from './feel.js';
import { open, back } from './sheets.js';

// A tappable list row. title, sub and trail may be strings or functions.
export function row(b, { lead, title, sub, trail, onTap, cls = '' }) {
  const part = (v, c) => v == null ? null : typeof v === 'function' ? b.text('span', c, v) : h('span', { class: c }, String(v));
  return h(onTap ? 'button' : 'div', { class: 'row ' + cls, onclick: onTap, type: onTap ? 'button' : null },
    lead ? h('span', { html: lead }) : null,
    h('span', { class: 'grow' }, part(title, 't'), part(sub, 's')),
    part(trail, 'r'));
}
// the one strong thing a screen opens with
export function hero(b, { lead, title, sub }) {
  return h('div', { class: 'hero' }, lead ? h('span', { html: lead }) : null,
    h('div', { class: 'grow' }, typeof title === 'function' ? b.text('b', '', title) : h('b', {}, title), sub ? (typeof sub === 'function' ? b.text('small', '', sub) : h('small', {}, sub)) : null));
}
export const rows = (...kids) => h('div', { class: 'rows' }, ...kids);

// A button bound to can(): when it cannot be used it says why. onTap runs only when allowed.
export function btn(b, label, { why, onTap, cls = '' }) {
  const reason = b.text('span', 'why', () => why?.() || '');
  const text = typeof label === 'function' ? b.text('span', '', label) : label;
  const el = h('button', { class: 'btn ' + cls, type: 'button' }, text);
  b.attr(el, 'aria-disabled', () => (why?.() ? 'true' : null));
  el.addEventListener('click', () => {
    const w = why?.();
    if (w) { play('refuse'); return; } // the reason is already under the button
    onTap();
    if (el.isConnected && !el.closest('.sheet.out')) b.run();
  });
  return h('div', { class: 'act' }, el, why ? reason : null);
}

// − [ free text ] + Max. The text is only checked when it is used.
export function stepper(b, { label, value = 1, max, onInput }) {
  const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': label, enterkeyhint: 'done' });
  input.value = value;
  const get = () => { const n = Math.floor(Number(input.value.replace(/[\s,]/g, ''))); return Number.isFinite(n) && n > 0 ? n : 0; };
  const set = n => { input.value = n; onInput?.(); b.run(); };
  const step = d => () => set(Math.max(0, get() + d * (get() + (d < 0 ? -1 : 0) >= 100 ? 10 : 1)));
  input.addEventListener('input', () => { onInput?.(); b.run(); });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  const el = h('div', { class: 'stepper' },
    h('button', { class: 'btn', type: 'button', 'aria-label': 'Less ' + label, onclick: step(-1), html: icon('minus') }),
    input,
    h('button', { class: 'btn', type: 'button', 'aria-label': 'More ' + label, onclick: step(1), html: icon('plus') }),
    h('button', { class: 'btn', type: 'button', 'aria-label': 'Most ' + label, onclick: () => set(max()) }, 'Max'));
  return { el, get, set };
}

// largest n in [0, hi] the sim allows; ok(n) must be true below some limit and false above it
export function most(ok, hi = 1e7) {
  let lo = 0;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); ok(mid) ? (lo = mid) : (hi = mid - 1); }
  return lo;
}

// pick one of a few or many options; rows, so nothing is crowded
export function choose(title, options, current, onPick) {
  open({ id: 'choose:' + title, title }, (body, b) => {
    body.append(rows(options.map(o => {
      const el = row(b, { lead: o.lead, title: o.title, sub: o.sub, trail: o.trail, onTap: () => { back(); onPick(o.value); } });
      if (o.value === current) el.setAttribute('aria-pressed', 'true');
      return el;
    })));
  });
}

export const facts = (b, list) => h('dl', { class: 'facts' }, list.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), typeof v === 'function' ? b.text('dd', '', v) : h('dd', {}, v)]));

export function meter(b, fn) {
  const i = h('i'), el = h('div', { class: 'bar', role: 'presentation' }, i);
  b.on(() => { i.style.transform = `scaleX(${Math.max(0, Math.min(1, fn()))})`; });
  return el;
}
