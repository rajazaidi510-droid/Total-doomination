// The only file that knows how players reach each other. The game travels directly between the phones when their
// networks allow it, and through a relay when they do not. They find each other by room code: Several free services are tried at the same time and the first
// that works wins, so one of them being down or blocked does not matter:
//   1. PeerJS, with the same library version and settings as the auction game
//   2. two public trackers, services made for introducing browsers to each other
//   listen(code, onConn) -> {close(), wake()}     connect(code) -> conn
//   conn: send(string|bytes), on('data'|'close', fn), close()
// shortcut: the relay is one person's free public server (github.com/evan-brass/swbrd) with no promises; a TURN account of our own goes in ICE if it ever stops

export const BUILD = 15; // on screen in every error
const PREFIX = 'doomination-beta-';
const SERVICES = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'];
const services = () => globalThis.__services || SERVICES; // tests point these at their own
// the login is public: its owner offers it to everyone. What passes through stays encrypted between the players
const ICE = { iceServers: [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: ['turns:turn.evan-brass.net:443?transport=tcp', 'turn:turn.evan-brass.net'], username: 'user', credential: 'password' },
] };
const ice = () => globalThis.__ice || ICE; // tests point this at their own
const options = () => ({ debug: 0, config: ice(), ...globalThis.__peerOptions });
const sleep = ms => new Promise(r => setTimeout(r, ms));
// rank: how much the player learns from it; the best one is shown when every way failed
const problem = (rank, text, reason) => Object.assign(new Error(`${text} (${reason ? reason + ', ' : ''}build ${BUILD})`), { rank });
const NO_LINK = 'Found the room, but neither a direct link nor the relay worked. Try again in a minute.';
const ASLEEP = 'That room exists, but the host\'s phone is not answering. Ask them to open the game and keep the screen on.';
const NO_ROOM = 'Nobody answered under that code. Check the code, and that the host still has the room on screen.';
const NO_SERVICE = 'None of the matchmaking services answered. Check your internet and try again.';

// ---- way 1: PeerJS, as in the auction game ----
let lib = null;
const load = () => lib ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => resolve(globalThis.Peer);
  s.onerror = () => { lib = null; reject(new Error('library')); };
  document.head.append(s);
});
const opened = (target, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout')), ms);
  target.on('open', () => { clearTimeout(t); resolve(); });
  target.on('error', e => { clearTimeout(t); reject(new Error(e?.type || 'unknown')); });
});
async function reach(id) {
  const Peer = await load(), peer = id ? new Peer(id, options()) : new Peer(options());
  try { await opened(peer, 12000); return peer; } catch (e) { peer.destroy(); throw e; }
}
// PeerJS takes JSON messages of at most 16 KB: everything travels as base64 pieces
const PIECE = 12000;
const toBase64 = bytes => { let t = ''; for (let i = 0; i < bytes.length; i += 8192) t += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(t); };
const fromBase64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
function framed(on, send, close) {
  let got = '';
  return {
    close,
    send(msg) {
      const text = typeof msg === 'string', all = toBase64(text ? new TextEncoder().encode(msg) : new Uint8Array(msg));
      for (let i = 0; i < all.length; i += PIECE) send({ d: all.slice(i, i + PIECE), last: i + PIECE >= all.length, text });
    },
    on(event, f) {
      if (event !== 'data') return on(event, f);
      on('data', m => {
        if (typeof m?.d !== 'string') return;
        got += m.d;
        if (!m.last) return;
        const bytes = fromBase64(got);
        got = '';
        f(m.text ? new TextDecoder().decode(bytes) : bytes);
      });
    },
  };
}
const fromPeer = conn => framed((e, f) => conn.on(e, f), m => conn.open && conn.send(m), () => conn.close());
function fromChannel(pc, dc) {
  const h = { data: [], close: [] };
  let over = false;
  const end = () => { if (over) return; over = true; dc.close(); pc.close(); for (const f of h.close) f(); };
  dc.onclose = end;
  dc.onmessage = ({ data }) => { const m = JSON.parse(data); for (const f of h.data) f(m); };
  pc.addEventListener('connectionstatechange', () => ['failed', 'closed'].includes(pc.connectionState) && end());
  return framed((e, f) => h[e].push(f), m => dc.readyState === 'open' && dc.send(JSON.stringify(m)), end);
}
async function peerJoin(code) {
  let peer, last, conn;
  for (let i = 0; i < 2 && !peer; i++) { try { peer = await reach(); } catch (e) { last = e; await sleep(600); } }
  if (!peer) throw problem(0, NO_SERVICE, 'P ' + last.message);
  try {
    conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    await Promise.race([opened(conn, 20000), new Promise((_, no) => peer.on('error', e => no(new Error(e?.type || 'unknown'))))]);
    conn.on('close', () => peer.destroy());
    return fromPeer(conn);
  } catch (e) { peer.destroy(); throw e.message === 'peer-unavailable' ? problem(1, NO_ROOM) : conn?.peerConnection?.remoteDescription ? problem(3, NO_LINK, e.message) : problem(2, ASLEEP, e.message); }
}

// ---- way 2: trackers. The phones' addresses pass through them, so those are locked with the room code ----
const hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
async function lock(code) {
  const key = await crypto.subtle.importKey('raw', await hash('doomination key ' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const room = Array.from((await hash('doomination room ' + code)).subarray(0, 10), b => b.toString(16).padStart(2, '0')).join('');
  return {
    room,
    async seal(o) { const iv = crypto.getRandomValues(new Uint8Array(12)); return toBase64(iv) + '.' + toBase64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(o))))); },
    // null for anything that was not written with this room code
    async open(text) { try { const [iv, body] = text.split('.'); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(body)))); } catch { return null; } },
  };
}
// Nobody waits for the full list of addresses: notes go out at once and are repeated with whatever is known by then.
const lines = sdp => sdp.match(/a=candidate:.*/g) || [];
function addNew(pc, sdp, had) {
  for (const l of lines(sdp)) if (!had.has(l)) { had.add(l); pc.addIceCandidate({ candidate: l.slice(2), sdpMid: '0', sdpMLineIndex: 0 }).catch(() => {}); }
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join('');
// resolves once the tracker has answered our first announcement
function tracker(url, room, me, onNote, onDrop) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let ready = false, again, heard = Date.now();
    const send = o => ws.readyState === 1 && ws.send(JSON.stringify({ action: 'announce', info_hash: room, peer_id: me, ...o }));
    const hello = () => send({ uploaded: 0, downloaded: 0, left: 1, numwant: 0, offers: [] });
    const box = { send, close: () => { ready = false; clearInterval(again); ws.close(); }, drop: () => { box.close(); onDrop?.(); } }; // a dead line may never report its own closing
    const slow = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, 12000);
    ws.onopen = () => { hello(); again = setInterval(() => (Date.now() - heard > 70000 ? box.drop() : hello()), 30000); };
    ws.onclose = e => { clearTimeout(slow); clearInterval(again); reject(new Error('closed ' + e.code)); if (ready) { ready = false; onDrop?.(); } };
    ws.onmessage = ({ data }) => {
      heard = Date.now();
      let m; try { m = JSON.parse(data); } catch { return; }
      if (m.action !== 'announce') return;
      if (!ready) { ready = true; clearTimeout(slow); resolve(box); }
      if (m.offer || m.answer) onNote(m);
    };
  });
}
async function trackerHost(code, onConn, isUp) {
  const { room, seal, open } = await lock(code), me = newId(), answers = new Map(), boxes = new Set(), hurry = new Set();
  let over = false;
  // the first note from a guest opens a connection, the later ones only add addresses; the reply is always our latest
  async function answer(g, offer) {
    let it = answers.get(g);
    if (!it) {
      const pc = new RTCPeerConnection(ice());
      it = { pc, had: new Set(lines(offer)) };
      answers.set(g, it);
      pc.ondatachannel = ({ channel }) => { const go = () => onConn(fromChannel(pc, channel)); if (channel.readyState === 'open') go(); else channel.onopen = go; };
      it.ready = pc.setRemoteDescription({ type: 'offer', sdp: offer }).then(() => pc.setLocalDescription());
    }
    await it.ready;
    addNew(it.pc, offer, it.had);
    return it.pc.localDescription.sdp;
  }
  async function keep(url) {
    while (!over) {
      let box;
      try {
        await new Promise((dropped, failed) => tracker(url, room, me, async m => {
          const note = m.offer && await open(String(m.offer.sdp));
          if (over || typeof note?.sdp !== 'string' || answers.size > 200) return;
          const g = m.peer_id;
          const sdp = await answer(g, note.sdp).catch(() => null);
          if (sdp) box?.send({ to_peer_id: g, offer_id: m.offer_id, answer: { type: 'answer', sdp: await seal({ sdp }) } });
        }, dropped).then(b => { if (over) return b.close(); box = b; boxes.add(b); isUp(); }, failed));
      } catch { /* this one is down: the others carry on */ }
      boxes.delete(box);
      if (!over) await Promise.race([sleep(4000), new Promise(r => { hurry.add(r); })]);
    }
  }
  services().forEach(keep);
  return {
    stop() { over = true; boxes.forEach(b => b.close()); },
    fresh() { for (const b of [...boxes]) b.drop(); setTimeout(() => { hurry.forEach(r => r()); hurry.clear(); }, 50); },
  };
}
async function trackerJoin(code, say) {
  const { room, seal, open } = await lock(code), me = newId(), pc = new RTCPeerConnection(ice()), boxes = new Set(), had = new Set();
  let answered = null, over = false;
  const dc = pc.createDataChannel('game');
  const linked = new Promise(r => { dc.onopen = r; });
  const state = services().map(() => 'waiting');
  async function keep(url, i) {
    while (!over) {
      let box;
      try {
        await new Promise((dropped, failed) => tracker(url, room, me, async m => {
          const note = m.answer && await open(String(m.answer.sdp));
          if (!note?.sdp || over) return;
          if (!answered) { lines(note.sdp).forEach(l => had.add(l)); answered = pc.setRemoteDescription({ type: 'answer', sdp: note.sdp }); say?.('Found the host. Connecting.'); }
          await answered;
          addNew(pc, note.sdp, had);
        }, dropped).then(async b => {
          if (over) return b.close();
          box = b; boxes.add(b); state[i] = 'ok';
          // a tracker hands each offer to one random member of the room, so everyone gets a copy; only the host answers
          while (!over && boxes.has(b)) {
            const sdp = await seal({ sdp: pc.localDescription.sdp });
            b.send({ uploaded: 0, downloaded: 0, left: 1, numwant: 8, offers: Array.from({ length: 8 }, () => ({ offer_id: newId(), offer: { type: 'offer', sdp } })) });
            await sleep(2000);
          }
        }, failed));
      } catch (e) { state[i] = e.message; }
      boxes.delete(box);
      if (!over) await sleep(2000);
    }
  }
  try {
    await pc.setLocalDescription();
    services().forEach(keep);
    // patient on purpose: the host may be in another app sending the code
    await Promise.race([linked, (async () => {
      for (const end = Date.now() + (globalThis.__patience || 60000); Date.now() < end && !answered;) { await sleep(500); if (Date.now() > end - 45000 && boxes.size) say?.('Waiting for the host to come back to the game.'); }
      if (answered) await sleep(30000);
    })()]);
    if (dc.readyState !== 'open') { const why = 'T ' + state.join('/'); throw answered ? problem(3, NO_LINK, pc.iceConnectionState) : state.includes('ok') ? problem(1, NO_ROOM, why) : problem(0, NO_SERVICE, why); }
    return fromChannel(pc, dc);
  } catch (e) { pc.close(); throw e; }
  finally { over = true; boxes.forEach(b => b.close()); }
}

// ---- both together ----
const direct = {
  listen(code, onConn) {
    return new Promise((resolve, reject) => {
      let over = false, peer = null, trackers = null, last = Date.now();
      // a phone that dozed or switched apps comes back with lines that look open and are dead, so they are all renewed
      const fresh = () => { last = Date.now(); trackers?.fresh(); if (peer && !peer.destroyed) { if (peer.disconnected) peer.reconnect(); else peer.disconnect(); } };
      const watch = setInterval(() => { const slept = Date.now() - last > 6000; last = Date.now(); if (slept) fresh(); }, 1000);
      globalThis.addEventListener?.('online', fresh);
      const room = {
        close() { over = true; clearInterval(watch); globalThis.removeEventListener?.('online', fresh); peer?.destroy(); trackers?.stop(); },
        wake: fresh,
      };
      const up = () => { clearTimeout(t); resolve(room); };
      const t = setTimeout(() => { room.close(); reject(problem(0, NO_SERVICE, 'host')); }, 30000);
      trackerHost(code, onConn, up).then(t => { trackers = t; if (over) t.stop(); });
      (async () => {
        while (!over && !peer) {
          try { peer = await reach(PREFIX + code); } catch { await sleep(3000); } // the old tab can hold the code for a while
        }
        if (over) return peer?.destroy();
        peer.on('connection', c => onConn(fromPeer(c)));
        peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
        up();
      })();
    });
  },
  // both ways keep knocking for about a minute; the first one through wins
  async connect(code, say) {
    let won = null, over = false;
    const knock = async () => {
      for (;;) {
        try { return await peerJoin(code); } catch (e) { if (over) throw e; await sleep(1500); if (over) throw e; }
      }
    };
    const first = p => p.then(c => { if (won) { c.close(); return new Promise(() => {}); } over = true; return won = c; });
    const slow = first(trackerJoin(code, say)).finally(() => { over = true; });
    try { return await Promise.any([first(knock()), slow]); }
    catch (e) { throw e.errors.sort((a, b) => (b.rank ?? -1) - (a.rank ?? -1))[0]; }
  },
};
export const transport = () => globalThis.__transport || direct;
