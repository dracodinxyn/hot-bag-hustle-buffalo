// Cache name derives from js/version.mjs BUILD_VERSION, passed as ?v= at registration (index.html).
const V = new URL(self.location.href).searchParams.get('v') || 'dev';
const C = 'hbh-v' + V.replace(/[^0-9a-z.\-]/gi, '') + '-r8';
const F = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './data/bigmap/core.json',
  './data/PROVENANCE.json',
  './js/game.mjs',
  './js/dashcam-view.mjs',
  './js/glamour-cutout.mjs',
  './js/ride-conversation.mjs',
  './js/ride-missions.mjs',
  './js/comedy.mjs',
  './js/ai-driver.mjs',
  './js/mechanic-shop.mjs',
  './js/reports.mjs',
  './js/bills-event.mjs',
  './js/clock-road.mjs',
  './js/real-runtime.mjs',
  './js/characters.mjs',
  './js/story-content.mjs',
  './js/parts.mjs',
  './js/gps.mjs',
  './js/economy.mjs',
  './js/save.mjs',
  './js/offline-stash.mjs',
  './js/graph.mjs',
  './js/spatial.mjs',
  './js/sprites.mjs',
  './js/police-quest.mjs',
  './js/quests-wallclock.mjs',
  './js/offline-piecewise.mjs',
  './js/version.mjs',
  './js/patch-notes.mjs',
  './js/progression.mjs',
  './js/goals.mjs',
  './js/random-events.mjs',
  './js/bagel-pass.mjs',
  './js/stats.mjs',
  './js/sfx.mjs',
  './js/hustle-ui.mjs',
  './js/hot-tokens.mjs',
  './js/token-store-config.mjs',
  './js/turbo.mjs',
  './js/signals.mjs',
  './js/ambient-traffic.mjs',
  './js/car-sprites.mjs',
  './js/roads.mjs',
  './js/road-render.mjs',
  './js/collisions.mjs',
  './js/map-frame.mjs',
  './js/map-connect.mjs',
  './js/highway.mjs',
  './js/map-color.mjs',
  './js/routable.mjs',
  './js/map-hq.mjs',
  './js/flips-corner.mjs',
  './js/buffalo-flavor.mjs',
  './js/planes.mjs',
  './js/bigmap-render.mjs',
  './js/bigmap-load.mjs',
  './js/bigmap-codec.mjs',
  './js/pedestrians.mjs',
  './js/interview.mjs',
  './js/drive-mode.mjs',
  './js/buffalo-inside-jokes.json',
  './js/map-load.mjs',
  './js/flow.mjs',
  './js/phone.mjs',
  './js/hbh-auth.js',
  './js/accounts-config.mjs',
  './js/accounts-css.mjs',
  './js/accounts-errors.mjs',
  './js/accounts-state.mjs',
  './js/accounts-submit.mjs',
  './js/accounts-board.mjs',
  './js/accounts-ui.mjs',
  './js/display-name.mjs',
  './js/phone-nudge.mjs',
  './js/save-safety.mjs',
  './css/accounts.css',
];
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(C).then((c) => c.addAll(F)).then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== C).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  // Only same-origin HTTP(S) GETs may enter the runtime cache.
  const safeGet = e.request.method === 'GET' && e.request.cache !== 'no-store'
    && !e.request.headers?.has('authorization') && !e.request.headers?.has('range') && (() => {
    const url = new URL(e.request.url);
    return /^https?:$/.test(url.protocol) && url.origin === self.location.origin;
  })();
  if (!safeGet) return;
  const reqUrl = new URL(e.request.url);
  if (reqUrl.pathname === '/api' || reqUrl.pathname.startsWith('/api/')) return;
  const response = fetch(e.request).then(async (r) => {
    if (r.ok && r.type !== 'opaque' && r.type !== 'opaqueredirect' && r.status !== 206
      && !/no-store/i.test(r.headers?.get('cache-control') || '')
      && (!r.url || new URL(r.url).origin === self.location.origin)) {
      try {
        await caches.open(C).then((c) => c.put(e.request, r.clone()));
      } catch (_) { /* A quota/cache error must not hide a healthy network response. */ }
    }
    return r;
  }).catch(() => caches.match(e.request));
  // Register synchronously; worker stays alive until every cache write settles.
  e.waitUntil(response.then(() => undefined));
  e.respondWith(response);
});
