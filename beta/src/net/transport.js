// The only file that knows how players reach each other.
//   listen(code, onConn) -> {close()}     connect(code) -> conn
//   conn: send(string|bytes), on('data'|'close', fn), close()
// Tests replace it by setting globalThis.__transport. The real one is PeerJS: its public broker only introduces
// the two phones, then the game travels directly between them.
const PREFIX = 'doomination-beta-';
const options = () => ({ debug: 0, ...globalThis.__peerOptions }); // tests point this at a local broker

let lib = null;
const load = () => lib ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => resolve(globalThis.Peer);
  s.onerror = () => { lib = null; reject(new Error('The connection library did not load.')); };
  document.head.append(s);
});

const NO_BROKER = 'Could not reach the matchmaking service. Check your internet and try again.';
function opened(target, ms, fail) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(fail)), ms);
    target.on('open', () => { clearTimeout(t); resolve(); });
    target.on('error', e => { clearTimeout(t); reject(Object.assign(new Error(fail), { type: e?.type })); });
  });
}

const peerjs = {
  async listen(code, onConn) {
    const Peer = await load();
    const peer = new Peer(PREFIX + code, options());
    try { await opened(peer, 15000, NO_BROKER); } catch (e) { peer.destroy(); throw e; }
    peer.on('connection', conn => onConn(conn));
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    return { close: () => peer.destroy(), wake: () => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); } };
  },
  async connect(code) {
    const Peer = await load();
    const peer = new Peer(options());
    try {
      await opened(peer, 10000, NO_BROKER);
      const conn = peer.connect(PREFIX + code, { reliable: true });
      await Promise.race([
        opened(conn, 10000, 'Could not reach that room. Check the code, and that the host has the game on screen.'),
        new Promise((_, reject) => peer.on('error', () => reject(new Error('There is no room with that code right now.')))),
      ]);
      conn.on('close', () => peer.destroy());
      return conn;
    } catch (e) { peer.destroy(); throw e; }
  },
};
export const transport = () => globalThis.__transport || peerjs;
