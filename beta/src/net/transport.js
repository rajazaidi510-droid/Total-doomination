// The only file that knows how players reach each other: two messages the players pass to each other
// themselves (WhatsApp or anything), so no matchmaking service is involved.
//   listen(code, onConn) -> {invite(), close()}    invite() -> {text, accept(reply)}
//   connect(inviteText, onReply) -> conn           onReply(text) is what the guest sends back
//   conn: send(string|bytes), on('data'|'close', fn), close()
// Tests of the game logic replace it by setting globalThis.__transport.

// free helpers that let two phones see each other; the game data stays encrypted between them
const relay = ['eu', 'us'].flatMap(r => [`turn:${r}-0.turn.peerjs.com:3478`, `turn:${r}-0.turn.peerjs.com:3478?transport=tcp`]);
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: relay, username: 'peerjs', credential: 'peerjsp' }] };
const CHUNK = 16000, GATHER = 6000, ANSWER = 300000;
const MORE = 1, TEXT = 2;

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function pack(kind, sdp) {
  const z = await pipe(new TextEncoder().encode(sdp), new CompressionStream('deflate-raw'));
  return `TD${kind}.` + btoa(Array.from(z, c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// finds the code inside whatever was pasted, so copying the whole WhatsApp message works
async function unpack(kind, pasted) {
  const what = kind === 'I' ? 'invite' : 'reply';
  const code = new RegExp(`TD${kind}\\.([A-Za-z0-9_-]{40,8000})`).exec(String(pasted))?.[1];
  if (!code) throw new Error(`That is not the ${what}. Copy the whole message and paste it again.`);
  try {
    const z = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    return new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw')));
  } catch { throw new Error(`The ${what} is cut off. Copy the whole message and paste it again.`); }
}
// one complete description, addresses included, so a single message each way is enough
async function describe(pc, description) {
  await pc.setLocalDescription(description);
  if (pc.iceGatheringState !== 'complete') await new Promise(done => {
    setTimeout(done, GATHER);
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done());
  });
  return pc.localDescription.sdp;
}
// a data channel only takes small messages, so big ones travel in pieces
function channel(pc, dc) {
  const h = { data: [], close: [] };
  let parts = [], closed = false;
  const end = () => { if (closed) return; closed = true; dc.close(); pc.close(); for (const f of h.close) f(); };
  dc.binaryType = 'arraybuffer';
  dc.onclose = end;
  pc.addEventListener('connectionstatechange', () => ['failed', 'closed'].includes(pc.connectionState) && end());
  dc.onmessage = ({ data }) => {
    const b = new Uint8Array(data);
    parts.push(b.subarray(1));
    if (b[0] & MORE) return;
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
    parts = [];
    for (const f of h.data) f(b[0] & TEXT ? new TextDecoder().decode(all) : all);
  };
  return {
    on: (event, f) => h[event].push(f),
    close: end,
    send(msg) {
      if (dc.readyState !== 'open') return;
      const text = typeof msg === 'string', bytes = text ? new TextEncoder().encode(msg) : new Uint8Array(msg);
      for (let at = 0; at === 0 || at < bytes.length; at += CHUNK) {
        const piece = bytes.subarray(at, at + CHUNK), out = new Uint8Array(piece.length + 1);
        out[0] = (at + CHUNK < bytes.length ? MORE : 0) | (text ? TEXT : 0);
        out.set(piece, 1);
        dc.send(out);
      }
    },
  };
}

const manual = {
  once: true, // an invite works one time: a dropped guest needs a new one
  async listen(code, onConn) {
    const peers = new Set();
    return {
      async invite() {
        const pc = new RTCPeerConnection(ICE), dc = pc.createDataChannel('game');
        peers.add(pc);
        dc.onopen = () => onConn(channel(pc, dc));
        return {
          text: await pack('I', await describe(pc, await pc.createOffer())),
          async accept(reply) {
            const sdp = await unpack('R', reply);
            try { await pc.setRemoteDescription({ type: 'answer', sdp }); }
            catch { throw new Error('That reply does not belong to this invite. Send him the newest one.'); }
          },
        };
      },
      close: () => peers.forEach(pc => pc.close()),
    };
  },
  async connect(invite, onReply) {
    const sdp = await unpack('I', invite);
    const pc = new RTCPeerConnection(ICE);
    // 'failed' is ignored on purpose: until the host pastes the reply nothing answers, the phone calls that
    // failed after about 15 s, and it still connects once the host's side starts knocking
    let mine = '';
    const opened = new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        const kinds = text => [...new Set(Array.from(text.matchAll(/ typ (\w+)/g), m => m[1]))].join('+') || 'none';
        reject(new Error(`The connection did not open. Ask the host for a new invite. (reason: you ${kinds(mine)}, host ${kinds(sdp)})`));
        pc.close();
      }, ANSWER);
      pc.ondatachannel = ({ channel: dc }) => { dc.onopen = () => { clearTimeout(t); resolve(channel(pc, dc)); }; };
    });
    await pc.setRemoteDescription({ type: 'offer', sdp });
    mine = await describe(pc, await pc.createAnswer());
    onReply?.(await pack('R', mine));
    return opened;
  },
};
export const transport = () => globalThis.__transport || manual;
