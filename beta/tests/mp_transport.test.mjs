import test from 'node:test';
import assert from 'node:assert';
test('a blocked broker is tried four times and the reason reaches the screen', async () => {
  let made = 0;
  globalThis.document = { createElement: () => ({}), head: { append: s => queueMicrotask(s.onload) } };
  globalThis.Peer = class { constructor() { made++; } on(ev, fn) { if (ev === 'error') queueMicrotask(() => fn({ type: 'socket-error' })); } destroy() {} };
  const { transport } = await import('../src/net/transport.js');
  await assert.rejects(transport().connect('ABCDE'), /matchmaking service.*\(reason: socket-error, build \d+\)/);
  assert.equal(made, 4);
});
