/* RSVP読書 — オフライン用 Service Worker */

const CACHE = "rsvp-static-v11";
const CMAP_MANIFEST = "./vendor/cmaps/manifest.json";

const ASSETS = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/app.js",
  "./js/db.js",
  "./js/pdf.js",
  "./js/epub.js",
  "./js/reader.js",
  "./js/segment.js",
  "./vendor/pdf.min.mjs",
  "./vendor/pdf.worker.min.mjs",
  CMAP_MANIFEST,
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll(ASSETS);
      const manifest = await cache.match(new URL(CMAP_MANIFEST, self.location.href));
      const cmapFiles = await manifest.json();
      await cache.addAll(cmapFiles.map((file) => `./vendor/cmaps/${file}`));
      await self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // アプリ本体はキャッシュを先に返し、更新確認は裏で行う。
  const isShell =
    request.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith("sw.js");

  if (isShell) {
    event.respondWith((async () => {
      const cached = await caches.match(request) ||
        (request.mode === "navigate" ? await caches.match("./index.html") : undefined);
      const refresh = fetch(request).then(async (res) => {
        if (res.ok) await (await caches.open(CACHE)).put(request, res.clone());
        return res;
      });
      if (cached) {
        event.waitUntil(refresh.catch(() => {}));
        return cached;
      }
      try {
        return await refresh;
      } catch {
        return caches.match("./index.html");
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return res;
      });
    })
  );
});
