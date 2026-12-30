/* ===========================================================
   CASCADE — service worker, used only when the game is opened on
   its own rather than from the arcade shelf.

   Answers from the cache at once, then refreshes every file in the
   background, so a deploy arrives on the next launch and there is no
   version number to bump. It touches no cache but its own.
   =========================================================== */

const CACHE = 'cascade';
const FILES = [
  './', 'index.html', 'style.css', 'engine.js', 'graphics.js', 'game.js', 'manifest.json', 'icon.png',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // The first version of Cascade kept its files in caches named like this.
  for (const name of await caches.keys()) if (name.startsWith('cascade-v')) await caches.delete(name);
  await self.clients.claim();
})()));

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
