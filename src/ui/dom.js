import { born } from './feel.js';
// Tiny DOM + live-binding helpers. Panels are built once; a refresh only patches what changed.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function Binder() {
  const fns = [], kids = new Set();
  const b = {
    on(fn) { fns.push(fn); fn(); },
    run() { for (const f of fns) f(); for (const k of kids) k.run(); },
    child() { const c = Binder(); kids.add(c); return c; },
    drop(c) { kids.delete(c); },
    // element whose text follows fn()
    text(tag, cls, fn) {
      const t = document.createTextNode(''), el = h(tag, { class: cls }, t);
      let last;
      b.on(() => {
        const v = String(fn() ?? '');
        if (v === last) return;
        t.nodeValue = last = v;
        if (cls === 'roll' && el.isConnected && !document.body.matches('.reduce') && !calm.matches) el.animate([{ transform: 'translateY(5px)', opacity: 0.3 }, {}], { duration: 180, easing: 'ease-out' });
      });
      return el;
    },
    attr(el, name, fn) {
      let last;
      b.on(() => {
        const v = fn();
        if (v === last) return;
        last = v;
        if (v == null || v === false) el.removeAttribute(name);
        else el.setAttribute(name, v === true ? '' : v);
      });
      return el;
    },
    cls(el, name, fn) { b.on(() => el.classList.toggle(name, !!fn())); return el; },
    show(el, fn) { b.on(() => { const v = !fn(); if (el.hidden !== v) { el.hidden = v; if (!v && el.isConnected) born(el); } }); return el; },
    // keyed list: rows are created and removed only when keys appear and disappear
    list(parent, items, key, build, empty) {
      const rows = new Map(), none = empty ? h('p', { class: 'empty' }, empty) : null;
      let sig = null;
      if (none) parent.append(none);
      b.on(() => {
        const arr = items(), keys = arr.map(key);
        for (let i = 0; i < arr.length; i++) { const r = rows.get(keys[i]); if (r) r.item = arr[i]; }
        const s = keys.join('|');
        if (s === sig) return;
        sig = s;
        const want = new Set(keys);
        for (const [k, r] of rows) if (!want.has(k)) { r.el.remove(); b.drop(r.b); rows.delete(k); }
        let prev = null;
        for (let i = 0; i < arr.length; i++) {
          let r = rows.get(keys[i]);
          if (!r) {
            r = { item: arr[i], b: b.child() };
            r.el = build(() => r.item, r.b);
            rows.set(keys[i], r);
          }
          const at = prev ? prev.nextSibling : parent.firstChild;
          if (at !== r.el) { parent.insertBefore(r.el, at); if (parent.isConnected) born(parent); }
          prev = r.el;
        }
        if (none) none.hidden = arr.length > 0;
      });
      return parent;
    },
  };
  return b;
}
