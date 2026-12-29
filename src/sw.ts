/// <reference lib="webworker" />
export {};
declare const self: ServiceWorkerGlobalScope;
declare const FILES: string[];
declare const VERSION: string;

const CACHE = `tarim-house-${VERSION}`;

self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  ),
);

self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith("tarim-house-") && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // The page itself comes from the network when there is one, so a new release shows on the next visit.
  if (e.request.mode === "navigate")
    e.respondWith(fetch(e.request).catch(async () => (await caches.match("./")) ?? Response.error()));
  else e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request)));
});
