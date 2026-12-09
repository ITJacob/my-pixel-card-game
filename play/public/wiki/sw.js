/* wiki 离线缓存： precache 骨架 + 运行时缓存同源自举 */
/* ["index.html", "style.css", "manifest.webmanifest", "rules/战场玩法.html"] 由 Site.write() 按实际生成页动态注入；CACHE 版本随结构变更 bump */
const CACHE = 'wiki-v3';
const CORE = ["index.html", "style.css", "manifest.webmanifest", "rules/战场玩法.html"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    })));
});
