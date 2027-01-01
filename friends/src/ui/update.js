// Multiplayer needs the internet anyway, so there is no offline copy here: old ones kept hiding fixes. Clears any left behind.
export function initUpdates() {
  navigator.serviceWorker?.getRegistrations().then(all => all.forEach(r => /\/(beta|friends)\/$/.test(r.scope) && r.unregister())).catch(() => {});
}
