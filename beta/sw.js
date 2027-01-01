// Full precache, cache first. A new version waits until the player asks, so an open page is never broken.
const VERSION = '85e02f720816';
const FILES = ["./","css/app.css","data/companies.json","data/map.json","data/world.json","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","icons/icon.svg","index.html","manifest.webmanifest","src/core/config.js","src/core/game.js","src/core/rng.js","src/core/save.js","src/core/state.js","src/core/util.js","src/map/data.js","src/map/renderer.js","src/net/check.js","src/net/codec.js","src/net/guest.js","src/net/host.js","src/net/patch.js","src/net/transport.js","src/net/view.js","src/sim/ai.js","src/sim/air.js","src/sim/armies.js","src/sim/battle.js","src/sim/blocs.js","src/sim/build.js","src/sim/chaos_config.js","src/sim/decisions.js","src/sim/diplomacy.js","src/sim/disputes.js","src/sim/economy.js","src/sim/events.js","src/sim/geo.js","src/sim/geo_config.js","src/sim/intel.js","src/sim/invest.js","src/sim/market.js","src/sim/nation.js","src/sim/passages.js","src/sim/paths.js","src/sim/projects.js","src/sim/research.js","src/sim/trade.js","src/sim/unrest.js","src/sim/victory.js","src/sim/world.js","src/ui/affairs.js","src/ui/app.js","src/ui/blocs.js","src/ui/common.js","src/ui/companies.js","src/ui/country.js","src/ui/dialogs.js","src/ui/disputes.js","src/ui/dom.js","src/ui/economy.js","src/ui/extras.js","src/ui/feel.js","src/ui/flags.js","src/ui/fmt.js","src/ui/game.js","src/ui/icons.js","src/ui/menu.js","src/ui/modes.js","src/ui/mp.js","src/ui/nation.js","src/ui/newgame.js","src/ui/planner.js","src/ui/prefs.js","src/ui/province.js","src/ui/records.js","src/ui/sheets.js","src/ui/update.js","src/ui/war.js","src/ui/widgets.js","src/ui/world.js","src/vendor/peerjs.LICENSE.txt","src/vendor/peerjs.min.js"];
const CACHE = 'beta-doomination-' + VERSION; // not 'doomination-...': the solo game's worker deletes those

self.addEventListener('install', e => {
  // cache: 'reload' so a new version never precaches a stale copy from the HTTP cache
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
  self.skipWaiting(); // the beta changes often: the next visit always gets the newest copy
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('beta-doomination-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => (await c.match(e.request, { ignoreSearch: true }))
    || (e.request.mode === 'navigate' && await c.match('index.html'))
    || fetch(e.request)));
});
