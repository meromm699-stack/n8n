// Service worker for «مولّد الورك فلو» — network-first shell, never caches API calls.
const CACHE = 'wfgen-shell-20261218-v12180336';
const SHELL = './index.html';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([SHELL])).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k.indexOf('wfgen-shell-') === 0).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode !== 'navigate') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    try {
      const fresh = await fetch(req, { cache: 'no-store' });
      if (!fresh || !fresh.ok) throw new Error('bad response');
      const c = await caches.open(CACHE);
      if (new URL(fresh.url || req.url).pathname.endsWith('/index.html')) c.put(SHELL, fresh.clone());
      return fresh;
    } catch (err) {
      const c = await caches.open(CACHE);
      const hit = await c.match(SHELL);
      return hit || new Response('مفيش اتصال بالإنترنت، والتطبيق مش متسجل على الجهاز.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
