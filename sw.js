const CACHE_NAME = "versodesk-v10";
const ASSETS = [
    "./",
    "./index.html",
    "./style.css?v=10",
    "./manifest.webmanifest",
    "./assets/icon.svg",
    "./assets/icon-180.png",
    "./assets/icon-192.png",
    "./assets/icon-512.png",
    "./assets/icon-maskable-512.png",
    "./js/main.js?v=10",
    "./js/audio.js",
    "./js/storage.js",
    "./js/markdown.js",
    "./js/workspace.js",
    "./js/quick-switcher.js",
    "./js/tools.js",
    "./js/office-prefs.js",
    "./js/layout-mobile.js",
    "./js/word-mode.js",
    "./js/slash-menu.js",
    "./js/files-io.js",
    "./js/panels.js"
];

self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;
    event.respondWith(
        fetch(event.request, { cache: "no-cache" })
            .then((res) => {
                if (res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                }
                return res;
            })
            .catch(() => caches.match(event.request))
    );
});
