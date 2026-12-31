/* Pinball used to install its own service worker, which kept a second 9 MB
   copy of the game and went on serving old pages. The arcade's worker does
   that job now. This one replaces the old one, tidies up and removes itself. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pinball-')) await caches.delete(k);
    await self.registration.unregister();
  })());
});
