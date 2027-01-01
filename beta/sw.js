// Multiplayer moved to ../friends/. This clears the old offline copy and sends open tabs there.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('beta-doomination-')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) if (new URL(c.url).pathname.includes('/beta/')) c.navigate(new URL('../friends/', self.registration.scope).href).catch(() => {});
})()));
