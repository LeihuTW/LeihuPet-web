/* 發電小夥伴：離線快取。改版時把 VERSION 加 1 */
const VERSION = "v27";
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

// ================= 雲端通知 =================
// 收到的只有「時間到了」，內容從手機裡的待辦讀。iPhone 規定每次收到都一定要顯示通知，不然會被停用
function idb(mode, fn) {
  return new Promise((res, rej) => {
    const r = indexedDB.open("leihupet", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("blobs");
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const d = r.result, t = d.transaction("blobs", mode), q = fn(t.objectStore("blobs"));
      t.oncomplete = () => { d.close(); res(q.result); }; t.onerror = () => { d.close(); rej(t.error); };
    };
  });
}
const note = (title, body, tag, data) => self.registration.showNotification(title, { body, tag, data, icon: "icons/icon-192.png" });
async function onPush(m) {
  if (m.k === "live") {
    await note("🔴 雷虎開台了！", "點這裡去 Twitch 看直播", "live", { url: "https://www.twitch.tv/leihustore" });
    await idb("readwrite", s => s.put(m.at, "push_live")).catch(() => {});
    return;
  }
  if (m.k === "test") return note("⚡ 通知開好了", "以後時間到，小夥伴會這樣提醒你", "test");
  let due = [];
  try {
    const list = await idb("readonly", s => s.get("push_todos")) || [], seen = await idb("readonly", s => s.get("push_seen")) || [];
    const t = Math.max(Date.now(), m.at || 0) + 1000, k = x => x.u + "@" + x.d;
    due = list.filter(x => x.d <= t && !seen.includes(k(x)));
    if (due.length) await idb("readwrite", s => s.put([...seen, ...due.map(k)].slice(-200), "push_seen"));
  } catch {}
  if (!due.length) return note("⏰ 小夥伴提醒你", "有待辦的時間到了", "todo");
  await note("⏰ 小夥伴提醒你", due.map(x => (due.length > 1 ? "・" : "") + x.t).join("\n"), "todo-" + due[0].u);
}
self.addEventListener("push", e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(onPush(m));
});
