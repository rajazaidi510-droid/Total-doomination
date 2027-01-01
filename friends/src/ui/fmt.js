import { DAY } from '../core/config.js';
export const num = n => Math.floor(n || 0).toLocaleString('en-US');
export const short = n => {
  const a = Math.abs(n || 0);
  if (a < 10000) return String(Math.trunc(n || 0));
  if (a < 100000) return (n / 1000).toFixed(1) + 'k';
  if (a < 1e6) return Math.trunc(n / 1000) + 'k';
  return (n / 1e6).toFixed(1) + 'M';
};
export const signed = n => (n > 0.05 ? '+' : n < -0.05 ? '-' : '') + (Math.abs(n) < 10 && n % 1 ? Math.abs(n).toFixed(1) : short(Math.abs(n)));
// made, upkeep and net as shown: rounded once, so the three numbers on screen always add up
export const flow = (made, upkeep) => {
  const d = Math.abs(made || 0) < 10 && Math.abs(upkeep || 0) < 10 ? 10 : 1;
  const a = Math.round((made || 0) * d) / d, b = Math.round((upkeep || 0) * d) / d;
  return [a, b, Math.round((a - b) * d) / d];
};
export const pct = v => Math.round(v * 100) + '%';
export const dur = m => {
  m = Math.max(0, Math.ceil(m));
  const d = Math.floor(m / DAY), hh = Math.floor(m % DAY / 60), mm = m % 60;
  return d ? `${d}d ${String(hh).padStart(2, '0')}h` : hh ? `${hh}h ${String(mm).padStart(2, '0')}m` : `${mm}m`;
};
export const day = t => Math.floor(t / DAY) + 1;
export const clock = t => `${String(Math.floor(t % DAY / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
export const stamp = t => `Day ${day(t)} ${clock(t)}`;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const cap1 = s => s ? s[0].toUpperCase() + s.slice(1) : '';
