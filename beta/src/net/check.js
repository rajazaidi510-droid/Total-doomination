// One tap on a phone that cannot connect: tries every step by itself and says which one breaks.
import { BUILD, transport } from './transport.js';

const LIMIT = 12000;
const timed = async run => {
  const t = performance.now();
  let out;
  try { out = await Promise.race([run(), new Promise((_, no) => setTimeout(() => no(new Error('no answer')), LIMIT))]); } catch (e) { out = 'FAILED ' + (e?.message || e?.type || e); }
  return `${out} (${((performance.now() - t) / 1000).toFixed(1)}s)`;
};
const rnd = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const socket = (url, wait) => () => new Promise((resolve, reject) => {
  const w = new WebSocket(url);
  const done = (f, v) => { f(v); w.close(); };
  w.onopen = () => { if (!wait) done(resolve, 'ok'); };
  w.onmessage = e => done(resolve, /"OPEN"/.test(e.data) ? 'ok' : 'FAILED said ' + String(e.data).slice(0, 60));
  w.onclose = e => reject(new Error(`closed, code ${e.code}`));
});
const broker = id => socket(`wss://0.peerjs.com/peerjs?key=peerjs&id=${id}&token=${rnd()}&version=1.5.2`, true);
const steps = [
  ['Web page of the service', async () => { const r = await fetch('https://0.peerjs.com/peerjs/id?ts=' + Date.now()); return r.ok ? 'ok' : 'FAILED ' + r.status; }],
  ['Live link, plain', () => broker('check' + rnd())()],
  ['Live link, this game', () => broker('doomination-beta-' + rnd())()],
  ['Live link, auction name', () => broker('fc26auction-' + rnd())()],
  ['Opening a room', async () => { const l = await transport().listen('CHK' + rnd(), () => {}); l.close(); return 'ok'; }],
  ['Other live link A', socket('wss://broker.emqx.io:8084/mqtt')],
  ['Other live link B', socket('wss://relay.damus.io')],
  ['Phone to phone', async () => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }), kinds = new Set();
    pc.createDataChannel('x');
    pc.onicecandidate = e => e.candidate?.type && kinds.add(e.candidate.type);
    await pc.setLocalDescription();
    await new Promise(r => { setTimeout(r, 6000); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); });
    pc.close();
    return [...kinds].join('+') || 'FAILED nothing found';
  }],
];
// say(lines) is called every time a step finishes
export async function check(say) {
  const lines = steps.map(([name]) => `${name}: ...`);
  const about = [`Build ${BUILD}, ${navigator.onLine ? 'online' : 'OFFLINE'}, ${matchMedia('(display-mode: standalone)').matches ? 'home screen app' : 'browser tab'}`, navigator.userAgent];
  say([...lines, ...about]);
  await Promise.all(steps.map(async ([name, run], i) => { lines[i] = `${name}: ${await timed(run)}`; say([...lines, ...about]); }));
  return lines;
}
