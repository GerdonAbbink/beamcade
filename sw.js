// BeamCade offline cache: keeps the game, three.js and the font so it starts without internet
const CACHE = 'beamcade-v118';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './sim.js', './protocol.js', './net.js', './mp-client.js', './mp-sync.js', './p2p.js', './lowpoly.js', './device.js', 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'];
const CACHE_HOSTS = { 'cdnjs.cloudflare.com': 1, 'fonts.googleapis.com': 1, 'fonts.gstatic.com': 1 };
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
function swBypass(url) {
  // Firebase Auth, Google Identity, gstatic SDK, Firestore: never cache or rewrite
  if (url.origin === self.location.origin) {
    if (/\/__\/auth(\/|$)|\/__\/firebase(\/|$)/.test(url.pathname)) return true;
    // dedicated multiplayer HTTP must never be cached or rewritten
    if (/^\/(health|matchmake|rooms|ws|room|ice)(\/|$)/.test(url.pathname)) return true;
    return false;
  }
  // cross-origin game servers, WebSocket endpoints, Firebase: always go to the network
  if (!CACHE_HOSTS[url.hostname]) return true;
  return false;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (e.request.headers.get('upgrade') === 'websocket') return;
  if (swBypass(url)) return;
  // the game page: try the network first so updates arrive, fall back to the cache offline
  if (e.request.mode === 'navigate' || url.pathname.endsWith('index.html')) {
    // on a slow connection, wait at most 2.5 s for the network, then start from the cached copy (the fresh one is still saved for next time)
    const net = fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; });
    e.respondWith(caches.match(e.request).then(c => c || caches.match('./index.html')).then(c => c
      ? Promise.race([net.catch(() => c), new Promise(ok => setTimeout(() => ok(c), 2500))])
      : net));
    return;
  }
  // same-origin assets, three.js, fonts, icons: cache first
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return res; })));
});
