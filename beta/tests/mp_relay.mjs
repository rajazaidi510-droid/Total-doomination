// An in-memory stand-in for the transport: same interface, no network.
export function network() {
  const rooms = new Map();
  const pair = () => {
    const make = () => ({ h: {}, on(e, f) { (this.h[e] ||= []).push(f); }, emit(e, d) { for (const f of this.h[e] || []) f(d); } });
    const a = make(), b = make();
    let open = true;
    for (const [x, y] of [[a, b], [b, a]]) {
      x.send = d => { if (open) setImmediate(() => y.emit('data', d)); };
      x.close = () => { if (!open) return; open = false; setImmediate(() => { a.emit('close'); b.emit('close'); }); };
    }
    return [a, b];
  };
  return {
    async listen(code, onConn) { rooms.set(code, onConn); return { close: () => rooms.delete(code) }; },
    async connect(code) {
      if (!rooms.has(code)) throw new Error('There is no room with that code right now.');
      const [mine, theirs] = pair();
      rooms.get(code)(theirs);
      return mine;
    },
  };
}
