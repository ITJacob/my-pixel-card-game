const SHELL_CACHE = 'mpcg-shell-v1';
const ASSETS_CACHE = 'mpcg-assets-v1';

const BASE_URL = new URL('./', self.location.href).href;
const INDEX_URL = new URL('./index.html', BASE_URL).href;
const WIKI_URL = new URL('./wiki/', BASE_URL).href;
const WIKI_INDEX_URL = new URL('./wiki/index.html', BASE_URL).href;

function withTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

async function putSafe(cache, key, response) {
  try {
    await cache.put(key, response);
  } catch {}
}

async function cacheAssetUrl(url) {
  const cache = await caches.open(ASSETS_CACHE);
  const cached = await cache.match(url, { ignoreVary: true });
  if (cached) return;
  try {
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (response.ok) await putSafe(cache, url, response);
  } catch {}
}

async function precacheApp() {
  const shell = await caches.open(SHELL_CACHE);
  const preloadUrls = new Set([
    new URL('./manifest.webmanifest', BASE_URL).href,
    new URL('./icons/icon.svg', BASE_URL).href,
    new URL('./icons/icon-192.png', BASE_URL).href,
    new URL('./icons/icon-512.png', BASE_URL).href,
    new URL('./icons/icon-maskable-192.png', BASE_URL).href,
    new URL('./icons/icon-maskable-512.png', BASE_URL).href,
    new URL('./icons/apple-touch-icon-180.png', BASE_URL).href,
  ]);

  try {
    const response = await fetch(new Request(BASE_URL, { cache: 'reload' }));
    if (response.ok) {
      const html = await response.clone().text();
      await putSafe(shell, BASE_URL, response.clone());
      await putSafe(shell, INDEX_URL, response.clone());

      const entryRefs = new Set(html.match(/assets\/[A-Za-z0-9_.-]+\.(?:js|css)/g) || []);
      const jsTexts = [];
      await Promise.all([...entryRefs].map(async (ref) => {
        const url = new URL('./' + ref, BASE_URL).href;
        preloadUrls.add(url);
        try {
          const assetResponse = await fetch(new Request(url, { cache: 'reload' }));
          if (!assetResponse.ok) return;
          const cache = await caches.open(ASSETS_CACHE);
          await putSafe(cache, url, assetResponse.clone());
          if (ref.endsWith('.js')) jsTexts.push(await assetResponse.text());
        } catch {}
      }));

      for (const text of jsTexts) {
        const chunkNames = new Set(text.match(/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{6,}\.(?:js|css)/g) || []);
        for (const name of chunkNames) {
          preloadUrls.add(new URL('./assets/' + name, BASE_URL).href);
        }
      }
    }
  } catch {}

  await Promise.allSettled([...preloadUrls].map((url) => cacheAssetUrl(url)));

  try {
    const wikiResponse = await fetch(new Request(WIKI_URL, { cache: 'reload' }));
    if (wikiResponse.ok) {
      await putSafe(shell, WIKI_URL, wikiResponse.clone());
      await putSafe(shell, WIKI_INDEX_URL, wikiResponse.clone());
    }
  } catch {}
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await precacheApp();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const current = new Set([SHELL_CACHE, ASSETS_CACHE]);
    await Promise.all(keys
      .filter((key) => key.startsWith('mpcg-') && !current.has(key))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function handleNavigation(request) {
  try {
    const fresh = await withTimeout(request, 3500);
    if (fresh && fresh.ok) {
      const shell = await caches.open(SHELL_CACHE);
      await putSafe(shell, request.url, fresh.clone());
      const cleanUrl = request.url.split('?')[0].replace(/#.*$/, '');
      if (cleanUrl === BASE_URL || cleanUrl === INDEX_URL || cleanUrl + '/' === BASE_URL) {
        await putSafe(shell, BASE_URL, fresh.clone());
        await putSafe(shell, INDEX_URL, fresh.clone());
      }
      return fresh;
    }
  } catch {}

  const cleanRequestUrl = request.url.split('?')[0].split('#')[0];
  const isWikiPage = cleanRequestUrl === WIKI_URL.slice(0, -1)
    || cleanRequestUrl.startsWith(WIKI_URL)
    || cleanRequestUrl.startsWith(WIKI_INDEX_URL.slice(0, -'index.html'.length));

  const cached = await caches.match(request.url, { ignoreVary: true, ignoreSearch: true });
  if (cached) return cached;

  if (isWikiPage) {
    const wikiCandidates = cleanRequestUrl.endsWith('/')
      ? [cleanRequestUrl + 'index.html', WIKI_URL, WIKI_INDEX_URL]
      : [cleanRequestUrl + '/', WIKI_URL, WIKI_INDEX_URL];
    for (const candidate of wikiCandidates) {
      const wikiCached = await caches.match(candidate, { ignoreVary: true });
      if (wikiCached) return wikiCached;
    }
    return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>离线资料库</title><body style="font-family:sans-serif;padding:2rem;background:#f3ead5;color:#282720"><h1>当前离线</h1><p>该资料库页面尚未缓存，请联网打开一次后再离线访问。</p><p><a href="' + BASE_URL + '">返回游戏首页</a></p></body></html>', {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const rootCached = await caches.match(BASE_URL, { ignoreVary: true });
  if (rootCached) return rootCached;
  const indexCached = await caches.match(INDEX_URL, { ignoreVary: true });
  if (indexCached) return indexCached;
  return new Response('当前离线，尚未缓存该页面。', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function handleNetworkFirstAsset(request) {
  try {
    const fresh = await withTimeout(request, 3500);
    if (fresh && fresh.ok) {
      const cache = await caches.open(ASSETS_CACHE);
      await putSafe(cache, request.url, fresh.clone());
      return fresh;
    }
  } catch {}
  const cached = await caches.match(request.url, { ignoreVary: true });
  return cached || Response.error();
}

async function handleCacheFirstAsset(request) {
  const cache = await caches.open(ASSETS_CACHE);
  const cached = await cache.match(request.url, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && (response.type === 'basic' || response.type === 'default')) {
    await putSafe(cache, request.url, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(BASE_URL)) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (url.pathname.endsWith('manifest.webmanifest')) {
    event.respondWith(handleNetworkFirstAsset(request));
    return;
  }
  if (url.pathname.includes('/assets/') || ['script', 'style', 'font', 'image'].includes(request.destination)) {
    event.respondWith(handleCacheFirstAsset(request));
  }
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
