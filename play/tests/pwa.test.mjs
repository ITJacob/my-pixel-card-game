import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isIosDevice } from '../.test-dist/pwa.js';

test('iOS device detection covers iPhone/iPad UA and iPadOS desktop-mode UA with touch', () => {
  assert.equal(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Safari/604.1', 'iPhone', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/604.1', 'iPad', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', 'MacIntel', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', 'MacIntel', 0), false);
  assert.equal(isIosDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0.0.0 Mobile Safari/537.36', 'Linux armv8l', 5), false);
  assert.equal(isIosDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36', 'Win32', 10), false);
});

function loadServiceWorkerHarness() {
  const listeners = new Map();
  const store = new Map();
  const normKey = (key) => typeof key === 'string' ? key.split('?')[0] : key.url.split('?')[0];
  const cache = {
    async match(key) { return store.get(normKey(key)); },
    async put(key, value) { store.set(normKey(key), value); },
  };
  const caches = {
    async open() { return cache; },
    async match(key) { return store.get(normKey(key)); },
    async keys() { return []; },
    async delete() { return true; },
  };
  const self = {
    location: { href: 'https://example.test/sub/sw.js', origin: 'https://example.test' },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    async skipWaiting() {},
    clients: { async claim() {} },
  };
  const context = {
    self, caches, URL, Request, Response, AbortController, Set, Map, Promise,
    setTimeout, clearTimeout,
    fetch: async () => { throw new Error('offline'); },
  };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), context, { filename: 'sw.js' });
  return { listeners, store, self };
}

function navigate(harness, url) {
  let responsePromise = null;
  const event = {
    request: { url, method: 'GET', mode: 'navigate' },
    respondWith(value) { responsePromise = Promise.resolve(value); },
  };
  for (const listener of harness.listeners.get('fetch') || []) listener(event);
  return responsePromise;
}

test('service worker offline wiki navigation never falls back to game homepage', async () => {
  const harness = loadServiceWorkerHarness();
  const base = 'https://example.test/sub/';
  harness.store.set(base, new Response('GAME_HOME_HTML', { status: 200 }));
  harness.store.set(`${base}index.html`, new Response('GAME_HOME_HTML', { status: 200 }));

  const wikiUncached = await navigate(harness, `${base}wiki/mechanics.html`);
  assert.equal(wikiUncached.status, 503);
  const text = await wikiUncached.text();
  assert.match(text, /资料库/);
  assert.ok(!text.includes('GAME_HOME_HTML'));

  harness.store.set(`${base}wiki/`, new Response('WIKI_INDEX_HTML', { status: 200 }));
  const wikiHome = await navigate(harness, `${base}wiki/`);
  assert.equal(await wikiHome.text(), 'WIKI_INDEX_HTML');

  const gameRoute = await navigate(harness, `${base}some-route`);
  assert.equal(await gameRoute.text(), 'GAME_HOME_HTML');
});
