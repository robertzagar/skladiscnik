self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.allSettled([
      caches.open('skladisce-cache').then((cache) => {
        return cache.addAll([
          './index.html',
          './style.css',
          './game.js?v=6',
          './manifest.json'
        ]);
      }),
      self.skipWaiting()
    ]).then(() => {
      console.log('Cache updated and waiting to activate');
    })
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});
