// The service worker (guide chapter 34). Built by the serviceWorker() plugin in vite.config.ts, which fills in the
// VERSION and PRECACHE constants below from the build, and emits it as /sw.js. Production only.
//
// The rules:
//   The shell (HTML, CSS, JavaScript, fonts, icons) is precached and served cache-first: it changes only on deploy,
//     and a deploy is a new worker with a new cache. Page navigations try the network first, so a deploy shows.
//   Data is network-first. Offline, the last copy is served with an x-isa-offline header that puts a visible
//     "you are offline, showing data from <time>" banner on every screen.
//   Never a portfolio without expiry: a copy older than 24 hours is deleted, not shown. Signing out deletes them all.
//   The session check is kept only while it says "signed in", in the same cache and with the same expiry, so the
//     app opens offline; "signed out" or a 401 deletes everything.
//   Never cached at all: the health check and usage counting.
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = `isa-shell-${VERSION}`;
const DATA = 'isa-data';
const DATA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const NEVER_CACHE = new Set(['/api/health', '/api/usage']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('isa-shell-') && k !== SHELL).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// The page posts this on sign-out: holdings data must not outlive the session on this device.
self.addEventListener('message', (event) => {
  if (event.data === 'clear-data') event.waitUntil(caches.delete(DATA));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (!NEVER_CACHE.has(url.pathname)) event.respondWith(networkFirstData(request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

async function networkFirstData(request) {
  const url = new URL(request.url);
  const cache = await caches.open(DATA);
  try {
    // Revalidate with the server every time: the browser's own cache would hand back a private response for a
    // minute after sign-out, and this worker would save it again.
    const response = await fetch(request, { cache: 'no-cache' });
    const isSession = url.pathname === '/api/session';
    const session = isSession
      ? await response
          .clone()
          .json()
          .catch(() => null)
      : null;
    const signedOut = isSession && session?.authenticated !== true;
    if (response.status === 401 || signedOut) {
      // Signed out, or the session expired: nothing of the portfolio stays behind.
      await caches.delete(DATA);
    } else if (response.ok) {
      const headers = new Headers(response.headers);
      headers.set('x-isa-cached-at', new Date().toISOString());
      await cache.put(request, new Response(await response.clone().blob(), { status: 200, headers }));
    }
    return response;
  } catch {
    const hit = await cache.match(request);
    const cachedAt = hit ? Date.parse(hit.headers.get('x-isa-cached-at') ?? '') : NaN;
    if (hit && Date.now() - cachedAt < DATA_MAX_AGE_MS) {
      const headers = new Headers(hit.headers);
      headers.set('x-isa-offline', new Date(cachedAt).toISOString());
      return new Response(await hit.blob(), { status: 200, headers });
    }
    if (hit) await cache.delete(request);
    return new Response(
      JSON.stringify({
        error: {
          code: 'UPSTREAM_DOWN',
          message: 'You are offline, and there is no copy of this from the last 24 hours.',
        },
      }),
      { status: 503, headers: { 'content-type': 'application/json', 'x-isa-offline': 'none' } },
    );
  }
}

async function networkFirstPage(request) {
  try {
    return await fetch(request);
  } catch {
    return (await caches.match('/index.html')) ?? Response.error();
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && new URL(request.url).pathname.startsWith('/assets/')) {
    const cache = await caches.open(SHELL);
    await cache.put(request, response.clone());
  }
  return response;
}
