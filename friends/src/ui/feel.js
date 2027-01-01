// Touch guards (no pull-to-refresh, no page zoom, no misfires) and WebAudio sounds.
export const sound = { on: true, vol: 0.6 };
let ctx = null;
const TONES = { // [freq, start, length, type]
  click: [[1900, 0, 0.018, 'square']],
  confirm: [[660, 0, 0.05], [990, 0.05, 0.07]],
  refuse: [[180, 0, 0.09, 'sawtooth']],
  coin: [[1320, 0, 0.04], [1760, 0.04, 0.09]],
  march: [[140, 0, 0.06, 'triangle'], [140, 0.11, 0.06, 'triangle'], [190, 0.22, 0.09, 'triangle']],
  alarm: [[520, 0, 0.12, 'square'], [390, 0.14, 0.12, 'square'], [520, 0.28, 0.12, 'square']],
  victory: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1046, 0.36, 0.3]],
};
export function play(name) {
  if (!sound.on || !sound.vol || !ctx) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const t = ctx.currentTime;
  for (const [f, at, len, type = 'sine'] of TONES[name]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(sound.vol * (type === 'sine' || type === 'triangle' ? 0.16 : 0.05), t + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
    o.connect(g).connect(ctx.destination);
    o.start(t + at); o.stop(t + at + len + 0.02);
  }
}

function unlock() {
  const A = window.AudioContext || window.webkitAudioContext;
  if (!A) return;
  ctx ||= new A();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

// a sheet or row that has just appeared, or moved, ignores taps for a moment
export const born = el => { el._born = performance.now(); };

// the last tap a button took; the second half of a double tap must not reach whatever turned up underneath
let last = { t: -1e9 }, spot = { x: 0, y: 0 }; // spot: where the latest finger came down
export const justPressed = () => performance.now() - last.t < 350 && Math.hypot(spot.x - last.x, spot.y - last.y) < 40;

export function initFeel() {
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('touchend', unlock, { capture: true, passive: true }); // iOS
  let down = null;
  addEventListener('pointerdown', e => {
    spot = { x: e.clientX, y: e.clientY };
    const b = e.target.closest?.('button');
    down = b ? { b, x: e.clientX, y: e.clientY, r: b.getBoundingClientRect() } : null;
  }, true);
  addEventListener('click', e => {
    const b = e.target.closest?.('button');
    if (!b) return;
    const now = performance.now();
    let fresh = false;
    for (let el = b; el && el !== document.body; el = el.parentElement) if (now - (el._born || -1e9) < 250) fresh = true;
    let slid = false;
    if (down?.b === b && e.detail) {
      const r = b.getBoundingClientRect();
      // centres, not edges: the pressed scale pulls the edges of a wide button in by more than this
      slid = Math.abs(r.top + r.height / 2 - down.r.top - down.r.height / 2) > 6 || Math.abs(r.left + r.width / 2 - down.r.left - down.r.width / 2) > 6 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12;
    }
    // a double tap: same spot but another button now, or a nav button that would shut what it just opened
    const echo = justPressed() && (last.b !== b || !!b.closest('.nav'));
    if (e.detail && (fresh || slid || echo)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.detail) last = { t: now, x: e.clientX, y: e.clientY, b };
    if (b.getAttribute('aria-disabled') !== 'true') play('click');
  }, true);

  // Safari ignores overscroll-behavior at the edges, so keep the gesture from the page by hand
  let y = 0, x = 0;
  addEventListener('touchstart', e => { y = e.touches[0].clientY; x = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (e.touches.length > 1) return e.preventDefault();
    const ny = e.touches[0].clientY, dy = ny - y, dx = e.touches[0].clientX - x;
    y = ny; x = e.touches[0].clientX;
    if (e.target.closest('input[type=range]')) return;
    let el = e.target.closest('.sheet-body, .page, textarea');
    if (!el || el.scrollHeight <= el.clientHeight) return e.preventDefault();
    const atTop = el.scrollTop <= 0, atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    if (e.cancelable && Math.abs(dy) >= Math.abs(dx) && ((atTop && dy > 0) || (atEnd && dy < 0))) e.preventDefault();
  }, { passive: false });
  for (const n of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(n, e => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
}
