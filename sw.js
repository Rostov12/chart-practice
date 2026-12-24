"use strict";

const appRoot = new URL(self.registration.scope);
const prefix = "chart-practice-shell:" + appRoot.pathname + ":";
// When shipping changed assets, change the version and update versioned asset paths below.
const cacheName = prefix + "pwa-3";
const appFiles = [
    "index.html", "learn.html", "learn-animation.html", "structure.html", "stats.html",
    "questions.js?v=8", "quiz.js?v=8", "lessons.js?v=4",
    "smc.js", "smc-marking.js", "structure-data.js", "structure.js",
    "stats-data.js", "stats.js", "pwa.js", "manifest.webmanifest",
    "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
    "icons/apple-touch-icon.png", "docs/smc-structure.md", "docs/img/smc-bos.svg",
    "docs/img/smc-choch.svg", "docs/img/smc-close-wick.svg",
    "docs/img/smc-pivots.svg", "docs/img/smc-trend.svg"
];
const urls = appFiles.map(path => new URL(path, appRoot).href);
const bundled = new Set(urls);
const pages = new Set(["index.html", "learn.html", "learn-animation.html", "structure.html", "stats.html"]);

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(cacheName);
        await cache.addAll(urls.map(url => new Request(url, {cache: "reload"})));
    })());
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(key => key.startsWith(prefix) && key !== cacheName)
            .map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== appRoot.origin || !url.pathname.startsWith(appRoot.pathname)) return;
    let key = url.href;
    if (request.mode === "navigate") {
        const page = url.pathname.slice(appRoot.pathname.length) || "index.html";
        if (!pages.has(page) && page !== "docs/smc-structure.md") return;
        key = new URL(page, appRoot).href;
    }
    if (!bundled.has(key)) return;
    event.respondWith((async () => {
        const cache = await caches.open(cacheName);
        return await cache.match(key) || fetch(request);
    })());
});
