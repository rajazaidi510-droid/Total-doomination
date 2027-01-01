// The only file that knows how players reach each other.
//   listen(code, onConn) -> {close()}     connect(code) -> conn
//   conn: send(string|bytes), on('data'|'close', fn), close()
// Tests replace it by setting globalThis.__transport. The real one is PeerJS: its public broker only introduces
// the two phones, then the game travels directly between them.
const PREFIX = 'doomination-beta-';
// PeerJS's own default relays were shut down in 2023, so they are replaced here.
// shortcut: no relay, so two networks that block direct links cannot play; add a TURN login to this list to fix that
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
const options = () => ({ debug: 0, config: { iceServers: ICE }, ...globalThis.__peerOptions }); // tests point this at a local broker

let lib = null;
const load = () => lib ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => resolve(globalThis.Peer);
  s.onerror = () => { lib = null; reject(new Error('The connection library did not load.')); };
  document.head.append(s);
});

const NO_BROKER = 'Could not reach the matchmaking service. Check your internet and try again.';
const WAIT = 25000;
// the reason code goes on screen: without it a failure on a friend's phone cannot be told apart
function opened(target, ms, fail) {
  return new Promise((resolve, reject) => {
    const no = reason => reject(Object.assign(new Error(`${fail} (reason: ${reason})`), { type: reason }));
    const t = setTimeout(() => no('timeout'), ms);
    target.on('open', () => { clearTimeout(t); resolve(); });
    target.on('error', e => { clearTimeout(t); no(e?.type || 'unknown'); });
  });
}

// a peer that has reached the broker, with one quiet second try
async function reach(id) {
  const Peer = await load();
  for (let tries = 1; ; tries++) {
    const peer = id ? new Peer(id, options()) : new Peer(options());
    try { await opened(peer, WAIT, NO_BROKER); return peer; }
    catch (e) {
      peer.destroy();
      if (tries === 2 || e.type === 'browser-incompatible' || e.type === 'unavailable-id') throw e;
    }
  }
}

const peerjs = {
  async listen(code, onConn) {
    const peer = await reach(PREFIX + code);
    peer.on('connection', conn => onConn(conn));
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    return { close: () => peer.destroy(), wake: () => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); } };
  },
  async connect(code) {
    const peer = await reach();
    try {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      await Promise.race([
        opened(conn, WAIT, 'Found the matchmaking service, but your phone and the host could not link up. Your two networks may block it.'),
        new Promise((_, reject) => peer.on('error', e => reject(new Error(e?.type === 'peer-unavailable'
          ? 'There is no room with that code right now. Check the code, and that the host has the game on screen.'
          : `The connection broke while joining. Try again. (reason: ${e?.type || 'unknown'})`)))),
      ]);
      conn.on('close', () => peer.destroy());
      return conn;
    } catch (e) { peer.destroy(); throw e; }
  },
};
export const transport = () => globalThis.__transport || peerjs;
