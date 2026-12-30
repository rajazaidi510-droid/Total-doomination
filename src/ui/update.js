import { h } from './dom.js';
import { saveNow } from './game.js';
import { onChange, count } from './sheets.js';
import { born } from './feel.js';

// A new version waits until asked: the open page keeps its own files.
export function initUpdates() {
  if (!('serviceWorker' in navigator)) return;
  let asked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    // whichever worker waits now is the one to wake: a second update or another tab may have replaced
    // or already activated the one that raised the button, and then a plain reload is the update
    const apply = async () => {
      await saveNow();
      if (reg.waiting) { asked = true; reg.waiting.postMessage('skip'); } else location.reload();
    };
    const offer = w => {
      if (!w || !navigator.serviceWorker.controller || document.getElementById('update')) return;
      const b = h('button', { id: 'update', class: 'btn primary', onclick: apply }, 'Update ready');
      // out of the way while a panel is open: it floated over the panel's rows
      const show = () => { b.hidden = count() > 0; };
      born(b);
      onChange.add(show);
      document.getElementById('app').append(b);
      show();
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
