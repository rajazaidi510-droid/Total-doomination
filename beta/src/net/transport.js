// The only file that knows how players reach each other.
//   listen(code, onConn) -> {close()}     connect(code) -> conn
//   conn: send(string|bytes), on('data'|'close', fn), close()
// Tests replace it by setting globalThis.__transport. The real one is PeerJS: its public broker only introduces
// the two phones, then the game travels directly between them.
const PREFIX = 'doomination-beta-';
// same settings, library version and message format as the owner's auction game, which is known to work on real phones
// shortcut: no working relay (PeerJS shut its own down in 2023), so some pairs of networks cannot link; a TURN login in options() fixes that
export const BUILD = 9; // on screen in every error, so a phone running an old copy can be spotted
const options = () => ({ debug: 0, ...globalThis.__peerOptions }); // tests point this at a local broker
const sleep = ms => new Promise(r => setTimeout(r, ms));

let lib = null;
const load = () => lib ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => resolve(globalThis.Peer);
  s.onerror = () => { lib = null; reject(new Error('The connection library did not load.')); };
  document.head.append(s);
});

const NO_BROKER = 'Could not reach the matchmaking service. Check your internet and try again.';
const WAIT = 15000, TRIES = 4;
// the reason code goes on screen: without it a failure on a friend's phone cannot be told apart
function opened(target, ms, fail) {
  return new Promise((resolve, reject) => {
    const no = reason => reject(Object.assign(new Error(`${fail} (reason: ${reason}, build ${BUILD})`), { type: reason }));
    const t = setTimeout(() => no('timeout'), ms);
    target.on('open', () => { clearTimeout(t); resolve(); });
    target.on('error', e => { clearTimeout(t); no(e?.type || 'unknown'); });
  });
}

// a peer that has reached the broker; phones often miss the first time, so it keeps trying quietly
async function reach(id) {
  const Peer = await load();
  for (let tries = 1; ; tries++) {
    const peer = id ? new Peer(id, options()) : new Peer(options());
    try { await opened(peer, WAIT, NO_BROKER); return peer; }
    catch (e) {
      peer.destroy();
      if (tries === TRIES || e.type === 'browser-incompatible' || e.type === 'unavailable-id') throw e;
      await sleep(700);
    }
  }
}

// JSON messages of at most 16 KB, as PeerJS wants them: everything travels as base64 pieces
const PIECE = 12000;
const toBase64 = bytes => { let t = ''; for (let i = 0; i < bytes.length; i += 8192) t += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(t); };
function framed(conn) {
  let got = '';
  return {
    send(msg) {
      const text = typeof msg === 'string', all = toBase64(text ? new TextEncoder().encode(msg) : new Uint8Array(msg));
      for (let i = 0; i < all.length; i += PIECE) conn.send({ d: all.slice(i, i + PIECE), last: i + PIECE >= all.length, text });
    },
    on(event, f) {
      if (event !== 'data') return conn.on(event, f);
      conn.on('data', m => {
        if (typeof m?.d !== 'string') return;
        got += m.d;
        if (!m.last) return;
        const bytes = Uint8Array.from(atob(got), c => c.charCodeAt(0));
        got = '';
        f(m.text ? new TextDecoder().decode(bytes) : bytes);
      });
    },
    close: () => conn.close(),
  };
}

const peerjs = {
  async listen(code, onConn) {
    const peer = await reach(PREFIX + code);
    peer.on('connection', conn => onConn(framed(conn)));
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    return { close: () => peer.destroy(), wake: () => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); } };
  },
  async connect(code) {
    const peer = await reach();
    try {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      await Promise.race([
        opened(conn, WAIT, 'Found the matchmaking service, but your phone and the host could not link up. Your two networks may block it.'),
        new Promise((_, reject) => peer.on('error', e => reject(new Error(e?.type === 'peer-unavailable'
          ? 'There is no room with that code right now. Check the code, and that the host has the game on screen.'
          : `The connection broke while joining. Try again. (reason: ${e?.type || 'unknown'}, build ${BUILD})`)))),
      ]);
      conn.on('close', () => peer.destroy());
      return framed(conn);
    } catch (e) { peer.destroy(); throw e; }
  },
};
export const transport = () => globalThis.__transport || peerjs;
