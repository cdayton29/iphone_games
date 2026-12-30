/* ===========================================================
   CRUMPLE — service worker, used only when the game is opened on
   its own rather than from the arcade shelf.

   Answers from the cache at once, then refreshes every file in the
   background, so a deploy arrives on the next launch and there is no
   version number to bump. It touches no cache but its own.
   =========================================================== */

const CACHE = 'crumple';
const FILES = [
  './', 'index.html', 'styles.css', 'rooms.js', 'light.js', 'graphics.js', 'engine.js', 'tricks.js', 'script.js',
  'light/office.webp', 'light/classroom.webp', 'light/rooftop.webp', 'light/train.webp',
  'manifest.webmanifest', 'icon.png',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** Put back anything missing: other workers on this site clear caches wholesale. */
async function refill(cache) {
  for (const f of FILES) {
    if (!(await cache.match(f))) await cache.add(f).catch(() => {});
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req.url, { cache: 'no-cache' }).then(async (res) => {
      if (res.ok) await cache.put(req.url.split('?')[0], res.clone());
      return res;
    });
    if (req.mode === 'navigate') event.waitUntil(refill(cache));
    if (hit) {
      event.waitUntil(fresh.catch(() => {}));
      return hit;
    }
    return fresh.catch(() => Response.error());
  })());
});
