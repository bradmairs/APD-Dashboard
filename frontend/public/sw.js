// Opens Site mode (/site) without signal. Only pages under /site use this;
// the rest of the dashboard always comes from the server. Records and photos
// are kept by the page itself (src/site/store.ts), never here.
const CACHE = "apd-site";
const PAGE = "/site";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// The newest page if it answers within 4 seconds, else the kept copy.
async function page(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(PAGE, { ignoreVary: true });
  const fresh = fetch(request).then(async (res) => {
    if (res.ok) await cache.put(PAGE, res.clone());
    return res;
  });
  if (!kept) return fresh;
  const wait = new Promise((done) => setTimeout(() => done(kept.clone()), 4000));
  return Promise.race([fresh.then((res) => (res.ok ? res : kept), () => kept), wait]);
}

// Built files have their contents in their name, so a kept one never goes stale.
// ignoreVary: the server marks them as varying by request header; they do not.
async function asset(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request.url, { ignoreVary: true });
  if (kept) return kept;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (e.request.mode === "navigate") {
    if (url.pathname === PAGE) e.respondWith(page(e.request));
  } else if (url.pathname.startsWith("/assets/")) {
    e.respondWith(asset(e.request));
  }
});
