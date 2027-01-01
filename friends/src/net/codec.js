// Messages are JSON. Big ones travel deflated. Sending and receiving keep their order.
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export function wrap(conn, onMsg, onClose) {
  let out = Promise.resolve(), inn = Promise.resolve();
  const c = {
    bytes: 0, // sent so far, for the bandwidth figure
    send(msg) {
      out = out.then(async () => {
        const text = JSON.stringify(msg);
        const data = text.length < 1200 ? text : await pipe(text, new CompressionStream('deflate-raw'));
        c.bytes += data.length;
        conn.send(data);
      }).catch(() => c.close());
      return out;
    },
    close() { conn.close(); },
  };
  conn.on('data', data => {
    inn = inn.then(async () => {
      const text = typeof data === 'string' ? data : new TextDecoder().decode(await pipe(data, new DecompressionStream('deflate-raw')));
      onMsg(JSON.parse(text), c);
    }).catch(e => console.warn('bad message', e?.message));
  });
  // after what already arrived: a goodbye must be read before the line is seen to drop
  conn.on('close', () => { inn = inn.then(() => onClose?.(c)); });
  return c;
}
