/* 發電小夥伴：離線快取。改版時把 VERSION 加 1 */
const VERSION = "v21";
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/default/idle.png", "icons/default/talk.png", "icons/default/sleep.png", "icons/default/dormant.png", "icons/default/drag.png", "icons/og.png", "fonts/swei-meatball.woff2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;   // 更新包等外部資源直接走網路
  // 程式檔：先用網路拿新的，沒網路再用快取；字型和圖示：直接用快取
  const isStatic = /\.(woff2|png)$/.test(url.pathname);
  e.respondWith(isStatic
    ? caches.match(e.request).then(r => r || fetch(e.request))
    : fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
        .catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = e.notification.data && e.notification.data.url;
  if (url) { e.waitUntil(self.clients.openWindow(url)); return; }
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(list => list.length ? list[0].focus() : self.clients.openWindow("./")));
});
