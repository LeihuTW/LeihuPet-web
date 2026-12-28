/* 發電小夥伴 網頁版（PWA）
 * 製作人 肯茲｜問題回報／功能建議：leihustore@gmail.com
 */
(() => {
"use strict";

// ================= 常數 =================
const CONTENT_BASE = "https://raw.githubusercontent.com/LeihuTW/LeihuPet-content/main/";
const KEY_HEX = "cb477a8998fec6d0eb49555216a6fdb2e44d927da8e8c6f3b97621662d62929b";
const CHECK_INTERVAL = 3 * 60 * 60 * 1000;
const DORMANT_AFTER = 60 * 1000;
const DOUBLE_TAP = 280;

const STATES = [
  { key: "idle", label: "待機", hint: "平常的樣子" },
  { key: "talk", label: "講話", hint: "跳出對話泡泡時" },
  { key: "sleep", label: "睡覺", hint: "凌晨 2～5 點" },
  { key: "dormant", label: "休眠", hint: "一分鐘沒點它" },
  { key: "drag", label: "拖曳", hint: "被拖著或甩出去時" }
];
const CATS = [
  { key: "general", label: "一般台詞" },
  { key: "promo", label: "宣傳台詞" },
  { key: "live", label: "直播相關台詞" }
];
const DEFAULT_LINES = [
  ["雷虎在這裡守著你！", "general"], ["喝水了沒？", "general"], ["摸頭可以，摸尾巴要收費", "general"],
  ["眼鏡又起霧了啦…", "general"], ["別一直滑手機，起來動一動", "general"], ["吼～（小聲）", "general"],
  ["我一直都在，有事叫我 ⚡", "general"], ["今晚圖奇見？", "live"], ["掰歌警告⚠️ 這句台詞是我亂掰的", "live"],
  ["今天也要好好唱歌喔", "live"], ["雷虎五周年快樂！🎉", "promo"], ["五年了欸，謝謝你一路陪著 ⚡", "promo"],
  ["第五年也請多指教！", "promo"],
  ["生日快樂！🎂 今天你最大！", "general", "birthday"], ["祝你生日快樂～快許個願吧！", "general", "birthday"],
  ["聖誕快樂！🎄 雷虎也想要禮物", "general", "12-24~12-25"], ["新年快樂！今年也一起發電吧 ⚡", "general", "01-01"],
  ["陪你一週了欸，謝謝你每天來看我", "general", null, "days:7"], ["一個月了！你是最棒的夥伴 ⚡", "general", null, "days:30"],
  ["你已經摸我 100 次了…有點害羞", "general", null, "taps:100"]
].map(([t, c, d, u]) => ({ t, c, d: d || undefined, u: u || undefined }));
const TWITCH_LOGIN = "leihustore";
const TWITCH_URL = "https://www.twitch.tv/" + TWITCH_LOGIN;
const LIVE_SHOW_MS = 4 * 60 * 60 * 1000;
const APP_INFO_URL = "download/android.json";
const PRESET_LINKS = [
  ["YouTube", "https://www.youtube.com/"], ["Twitch", "https://www.twitch.tv/"],
  ["Instagram", "https://www.instagram.com/"], ["X", "https://x.com/"],
  ["LINE", "https://line.me/R/"], ["Facebook", "https://www.facebook.com/"]
];

// ================= 小工具 =================
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => Date.now();
function toast(msg, ms = 2200) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}
// ================= iPhone 捷徑 =================
const IOS_SHORTCUT_INSTALL = "https://www.icloud.com/shortcuts/a6b14a87be5041bf9ef35658e430675f";   // 「小夥伴提醒」捷徑
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const shortcutURL = (name, text) => "shortcuts://run-shortcut?name=" + encodeURIComponent(name) + (text != null ? "&input=text&text=" + encodeURIComponent(text) : "");
// 把待辦交給 iPhone 的「提醒事項」：第一行是內容，第二行是時間（捷徑會拆開來用）
function sendToIOS(text, due) {
  const d = new Date(due);
  const when = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  location.href = shortcutURL(S.iosShortcut, text + "\n" + when);
}
function fmtTime(ms) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ================= 儲存（設定用 localStorage，圖檔和音檔用 IndexedDB） =================
const LS = "leihupet:";
const store = {
  get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch {} }
};
const db = {
  _p: null,
  open() {
    if (!this._p) this._p = new Promise((res, rej) => {
      const r = indexedDB.open("leihupet", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("blobs");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this._p;
  },
  async tx(mode, fn) {
    const d = await this.open();
    return new Promise((res, rej) => {
      const t = d.transaction("blobs", mode); const s = t.objectStore("blobs");
      const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
    });
  },
  get(k) { return this.tx("readonly", s => s.get(k)); },
  put(k, v) { return this.tx("readwrite", s => s.put(v, k)); },
  del(k) { return this.tx("readwrite", s => s.delete(k)); },
  keys() { return this.tx("readonly", s => s.getAllKeys()); }
};

const S = {
  get todoRange() { return store.get("todoRange", 3); },      // 待辦清單顯示範圍：0 一天內 1 三天內 2 一週內 3 全部
  get remindStyle() { return store.get("remindStyle", 0); },  // 0 文字 1 驚嘆號
  get dragMode() { return store.get("dragMode", 0); },        // 0 彈力球 1 普通
  get voiceOn() { return store.get("voiceOn", false); },
  catOn(c) { return store.get("cat_" + c, true); },
  get size() { return store.get("size", 110); },
  get todos() { return store.get("todos", []); },
  set todos(v) { store.set("todos", stampTodos(v)); refreshIndicators(); push.touch(); },
  get links() { return store.get("links", []); },
  get iosShortcut() { return store.get("iosShortcut", "小夥伴提醒"); },   // 交給 iPhone 提醒事項用的捷徑名稱
  get iosAuto() { return store.get("iosAuto", false); },               // 有時間的待辦新增後自動交給 iPhone
  set links(v) { store.set("links", v); },
  get officialLines() { return store.get("officialLines", []); },  // [{t,c,a(音檔 key)}]
  get installedVersion() { return store.get("installedVersion", 0); },
  get remoteVersion() { return store.get("remoteVersion", 0); },
  get pos() { return store.get("pos", null); },
  get birthday() { return store.get("birthday", null); },     // {m, d}
  get twitchOn() { return store.get("twitchOn", true); },
  get liveSince() { return store.get("liveSince", 0); },
  get stats() { return store.get("stats", { days: 0, streak: 0, taps: 0, last: "" }); },
  set stats(v) { store.set("stats", v); },
  get revealAt() { return store.get("revealAt", 0); }
};
// 每件待辦有自己的編號 uid 和最後修改時間 mod；刪掉的記在 todoGone（同步時告訴其他裝置）
const newUid = () => {   // 8 個字，第一個一定是英文字母
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"; let r = "";
  while (r.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(24))) { const n = r ? 62 : 52; if (b < 256 - 256 % n && r.length < 8) r += A[b % n]; }
  return r;
};
function stampTodos(next) {
  const prev = new Map(store.get("todos", []).map(t => [t.id, t])), gone = store.get("todoGone", {}), t0 = now();
  const out = next.map(t => {
    const p = prev.get(t.id); prev.delete(t.id);
    if (!t.uid) return { ...t, uid: (p && p.uid) || newUid(), mod: t0 };
    return !p || p.text !== t.text || !!p.done !== !!t.done || (p.due || 0) !== (t.due || 0) || String(p.pics || "") !== String(t.pics || "") ? { ...t, mod: t0 } : t;
  });
  for (const p of prev.values()) { if (p.uid) gone[p.uid] = t0; pics.drop(p.pics); }
  store.set("todoGone", gone);
  return out;
}
// 這支手機的代號（隨機 4 個字，只用來標示「圖片在哪一台」）
const devId = () => { let v = store.get("devId", ""); if (!v) { v = newUid().slice(0, 4); store.set("devId", v); } return v; };

// ================= 記事附的圖（只存在這支手機的 IndexedDB，不會上傳） =================
const PIC_MAX = 9;
const loadImg = url => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("讀不到這張圖")); im.src = url; });
const pics = {
  _url: new Map(),
  /** 把選到的檔案整理成 {full, thumb, url}：太大的縮到 1600px，照片會自動轉正 */
  async read(file) {
    const src = URL.createObjectURL(file);
    try {
      const im = await loadImg(src), w = im.naturalWidth, h = im.naturalHeight;
      if (!w || !h) throw new Error("讀不到這張圖");
      const draw = (max, type, q) => new Promise((res, rej) => {
        const k = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
        if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(b => { c.width = c.height = 0; b ? res(b) : rej(new Error("圖片處理失敗")); }, type, q);
      });
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      const gif = head[0] === 0x47 && head[1] === 0x49, png = head[0] === 0x89 && head[1] === 0x50;
      // 小的 PNG（截圖）、GIF 照原檔存，字才會清楚、動圖才會動
      const keep = (gif && file.size < 5e6) || (png && file.size < 1.5e6 && Math.max(w, h) <= 3000);
      const full = keep ? new Blob([await file.arrayBuffer()], { type: gif ? "image/gif" : "image/png" }) : await draw(1600, "image/jpeg", 0.86);
      const thumb = await draw(220, png || gif ? "image/png" : "image/jpeg", 0.82);
      return { full, thumb, url: URL.createObjectURL(thumb) };
    } finally { URL.revokeObjectURL(src); }
  },
  /** 讀一批檔案進 list（畫面上的草稿），回傳讀不到的張數 */
  async readAll(files, list) {
    let bad = 0;
    for (const f of files) {
      if (list.length >= PIC_MAX) { toast(`一件記事最多 ${PIC_MAX} 張圖`, 2600); break; }
      try { list.push(await this.read(f)); } catch { bad++; }
    }
    if (bad) toast(bad === 1 ? "有一張圖讀不到，換成 JPG 或 PNG 再試" : `有 ${bad} 張讀不到`, 3000);
    return bad;
  },
  async save(p) {
    const k = newUid();
    try { await db.put("note_" + k, p.full); await db.put("thumb_" + k, p.thumb); }
    catch (e) { await db.del("note_" + k).catch(() => {}); throw new Error(e && e.name === "QuotaExceededError" ? "手機空間不夠，圖片存不進去" : "圖片存不進去，再試一次"); }
    if (p.url) this._url.set(k, p.url);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return k;
  },
  drop(keys) {
    for (const k of keys || []) {
      db.del("note_" + k).catch(() => {}); db.del("thumb_" + k).catch(() => {});
      const u = this._url.get(k); if (u) { URL.revokeObjectURL(u); this._url.delete(k); }
    }
  },
  async thumb(k) {
    if (this._url.has(k)) return this._url.get(k);
    const b = (await db.get("thumb_" + k).catch(() => null)) || (await db.get("note_" + k).catch(() => null));
    if (!b) return "";
    const u = URL.createObjectURL(b); this._url.set(k, u); return u;
  },
  full: k => db.get("note_" + k).catch(() => null),
  /** 沒有記事在用的圖清掉 */
  async sweep() {
    const used = new Set(store.get("todos", []).flatMap(t => t.pics || []));
    for (const k of await db.keys().catch(() => [])) { const m = /^(?:note|thumb)_(.+)$/.exec(k); if (m && !used.has(m[1])) await db.del(k); }
  }
};
const farCount = t => Object.values(t.far || {}).reduce((a, b) => a + b, 0);
const picWord = n => n > 1 ? n + " 張圖" : "圖片";
// 選照片或拍照（iPhone 會問要拍照還是選照片）
function choosePics() {
  return new Promise(res => {
    const i = el("input", { type: "file", accept: "image/*", multiple: true, style: "display:none" });
    i.addEventListener("change", () => { res([...i.files]); i.remove(); });
    i.addEventListener("cancel", () => { res([]); i.remove(); });
    document.body.append(i); i.click();
  });
}
// 可以刪掉的縮圖列；items 是 {url} 或已經存好的編號
function picStrip(items, onDel) {
  return el("div", { class: "pics" }, ...items.map((p, i) => {
    const im = el("img", { alt: "附的圖片 " + (i + 1) });
    if (typeof p === "string") pics.thumb(p).then(u => { if (u) im.src = u; }); else im.src = p.url;
    return el("div", { class: "pic" }, im, el("button", { class: "x", "aria-label": "拿掉這張圖", text: "✕", onclick: () => onDel(i) }));
  }));
}

// ================= 分類與搜尋（電腦版、網頁版、Android 的規則一樣，改這裡另外兩個也要改） =================
const TLDS = new Set("com net org tw jp cn hk kr us uk eu io gg tv me cc co app dev xyz be ly ai fm live shop store site online link page club info edu gov".split(" "));
const urlChar = c => c > " " && c < "\u2E80" && !"<>\"'|\\^`{}\u201C\u201D\u2018\u2019\u2026".includes(c);
const hostChar = c => (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c === "-" || c === ".";
function findUrls(t) {
  const out = [], low = t.toLowerCase(), n = t.length;
  if (low.length !== n) return out;
  let i = 0;
  while (i < n) {
    const scheme = low.startsWith("http://", i) || low.startsWith("https://", i);
    let h0 = i, e = i;
    if (scheme) h0 = e = low.indexOf("//", i) + 2;
    else {
      // 沒打 https:// 的：www.xxx.yyy，或結尾是常見網域（twitch.tv/leihustore）；email 不算
      const p = i ? low[i - 1] : " ";
      if (!hostChar(low[i]) || low[i] === "." || low[i] === "-" || hostChar(p) || p === "@" || p === "/" || p === "_") { i++; continue; }
    }
    while (e < n && hostChar(low[e])) e++;
    let he = e; while (he > h0 && (low[he - 1] === "." || low[he - 1] === "-")) he--;
    const host = low.slice(h0, he), dot = host.lastIndexOf(".");
    let ok = dot > 0 && !host.includes("..");
    if (ok && !scheme) ok = ((host.startsWith("www.") && dot > 4) || TLDS.has(host.slice(dot + 1))) && !(e < n && (low[e] === "@" || low[e] === "_"));
    if (!ok) { i = Math.max(e, i + 1); continue; }
    e = he;
    if (e < n && "/?#:".includes(t[e])) while (e < n && urlChar(t[e])) e++;
    while (e > he) {   // 句尾的標點不算在網址裡；括號成對的留著
      const c = t[e - 1], x = t.slice(i, e);
      if (c === ")" && x.split("(").length >= x.split(")").length) break;
      if (!".,;:!?)]".includes(c)) break;
      e--;
    }
    out.push({ at: i, len: e - i, url: (scheme ? "" : "https://") + t.slice(i, e) });
    i = e;
  }
  return out;
}
const urlHost = u => u.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].toLowerCase().replace(/^www\./, "");
function noteShow(t) {   // 清單裡很長的網址縮短一點
  let r = "", at = 0;
  for (const u of findUrls(t)) {
    let x = t.substr(u.at, u.len);
    if (x.length > 38) { x = u.url.replace(/^https?:\/\/(www\.)?/i, ""); if (x.length > 34) x = x.slice(0, 33) + "…"; }
    r += t.slice(at, u.at) + x; at = u.at + u.len;
  }
  return r + t.slice(at);
}
const NOTE_KINDS = [["all", "全部"], ["pic", "圖片"], ["url", "網址"], ["text", "文字"]];
function noteIs(t, kind) {
  const pic = !!(t.pics && t.pics.length) || farCount(t) > 0;
  if (kind === "pic") return pic;
  if (kind === "url") return findUrls(t.text).length > 0;
  if (kind === "text") return !pic && !findUrls(t.text).length;
  return true;
}
const noteMatch = (t, q) => { const x = t.text.toLowerCase(); return q.toLowerCase().split(/\s+/).every(w => x.includes(w)); };
const isLive = () => now() - S.liveSince < LIVE_SHOW_MS;
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// 今天是不是符合台詞的日期（"MM-DD"、"MM-DD~MM-DD"、"birthday"）
function dateMatches(rule, d = new Date()) {
  if (!rule) return true;
  const m = d.getMonth() + 1, day = d.getDate(), today = m * 100 + day;
  if (rule === "birthday") { const b = S.birthday; return !!b && b.m === m && b.d === day; }
  const parse = x => { const p = x.trim().split(/[-/]/); return p.length === 2 ? (+p[0]) * 100 + (+p[1]) : NaN; };
  const [a, b] = rule.split("~"); const from = parse(a), to = b ? parse(b) : from;
  if (isNaN(from) || isNaN(to)) return false;
  return from <= to ? today >= from && today <= to : today >= from || today <= to;
}
function unlockedRule(rule) {
  if (!rule) return true;
  const [k, n] = rule.split(":"); const st = S.stats;
  if (k === "days") return st.days >= +n;
  if (k === "taps") return st.taps >= +n;
  return true;
}
const allLines = () => (S.officialLines.length ? S.officialLines : DEFAULT_LINES);
const activeLines = () => allLines().filter(l => S.catOn(l.c) && !l.d && unlockedRule(l.u));
const todayLines = () => allLines().filter(l => l.d && dateMatches(l.d) && unlockedRule(l.u));
const pendingTodos = () => S.todos.filter(t => !t.done).sort((a, b) => (a.due || 9e15) - (b.due || 9e15) || a.id - b.id);
const hasUpdate = () => S.remoteVersion > S.installedVersion && now() >= S.revealAt;

// ================= 圖樣（自選 > 官方 > 內建） =================
const imageURLs = {};  // state -> objectURL
// 官方造型：store "skins" = [{id, name}]，圖存在 IndexedDB "skin_<id>_<狀態>"
const skinList = () => store.get("skins", []);
/** 用戶選的造型："" 自動（第一套）、"builtin" 預設雷虎、其他是造型 id */
function activeSkinId() {
  const sel = store.get("skinSel", ""), list = skinList();
  if (sel === "builtin") return null;
  return (list.find(k => k.id === sel) || list[0] || {}).id || null;
}
const officialKey = st => { const id = activeSkinId(); return id ? "skin_" + id + "_" + st : null; };

const ready = {};
/** 太大的 PNG 先縮成顯示需要的大小（GIF 會動，保持原樣），拖曳時才不會拖慢 */
async function fitImage(blob, max = 600) {
  if (blob.type === "image/gif") return blob;
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const big = Math.max(im.naturalWidth, im.naturalHeight); if (big <= max) return blob;
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * max / big); c.height = Math.round(im.naturalHeight * max / big);
    const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || blob), "image/png"));
  } catch { return blob; } finally { URL.revokeObjectURL(url); }
}
async function loadImages() {
  for (const k of Object.keys(imageURLs)) { if (imageURLs[k].startsWith("blob:")) URL.revokeObjectURL(imageURLs[k]); delete imageURLs[k]; }
  for (const st of STATES) {
    const ok = officialKey(st.key);
    const blob = (await db.get("user_" + st.key).catch(() => null)) || (ok ? await db.get(ok).catch(() => null) : null);
    if (blob) imageURLs[st.key] = URL.createObjectURL(await fitImage(blob));
  }
  // 用預設雷虎時，沒自己放圖的狀態用預設表情；自己放過圖就照「沒放的狀態沿用待機」
  if (!activeSkinId()) {
    const anyUser = Object.keys(imageURLs).length > 0;
    for (const st of STATES) if (!imageURLs[st.key] && (!anyUser || (st.key === "idle" && !imageURLs.idle))) imageURLs[st.key] = DEFAULT_IMG[st.key];
  }
  if (!imageURLs.idle) imageURLs.idle = DEFAULT_IMG.idle;
  // 先解好圖，換表情的那一下才不會卡
  for (const k of Object.keys(imageURLs)) { const im = ready[k] = new Image(); im.src = imageURLs[k]; if (im.decode) im.decode().catch(() => {}); }
  pet.applyLook(true);
}
// 我的造型組合：store "combos" = [{id, name, skin, st:[狀態]}]，圖存在 IndexedDB "combo_<id>_<狀態>"
const COMBO_MAX = 10;
const combos = {
  get list() { return store.get("combos", []); },
  set list(v) { store.set("combos", v); },
  get cur() { const id = store.get("comboCur", ""); return this.list.find(k => k.id === id) || null; },
  get saved() { return !!this.cur && store.get("comboSaved", false); },      // 現在的樣子跟存的一樣
  mark(id, saved) { store.set("comboCur", id); store.set("comboSaved", saved); },
  changed() { store.set("comboSaved", false); },
  async anyUser() { for (const st of STATES) if (await db.get("user_" + st.key).catch(() => null)) return true; return false; },
  async write(id) {        // 把現在的樣子存進這一組，回傳有放圖的狀態
    const have = [];
    for (const st of STATES) {
      const b = await db.get("user_" + st.key);
      if (b) { await db.put(`combo_${id}_${st.key}`, b); have.push(st.key); } else await db.del(`combo_${id}_${st.key}`);
    }
    return have;
  },
  async add(name) {
    if (this.list.length >= COMBO_MAX) throw new Error("full");
    const id = newUid(), st = await this.write(id);
    this.list = [...this.list, { id, name, skin: activeSkinId() || "builtin", st }]; this.mark(id, true);
  },
  async update(id) { const st = await this.write(id), skin = activeSkinId() || "builtin"; this.list = this.list.map(k => k.id === id ? { ...k, st, skin } : k); this.mark(id, true); },
  async use(id) {
    const k = this.list.find(x => x.id === id); if (!k) return;
    for (const st of STATES) { const b = k.st.includes(st.key) ? await db.get(`combo_${id}_${st.key}`) : null; if (b) await db.put("user_" + st.key, b); else await db.del("user_" + st.key); }
    store.set("skinSel", k.skin); this.mark(id, true);
  },
  rename(id, name) { this.list = this.list.map(k => k.id === id ? { ...k, name } : k); },
  async del(id) {
    if (store.get("comboCur", "") === id) this.mark("", false);
    this.list = this.list.filter(k => k.id !== id);
    for (const st of STATES) await db.del(`combo_${id}_${st.key}`);
  },
  async thumb(k) {         // 用待機的樣子當縮圖
    const own = k.st.includes("idle") && await db.get(`combo_${k.id}_idle`).catch(() => null);
    const skin = skinList().some(x => x.id === k.skin) ? k.skin : null;
    const b = own || (skin && await db.get(`skin_${skin}_idle`).catch(() => null));
    return b ? URL.createObjectURL(b) : DEFAULT_IMG.idle;
  },
  freeName() { const used = this.list.map(k => k.name); for (let i = 1; ; i++) if (!used.includes("我的造型 " + i)) return "我的造型 " + i; }
};
/** 問一個名字；取消回 null */
function askName(title, value) {
  return new Promise(res => {
    const wrap = el("div", { class: "modalwrap", style: "z-index:44" });
    const input = el("input", { type: "text", value, maxlength: "12", "aria-label": "名稱" });
    const end = v => { wrap.remove(); res(v); }, ok = () => { const v = input.value.trim(); if (!v) { toast("取個名字吧"); return; } end(v); };
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) ok(); });
    wrap.append(el("div", { class: "modal", style: "text-align:left;max-width:340px", role: "dialog", "aria-label": title },
      el("div", { style: "color:var(--y);font-size:17px;margin-bottom:8px", text: title }), input,
      el("div", { style: "display:flex;gap:8px;margin-top:12px" },
        el("button", { class: "btn", style: "flex:1", text: "取消", onclick: () => end(null) }),
        el("button", { class: "btn primary", style: "flex:1", text: "儲存", onclick: ok }))));
    wrap.addEventListener("click", e => { if (e.target === wrap) end(null); });
    document.body.append(wrap); input.focus(); input.select();
  });
}
const DEFAULT_IMG = Object.fromEntries(["idle", "talk", "sleep", "dormant", "drag"].map(k => [k, "icons/default/" + k + ".png"]));

// ================= 小夥伴本體 =================
const stage = $("stage"), petEl = $("pet"), inner = $("petInner"), canvas = $("petCanvas"), img = $("petImg");
const ctx = canvas.getContext("2d");
const pet = {
  x: 0, y: 0, size: 110, state: "idle", stateSince: now(),
  held: false, tilt: 0, tiltTarget: 0, bounceStart: 0, squashStart: 0, squashH: true,
  nextBlink: now() + 2500, lastInteraction: now(), dragging: false,
  physics: null, snap: null, currentLook: "",

  bounds() {
    const top = $("topbar").getBoundingClientRect().bottom + 4;
    return { minX: 0, maxX: stage.clientWidth - this.size, minY: top, maxY: stage.clientHeight - this.size - 30 };
  },
  place() { petEl.style.transform = `translate3d(${this.x}px, ${this.y}px, 0)`; bubble.follow(); todoBubble.follow(); },
  resize() {
    this.size = S.size;
    petEl.style.width = petEl.style.height = this.size + "px";
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = canvas.height = Math.round(this.size * dpr);
    const b = this.bounds();
    this.x = clamp(this.x, b.minX, Math.max(b.minX, b.maxX));
    this.y = clamp(this.y, b.minY, Math.max(b.minY, b.maxY));
    this.place();
  },
  setState(s) {
    if (this.state !== s) { this.state = s; this.stateSince = now(); this.applyLook(); }
  },
  /** 決定這一刻用圖還是用畫的 */
  applyLook(force) {
    const url = imageURLs[this.state] || imageURLs.idle || "";
    const fallback = !imageURLs[this.state] && !!imageURLs.idle;
    const key = url + "|" + fallback + "|" + this.state;
    if (!force && key === this.currentLook) return;
    this.currentLook = key;
    if (url) {
      if (img.getAttribute("src") !== url) img.src = url;
      img.hidden = false; canvas.hidden = true;
      img.style.opacity = fallback && this.state === "dormant" ? "0.55" : "1";
    } else {
      img.hidden = true; canvas.hidden = false; img.removeAttribute("src");
    }
  },
  baseState() {
    const h = new Date().getHours();
    if (h >= 2 && h <= 5) return "sleep";
    if (now() - this.lastInteraction >= DORMANT_AFTER) return "dormant";
    return "idle";
  },
  updateState() {
    this.setState(this.dragging ? "drag" : bubble.visible ? "talk" : this.baseState());
  },
  touched() { this.lastInteraction = now(); this.updateState(); },
  bounce() { this.bounceStart = now(); },
  squash(h) { this.squashStart = now(); this.squashH = h; },

  snapToEdge() {
    const b = this.bounds();
    const target = this.x + this.size / 2 < stage.clientWidth / 2 ? b.minX : b.maxX;
    this.y = clamp(this.y, b.minY, Math.max(b.minY, b.maxY));
    const from = this.x, t0 = now(), dur = 300;
    if (Math.abs(from - target) > 2) setTimeout(() => this.squash(true), 220);
    this.snap = () => {
      const p = Math.min(1, (now() - t0) / dur);
      const c1 = 1.4, c3 = c1 + 1;   // easeOutBack
      const e = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      this.x = from + (target - from) * e;
      this.place();
      if (p >= 1) { this.snap = null; this.x = target; this.place(); store.set("pos", { side: target === b.minX ? "L" : "R", yr: this.y / stage.clientHeight }); }
    };
  },

  startPhysics(vx, vy) {
    const bouncy = S.dragMode === 0;
    if (!bouncy) { vx *= 0.25; vy *= 0.25; }
    const startE = vx * vx + vy * vy, b = this.bounds();
    let last = now();
    this.physics = () => {
      const t = now(); const dt = Math.min(32, t - last) / 1000; last = t;
      const decay = Math.exp(-1.4 * dt);
      vx *= decay; vy *= decay;
      this.x += vx * dt; this.y += vy * dt;
      if (bouncy) {
        if (this.x < b.minX) { this.x = b.minX; if (vx < 0) { vx = -vx * 0.72; this.squash(true); } }
        if (this.x > b.maxX) { this.x = b.maxX; if (vx > 0) { vx = -vx * 0.72; this.squash(true); } }
        if (this.y < b.minY) { this.y = b.minY; if (vy < 0) { vy = -vy * 0.72; this.squash(false); } }
        if (this.y > b.maxY) { this.y = b.maxY; if (vy > 0) { vy = -vy * 0.72; this.squash(false); } }
      } else {
        if (this.x < b.minX) { this.x = b.minX; vx = 0; }
        if (this.x > b.maxX) { this.x = b.maxX; vx = 0; }
        if (this.y < b.minY) { this.y = b.minY; vy = 0; }
        if (this.y > b.maxY) { this.y = b.maxY; vy = 0; }
      }
      this.tiltTarget = clamp(-vx * 0.5 / 110, -22, 22);
      this.place();
      // 動能剩 5% → 切回待機
      if (this.dragging && vx * vx + vy * vy <= startE * 0.05) { this.dragging = false; this.touched(); }
      if (Math.hypot(vx, vy) < 160) {
        this.physics = null; this.tiltTarget = 0;
        if (this.dragging) { this.dragging = false; this.touched(); }
        this.snapToEdge();
      }
    };
  }
};

// ---------- 畫預設雷虎（座標 0~100） ----------
function drawTiger(c, st, blinking, t) {
  const dormant = st === "dormant";
  const fur = dormant ? "#A4AAB1" : "#8D949C", dark = "#3A3F46", light = "#E8EBEE", gold = dormant ? "#E8CF7A" : "#FFD23F";
  const circle = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
  const line = (x1, y1, x2, y2, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  c.lineCap = "round"; c.lineJoin = "round";
  // 項鍊
  c.strokeStyle = "#9AA3AD"; c.lineWidth = 1.4; c.beginPath(); c.ellipse(50, 78, 16, 12, 0, 20 * Math.PI / 180, 160 * Math.PI / 180); c.stroke();
  // 耳朵
  const earY = dormant ? 25 : 22;
  circle(25, earY, 11, fur); circle(75, earY, 11, fur); circle(25, earY, 6, "#CFB9B9"); circle(75, earY, 6, "#CFB9B9");
  // 頭
  circle(50, 50, 33, fur);
  // 虎紋
  line(50, 21, 50, 29, dark, 3); line(42, 23, 44, 30, dark, 2.6); line(58, 23, 56, 30, dark, 2.6);
  line(17.5, 45, 26, 47, dark, 3); line(17.5, 53, 26, 53, dark, 3); line(82.5, 45, 74, 47, dark, 3); line(82.5, 53, 74, 53, dark, 3);
  // 閃電髮夾
  c.beginPath();
  [[80, earY - 13], [72, earY - 2], [77, earY - 2], [73.5, earY + 7], [84, earY - 6], [79, earY - 6], [83, earY - 13]]
    .forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath(); c.fillStyle = gold; c.fill(); c.strokeStyle = dark; c.lineWidth = 0.8; c.stroke();
  // 嘴部
  c.fillStyle = light; c.beginPath(); c.ellipse(50, 65.5, 15, 10.5, 0, 0, Math.PI * 2); c.fill();
  // 眼睛
  if (st === "sleep" || (blinking && !pet.held && st !== "drag")) {
    line(34, 47.5, 42, 47.5, dark, 2); line(58, 47.5, 66, 47.5, dark, 2);
  } else if (pet.held || st === "drag") {
    line(34, 44, 41, 47.5, dark, 2); line(41, 47.5, 34, 51, dark, 2); line(66, 44, 59, 47.5, dark, 2); line(59, 47.5, 66, 51, dark, 2);
  } else if (dormant) {
    c.fillStyle = dark;
    c.beginPath(); c.ellipse(38, 48.25, 3.4, 2.25, 0, 0, Math.PI); c.fill();
    c.beginPath(); c.ellipse(62, 48.25, 3.4, 2.25, 0, 0, Math.PI); c.fill();
    line(33.5, 47.5, 42.5, 47.5, dark, 1.6); line(57.5, 47.5, 66.5, 47.5, dark, 1.6);
  } else {
    circle(38, 47, 3.4, dark); circle(62, 47, 3.4, dark); circle(39.2, 45.8, 1.1, "#fff"); circle(63.2, 45.8, 1.1, "#fff");
  }
  // 方框眼鏡
  c.strokeStyle = "#1F2328"; c.lineWidth = 2.4;
  const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.stroke(); };
  rr(28, 40, 19, 14, 3.5); rr(53, 40, 19, 14, 3.5);
  line(47, 45, 53, 45, "#1F2328", 2.4); line(28, 44, 20, 42, "#1F2328", 2.4); line(72, 44, 80, 42, "#1F2328", 2.4);
  // 鼻子
  c.fillStyle = "#5E4646"; c.beginPath(); c.moveTo(46, 59); c.lineTo(54, 59); c.lineTo(50, 63.5); c.closePath(); c.fill();
  // 嘴巴
  if (st === "talk") {
    const open = (Math.sin((t - pet.stateSince) / 70) + 1) / 2;
    c.fillStyle = "#6B3F45"; c.beginPath(); c.ellipse(50, 65 + open * 3, 5, 1 + open * 3, 0, 0, Math.PI * 2); c.fill();
  } else {
    c.strokeStyle = dark; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(47, 63.5, 3, 3.5, 0, 0, Math.PI); c.stroke();
    c.beginPath(); c.ellipse(53, 63.5, 3, 3.5, 0, 0, Math.PI); c.stroke();
  }
  // 疤痕
  line(69, 56, 77, 65, "#B0505A", 2); line(71.5, 62, 75.5, 58.5, "#B0505A", 1.4);
  // 單邊翅膀墜飾
  c.strokeStyle = "#9AA3AD"; c.lineWidth = 1.2; c.beginPath(); c.arc(50, 85.5, 1.8, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(49, 87); c.quadraticCurveTo(40, 84, 37, 87); c.quadraticCurveTo(40, 88.5, 39, 90.5);
  c.quadraticCurveTo(42, 91, 42, 93.5); c.quadraticCurveTo(46, 93, 49, 87); c.closePath();
  c.fillStyle = "#DDE2E7"; c.fill(); c.strokeStyle = "#7D8690"; c.lineWidth = 0.9; c.stroke();
}

function drawZz(c, t, dim) {
  c.fillStyle = dim ? "#8D949C" : "#3A3F46";
  const z = Math.floor(t / 400) % 3;
  c.font = "11px sans-serif"; c.fillText("z", 80, 22 - z);
  c.font = "8px sans-serif"; c.fillText("z", 88, 14 - z);
}

// ---------- 每一幀 ----------
function frame() {
  const t = now();
  // 物理／貼牆動畫
  if (pet.held) pet.follow();
  if (pet.physics) pet.physics();
  else if (pet.snap) pet.snap();

  const st = pet.state;
  const slow = st === "dormant" || st === "sleep";
  let dy = Math.sin(t / (slow ? 1100 : 500)) * 1.6;
  if (pet.bounceStart) {
    const p = (t - pet.bounceStart) / 450;
    if (p < 1) dy -= Math.sin(p * Math.PI) * 9; else pet.bounceStart = 0;
  }
  let blinking = false;
  if (t >= pet.nextBlink) {
    if (t > pet.nextBlink + 130) pet.nextBlink = t + 2500 + Math.random() * 3000; else blinking = true;
  }
  pet.tilt += (pet.tiltTarget - pet.tilt) * (1 - Math.pow(0.78, clamp(t - (frame.last || t), 1, 50) * 0.06)); frame.last = t;
  if (Math.abs(pet.tilt) < 0.05 && pet.tiltTarget === 0) pet.tilt = 0;

  let sx = 1, sy = 1;
  if (pet.squashStart) {
    const p = (t - pet.squashStart) / 260;
    if (p < 1) {
      const k = Math.sin(p * Math.PI) * 0.22;
      if (pet.squashH) { sx = 1 - k; sy = 1 + k * 0.6; } else { sx = 1 + k * 0.6; sy = 1 - k; }
    } else pet.squashStart = 0;
  }
  const held = pet.held ? 0.9 : 1;
  const wob = st === "talk" ? Math.sin((t - pet.stateSince) / 90) * 2 : 0;
  inner.style.transform = `translateY(${dy * pet.size / 100}px) rotate(${pet.tilt + wob}deg) scale(${sx * held}, ${sy * held})`;

  // 用圖片時，睡覺／休眠沒有專屬圖就在頭上冒 Zz
  const zz = canvas.hidden && (st === "sleep" || st === "dormant") && !imageURLs[st];
  if ($("petZz").hidden === zz) $("petZz").hidden = !zz;

  // 沒有圖時才畫
  if (!canvas.hidden) {
    const s = canvas.width / 100;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.fillStyle = pet.held ? "rgba(0,0,0,.1)" : "rgba(0,0,0,.2)";
    ctx.beginPath(); ctx.ellipse(50, 96, pet.held ? 14 : 22, pet.held ? 2 : 3, 0, 0, Math.PI * 2); ctx.fill();
    drawTiger(ctx, st, blinking, t);
    if (st === "sleep" || st === "dormant") drawZz(ctx, t, st === "dormant");
  }
  requestAnimationFrame(frame);
}

// ================= 對話泡泡 =================
const bubbleEl = $("bubble");
const bubble = {
  visible: false, _t: 0,
  show(text, ms = 3500) {
    bubbleEl.textContent = text; bubbleEl.hidden = false; this.visible = true;
    bubbleEl.style.animation = "none"; void bubbleEl.offsetWidth; bubbleEl.style.animation = "";
    this.follow();
    clearTimeout(this._t); this._t = setTimeout(() => this.hide(), ms);
    pet.updateState();
  },
  hide() { bubbleEl.hidden = true; this.visible = false; clearTimeout(this._t); pet.updateState(); },
  follow() {
    if (!this.visible) return;
    const bw = bubbleEl.offsetWidth, bh = bubbleEl.offsetHeight, W = stage.clientWidth;
    const left = pet.x + pet.size / 2 < W / 2;
    let x = left ? pet.x + pet.size / 2 : pet.x + pet.size / 2 - bw;
    x = clamp(x, 6, W - bw - 6);
    let y = pet.y - bh - 4;
    if (y < $("topbar").getBoundingClientRect().bottom + 4) y = pet.y + pet.size + 4;
    bubbleEl.style.left = x + "px"; bubbleEl.style.top = y + "px";
  }
};

// ================= 聲音（iOS 需要在手指點擊時先解鎖） =================
const voice = {
  el: new Audio(), unlocked: false, url: null,
  unlock() {
    if (this.unlocked) return;
    this.el.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    this.el.play().then(() => { this.el.pause(); this.unlocked = true; }).catch(() => {});
  },
  async play(key) {
    if (!key || !S.voiceOn) return 0;
    const blob = await db.get(key).catch(() => null);
    if (!blob) return 0;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob);
    this.el.src = this.url;
    try {
      await this.el.play();
      return await new Promise(r => {
        if (isFinite(this.el.duration) && this.el.duration > 0) r(this.el.duration * 1000);
        else this.el.onloadedmetadata = () => r(isFinite(this.el.duration) ? this.el.duration * 1000 : 2500);
        setTimeout(() => r(2500), 800);
      });
    } catch { return 0; }
  }
};

// ================= 點一下的內容 =================
let lastLine = "";
// 點小夥伴只講台詞；待辦改成點上方「待辦」看
function nextLine() {
  // 節日／生日台詞當天混進平常的台詞一起抽，機率照每句的設定（不額外加權）；開台中多講直播台詞
  const normal = activeLines(), special = todayLines();
  const liveLines = isLive() ? normal.filter(l => l.c === "live") : [];
  const pool = liveLines.length && Math.random() < 0.25 ? liveLines : normal.concat(special);
  if (!pool.length) return null;
  const l = pickWeighted(pool, lastLine);
  lastLine = l.t;
  return { text: l.t, voice: l.a };
}
async function sayLine(line, min = 4000) {
  const len = line.voice ? await voice.play(line.voice) : 0;
  bubble.show(line.text, Math.max(min, len + 600));
}
function onSingleTap() {
  pet.touched();
  if (!$("panelWrap").hidden) { closePanel(); return; }
  todoBubble.hide();
  pet.bounce();
  const st = S.stats; st.taps++; S.stats = st;
  if (announceUnlocks()) return;
  const l = nextLine();
  if (l) sayLine(l);
}

// 依照出現機率（比重 w，預設 5）挑一句，盡量不跟上一句重複
function pickWeighted(pool, avoid) {
  const cand = pool.length > 1 ? (pool.filter(l => l.t !== avoid).length ? pool.filter(l => l.t !== avoid) : pool) : pool;
  const total = cand.reduce((a, l) => a + Math.max(1, l.w || 5), 0);
  let r = Math.random() * total;
  for (const l of cand) { r -= Math.max(1, l.w || 5); if (r < 0) return l; }
  return cand[cand.length - 1];
}

// ================= 每天、生日、解鎖 =================
function markToday() {
  const st = S.stats, today = dayKey();
  if (st.last === today) return false;
  const y = new Date(); y.setDate(y.getDate() - 1);
  st.streak = st.last === dayKey(y) ? st.streak + 1 : 1;
  st.days++; st.last = today; S.stats = st;
  return true;
}
function announceUnlocks() {
  const seen = new Set(store.get("unlockedSeen", []));
  const fresh = allLines().find(l => l.u && !seen.has(l.t) && unlockedRule(l.u));
  if (!fresh) return false;
  seen.add(fresh.t); store.set("unlockedSeen", [...seen]);
  pet.bounce(); setTimeout(() => pet.bounce(), 450);
  sayLine({ text: "🔓 解鎖隱藏台詞！\n" + fresh.t, voice: fresh.a }, 6000);
  return true;
}
function dailyCheck() {
  if (markToday()) setTimeout(announceUnlocks, 6000);
  if (dateMatches("birthday") && store.get("bdayGreet", "") !== dayKey()) {
    store.set("bdayGreet", dayKey());
    const wishes = todayLines().filter(l => l.d === "birthday");
    const w = wishes.length ? pickWeighted(wishes) : null;
    pet.bounce(); setTimeout(() => pet.bounce(), 500);
    sayLine({ text: "🎂 生日快樂！\n" + (w ? w.t : "今天是你的日子！"), voice: w && w.a }, 6000);
    return true;
  }
  return false;
}

// ================= Twitch 開台：每天 19:00～19:20 每 5 分鐘查一次 =================
async function twitchTick() {
  if (!S.twitchOn) return;
  const d = new Date();
  if (d.getHours() !== 19 || d.getMinutes() > 20) return;
  if (isLive() && dayKey(new Date(S.liveSince)) === dayKey()) return;
  const slot = dayKey() + "#" + Math.floor(d.getMinutes() / 5);
  if (store.get("twitchSlot", "") === slot) return;
  store.set("twitchSlot", slot);
  try {
    const r = await fetch("https://decapi.me/twitch/uptime/" + TWITCH_LOGIN, { cache: "no-store" });
    const t = r.ok ? await r.text() : "";
    if (t && !/offline/i.test(t) && /\d+\s*(second|minute|hour)/i.test(t)) onLive();
  } catch {}
}
function onLive() {
  store.set("liveSince", now());
  pet.touched(); pet.bounce(); setTimeout(() => pet.bounce(), 450); setTimeout(() => pet.bounce(), 900);
  bubble.show("🔴 雷虎開台了！\n點兩下打開直播", 9000);
  if (!push.on() && "Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) {
    navigator.serviceWorker.ready.then(r => r.showNotification("🔴 雷虎開台了！", { body: "點這裡去 Twitch 看直播", icon: "icons/icon-192.png", tag: "live", data: { url: TWITCH_URL } })).catch(() => {});
  }
}
function onDoubleTap() {
  pet.touched(); bubble.hide();
  if ($("panelWrap").hidden) openPanel(); else closePanel();
}

// ================= 觸控：點一下／點兩下／拖曳／甩 =================
(() => {
  let down = null, moved = false, samples = [], pendingTap = null, lastUp = 0;
  const SLOP = 8;
  petEl.addEventListener("pointerdown", e => {
    voice.unlock();
    petEl.setPointerCapture(e.pointerId);
    pet.physics = null; pet.snap = null; pet.dragging = false; pet.touched();
    down = { x: e.clientX, y: e.clientY, px: pet.x, py: pet.y };
    moved = false; samples = [{ x: e.clientX, y: e.clientY, t: now() }];
  });
  // 手指移動可能一幀來好幾次：只記最後的位置，跟著畫面更新一次移動一次
  let want = null, area = null;
  pet.follow = () => {
    if (!want) return;
    const b = area; let nx = clamp(want.x, b.minX - pet.size / 3, b.maxX + pet.size / 3);
    if (nx < b.minX + 18) nx = b.minX;          // 靠近牆會被吸過去
    if (nx > b.maxX - 18) nx = b.maxX;
    pet.x = nx; pet.y = clamp(want.y, b.minY, Math.max(b.minY, b.maxY)); want = null;
    pet.place();
  };
  petEl.addEventListener("pointermove", e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    samples.push({ x: e.clientX, y: e.clientY, t: now() });
    while (samples.length > 2 && now() - samples[0].t > 100) samples.shift();
    if (!moved && Math.hypot(dx, dy) > SLOP) {
      moved = true; clearTimeout(pendingTap); pendingTap = null;
      bubble.hide(); closePanel();
      pet.held = true; pet.dragging = true; pet.updateState();
      area = pet.bounds();
      petEl.style.cursor = "grabbing";
    }
    if (moved) {
      want = { x: down.px + dx, y: down.py + dy };
      const s0 = samples[0], s1 = samples[samples.length - 1];
      const vx = s1.t > s0.t ? (s1.x - s0.x) / (s1.t - s0.t) * 1000 : 0;
      pet.tiltTarget = clamp(-vx / 110, -22, 22);
    }
  });
  const up = e => {
    if (!down) return;
    down = null;
    pet.follow();
    if (moved) {
      pet.held = false; petEl.style.cursor = "";
      const s0 = samples[0], s1 = samples[samples.length - 1];
      const dt = Math.max(1, s1.t - s0.t);
      let vx = (s1.x - s0.x) / dt * 1000, vy = (s1.y - s0.y) / dt * 1000;
      if (now() - s1.t > 80) { vx = 0; vy = 0; }      // 停住才放開＝慢慢放
      const speed = Math.hypot(vx, vy);
      if (e.type === "pointerup" && speed > 700) {
        const cap = 7000, k = speed > cap ? cap / speed : 1;
        pet.startPhysics(vx * k, vy * k);
      } else {
        pet.dragging = false; pet.tiltTarget = 0; pet.touched(); pet.snapToEdge();
      }
    } else if (e.type === "pointerup") {
      const t = now();
      if (pendingTap && t - lastUp <= DOUBLE_TAP) {
        clearTimeout(pendingTap); pendingTap = null;
        if (navigator.vibrate) navigator.vibrate(10);
        onDoubleTap();
      } else {
        pendingTap = setTimeout(() => { pendingTap = null; onSingleTap(); }, DOUBLE_TAP);
      }
      lastUp = t;
    }
  };
  petEl.addEventListener("pointerup", up);
  petEl.addEventListener("pointercancel", up);
  petEl.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSingleTap(); } });
  petEl.addEventListener("contextmenu", e => e.preventDefault());
})();

// ================= 待辦提醒 =================
function checkReminders() {
  const list = S.todos; let changed = false;
  for (const t of list) {
    if (!t.done && t.due && !t.notified && t.due <= now()) {
      t.notified = true; changed = true;
      remind(noteShow(t.text));
    }
  }
  if (changed) S.todos = list;
}
function remind(text) {
  pet.touched(); pet.bounce(); setTimeout(() => pet.bounce(), 500);
  bubble.show(S.remindStyle === 1 ? "❗" : "⏰ 時間到！\n" + text, 8000);
  if (!push.on() && "Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) {
    navigator.serviceWorker.ready.then(r => r.showNotification("⏰ 小夥伴提醒你", { body: text, icon: "icons/icon-192.png", tag: "todo" })).catch(() => {});
  }
}
function refreshIndicators() {
  const n = pendingTodos().length;
  $("petBadge").hidden = !(S.remindStyle === 1 && n > 0);
  $("petGift").hidden = !hasUpdate();
  const chip = $("todoChip");
  chip.hidden = n === 0; chip.textContent = S.remindStyle === 1 ? "❗" : `待辦 ${n}`;
}

// ================= 內容更新（加密更新包） =================
const hexToBytes = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
const b64ToBytes = b => Uint8Array.from(atob(b), ch => ch.charCodeAt(0));
async function fetchText(path) {
  const r = await fetch(CONTENT_BASE + path + "?t=" + now() + Math.random().toString(36).slice(2, 6), { cache: "no-store" });
  if (!r.ok) throw new Error("伺服器回應 " + r.status);
  return r;
}
async function checkUpdate(force) {
  if (!force && now() - store.get("lastCheck", 0) < CHECK_INTERVAL) { refreshIndicators(); return; }
  try { await fetchMeta(); store.set("lastCheck", now()); } catch {}
  refreshIndicators();
}
async function fetchMeta() {
  try {
    const j = await (await fetchText("meta.json")).json();
    if (j.version > 0) { store.set("remoteVersion", j.version); store.set("revealAt", j.revealAt || 0); return j.version; }
  } catch {}
  const v = parseInt((await (await fetchText("version.txt")).text()).trim(), 10);
  if (v > 0) { store.set("remoteVersion", v); store.set("revealAt", 0); }
  return v;
}
async function decryptPack(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 32 || String.fromCharCode(...b.subarray(0, 4)) !== "LHP1") throw new Error("更新包格式不對");
  const key = await crypto.subtle.importKey("raw", hexToBytes(KEY_HEX), "AES-GCM", false, ["decrypt"]);
  const zipped = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(4, 16) }, key, b.subarray(16));
  const json = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(json);
}
async function sha1(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", bytes))].map(x => x.toString(16).padStart(2, "0")).join("");
}
const MIME = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", webm: "audio/webm" };
async function doUpdate() {
  let remote = S.remoteVersion;
  try { remote = (await fetchMeta()) || remote; } catch {}
  if (now() < S.revealAt) return { upToDate: true };
  // 版本資訊可能被伺服器快取住，所以手動按更新時一律抓更新包本身來比對
  const j = await decryptPack(await (await fetchText("update.pack")).arrayBuffer());
  const version = j.version || now();
  if (version <= S.installedVersion) {
    if (remote > S.installedVersion) throw new Error("伺服器還在同步新內容，過一兩分鐘再按一次更新");
    return { upToDate: true };
  }
  if (remote > version) throw new Error("伺服器還在同步新內容，過一兩分鐘再按一次更新");
  // 台詞
  const before = new Set(allLines().map(l => l.t));
  const lines = []; const keep = new Set(); let voiced = 0;
  for (const o of j.lines || []) {
    if (typeof o === "string") { if (o.trim()) lines.push({ t: o.trim(), c: "general" }); continue; }
    const t = (o.t || "").trim(); if (!t) continue;
    const c = CATS.some(x => x.key === o.c) ? o.c : "general";
    const line = { t, c };
    if (o.d) line.d = o.d;
    if (o.u) line.u = o.u;
    if (o.w && o.w !== 5) line.w = Math.max(1, Math.min(100, o.w));
    if (o.a) {
      const bytes = b64ToBytes(o.a);
      const key = "voice_" + (await sha1(bytes));
      if (!(await db.get(key))) await db.put(key, new Blob([bytes], { type: MIME[o.x] || "audio/mp4" }));
      keep.add(key); line.a = key; voiced++;
    }
    lines.push(line);
  }
  const newLines = lines.map(l => l.t).filter(t => !before.has(t));
  if (lines.length) {
    store.set("officialLines", lines);
    for (const k of await db.keys()) if (String(k).startsWith("voice_") && !keep.has(k)) await db.del(k);
  }
  // 官方造型：新格式 skins（多套），舊格式 images（一套）
  let list = Array.isArray(j.skins) && j.skins.length ? j.skins.map((k, i) => ({ id: String(k.id || "skin" + i).replace(/[^\w-]/g, ""), name: k.name || "官方造型", images: k.images || {} }))
    : (j.images && Object.keys(j.images).length ? [{ id: "default", name: "官方圖樣1", images: j.images }] : []);
  const oldIds = new Set(skinList().map(k => k.id));
  const newSkins = [];
  for (const k of list) {
    let changed = false;
    for (const st of STATES) {
      const key = "skin_" + k.id + "_" + st.key, b64 = k.images[st.key];
      if (!b64) { if (await db.get(key)) { await db.del(key); changed = true; } continue; }
      const bytes = b64ToBytes(b64), old = await db.get(key);
      if (old) { const ob = new Uint8Array(await old.arrayBuffer()); if (ob.length === bytes.length && ob.every((v, i) => v === bytes[i])) continue; }
      await db.put(key, new Blob([bytes], { type: bytes[0] === 0x47 && bytes[1] === 0x49 ? "image/gif" : "image/png" }));
      changed = true;
    }
    if (!oldIds.has(k.id)) newSkins.push(k); else if (changed) newSkins.push({ ...k, name: k.name + "（更新）" });
  }
  // 這次沒發布的造型（關閉開放）就移除
  const keepIds = new Set(list.map(k => k.id));
  for (const key of await db.keys()) {
    const m = String(key).match(/^skin_(.+)_(idle|talk|sleep|dormant|drag)$/);
    if ((m && !keepIds.has(m[1])) || String(key).startsWith("official_")) await db.del(key);
  }
  store.set("skins", list.map(k => ({ id: k.id, name: k.name })));
  store.set("installedVersion", version);
  if (S.remoteVersion < version) store.set("remoteVersion", version);
  await loadImages();
  return { newLines, newSkins, voiced, note: (j.note || "").trim() };
}
let updating = false;
async function runUpdate() {
  if (updating) return;
  updating = true; renderSettings();
  try {
    const r = await doUpdate();
    if (r.upToDate) toast("已經是最新的內容了");
    else showReveal(r);
  } catch (e) {
    toast("更新失敗：" + (e.message || e) + "\n請確認網路後再試一次", 3500);
  }
  updating = false; refreshIndicators(); renderSettings();
}
async function showReveal(r) {
  const m = $("modal"); m.textContent = "";
  m.append(el("div", { class: "big", text: "🎉 小夥伴更新了！" }));
  if (r.note) m.append(el("p", { text: r.note }));
  // 只秀現在就聽得到的新台詞，隱藏台詞和特定日子的台詞保留驚喜
  const byText = new Map(allLines().map(l => [l.t, l]));
  const hearable = r.newLines.filter(t => { const l = byText.get(t); return l && !l.d && unlockedRule(l.u) && S.catOn(l.c); });
  const hiddenN = r.newLines.filter(t => { const l = byText.get(t); return l && l.u && !unlockedRule(l.u); }).length;
  const specialN = r.newLines.filter(t => { const l = byText.get(t); return l && l.d; }).length;
  // 只寫數量，不透露台詞內容，讓大家自己點出來
  if (r.newLines.length) {
    m.append(el("p", { text: `💬 新增了 ${r.newLines.length} 句台詞${r.voiced ? "（含配音）" : ""}` }));
    const extra = [];
    if (hearable.length) extra.push(`✨ 現在就聽得到 ${hearable.length} 句，點小夥伴慢慢發現吧！`);
    if (hiddenN) extra.push(`🔒 其中 ${hiddenN} 句是隱藏台詞，要多陪小夥伴才會解鎖`);
    if (specialN) extra.push(`📅 有 ${specialN} 句只在特別的日子出現`);
    if (extra.length) m.append(el("p", { class: "note", text: extra.join("\n") }));
  }
  if (r.newSkins.length) {
    m.append(el("p", { text: "🖼 新造型：" + r.newSkins.map(k => k.name).join("、") }));
    const imgs = el("div", { class: "imgs" });
    for (const k of r.newSkins.slice(0, 5)) { const b2 = await db.get("skin_" + k.id + "_idle").catch(() => null); if (b2) imgs.append(el("img", { src: URL.createObjectURL(b2), alt: k.name })); }
    m.append(imgs);
  }
  if (skinList().length > 1 && r.newSkins.length) m.append(el("p", { class: "note", text: "可以在設定的「小夥伴外觀」換造型" }));
  if (!r.newLines.length && !r.newSkins.length && !r.note) m.append(el("p", { text: "內容整理了一下，小夥伴精神更好了！" }));
  m.append(el("button", { class: "btn primary full", text: "太好了！", onclick: () => {
    $("modalWrap").hidden = true;
    closeSettings();
    if (hearable.length) { bubble.show("有新台詞了，點我聽聽看！", 4000); pet.bounce(); }
  } }));
  $("modalWrap").hidden = false;
}

// ================= 雷虎風格的提醒時間選擇器 =================
/** 回傳 Promise：選了時間＝毫秒、按「不提醒」＝null、按取消＝undefined */
// ================= App 風格滑動選擇器 =================
// cols: [{ items: [{ v, t }], value }]；回傳選到的值陣列，取消回傳 undefined
function wheelPick(title, cols, note) {
  return new Promise(resolve => {
    const H = 44;
    const wrap = el("div", { class: "modalwrap", style: "z-index:50" });
    const box = el("div", { class: "modal", style: "max-width:340px", role: "dialog", "aria-label": title });
    const close = v => { wrap.remove(); resolve(v); };
    const row = el("div", { class: "wheelrow" });
    const wheels = cols.map(c => {
      // 循環滾輪：清單重複好幾份，停下來時悄悄跳回中間那份
      const n = c.items.length, copies = c.loop ? 9 : 1, mid = Math.floor(copies / 2) * n;
      const w = el("div", { class: "wheel", tabindex: "0", role: "listbox" });
      const items = [];
      for (let i = 0; i < n * copies; i++) items.push(el("div", { text: c.items[i % n].t, role: "option", onclick: () => w.scrollTo({ top: i * H, behavior: "smooth" }) }));
      w.append(...items);
      let idx = Math.max(0, c.items.findIndex(it => it.v === c.value)) + mid, marked = -1, settle = 0;
      const mark = () => { if (marked >= 0) items[marked].classList.remove("on"); items[idx].classList.add("on"); marked = idx; };
      w.addEventListener("scroll", () => {
        const k = clamp(Math.round(w.scrollTop / H), 0, items.length - 1); if (k !== idx) { idx = k; mark(); }
        if (c.loop) { clearTimeout(settle); settle = setTimeout(() => {
          if (idx < mid || idx >= mid + n) { idx = idx % n + mid; w.scrollTop = idx * H; mark(); }
        }, 160); }
      }, { passive: true });
      w.addEventListener("keydown", e => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); w.scrollTo({ top: clamp(idx + (e.key === "ArrowDown" ? 1 : -1), 0, items.length - 1) * H }); }
      });
      mark();
      row.append(w);
      return { w, get value() { return c.items[idx % n].v; }, init() { w.scrollTop = idx * H; } };
    });
    box.append(el("div", { style: "color:var(--y);font-size:17px;text-align:left", text: title }));
    if (note) box.append(el("div", { class: "note", style: "text-align:left", text: note }));
    box.append(row,
      el("div", { style: "display:flex;gap:8px" },
        el("button", { class: "btn", style: "flex:1", text: "取消", onclick: () => close(undefined) }),
        el("button", { class: "btn primary", style: "flex:1", text: "確定", onclick: () => close(wheels.map(x => x.value)) })));
    wrap.append(box);
    wrap.addEventListener("click", e => { if (e.target === wrap) close(undefined); });
    document.body.append(wrap);
    wheels.forEach(x => x.init());
  });
}
const numRange = (a, b, f) => Array.from({ length: b - a + 1 }, (_, i) => ({ v: a + i, t: f(a + i) }));
const p2 = n => String(n).padStart(2, "0");

// ================= 提醒時間選擇器 =================
// 回傳：時間（毫秒）／null（不提醒）／undefined（取消）
function pickDue(initial) {
  return new Promise(resolve => {
    const W = ["日", "一", "二", "三", "四", "五", "六"];
    const d = new Date();
    if (initial && initial > now()) d.setTime(initial);
    else { d.setHours(d.getHours() + 1); d.setMinutes(0); }
    d.setSeconds(0, 0);
    const wrap = el("div", { class: "modalwrap", style: "z-index:45" });
    const box = el("div", { class: "modal pickdue", style: "text-align:left;max-width:380px", role: "dialog", "aria-label": "提醒時間" });
    const close = v => { wrap.remove(); resolve(v); };
    const startOf = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const dayLabel = () => {
      const diff = Math.round((startOf(d) - startOf(new Date())) / 86400000);
      return (["今天 ", "明天 ", "後天 "][diff] || "") + `${d.getMonth() + 1}/${d.getDate()}（${W[d.getDay()]}）`;
    };
    const sum = el("div", { style: "text-align:center;margin:10px 0 6px;font-size:14px", "aria-live": "polite" });

    // 快速選擇：點了可以滑動選數字，選中的會亮框
    const Q = [
      { v: 30, items: numRange(1, 59, n => n + " 分鐘後"), label: n => n + " 分鐘後", apply: n => { d.setTime(now() + n * 60000); d.setSeconds(0, 0); } },
      { v: 1, items: numRange(1, 24, n => n + " 小時後"), label: n => n + " 小時後", apply: n => { d.setTime(now() + n * 3600000); d.setSeconds(0, 0); } },
      { v: 20, items: () => numRange(new Date().getHours() + 1, 23, n => "今天 " + n + " 點"), label: n => "今天 " + n + " 點", apply: n => { const x = new Date(); x.setHours(n, 0, 0, 0); d.setTime(x.getTime()); } },
      { v: 9, items: numRange(0, 23, n => "明天 " + n + " 點"), label: n => "明天 " + n + " 點", apply: n => { const x = new Date(); x.setDate(x.getDate() + 1); x.setHours(n, 0, 0, 0); d.setTime(x.getTime()); } }
    ];
    if (new Date().getHours() >= 20) Q[2].v = Math.min(23, new Date().getHours() + 1);
    let selQ = -1;
    const chips = Q.map((q, i) => {
      const b = el("button", { class: "btn qchip", onclick: async () => {
        const items = typeof q.items === "function" ? q.items() : q.items;
        if (!items.length) { toast("今天已經沒有整點了，用「明天」吧"); return; }
        if (!items.some(it => it.v === q.v)) q.v = items[0].v;
        const r = await wheelPick("⏰ " + ["幾分鐘後？", "幾小時後？", "今天幾點？", "明天幾點？"][i], [{ items, value: q.v }]);
        if (!r) return;
        q.v = r[0]; q.apply(q.v); selQ = i; viewMonth = new Date(d.getFullYear(), d.getMonth(), 1); refresh();
      } });
      return b;
    });
    if (new Date().getHours() >= 23) chips[2].disabled = true;

    // 月曆：左右換月、回到今天、點日子
    let viewMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    const cal = el("div", { class: "cal" });
    const renderCal = () => {
      cal.textContent = "";
      const today0 = startOf(new Date());
      const y = viewMonth.getFullYear(), m = viewMonth.getMonth();
      const atThisMonth = y === new Date().getFullYear() && m === new Date().getMonth();
      const nav = (t, lab, fn, dis) => el("button", { class: "btn small", "aria-label": lab, disabled: dis, style: "min-width:44px;color:var(--y);background:var(--header);border:0", text: t, onclick: () => { fn(); renderCal(); } });
      cal.append(el("div", { class: "calhead" },
        nav("‹", "上個月", () => viewMonth.setMonth(m - 1), atThisMonth),
        el("div", { class: "m", text: `${y} 年 ${m + 1} 月` }),
        nav("›", "下個月", () => viewMonth.setMonth(m + 1)),
        el("button", { class: "btn small", style: "background:var(--header);border:0", text: "回到今天", onclick: () => {
          viewMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
          const x = new Date(); d.setFullYear(x.getFullYear(), x.getMonth(), x.getDate()); selQ = -1; refresh();
        } })));
      const g = el("div", { class: "calgrid" }, ...W.map(w => el("div", { class: "w", text: w })));
      const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
      for (let i = 0; i < first; i++) g.append(el("span"));
      for (let day = 1; day <= days; day++) {
        const t = new Date(y, m, day).getTime();
        const cls = (t === today0 ? "today " : "") + (t === startOf(d) ? "sel" : "");
        g.append(el("button", { class: cls, disabled: t < today0, "aria-label": `${m + 1} 月 ${day} 日`, text: String(day), onclick: () => {
          d.setFullYear(y, m, day); selQ = -1; refresh();
        } }));
      }
      cal.append(g);
    };

    // 時間：點了用滾輪選時、分
    const timeBtn = el("button", { class: "btn timebtn", "aria-label": "選擇時間", onclick: async () => {
      const r = await wheelPick("🕘 幾點幾分？", [{ items: numRange(0, 23, p2), value: d.getHours(), loop: true }, { items: numRange(0, 59, p2), value: d.getMinutes(), loop: true }]);
      if (!r) return;
      d.setHours(r[0], r[1], 0, 0); selQ = -1; refresh();
    } });

    const refresh = () => {
      chips.forEach((b, i) => { b.textContent = Q[i].label(Q[i].v); b.classList.toggle("sel", i === selQ); });
      timeBtn.textContent = `${p2(d.getHours())} : ${p2(d.getMinutes())}`;
      renderCal();
      const past = d.getTime() <= now();
      sum.textContent = past ? "⚠ 這個時間已經過了，請往後調" : `提醒：${dayLabel()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
      sum.style.color = past ? "var(--danger)" : "var(--y)";
    };
    const row = (...k) => el("div", { style: "display:flex;gap:6px;align-items:center;margin:4px 0" }, ...k);
    box.append(
      el("div", { style: "color:var(--y);font-size:17px", text: "⏰ 提醒時間" }),
      el("div", { class: "note", style: "margin-top:8px", text: "快速選擇（點了可以滑動改數字）" }),
      row(chips[0], chips[1]), row(chips[2], chips[3]),
      el("div", { class: "note", style: "margin-top:10px", text: "自訂日期與時間" }),
      cal,
      row(timeBtn),
      sum,
      row(el("button", { class: "btn", style: "flex:1", text: "取消", onclick: () => close(undefined) }),
        el("button", { class: "btn", style: "flex:1", text: "不提醒", onclick: () => close(null) }),
        el("button", { class: "btn primary", style: "flex:1", text: "確定", onclick: () => { if (d.getTime() <= now()) { refresh(); return; } close(d.getTime()); } }))
    );
    wrap.append(box);
    wrap.addEventListener("click", e => { if (e.target === wrap) close(undefined); });
    document.body.append(wrap);
    refresh();
  });
}

// ================= 待辦清單泡泡（點上方「待辦」叫出來） =================
// 版本更新記錄（新的放最上面）
const CHANGELOG = [
  ["1.6.0", [
    "設定改成分頁：首頁、待辦、捷徑、外觀、互動、備份",
    "比較長的內容先收起來，點一下再展開；已完成的待辦也會收在一起",
    "待辦同步移到「備份」頁，跟備份還原放在一起"]],
  ["1.5.1", [
    "造型組合：把換好的圖存成一組，之後點一下就能整套換上，最多十組（設定的「小夥伴外觀」）",
    "開了通知後，待辦都由小夥伴提醒，不會再跳到 iPhone 捷徑",
    "拖曳、甩出去更順"]],
  ["1.5.0", [
    "網頁版：關掉小夥伴也能收到通知！待辦時間到、雷虎開台都會提醒（到設定裡按「開啟通知」）",
    "可以送一則測試通知，確認有沒有開好"]],
  ["1.4.0", ["記事可以附圖片：按輸入框裡的 🖼 拍照或選照片，點縮圖看大圖（圖片只存在這支手機）",
    "記事可以搜尋，並自動分成圖片、網址、文字", "內容有網址的記事，點一下就能打開網站", "小抄裡按 ✏️ 就能改待辦",
    "待辦同步：每台裝置輸入同一組同步碼，待辦就會一樣（每天自動一次，也能手動）"]],
  ["1.3.7", ["iPhone：「小夥伴提醒」捷徑換成更直接的新版"]],
  ["1.3.6", ["Android：修正設定頁設提醒時間時，月曆有些月份只顯示第一排、按鈕不見"]],
  ["1.3.5", ["Android：修正換字型後，選項的圓點消失", "設定右上角顯示目前的版本", "內容更新顯示目前的台詞版本"]],
  ["1.3.4", ["新增字型選擇：獅尾肉丸／獅尾肉丸粗體／獅尾牙膏圓體（設定裡的「字型」）"]],
  ["1.3.3", ["更新內容的通知只顯示新增幾句台詞，不再先透露台詞內容"]],
  ["1.3.1", [
    "小抄裡長按捷徑圖示可以拖著換位置",
    "時間、生日的滑動選擇改成循環的（滑到底會接回開頭）",
    "設定裡可以一鍵安裝「小夥伴提醒」捷徑",
    "新增隱私說明（含匿名統計使用人數，可以關掉）；iPhone 用 Safari 第一次打開時，會提示加入主畫面",
    "Android：換歌時報歌名（Spotify、YouTube Music 等，設定裡打開）"]],
  ["1.3.0", [
    "提醒時間加入月曆，可以左右換月、一鍵回到今天，直接點日子",
    "快速選擇可以滑動改數字（幾分鐘後、幾小時後、今天幾點、明天幾點），選中的會亮框",
    "時間改成滑動選擇，一分鐘一格",
    "生日改用 App 風格的滑動選擇",
    "小抄裡寫好內容再設時間，按確定就直接加進待辦",
    "點上方「待辦」會叫小夥伴列出整份清單，可以直接完成、刪除，點了能編輯",
    "可以設定待辦清單列出一天、三天、一週內或全部",
    "點小夥伴只會聊天，待辦改從上方看",
    "上方新增台詞聲音開關 🔊",
    "iPhone：捷徑可以新增「iPhone 捷徑」，點了直接跑捷徑 App 裡的捷徑",
    "iPhone：待辦可以交給 iPhone 提醒事項，關掉網頁也會準時通知（要先裝捷徑，設定裡有步驟）",
    "Android：手機開勿擾或靜音時，語音自動靜音",
    "Android：懸浮權限被系統鎖住時，有解鎖教學"]],
  ["1.2.7", ["預設雷虎換成五種表情（待機、講話、睡覺、休眠、拖曳）"]],
  ["1.2.6", ["修正官方造型有時抓不到", "普通拖曳模式滑得更短", "生日說明更新"]],
  ["1.2.5", ["預設小夥伴換成雷虎頭像"]],
  ["1.2.4", ["App 圖示換成雷虎頭像"]],
  ["更早", ["待辦與提醒、捷徑、拖曳甩動、五種狀態、官方造型、開台通知、生日與節日台詞、隱藏台詞、陪伴天數、台詞配音、備份與還原"]]
];
const TODO_RANGES = [["一天內", 1], ["三天內", 3], ["一週內", 7], ["全部", 0]];
const todoBubble = {
  el: $("todoBubble"), visible: false, _t: 0,
  show() {
    const box = this.el; box.textContent = "";
    const [rName, rDays] = TODO_RANGES[S.todoRange] || TODO_RANGES[3];
    const limit = rDays ? now() + rDays * 86400000 : Infinity;
    const all = pendingTodos();
    const list = all.filter(t => !t.due || t.due <= limit);
    const later = all.length - list.length;
    box.append(el("div", { class: "tbh" },
      el("span", { class: "t", text: `📋 待辦（${rName}：${list.length}）` }),
      el("button", { "aria-label": "關閉", text: "✕", onclick: () => this.hide() })));
    const lst = el("div", { class: "tblist" });
    if (!list.length) lst.append(el("div", { class: "more", text: all.length ? "這段時間內沒有待辦 ✔" : "沒有待辦，好棒！" }));
    for (const t of list) {
      const late = t.due && t.due < now();
      lst.append(el("div", { class: "ti" },
        el("div", { class: "tx", role: "button", "aria-label": "編輯「" + t.text + "」", onclick: () => editTodo(t.id) },
          el("div", { text: noteShow(t.text) }),
          t.due ? el("div", { class: "s" + (late ? " late" : ""), text: (late ? "⚠ 已過期 " : "⏰ ") + fmtTime(t.due) }) : null,
          noteExtras(t, true)),
        el("button", { class: "ok", "aria-label": "完成「" + t.text + "」", text: "✓", onclick: () => {
          S.todos = S.todos.map(x => x.id === t.id ? { ...x, done: true } : x);
          refreshIndicators(); this.show(); pet.bounce();
        } }),
        el("button", { "aria-label": "刪除「" + t.text + "」", text: "🗑", onclick: () => {
          if (!deleteTodo(t)) return;
          refreshIndicators(); this.show();
        } })));
    }
    box.append(lst);
    if (later) box.append(el("div", { class: "more", text: `還有 ${later} 件在更後面（設定可改顯示範圍）` }));
    box.hidden = false; this.visible = true;
    bubble.hide();
    this.follow(); this.arm();
  },
  arm() { clearTimeout(this._t); this._t = setTimeout(() => this.hide(), 20000); },
  hide() { this.el.hidden = true; this.visible = false; clearTimeout(this._t); },
  follow() {
    if (!this.visible) return;
    const b = this.el, bw = b.offsetWidth, bh = b.offsetHeight, W = stage.clientWidth, H = stage.clientHeight;
    const top = $("topbar").getBoundingClientRect().bottom + 6;
    const left = pet.x + pet.size / 2 < W / 2;
    let x = left ? pet.x + pet.size * 0.6 : pet.x + pet.size * 0.4 - bw;
    x = clamp(x, 6, W - bw - 6);
    let y = pet.y - bh - 4;
    if (y < top) y = pet.y + pet.size + 4;
    if (y + bh > H - 8) y = Math.max(top, H - bh - 8);
    b.style.left = x + "px"; b.style.top = y + "px";
  }
};
todoBubble.el.addEventListener("pointerdown", e => { e.stopPropagation(); todoBubble.arm(); });
todoBubble.el.addEventListener("scroll", () => todoBubble.arm(), true);

// 編輯一件待辦：改內容、改提醒、刪除
async function editTodo(id, after) {
  const t = S.todos.find(x => x.id === id); if (!t) return;
  todoBubble.arm();
  let list = (t.pics || []).slice();          // 已經存好的是編號，剛加的是 {full, thumb, url}
  let due = t.due || null;
  const wrap = el("div", { class: "modalwrap", style: "z-index:44" });
  const box = el("div", { class: "modal", style: "text-align:left;max-width:360px", role: "dialog", "aria-label": "編輯待辦" });
  const input = el("input", { type: "text", value: t.text, "aria-label": "待辦內容" });
  const dueT = el("div", { style: "flex:1;font-size:14px" });
  const show = () => { const late = due && due <= now(); dueT.textContent = due ? (late ? "⚠ 已過期 " : "⏰ ") + fmtTime(due) : "沒有提醒"; dueT.style.color = late ? "var(--danger)" : due ? "var(--y)" : "var(--sub)"; };
  const close = () => { wrap.remove(); if (todoBubble.visible) todoBubble.show(); if (after) after(); };
  const strip = el("div");
  const showPics = () => {
    strip.textContent = "";
    if (list.length) strip.append(picStrip(list, i => { list.splice(i, 1); showPics(); }));
    const f = farCount(t);
    if (f) strip.append(el("p", { class: "note", text: `🖼 另一台裝置上有 ${picWord(f)}` }));
    if (list.length < PIC_MAX) strip.append(el("button", { class: "btn small", style: "margin-top:8px", text: "🖼 加圖片（拍照或選照片）", onclick: async () => { const fs = await choosePics(); if (fs.length) { await pics.readAll(fs, list); showPics(); } } }));
  };
  input.addEventListener("paste", e => { const fs = pastedPics(e); if (fs) pics.readAll(fs, list).then(showPics); });
  box.append(el("div", { style: "color:var(--y);font-size:17px", text: "✏️ 編輯待辦" }), input,
    el("div", { style: "display:flex;gap:8px;align-items:center;margin-top:8px" }, dueT,
      el("button", { class: "btn small", text: "⏰ 改時間", onclick: async () => { const v = await pickDue(due); if (v !== undefined) { due = v; show(); } } })),
    strip,
    IS_IOS && !push.cfg.want ? el("button", { class: "btn full", text: "📲 交給 iPhone 提醒事項", onclick: () => {
      if (!due || due <= now()) { toast("先設一個還沒到的提醒時間"); return; }
      sendToIOS(input.value.trim() || t.text, due);
    } }) : "",
    el("div", { style: "display:flex;gap:8px;margin-top:12px" },
      el("button", { class: "btn", style: "flex:1;color:var(--danger)", text: "刪除", onclick: () => { if (!deleteTodo(t)) return; refreshIndicators(); close(); } }),
      el("button", { class: "btn", style: "flex:1", text: "取消", onclick: close }),
      el("button", { class: "btn primary", style: "flex:1", text: "儲存", onclick: async e => {
        const tx = input.value.trim(); if (!tx) { toast("內容不能是空的"); return; }
        if (due && due <= now() && due !== t.due) { toast("提醒時間已經過了，請重選"); return; }
        e.target.disabled = true;
        const keys = [];
        try { for (const p of list) keys.push(typeof p === "string" ? p : await pics.save(p)); }
        catch (err) { pics.drop(keys.filter(k => !(t.pics || []).includes(k))); toast(err.message, 3000); e.target.disabled = false; return; }
        const old = t.pics || [];
        S.todos = S.todos.map(x => { if (x.id !== id) return x; const n = { ...x, text: tx, due, notified: due === t.due ? x.notified : false, pics: keys }; if (!keys.length) delete n.pics; return n; });
        pics.drop(old.filter(k => !keys.includes(k)));
        refreshIndicators(); close(); toast("改好了！");
      } })));
  show(); showPics();
  wrap.append(box);
  wrap.addEventListener("click", e => { if (e.target === wrap) close(); });
  document.body.append(wrap);
}
const pastedPics = e => { const fs = [...(e.clipboardData ? e.clipboardData.files : [])].filter(f => f.type.startsWith("image/")); if (!fs.length) return null; e.preventDefault(); return fs; };
/** 刪掉一件；有附圖的先問，刪掉就救不回來了。有刪回 true */
function deleteTodo(t) {
  const n = (t.pics || []).length, f = sync.on() ? farCount(t) : 0;
  if (n || f) {
    const m = n && f ? `附的 ${n} 張圖會一起刪掉，另一台裝置上的 ${f} 張也會，刪了就找不回來。` : n ? `附的 ${n} 張圖會一起刪掉，刪了就找不回來。` : `這件記事在另一台裝置上附了 ${f} 張圖，同步後那邊的圖也會一起刪掉。`;
    if (!confirm("刪除這件記事？\n" + m)) return false;
  }
  S.todos = S.todos.filter(x => x.id !== t.id);
  return true;
}
/** 記事下面的連結、縮圖、「圖片在另一台」；沒有就回 null */
function noteExtras(t, small) {
  const urls = findUrls(t.text).slice(0, 3), ps = t.pics || [], f = farCount(t);
  if (!urls.length && !ps.length && !f) return null;
  const box = el("div", { class: "extras" + (small ? " small" : ""), onclick: e => e.stopPropagation() });
  if (urls.length) box.append(el("div", { class: "links" }, ...urls.map(u => el("a", { href: u.url, target: "_blank", rel: "noopener", text: "🔗 " + urlHost(u.url) }))));
  if (ps.length) {
    const max = 4, show = ps.slice(0, max);
    box.append(el("div", { class: "pics" }, ...show.map((k, i) => {
      const im = el("img", { alt: "" }); pics.thumb(k).then(u => { if (u) im.src = u; });
      const more = i === max - 1 && ps.length > max ? el("span", { class: "n", text: "+" + (ps.length - max + 1) }) : null;
      return el("button", { class: "pic", "aria-label": `看第 ${i + 1} 張圖`, onclick: () => viewer.open(t.id, i) }, im, more);
    })));
  }
  if (f) box.append(el("div", { class: "far", text: ps.length ? `🖼 另一台裝置還有 ${f} 張圖` : `🖼 ${picWord(f)}在另一台裝置` }));
  return box;
}

// ================= 看大圖：兩指放大、拖著移動、左右滑換張 =================
const viewer = {
  async open(id, idx) {
    const t = S.todos.find(x => x.id === id); if (!t || !(t.pics || []).length) return;
    todoBubble.arm();
    let i = clamp(idx, 0, t.pics.length - 1), url = "", blob = null, z = 1, x = 0, y = 0;
    const im = el("img", { alt: t.text, draggable: "false" }), cap = el("div", { class: "cap" });
    const area = el("div", { class: "area" }, im);
    const close = () => { wrap.remove(); document.removeEventListener("keydown", key); if (url) URL.revokeObjectURL(url); if (todoBubble.visible) todoBubble.arm(); };
    const put = () => {
      const mw = Math.max(0, (im.offsetWidth * z - area.clientWidth) / 2), mh = Math.max(0, (im.offsetHeight * z - area.clientHeight) / 2);
      x = clamp(x, -mw, mw); y = clamp(y, -mh, mh);
      im.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    };
    const load = async () => {
      const k = t.pics[i]; z = 1; x = y = 0;
      cap.textContent = (t.pics.length > 1 ? `${i + 1} / ${t.pics.length}　` : "") + noteShow(t.text);
      blob = await pics.full(k); if (t.pics[i] !== k) return;
      if (url) URL.revokeObjectURL(url);
      url = blob ? URL.createObjectURL(blob) : ""; im.style.transform = "";
      if (url) im.src = url; else { im.removeAttribute("src"); cap.textContent = "讀不到這張圖"; }
    };
    const go = d => { if (t.pics.length > 1) { i = (i + d + t.pics.length) % t.pics.length; load(); } };
    const key = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1); };
    const share = async () => {
      if (!blob) return;
      const f = new File([blob], `記事圖片${i + 1}.${blob.type === "image/png" ? "png" : blob.type === "image/gif" ? "gif" : "jpg"}`, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} return; }
      const a = el("a", { href: url, download: f.name }); document.body.append(a); a.click(); a.remove();
    };
    const del = () => {
      if (!confirm("刪除這張圖？\n刪掉就找不回來了，記事的文字會留著。")) return;
      const k = t.pics[i]; t.pics = t.pics.filter(p => p !== k);
      S.todos = S.todos.map(q => { if (q.id !== id) return q; const n = { ...q, pics: t.pics }; if (!t.pics.length) delete n.pics; return n; });
      pics.drop([k]);
      if (!$("panelWrap").hidden) openPanel(); if (!$("settings").hidden) renderSettings(); if (todoBubble.visible) todoBubble.show();
      if (!t.pics.length) close(); else { i = Math.min(i, t.pics.length - 1); load(); }
    };
    // 手勢
    const pt = new Map(); let g = null, lastTap = 0;
    const mid = () => { const [a, b] = [...pt.values()]; return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 } : { x: a.x, y: a.y, d: 0 }; };
    const start = () => { g = pt.size ? { ...mid(), z, ox: x, oy: y, moved: g ? g.moved : false } : null; };
    area.addEventListener("pointerdown", e => { pt.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { area.setPointerCapture(e.pointerId); } catch {} if (pt.size === 1) g = null; start(); });
    area.addEventListener("pointermove", e => {
      if (!pt.has(e.pointerId) || !g) return;
      pt.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = mid(); if (Math.hypot(m.x - g.x, m.y - g.y) > 8) g.moved = true;
      if (pt.size > 1) {
        const r = area.getBoundingClientRect(), cx = g.x - r.left - r.width / 2, cy = g.y - r.top - r.height / 2, nz = clamp(g.z * m.d / g.d, 1, 6);
        x = cx - (cx - g.ox) * nz / g.z + m.x - g.x; y = cy - (cy - g.oy) * nz / g.z + m.y - g.y; z = nz; g.moved = true; put();
      } else if (z > 1) { x = g.ox + m.x - g.x; y = g.oy + m.y - g.y; put(); }
      else im.style.transform = `translateX(${m.x - g.x}px)`;
    });
    const up = e => {
      if (!pt.has(e.pointerId)) return;
      const dx = g && pt.size === 1 ? pt.get(e.pointerId).x - g.x : 0, moved = g && g.moved;
      pt.delete(e.pointerId);
      if (pt.size) { start(); return; }
      if (z <= 1.02) { z = 1; if (Math.abs(dx) > 60 && t.pics.length > 1) { go(dx < 0 ? 1 : -1); return; } im.style.transform = ""; x = y = 0; }
      if (!moved) {
        if (now() - lastTap < 300) { z = z > 1 ? 1 : 2.5; if (z === 1) x = y = 0; put(); lastTap = 0; } else lastTap = now();
      }
    };
    area.addEventListener("pointerup", up); area.addEventListener("pointercancel", up);
    area.addEventListener("wheel", e => { e.preventDefault(); z = clamp(z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1, 6); put(); }, { passive: false });
    const wrap = el("div", { class: "viewer", role: "dialog", "aria-label": "看圖片" },
      el("div", { class: "vhead" }, cap, el("button", { class: "iconbtn", "aria-label": "關閉", text: "✕", onclick: close })), area,
      el("div", { class: "vfoot" },
        t.pics.length > 1 ? el("button", { class: "btn", "aria-label": "上一張", text: "‹", onclick: () => go(-1) }) : null,
        el("button", { class: "btn", style: "flex:1", text: "儲存／分享", onclick: share }),
        el("button", { class: "btn", style: "flex:1;color:var(--danger)", text: "刪除", onclick: del }),
        t.pics.length > 1 ? el("button", { class: "btn", "aria-label": "下一張", text: "›", onclick: () => go(1) }) : null));
    document.addEventListener("keydown", key);
    document.body.append(wrap); load();
  }
};

// ================= 記事清單：分類、搜尋 =================
const newFilter = () => ({ kind: "all", find: false, q: "" });
/** f 記住選了哪個分類、搜尋什麼；limit 是平常最多列幾件（找東西時不限制） */
function noteBrowser(f, limit, rerender) {
  const box = el("div"), chips = el("div", { class: "chips notechips" }), findBox = el("div"), lst = el("div");
  const list = () => {
    lst.textContent = "";
    const on = f.kind !== "all" || !!f.q.trim();
    const all = S.todos.slice().sort((a, b) => a.done - b.done || (a.due || 9e15) - (b.due || 9e15)).filter(t => !on || (noteIs(t, f.kind) && noteMatch(t, f.q.trim())));
    const show = on || !limit ? all : all.slice(0, limit);
    if (on || limit) for (const t of show) lst.append(todoRow(t, rerender));
    else {                      // 設定裡的完整清單：先列 8 件，其他和已完成的收起來
      const todo = all.filter(t => !t.done), done = all.filter(t => t.done);
      for (const t of todo.slice(0, 8)) lst.append(todoRow(t, rerender));
      if (todo.length > 8) lst.append(fold("其他待辦", todo.length - 8 + " 件", ...todo.slice(8).map(t => todoRow(t, rerender))));
      if (done.length) lst.append(fold("已完成", done.length + " 件", ...done.map(t => todoRow(t, rerender))));
    }
    if (f.q.trim() && all.length) lst.append(el("p", { class: "note", text: `找到 ${all.length} 件` }));
    if (!all.length) lst.append(el("p", { class: "note", text: f.q.trim() ? `找不到「${f.q.trim()}」` + (f.kind === "all" ? "" : "，換成「全部」再找找看")
      : f.kind === "pic" ? "還沒有圖片記事。按輸入框裡的 🖼 就能拍照或選照片" : f.kind === "url" ? "還沒有網址記事。內容裡有網址就會自動歸在這裡" : f.kind === "text" ? "沒有純文字的記事" : "目前沒有待辦，好棒！" }));
    if (show.length < all.length) lst.append(el("p", { class: "note", text: `還有 ${all.length - show.length} 件，按 🔍 搜尋或到設定看全部` }));
  };
  const head = () => {
    chips.textContent = ""; findBox.textContent = "";
    if (!S.todos.length && f.kind === "all" && !f.find) return;
    for (const [k, name] of NOTE_KINDS) {
      const n = k === "all" ? 0 : S.todos.filter(t => noteIs(t, k)).length;
      chips.append(el("button", { class: f.kind === k ? "sel" : "", "aria-pressed": String(f.kind === k), text: name + (n ? " " + n : ""), onclick: () => { f.kind = f.kind === k ? "all" : k; head(); list(); } }));
    }
    chips.append(el("button", { class: "find" + (f.find ? " sel" : ""), "aria-label": "搜尋記事", text: "🔍", onclick: () => { f.find = !f.find; f.q = ""; head(); list(); const i = findBox.querySelector("input"); if (i) i.focus(); } }));
    if (f.find) {
      const i = el("input", { type: "text", placeholder: "搜尋記事", value: f.q, enterkeyhint: "search", autocomplete: "off", "aria-label": "搜尋記事" });
      i.addEventListener("input", () => { f.q = i.value; list(); });
      i.addEventListener("keydown", e => { if (e.key === "Enter") i.blur(); });
      findBox.append(el("div", { class: "infield" }, i, el("button", { "aria-label": "關閉搜尋", text: "✕", onclick: () => { f.find = false; f.q = ""; head(); list(); } })));
    }
  };
  head(); list();
  box.append(chips, findBox, lst);
  return box;
}
/** 輸入框裡面右邊放一個 🖼；d.pics 是還沒存的圖 */
function picInput(input, d, changed) {
  const add = async fs => { if (!fs.length) return; await pics.readAll(fs, d.pics); changed(); };
  input.addEventListener("paste", e => { const fs = pastedPics(e); if (fs) add(fs); });
  return el("div", { class: "infield" }, input, el("button", { "aria-label": "附上圖片（拍照或選照片）", text: "🖼", onclick: async () => add(await choosePics()) }));
}
/** 新增一件（含圖片）；成功回 true */
async function addNote(text, due, list) {
  if (!text && !list.length) return false;
  const keys = [];
  try { for (const p of list) keys.push(await pics.save(p)); }
  catch (e) { pics.drop(keys); toast(e.message, 3000); return false; }
  const t = { id: now(), text: text || "圖片 " + fmtTime(now()), done: false, due: due || null };
  if (keys.length) t.pics = keys;
  S.todos = [...S.todos, t];
  if (due && S.iosAuto && !push.cfg.want) sendToIOS(t.text, due);   // 開了通知就由小夥伴提醒，不跳捷徑
  return true;
}

// ================= 點兩下的選單 =================
function linkIcon(url) {
  const ic = el("span", { class: "ic" });
  if (/^shortcuts:/i.test(url)) { ic.textContent = "🧩"; return ic; }
  try {
    const host = new URL(url).hostname;
    const im = el("img", { alt: "", src: "https://www.google.com/s2/favicons?sz=64&domain=" + host });
    im.onerror = () => { ic.textContent = "🔗"; };
    ic.append(im);
  } catch { ic.textContent = "🔗"; }
  return ic;
}
// 長按圖示後拖著換位置（放開後用 onDone 存新順序；沒長按就照常點、照常捲）
function sortableGrid(grid, onDone) {
  let timer = 0, drag = null, sx = 0, sy = 0, offX = 0, offY = 0, pid = 0;
  // 一開始就掛好（iPhone 要在手指按下前就有，才擋得住捲動）；只有拖曳中才擋
  grid.addEventListener("touchmove", e => { if (drag) e.preventDefault(); }, { passive: false });
  const place = (x, y) => {
    drag.style.transform = "none";
    const r = drag.getBoundingClientRect();
    drag.style.transform = `translate(${x - r.left - offX}px, ${y - r.top - offY}px) scale(1.12)`;
  };
  const end = () => {
    clearTimeout(timer);
    if (!drag) return;
    drag.classList.remove("dragging"); drag.style.transform = "";
    try { grid.releasePointerCapture(pid); } catch {}
    onDone([...grid.children].map(c => +c.dataset.i));
    [...grid.children].forEach((c, i) => { c.dataset.i = i; });
    drag = null;
    setTimeout(() => { grid._dragged = false; }, 50);
  };
  grid.addEventListener("pointerdown", e => {
    const item = e.target.closest(".app"); if (!item) return;
    sx = e.clientX; sy = e.clientY; pid = e.pointerId;
    clearTimeout(timer);
    timer = setTimeout(() => {
      drag = item; grid._dragged = true;
      const r = item.getBoundingClientRect(); offX = sx - r.left; offY = sy - r.top;
      item.classList.add("dragging");
      try { grid.setPointerCapture(pid); } catch {}
      if (navigator.vibrate) navigator.vibrate(15);
      place(sx, sy);
    }, 450);
  });
  grid.addEventListener("pointermove", e => {
    if (!drag) { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) clearTimeout(timer); return; }
    e.preventDefault();
    // 找手指下面是哪一格，把拖著的圖示插過去
    const others = [...grid.children].filter(c => c !== drag);
    let target = null;
    for (const c of others) {
      const r = c.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { target = c; break; }
    }
    if (target) {
      const kids = [...grid.children];
      if (kids.indexOf(target) < kids.indexOf(drag)) grid.insertBefore(drag, target);
      else grid.insertBefore(drag, target.nextSibling);
    }
    place(e.clientX, e.clientY);
  });
  grid.addEventListener("pointerup", end);
  grid.addEventListener("pointercancel", e => { if (!drag) clearTimeout(timer); else end(); });
  grid.addEventListener("contextmenu", e => e.preventDefault());
}
function openPanel() {
  const p = $("panel"), keep = $("panelWrap").hidden ? 0 : p.scrollTop; p.textContent = "";
  p.append(el("div", { class: "sheethead" },
    el("span", { class: "t", text: "⚡ 小夥伴的小抄" }),
    el("button", { class: "iconbtn", "aria-label": "關閉", text: "✕", onclick: closePanel })));
  if (isLive()) p.append(el("a", { class: "btn full", style: "background:#E5484D;border-color:#E5484D;color:#fff;text-decoration:none", href: TWITCH_URL, target: "_blank", rel: "noopener", text: "🔴 雷虎直播中！點我去看", onclick: () => closePanel() }));
  if (hasUpdate()) p.append(el("button", { class: "btn primary full", text: "🎁 有新內容！點我更新", onclick: () => { closePanel(); runUpdate(); } }));

  const syncBtn = sync.on() ? el("button", { class: "linkbtn", style: "font-size:13px;padding:2px 8px", text: sync.busy ? "🔄 同步中…" : "🔄 同步", onclick: async () => {
    const r = await sync.run(); toast(r.ok ? "待辦同步好了" : "同步失敗：" + r.msg, r.ok ? 1800 : 3500);
    if (!$("panelWrap").hidden) openPanel();
  } }) : null;
  p.append(el("div", { style: "display:flex;align-items:center" }, el("h3", { style: "flex:1", text: "待辦" }), syncBtn));
  const input = el("input", { type: "text", placeholder: panelDraft.pics.length ? "幫圖片寫點說明…" : "新增待辦…", enterkeyhint: "done", value: panelDraft.text });
  input.addEventListener("input", () => { panelDraft.text = input.value; });
  const add = async () => {
    const t = input.value.trim(); if (!t && !panelDraft.pics.length) return;
    const due = panelDraft.due;
    if (due && due <= now()) { toast("提醒時間已經過了，重選一下吧", 2500); return; }
    const list = panelDraft.pics; panelDraft.pics = [];
    if (!await addNote(t, due, list)) { panelDraft.pics = list; return; }
    panelDraft.text = ""; panelDraft.due = null;
    openPanel(); bubble.show(due ? "收到！時間到我會提醒你" : "收到！記下來了", 2000);
  };
  input.addEventListener("keydown", e => { if (e.key === "Enter") add(); });
  p.append(el("div", { style: "display:flex;gap:8px" }, picInput(input, panelDraft, openPanel),
    el("button", { class: "btn", "aria-label": "設提醒時間", text: "⏰", onclick: async () => {
      const v = await pickDue(panelDraft.due);
      if (v === undefined) return;
      panelDraft.due = v;
      if (input.value.trim() || panelDraft.pics.length) add();   // 有寫內容就直接加進待辦
      else openPanel();
    } }),
    el("button", { class: "btn", "aria-label": "新增", text: "＋", onclick: add })));
  if (panelDraft.pics.length) p.append(picStrip(panelDraft.pics, i => { URL.revokeObjectURL(panelDraft.pics[i].url); panelDraft.pics.splice(i, 1); openPanel(); }));
  if (panelDraft.due) p.append(el("div", { style: "display:flex;align-items:center;margin-top:4px" },
    el("span", { style: "flex:1;color:var(--y);font-size:13px", text: "⏰ " + fmtTime(panelDraft.due) }),
    el("button", { class: "linkbtn", style: "font-size:13px", text: "✕ 不提醒", onclick: () => { panelDraft.due = null; openPanel(); } })));
  p.append(noteBrowser(panelFilter, 12, () => openPanel()));

  p.append(el("h3", { text: "捷徑" }));
  const links = S.links;
  if (!links.length) p.append(el("button", { class: "linkbtn plain", style: "padding:10px 0;color:var(--sub);font-size:14px", text: "還沒有捷徑，點這裡新增 ›", onclick: () => { closePanel(); openSettings("links"); } }));
  else {
    const grid = el("div", { class: "apps" });
    links.forEach((l, i) => {
      const a = el("a", { class: "app", href: l.url, target: /^https?:/i.test(l.url) ? "_blank" : "_self", rel: "noopener", draggable: "false",
        onclick: e => { if (grid._dragged) { e.preventDefault(); return; } closePanel(); } },
        linkIcon(l.url), el("span", { class: "nm", text: l.name.replace(/^🧩\s*/, "") }));
      a.dataset.i = i;
      grid.append(a);
    });
    p.append(grid, el("p", { class: "note", style: "text-align:center;font-size:12px", text: "長按圖示可以拖著換位置" }));
    sortableGrid(grid, order => { const L = S.links; S.links = order.map(i => L[i]); });
  }
  p.append(el("div", { class: "btnrow" },
    el("button", { class: "btn", text: "⚙ 設定", onclick: () => { closePanel(); openSettings(); } })));
  $("panelWrap").hidden = false;
  p.scrollTop = keep;
}
const panelDraft = { text: "", due: null, pics: [] };   // 小抄裡正在輸入的待辦
let panelFilter = newFilter();
function closePanel() { $("panelWrap").hidden = true; panelFilter = newFilter(); }
$("panelWrap").addEventListener("click", e => { if (e.target === $("panelWrap")) closePanel(); });

function todoRow(t, rerender) {
  const cb = el("input", { type: "checkbox", checked: !!t.done });
  cb.addEventListener("change", () => {
    S.todos = S.todos.map(x => x.id === t.id ? { ...x, done: cb.checked } : x);
    if (cb.checked) { pet.bounce(); bubble.show(["辦完了！讚啦 ⚡", "太強了吧！", "又完成一件！", "雷虎幫你蓋章 ✔"][Math.floor(Math.random() * 4)], 2500); }
    rerender();
  });
  const late = !t.done && t.due && t.due < now();
  const label = el("label", { class: "opt grow" }, cb,
    el("span", {}, el("span", { class: t.done ? "done" : "", text: noteShow(t.text) }),
      t.due ? el("div", { class: "sub" + (late ? " late" : "") },
        (late ? "⚠ 已過期 " : "⏰ ") + fmtTime(t.due),
        el("button", { class: "linkbtn", style: "font-size:13px;padding:4px 10px;color:var(--sub)", "aria-label": "取消「" + t.text + "」的提醒", text: "✕", onclick: e => {
          e.preventDefault(); e.stopPropagation();
          if (!confirm(`取消「${t.text}」的提醒？\n待辦會保留，只是不會再提醒。`)) return;
          S.todos = S.todos.map(x => x.id === t.id ? { ...x, due: null, notified: false } : x);
          rerender();
        } })) : null));
  return el("div", { class: "row noterow" }, label,
    el("button", { class: "linkbtn plain", style: "font-size:16px", "aria-label": "編輯「" + t.text + "」", text: "✏️", onclick: () => editTodo(t.id, rerender) }),
    el("button", { class: "linkbtn plain", style: "font-size:16px", "aria-label": "刪除「" + t.text + "」", text: "🗑", onclick: () => { if (deleteTodo(t)) rerender(); } }), noteExtras(t));
}

// ================= 設定頁 =================
function openSettings(tab) { setTab = tab || "home"; renderSettings(); $("settings").hidden = false; $("settings").scrollTop = 0; }
function closeSettings() { $("settings").hidden = true; settingsFilter = newFilter(); refreshIndicators(); }
$("openSettings").addEventListener("click", () => { todoBubble.hide(); openSettings(); });
$("todoChip").addEventListener("click", () => { pet.touched(); if (todoBubble.visible) todoBubble.hide(); else todoBubble.show(); });
function renderVoiceBtn() {
  const b = $("voiceBtn"); b.textContent = S.voiceOn ? "🔊" : "🔇";
  b.setAttribute("aria-label", S.voiceOn ? "台詞聲音：開（點一下關掉）" : "台詞聲音：關（點一下打開）");
}
$("voiceBtn").addEventListener("click", () => {
  store.set("voiceOn", !S.voiceOn); if (S.voiceOn) voice.unlock();
  renderVoiceBtn(); toast(S.voiceOn ? "🔊 台詞聲音打開了" : "🔇 台詞聲音關掉了");
});
stage.addEventListener("pointerdown", e => { if (todoBubble.visible && !todoBubble.el.contains(e.target) && e.target !== $("todoChip")) todoBubble.hide(); });
renderVoiceBtn();

// iPhone 用 Safari 打開（還沒加入主畫面）時，提示一次加入主畫面
(() => {
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  if (!IS_IOS || standalone || store.get("a2hsSeen", false)) return;
  setTimeout(() => { $("a2hs").hidden = false; }, 2500);
  $("a2hsClose").addEventListener("click", () => { $("a2hs").hidden = true; store.set("a2hsSeen", true); });
})();
$("closeSettings").addEventListener("click", closeSettings);

const card = (title, ...kids) => el("section", { class: "card" }, el("h2", { text: title }), ...kids);
function radios(name, options, value, onPick) {
  return el("div", {}, ...options.map((o, i) => {
    const r = el("input", { type: "radio", name, checked: i === value });
    r.addEventListener("change", () => r.checked && onPick(i));
    return el("label", { class: "opt" }, r, el("span", { text: o }));
  }));
}
let settingsFilter = newFilter();
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function pushRows() {
  if (Notification.permission === "denied") return [el("p", { class: "note", text: "通知被關掉了。請到手機的「設定」→「通知」找到小夥伴，把通知打開，再回來這裡。" })];
  if (!push.cfg.want) return [
    el("button", { class: "btn full primary", text: "🔔 開啟通知", onclick: async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = "開啟中…";
      try { await push.enable(); toast("通知開好了 ⚡"); }
      catch (x) { toast(x && x.message === "denied" ? "沒有拿到通知權限" : "開啟失敗，請確認網路後再試一次"); }
      renderSettings();
    } }),
    el("p", { class: "note", text: "開啟後，就算關掉小夥伴，待辦時間到和雷虎開台也會通知你。" + (S.iosAuto ? "待辦會改由小夥伴提醒，不再跳到捷徑。" : "") })];
  return [
    el("p", { class: "note", text: push.on() ? "✅ 已開啟通知，關掉小夥伴也會提醒" : "⚠️ 通知暫時連不上，連上網路後會自動恢復。這段期間只有開著小夥伴才會提醒。" }),
    el("button", { class: "btn full", text: "測試通知（10 秒後送出）", onclick: async e => {
      const b = e.currentTarget; b.disabled = true;
      try { await push.call("/test", { id: push.cfg.id }); toast("現在可以先關掉小夥伴等通知"); } catch { toast("送出失敗，請確認網路後再試一次"); }
      setTimeout(() => { b.disabled = false; }, 10000);
    } }),
    el("button", { class: "linkbtn", text: "關閉通知", onclick: async () => { await push.disable(); toast("通知關掉了"); renderSettings(); } })];
}

// ---------- 設定的分頁與收合 ----------
const TABS = [["home", "🏠", "首頁"], ["todo", "📋", "待辦"], ["links", "🧩", "捷徑"], ["look", "🐯", "外觀"], ["talk", "💬", "互動"], ["data", "💾", "備份"]];
let setTab = "home";
const foldOpen = {};
/** 點標題才展開；val 是收起來時也看得到的目前狀態 */
function fold(title, val, ...kids) {
  const v = el("span", { class: "val", text: val || "" });
  const d = el("details", { class: "fold", open: !!foldOpen[title] }, el("summary", {}, el("span", { class: "t", text: title }), v), el("div", { class: "in" }, ...kids));
  d.addEventListener("toggle", () => { foldOpen[title] = d.open; });
  d.setVal = t => { v.textContent = t; };
  return d;
}
/** 整張卡片都能收合，標題就是開關 */
function foldCard(title, val, ...kids) { const d = fold(title, val, ...kids), c = el("section", { class: "card foldcard" }, d); c.setVal = d.setVal; return c; }
const sw = (on, label, pick, sub) => { const cb = el("input", { type: "checkbox", checked: on }); cb.addEventListener("change", () => pick(cb.checked, cb)); return el("label", { class: "opt" }, el("span", { class: "grow" }, label, sub ? el("small", { text: sub }) : null), el("span", { class: "switch" }, cb, el("span"))); };
function showTab(id) {
  if (id !== setTab) $("settings").scrollTop = 0;
  setTab = id;
  for (const t of document.querySelectorAll("#settingsTabs button")) { const on = t.dataset.tab === id; t.classList.toggle("sel", on); t.setAttribute("aria-selected", String(on)); }
  for (const t of document.querySelectorAll("#settingsBody > .tab")) t.hidden = t.dataset.tab !== id;
}

function renderSettings() {
  $("appVer").textContent = "v" + CHANGELOG[0][0];
  const body = $("settingsBody"), pane = {}, keep = $("settings").scrollTop; body.textContent = "";
  $("settingsTabs").replaceChildren(...TABS.map(([id, ic, name]) => {
    const b = el("button", { role: "tab", onclick: () => showTab(id) }, el("i", { text: ic }), el("span", { text: name }), id === "home" && hasUpdate() ? el("b", { "aria-label": "有更新" }) : null);
    b.dataset.tab = id; return b;
  }));
  for (const [id] of TABS) { body.append(pane[id] = el("div", { class: "tab", role: "tabpanel" })); pane[id].dataset.tab = id; }

  // 安裝與通知
  const inst = card(isStandalone() ? "通知" : "安裝與通知");
  if (!isStandalone()) inst.append(el("p", { class: "note", text: IS_IOS ? "先把小夥伴放到主畫面：用 Safari 打開這個網址，按下方「分享」→「加入主畫面」，之後從圖示打開。" : "想像 App 一樣用：打開瀏覽器選單 →「安裝應用程式」或「加到主畫面」。" }));
  if (push.can()) inst.append(...pushRows());
  else if (!("Notification" in window)) inst.append(el("p", { class: "note", text: "這台手機的瀏覽器不支援通知。iPhone 需要 iOS 16.4 以上，並先「加入主畫面」再打開。" }));
  else {
    if (Notification.permission === "granted") inst.append(el("p", { class: "note", text: "✅ 已開啟通知" }));
    else inst.append(el("button", { class: "btn full", text: "開啟通知（待辦時間到時提醒）", onclick: async () => {
      try { await Notification.requestPermission(); } catch {}
      renderSettings();
    } }));
    inst.append(el("p", { class: "note", text: "網頁版的提醒只在小夥伴開著時準時；關掉後，下次打開會補提醒。" }));
  }
  pane.home.append(inst);

  // 內容更新
  const fmtDay = v => { const d = new Date(v); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
  const v = S.installedVersion;
  pane.home.append(card("內容更新",
    el("p", { style: hasUpdate() ? "color:var(--y)" : "", text: hasUpdate() ? "🎁 有新內容！按下更新看看多了什麼" : "新台詞、新造型都從這裡更新" }),
    el("p", { class: "note", text: "目前的內容：" + (v ? fmtDay(v) + " 版" : "內建版本") }),
    el("button", { class: "btn full" + (hasUpdate() ? " primary" : ""), text: updating ? "更新中…" : "更新", onclick: runUpdate })));

  // 待辦
  const tIn = el("input", { type: "text", placeholder: "要做什麼？" });
  let pendingDue = null, addBtn;
  const dueText = el("span", { style: "flex:1;color:var(--y)" }), dueRow = el("div", { style: "display:flex;gap:8px;align-items:center;margin-top:8px", hidden: true });
  const dueClear = el("button", { class: "linkbtn", style: "white-space:nowrap", text: "✕ 不提醒" });
  dueRow.append(dueText, dueClear); dueRow.style.display = "none";
  const setPending = v => { pendingDue = v; dueText.textContent = v ? "⏰ " + fmtTime(v) + " 提醒" : ""; dueRow.style.display = v ? "flex" : "none"; };
  dueClear.addEventListener("click", () => setPending(null));
  const tList = el("div"), tFilter = settingsFilter, tDraft = { pics: [] }, tStrip = el("div");
  const renderTodos = () => { tList.textContent = ""; tList.append(noteBrowser(tFilter, 0, renderTodos)); };
  const renderStrip = () => { tStrip.textContent = ""; if (tDraft.pics.length) tStrip.append(picStrip(tDraft.pics, i => { URL.revokeObjectURL(tDraft.pics[i].url); tDraft.pics.splice(i, 1); renderStrip(); })); };
  renderTodos();
  pane.todo.append(card("待辦清單", picInput(tIn, tDraft, renderStrip), tStrip,
    dueRow, el("div", { class: "btnrow" }, el("button", { class: "btn", text: "⏰ 設提醒時間", onclick: async () => {
      const v = await pickDue(pendingDue); if (v === undefined) return;
      setPending(v);
      if (tIn.value.trim() || tDraft.pics.length) addBtn.click();   // 有寫內容就直接加進待辦
    } }),
    addBtn = el("button", { class: "btn primary", text: "新增", onclick: async () => {
      const t = tIn.value.trim(); if (!t && !tDraft.pics.length) { toast("先輸入要做什麼"); return; }
      const due = pendingDue;
      if (due && due <= now()) { toast("提醒時間已經過了，請重選"); return; }
      const list = tDraft.pics; tDraft.pics = [];
      if (!await addNote(t, due, list)) { tDraft.pics = list; return; }
      tIn.value = ""; setPending(null); renderStrip(); renderTodos(); refreshIndicators(); bubble.show(due ? "收到！時間到我會提醒你" : "收到！記下來了", 2000);
    } })), el("div", { style: "margin-top:12px" }, tList)));

  // 待辦同步（雲端準備好才會出現）
  if (sync.ready()) pane.data.append(syncCard());

  // 捷徑
  const lName = el("input", { type: "text", placeholder: "名稱（例如：我的頻道）" });
  const lUrl = el("input", { type: "url", placeholder: "網址（https://…）", style: "margin-top:8px" });
  const lList = el("div");
  const scName = el("input", { type: "text", placeholder: "捷徑名稱（例如：開台準備）" });
  const renderLinks = () => {
    lList.textContent = "";
    const links = S.links;
    if (!links.length) lList.append(el("p", { class: "note", text: "還沒有捷徑" }));
    links.forEach((l, i) => lList.append(el("div", { class: "row" },
      el("span", { class: "app", style: "padding:0" }, linkIcon(l.url)),
      el("div", { class: "grow" }, el("div", { text: l.name }), el("div", { class: "sub", text: l.url })),
      i > 0 ? el("button", { class: "linkbtn plain", "aria-label": "往上移", text: "↑", onclick: () => {
        const a = S.links; [a[i - 1], a[i]] = [a[i], a[i - 1]]; S.links = a; renderLinks();
      } }) : null,
      el("button", { class: "linkbtn", text: "移除", onclick: () => { S.links = S.links.filter((_, j) => j !== i); renderLinks(); } }))));
  };
  if (!S.links.length) foldOpen["＋ 新增網址捷徑"] = foldOpen["＋ 新增網址捷徑"] ?? true;
  renderLinks();
  const addLink = (name, url) => {
    if (S.links.length >= 12) { toast("最多 12 個捷徑"); return; }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
    S.links = [...S.links, { name: name || url, url }]; renderLinks();
  };
  pane.links.append(card("捷徑（最多 12 個）",
    lList,
    fold("＋ 新增網址捷徑", "", el("p", { class: "note", text: "網頁版只能開「網址」，有 App 的網站（YouTube、IG 等）通常會自動跳到 App。" }),
    el("div", { class: "chips" }, ...PRESET_LINKS.map(([n, u]) => el("button", { text: "＋ " + n, onclick: () => addLink(n, u) }))),
    lName, lUrl,
    el("button", { class: "btn full", text: "＋ 新增捷徑", onclick: () => {
      const u = lUrl.value.trim(); if (!u) { toast("請輸入網址"); return; }
      addLink(lName.value.trim(), u); lName.value = ""; lUrl.value = "";
    } })),
    fold("＋ 新增 iPhone 捷徑", "", el("p", { class: "note", text: "填「捷徑」App 裡的捷徑名稱（要一字不差），點了就會跑那個捷徑，可以用來開 App、切換專注模式等等。只有 iPhone／iPad 能用，執行時會跳到捷徑 App。" }),
    scName,
    el("button", { class: "btn full", text: "＋ 新增 iPhone 捷徑", onclick: () => {
      const n = scName.value.trim(); if (!n) { toast("請輸入捷徑名稱"); return; }
      addLink(n, shortcutURL(n)); scName.value = "";
    } }))));

  // 交給 iPhone 提醒事項
  const iosName = el("input", { type: "text", value: S.iosShortcut, "aria-label": "捷徑名稱" });
  iosName.addEventListener("change", () => { store.set("iosShortcut", iosName.value.trim() || "小夥伴提醒"); iosName.value = S.iosShortcut; });
  const iosSw = el("input", { type: "checkbox", checked: S.iosAuto });
  iosSw.addEventListener("change", () => store.set("iosAuto", iosSw.checked));
  const step = t => el("li", { text: t });
  const iosCard = push.cfg.want ? null : foldCard("改用 iPhone 提醒事項", "沒開通知時用",
    el("p", { class: "note", text: (push.can() ? "建議直接按「首頁」的「🔔 開啟通知」，由小夥伴提醒就好，不用裝捷徑。不想開通知的話，才需要用這個方法：把待辦交給 iPhone 內建的「提醒事項」。" : "網頁版要開著才會響。交給 iPhone 內建的「提醒事項」，關掉網頁也會準時通知。") + "需要先在 iPhone 裝一個捷徑（只要做一次）。" }),
    el("a", { class: "btn primary full", href: IOS_SHORTCUT_INSTALL, target: "_blank", rel: "noopener", style: "text-decoration:none;display:flex;align-items:center;justify-content:center", text: "📲 安裝「小夥伴提醒」捷徑" }),
    el("p", { class: "note", text: "打開後按「加入捷徑」就裝好了，捷徑名稱不要改。裝完回來按下面的「試跑一次」確認。" }),
    el("label", { class: "opt" }, el("span", { class: "grow", text: "有提醒時間的待辦，新增後自動交給 iPhone" }), el("span", { class: "switch" }, iosSw, el("span"))),
    el("p", { class: "note", text: "沒開的話，也可以點主畫面上方「待辦」→ 點一件 →「📲 交給 iPhone 提醒事項」手動送。" }),
    el("h4", { text: "捷徑名稱" }), iosName,
    el("button", { class: "btn full", text: "試跑一次（送一件測試提醒）", onclick: () => sendToIOS("小夥伴測試提醒", now() + 10 * 60000) }),
    el("details", { style: "margin-top:10px" },
      el("summary", { style: "cursor:pointer;color:var(--y)", text: "想自己做捷徑？（點我看步驟）" }),
      el("ol", { style: "padding-left:20px;color:var(--sub);font-size:14px" },
        step("打開「捷徑」App，按右上角 ＋ 新增捷徑，把名稱改成上面的捷徑名稱（預設「小夥伴提醒」）。"),
        step("加入動作「分割文字」：要分割的文字選「捷徑輸入」，分割方式選「新行」。"),
        step("加入動作「從列表取得項目」，選「第一個項目」（這是待辦內容）。"),
        step("再加入一個「從列表取得項目」，對象選「分割的文字」，選「最後一個項目」（這是時間）。"),
        step("加入動作「從輸入取得日期」，輸入選上一步的項目。"),
        step("加入動作「加入新提醒事項」：標題選第 3 步的項目，打開「提醒我」→「在某個日期／時間」，時間選第 5 步的日期。"),
        step("如果捷徑問「要接收什麼輸入」，選「文字」。做好後回來按「試跑一次」，提醒事項 App 裡出現「小夥伴測試提醒」就成功了。"),
        step("最後加入動作「打開 URL」，網址填 https://leihutw.github.io/LeihuPet-web/ ，跑完會回到發電小夥伴，不會停在捷徑 App。"),
        step("想分享給大家：在捷徑上長按 → 分享 → 拷貝 iCloud 連結。")),
      el("p", { class: "note", text: "想改成加到行事曆：把第 6 步換成「加入新行事曆事件」，開始時間選第 5 步的日期。" })));

  // 點一下
  let fRange, fStyle, fCats, fFont, fDrag;
  const rangeName = i => TODO_RANGES[i][0], styleName = i => ["文字", "❗"][i];
  pane.todo.append(card("清單和提醒",
    fRange = fold("清單列出多久之內的", rangeName(S.todoRange), radios("todoRange", TODO_RANGES.map(r => r[0] === "全部" ? "全部" : r[0] + "要做的"), S.todoRange, i => { store.set("todoRange", i); fRange.setVal(rangeName(i)); }),
    el("p", { class: "note", text: "沒設提醒時間的待辦、已經過期的待辦一定會列出來。" })),
    fStyle = fold("提醒的顯示方式", styleName(S.remindStyle), radios("remindStyle", ["顯示文字（事項內容、時間）", "只用驚嘆號 ❗（小夥伴頭上掛紅色標記）"], S.remindStyle, i => { store.set("remindStyle", i); fStyle.setVal(styleName(i)); refreshIndicators(); }),
    el("p", { class: "note", text: "選驚嘆號時，上方和小夥伴頭上只顯示 ❗，點上方的 ❗ 一樣看得到清單。" }))));
  if (iosCard && (IS_IOS || !push.can())) pane.todo.append(iosCard);

  // 台詞
  const catVal = () => { const n = CATS.filter(c => S.catOn(c.key)).length; return n === CATS.length ? "全部" : n + "／" + CATS.length; };
  pane.talk.append(card("台詞",
    sw(S.voiceOn, "台詞聲音", on => { store.set("voiceOn", on); if (on) voice.unlock(); renderVoiceBtn(); }, "有配音的台詞會播出聲音"),
    IS_IOS ? el("p", { class: "note", text: "聽不到聲音時，請關掉 iPhone 側邊的靜音開關。" }) : null,
    fCats = fold("要說哪些台詞", catVal(), ...CATS.map(c => {
      const cb = el("input", { type: "checkbox", checked: S.catOn(c.key) });
      cb.addEventListener("change", () => { store.set("cat_" + c.key, cb.checked); fCats.setVal(catVal()); });
      return el("label", { class: "opt" }, cb, el("span", { text: c.label }));
    }))));

  // 開台通知
  pane.talk.append(card("開台通知",
    sw(S.twitchOn, "雷虎開台時通知我", on => { store.set("twitchOn", on); push.touch(); }, push.on() ? "關掉小夥伴也收得到" : "要開著小夥伴才收得到"),
    el("p", { class: "note", text: "每天晚上 7:00～7:20 確認有沒有開台。" }),
    el("a", { class: "btn full", href: TWITCH_URL, target: "_blank", rel: "noopener", style: "text-decoration:none", text: "打開雷虎的 Twitch" })));

  // 生日
  const b = S.birthday;
  const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const pickBirthday = async () => {
    const cur = b || { m: 1, d: 1 };
    const r = await wheelPick("🎂 你的生日", [{ items: numRange(1, 12, n => n + " 月"), value: cur.m, loop: true }, { items: numRange(1, 31, n => n + " 日"), value: cur.d, loop: true }], "只需要月份和日期");
    if (!r) return;
    const m = r[0], d = Math.min(r[1], DAYS_IN[r[0] - 1]);
    store.set("birthday", { m, d }); store.set("bdayGreet", ""); renderSettings(); toast(`生日設定好了：${m} 月 ${d} 日`);
  };
  pane.talk.append(card("生日（選填）",
    el("p", { text: b ? `🎂 你的生日：${b.m} 月 ${b.d} 日` : "設定可能會有驚喜" }),
    el("div", { class: "btnrow" },
      el("button", { class: "btn" + (b ? "" : " primary"), text: b ? "修改" : "設定生日", onclick: pickBirthday }),
      b ? el("button", { class: "btn", text: "不提供了", onclick: () => { store.set("birthday", null); renderSettings(); } }) : null)));

  // 陪伴紀錄
  const st = S.stats, hidden = allLines().filter(l => l.u), got = hidden.filter(l => unlockedRule(l.u)).length;
  pane.home.append(card("陪伴紀錄",
    el("div", { class: "nums" }, ...[[st.days, "陪伴天數"], [st.streak, "連續天數"], [st.taps, "互動次數"], ...(hidden.length ? [[got + "/" + hidden.length, "隱藏台詞"]] : [])].map(([n, t]) => el("div", {}, el("b", { text: String(n) }), el("span", { text: t })))),
    el("p", { class: "note", text: "天天打開、多跟小夥伴互動，會解鎖隱藏台詞喔！" })));

  // 拖曳手感
  const FONTS = [["meatball", "獅尾肉丸（明體風格，圓角收尾）"], ["meatballBold", "獅尾肉丸 粗體（字比較粗、比較好讀）"], ["toothpaste", "獅尾牙膏圓體（圓體，比較可愛）"]];
  const fontNow = Math.max(0, FONTS.findIndex(f => f[0] === store.get("font", "meatball")));
  pane.look.append(fFont = foldCard("字型", FONTS[fontNow][1].split("（")[0], radios("font", FONTS.map(f => f[1]), fontNow, i => {
      const v = FONTS[i][0];
      store.set("font", v); fFont.setVal(FONTS[i][1].split("（")[0]);
      document.documentElement.classList.toggle("tp", v === "toothpaste");
      document.documentElement.classList.toggle("mb", v === "meatballBold");
      toast("換成" + FONTS[i][1].split("（")[0] + "了" + (i ? "（第一次要下載字型，稍等一下）" : ""));
    }),
    el("p", { class: "note", text: "都是獅尾字型（SIL OFL 開源授權）。" })));
  const DRAGS = ["彈力球", "普通拖曳"];
  pane.look.append(fDrag = foldCard("拖曳手感", DRAGS[S.dragMode],
    radios("dragMode", ["彈力球（甩出去會在畫面上反彈）", "普通拖曳（只滑一小段、不反彈）"], S.dragMode, i => { store.set("dragMode", i); fDrag.setVal(DRAGS[i]); })));

  // 外觀
  const sizeLabel = el("p", { text: "大小：" + S.size });
  const range = el("input", { type: "range", min: "64", max: "200", step: "1", value: String(S.size), "aria-label": "小夥伴大小" });
  range.addEventListener("input", () => { sizeLabel.textContent = "大小：" + range.value; store.set("size", +range.value); pet.resize(); });
  range.addEventListener("change", () => pet.snapToEdge());
  const stList = el("div"), skinBox = el("div"), comboBox = el("div");
  const lookTile = (sel, src, name, onclick) => el("button", { onclick, style: `flex:none;width:92px;padding:8px;border-radius:12px;background:${sel ? "rgba(255,210,63,.15)" : "var(--field)"};border:${sel ? "2px solid var(--y)" : "1px solid var(--border)"};color:${sel ? "var(--y)" : "var(--text)"};cursor:pointer` },
    el("div", { style: "width:64px;height:64px;margin:0 auto 4px;display:flex;align-items:center;justify-content:center;font-size:30px" }, src ? el("img", { src, alt: "", style: "max-width:64px;max-height:64px" }) : "＋"),
    el("div", { style: "font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis", text: (sel ? "✓ " : "") + name }));
  const relook = async () => { await loadImages(); await Promise.all([renderSkins(), renderCombos(), renderStates()]); };
  const renderSkins = async () => {
    const list = skinList(); if (!list.length) return;
    const active = activeSkinId();
    const row = el("div", { style: "display:flex;gap:8px;overflow-x:auto;padding-bottom:4px" });
    for (const [id, name] of [["builtin", "預設雷虎"], ...list.map(k => [k.id, k.name])]) {
      const b2 = id === "builtin" ? null : await db.get("skin_" + id + "_idle").catch(() => null);
      row.append(lookTile(id === "builtin" ? active === null : id === active, id === "builtin" ? DEFAULT_IMG.idle : b2 ? URL.createObjectURL(b2) : DEFAULT_IMG.idle, name, async () => {
        // 現在用的組合已經存好了，就整套換成官方造型；還沒存的自選圖留著
        if (combos.saved) { for (const st of STATES) await db.del("user_" + st.key); combos.mark("", false); } else combos.changed();
        store.set("skinSel", id); await relook(); toast("換上「" + name + "」");
      }));
    }
    skinBox.replaceChildren(el("h4", { text: "官方造型" }), row);
  };
  const renderCombos = async () => {
    const list = combos.list, cur = combos.cur, saved = combos.saved;
    const row = el("div", { style: "display:flex;gap:8px;overflow-x:auto;padding-bottom:4px" });
    for (const k of list) row.append(lookTile(!!cur && k.id === cur.id, await combos.thumb(k), k.name, async () => {
      if (cur && k.id === cur.id && saved) return;
      if (!saved && await combos.anyUser() && !confirm(cur ? `「${cur.name}」改過還沒更新，換掉後改的部分會不見。要換嗎？` : "現在放的圖還沒存成組合，換掉後會不見。要換嗎？")) return;
      await combos.use(k.id); await relook(); toast("換上「" + k.name + "」");
    }));
    if (list.length < COMBO_MAX) row.append(lookTile(false, null, "存成新組合", async () => {
      const name = await askName("存成新組合", combos.freeName()); if (!name) return;
      try { await combos.add(name); toast("「" + name + "」存好了"); } catch { toast("存不進去，手機空間可能不夠", 3000); }
      renderCombos();
    }));
    const kids = [el("h4", { text: `我的造型組合（${list.length}／${COMBO_MAX}）` }), row];
    if (cur) kids.push(el("div", { style: "display:flex;gap:8px;align-items:center;margin-top:8px" },
      el("span", { style: "flex:1;font-size:14px;color:var(--sub);overflow:hidden;text-overflow:ellipsis", text: saved ? "" : "✏️ 改過了，還沒更新" }),
      saved ? null : el("button", { class: "btn small primary", text: "更新這組", onclick: async () => { try { await combos.update(cur.id); toast("「" + cur.name + "」更新好了"); } catch { toast("存不進去，手機空間可能不夠", 3000); } renderCombos(); } }),
      el("button", { class: "btn small", text: "改名", onclick: async () => { const n = await askName("改名字", cur.name); if (n) { combos.rename(cur.id, n); renderCombos(); } } }),
      el("button", { class: "linkbtn", text: "刪除", onclick: async () => { if (!confirm(`刪除「${cur.name}」這組？\n現在的樣子不會變。`)) return; await combos.del(cur.id); renderCombos(); toast("刪掉了"); } })));
    kids.push(el("p", { class: "note", text: list.length ? "點一下就能整套換上。" : "在下面的「自己換圖」放好圖後存成一組，之後點一下就能整套換上，最多十組。" }));
    const left = (comboBox.querySelector(".looks") || {}).scrollLeft || 0; row.classList.add("looks");
    comboBox.replaceChildren(...kids); row.scrollLeft = left;
  };
  renderCombos();
  renderSkins();
  const renderStates = async () => {
    const rows = [];
    for (const st of STATES) {
      const user = await db.get("user_" + st.key).catch(() => null);
      const ok2 = officialKey(st.key);
      const official = ok2 ? await db.get(ok2).catch(() => null) : null;
      const shown = user || official;
      const th = el("span", { class: "thumb" });
      if (shown) th.append(el("img", { alt: st.label, src: URL.createObjectURL(shown) }));
      else th.append(el("img", { alt: st.label, src: imageURLs[st.key] || imageURLs.idle || DEFAULT_IMG.idle }));
      const prefix = user ? (user.type === "image/gif" ? "自選 GIF・" : "自選 PNG・") : official ? "官方造型・" : "預設・";
      const file = el("input", { type: "file", accept: "image/png,image/gif", hidden: true });
      file.addEventListener("change", async () => {
        const f = file.files[0]; file.value = ""; if (!f) return;
        const ok = await acceptImage(f, st);
        if (ok) { combos.changed(); relook(); }
      });
      rows.push(el("div", { class: "row" }, th,
        el("div", { class: "grow" }, el("div", { text: st.label }), el("div", { class: "sub", text: prefix + st.hint })),
        user ? el("button", { class: "linkbtn", text: "清除", onclick: async () => { await db.del("user_" + st.key); combos.changed(); relook(); } }) : null,
        el("button", { class: "btn small", text: "換圖", onclick: () => file.click() }), file));
    }
    stList.replaceChildren(...rows);
  };
  renderStates();
  pane.look.prepend(card("小夥伴外觀", sizeLabel, range, skinBox, comboBox, fold("自己換圖", "",
    el("p", { class: "note", text: "用正方形的去背 PNG 或 GIF。沒放圖的狀態，會用官方造型或「待機」那張。" }),
    stList,
    el("button", { class: "btn full", text: "還原預設雷虎圖樣", onclick: async () => {
      if (!combos.saved && await combos.anyUser() && !confirm("現在放的圖還沒存起來，還原後會不見。要還原嗎？")) return;
      for (const st of STATES) await db.del("user_" + st.key);
      combos.mark("", false); await relook(); toast("已還原預設雷虎圖樣");
    } }))));

  // 備份與還原
  const imp = el("input", { type: "file", accept: ".json,application/json", hidden: true });
  imp.addEventListener("change", async () => {
    const f = imp.files[0]; imp.value = ""; if (!f) return;
    if (!confirm("要匯入這個備份嗎？目前的待辦、設定和陪伴紀錄會被取代。")) return;
    try { const what = await importBackup(await f.text()); await loadImages(); pet.resize(); renderSettings(); refreshIndicators(); toast("已還原：" + what, 3000); }
    catch (e) { toast("匯入失敗：" + (e.message || e), 3000); }
  });
  pane.data.append(card("備份與還原",
    el("p", { class: "note", text: "換手機或換瀏覽器時，先匯出備份檔，再到新的地方匯入。" }),
    el("div", { class: "btnrow" },
      el("button", { class: "btn", text: "匯出備份", onclick: exportBackup }),
      el("button", { class: "btn", text: "匯入備份", onclick: () => imp.click() }), imp),
    fold("備份裡有什麼？", "", el("p", { class: "note", text: "待辦和附的圖片、捷徑、設定、生日、陪伴紀錄、自選圖樣、造型組合。\nAndroid 版的備份也能匯入（App 捷徑除外）。" }))));

  const logOf = ([v, items]) => el("div", {}, el("h5", { text: v === "更早" ? v : "v" + v }), el("ul", {}, ...items.map(i => el("li", { text: i }))));
  pane.home.append(foldCard("版本更新記錄", "v" + CHANGELOG[0][0], el("div", { class: "changelog" }, ...CHANGELOG.slice(0, 3).map(logOf)),
    fold("更早的版本", "", el("div", { class: "changelog" }, ...CHANGELOG.slice(3).map(logOf)))));
  pane.home.append(foldCard("隱私說明", "", el("p", { class: "note", style: "white-space:pre-line", text:
    "・你的待辦、記事附的圖片、捷徑、設定、生日都只存在這支手機的瀏覽器裡，不會上傳。\n" +
    (sync.ready() ? "・有打開「待辦同步」時，待辦會先在這裡加密才上傳，只有輸入同一組同步碼的裝置解得開；隨時可以停止並刪掉雲端那份。\n" : "") +
    (push.can() ? "・有開啟通知時，雲端只會存「通知要送到哪台裝置」和「幾點要通知」，不會有待辦的內容；關閉通知就會一起刪掉。\n" : "") +
    "・「開台通知」只會查雷虎的頻道是否開台，「更新」只會下載新台詞與造型，都不會送出你的資料。\n" +
    "・交給 iPhone 提醒事項時，只會把那件待辦的內容和時間交給你手機裡的捷徑。\n" +
    "・匿名統計：每次打開會用 GoatCounter 記一次「有人在用」，不用 cookie、不含任何個人資料，只用來知道大約有多少人在用。\n" +
    "・清除瀏覽器資料會讓這些內容消失，記得用「備份與還原」存一份。" }),
    (() => {
      // GoatCounter 看到 localStorage 的 skipgc = "t" 就不會計數
      let on = true; try { on = localStorage.getItem("skipgc") !== "t"; } catch {}
      return sw(on, "參與匿名統計", v => { try { v ? localStorage.removeItem("skipgc") : localStorage.setItem("skipgc", "t"); } catch {} toast(v ? "謝謝你參與統計 ⚡" : "之後不會再計數了"); });
    })()));
  // Android 版
  pane.home.append(foldCard("Android 版", "",
    el("p", { class: "note", text: "Android 手機可以安裝 App 版：小夥伴會浮在所有 App 上面，捷徑也能直接開手機裡的 App。" }),
    el("a", { class: "btn full", href: "download/", target: "_blank", rel: "noopener", style: "text-decoration:none", text: "前往 Android 版下載頁" })));

  showTab(setTab); $("settings").scrollTop = keep;
  pane.home.append(el("footer", { class: "credit", text: "製作人 肯茲\n問題回報／功能建議：leihustore@gmail.com" }));
}

// ================= 待辦同步 =================
// 電腦版、Android 版、網頁版用同一組同步碼。內容先在這裡加密才上傳，雲端只看得到亂碼。
const SYNC_ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // 沒有 0 O 1 I L，才不會看錯
// ================= 雲端通知：關掉小夥伴也能提醒 =================
// 雲端只收「通知哪台裝置」和「幾點通知」，待辦內容放在手機裡給 sw.js 讀
const push = {
  url: null, timer: 0, busy: false,
  get cfg() { return store.get("push", {}); },
  set cfg(v) { store.set("push", v); },
  can() { return !!this.url && "PushManager" in window && "Notification" in window && !!navigator.serviceWorker; },
  on() { return !!(this.url && this.cfg.ok && Notification.permission === "granted"); },
  async load() {
    try {
      const r = await fetch("push.json?t=" + now(), { cache: "no-store" });
      const u = r.ok ? String((await r.json()).url || "") : "";
      if (/^https:\/\//.test(u) || (location.hostname === "localhost" && /^http:\/\//.test(u))) this.url = u.replace(/\/$/, "");
    } catch {}
  },
  async call(path, o, keepalive) {
    const r = await fetch(this.url + path, o ? { method: "POST", body: JSON.stringify(o), keepalive: !!keepalive } : { cache: "no-store" });
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    return r.json();
  },
  list() { return S.todos.filter(t => !t.done && t.due && !t.notified).sort((a, b) => a.due - b.due); },
  // 給 sw.js 看的待辦：只放還沒完成、有設時間的
  mirror() { return db.put("push_todos", S.todos.filter(t => !t.done && t.due && t.due > now() - 864e5).map(t => ({ u: t.uid || t.id, t: noteShow(t.text), d: t.due }))).catch(() => {}); },
  async sub() {
    const reg = await navigator.serviceWorker.ready, { key } = await this.call("/key");
    let s = await reg.pushManager.getSubscription();
    if (s && this.cfg.key !== key) { await s.unsubscribe(); s = null; }   // 金鑰換過，要重新登記
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)) });
    const j = s.toJSON();
    this.cfg = { ...this.cfg, key, sub: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } };
  },
  async enable() {
    if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") throw new Error("denied");
    const id = this.cfg.id || [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
    this.cfg = { ...this.cfg, id };
    await this.sub(); await this.send(true);
    store.set("iosAuto", false);        // 改由小夥伴提醒
  },
  async disable() {
    const c = this.cfg; this.cfg = {}; clearTimeout(this.timer);
    await db.del("push_todos").catch(() => {});
    try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch {}
    // 沒網路時雲端那份刪不掉也沒關係：裝置已取消登記，下次送出失敗時雲端會自己刪
    if (c.id) await this.call("/off", { id: c.id }).catch(() => {});
  },
  touch() { if (!this.cfg.want && !this.cfg.ok) return; this.mirror(); clearTimeout(this.timer); this.timer = setTimeout(() => this.send(), 1200); },
  async send(force, leaving) {
    const c = this.cfg; if (!this.url || !c.id || !c.sub) return;
    clearTimeout(this.timer);
    const times = [...new Set(this.list().map(t => t.due).filter(d => d > now()))].slice(0, 100), live = S.twitchOn;
    const sig = JSON.stringify([c.sub.endpoint, times, live]);
    if (!force && c.ok && c.sig === sig) return;
    this.mirror();
    try {
      await this.call("/save", { id: c.id, sub: c.sub, times, live }, leaving);
      if (this.cfg.id === c.id) this.cfg = { ...this.cfg, ok: true, want: true, sig };
    } catch (e) {
      // 沒送成功就先不算開啟，讓小夥伴開著時照舊自己提醒；之後會再試
      if (this.cfg.id === c.id) this.cfg = { ...this.cfg, ok: false, want: !force || !!c.want };
      if (force) throw e;
    }
  },
  async resume() {   // 每次打開：確認登記還有效，並補上開台狀態
    if (!this.can() || !this.cfg.want || this.busy) return;
    this.busy = true;
    if (S.iosAuto) store.set("iosAuto", false);
    try {
      if (Notification.permission !== "granted") { this.cfg = { ...this.cfg, ok: false }; return; }
      const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      const old = this.cfg.sub && this.cfg.sub.endpoint;
      if (!s || s.endpoint !== old || this.cfg.day !== dayKey()) { await this.sub(); this.cfg = { ...this.cfg, day: dayKey() }; await this.send(true); }
      else await this.send();
      const at = await db.get("push_live"); if (at && at > S.liveSince && now() - at < LIVE_SHOW_MS) { store.set("liveSince", at); pet.updateState(); }
    } catch {} finally { this.busy = false; }
  }
};

const sync = {
  url: null, busy: false,
  get cfg() { return store.get("sync", {}); },
  set cfg(v) { store.set("sync", v); },
  ready() { return !!this.url; },
  on() { return !!(this.url && this.cfg.code && this.cfg.key); },
  async load() {
    try {
      const r = await fetch("sync.json?t=" + now(), { cache: "no-store" });
      const u = r.ok ? String((await r.json()).url || "") : "";
      if (/^https:\/\//.test(u) || (location.hostname === "localhost" && /^http:\/\//.test(u))) this.url = u;
    } catch {}
  },
  makeCode() {
    let c = ""; const n = SYNC_ALPHA.length, lim = 256 - 256 % n;
    while (c.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < lim && c.length < 12) c += SYNC_ALPHA[b % n];
    return c;
  },
  show: c => (c || "").replace(/(.{4})(?=.)/g, "$1-"),
  async setCode(text) {
    const c = String(text).normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length !== 12) throw new Error("同步碼是 12 個字（例如 ABCD-EFGH-JKMN）");
    if ([...c].some(x => !SYNC_ALPHA.includes(x))) throw new Error("同步碼裡不會有 0、O、1、I、L，再確認一下");
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(c), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("leihupet-sync-v1"), iterations: 100000 }, base, 52 * 8));
    this.cfg = { code: c, key: bytesToB64(bits.subarray(0, 32)), id: [...bits.subarray(32)].map(x => x.toString(16).padStart(2, "0")).join(""), auto: true };
  },
  endpoint(id) { const [base, q] = this.url.split("?"); return base.replace(/\/+$/, "") + "/s/" + id + ".json" + (q ? "?" + q : ""); },
  async aes() { return crypto.subtle.importKey("raw", b64ToBytes(this.cfg.key), "AES-GCM", false, ["encrypt", "decrypt"]); },
  pack() {
    const todos = store.get("todos", []).filter(t => t.uid).sort((a, b) => a.uid < b.uid ? -1 : 1)
      .map(t => {
        const o = { u: t.uid, t: t.text, d: !!t.done, due: t.due || 0, m: t.mod || 0 }, p = {}, me = devId(), n = (t.pics || []).length;
        const all = { ...(t.far || {}), [me]: n };        // 圖片不上傳，只告訴其他裝置「哪一台有幾張」
        for (const k of Object.keys(all).sort()) if (all[k] > 0) p[k] = all[k];
        if (Object.keys(p).length) o.p = p;
        return o;
      });
    const g = store.get("todoGone", {}), gone = {};
    for (const k of Object.keys(g).sort()) gone[k] = g[k];
    return JSON.stringify({ v: 1, todos, gone });
  },
  /** 合併雲端的內容；每件以最後修改的為準，有變動回 true */
  merge(text) {
    const o = JSON.parse(text), t0 = now(), gone = store.get("todoGone", {});
    let list = store.get("todos", []), changed = false;
    const me = devId(), far = p => { const f = {}; for (const [k, n] of Object.entries(p || {})) if (k !== me && n > 0) f[k] = n; return Object.keys(f).length ? f : undefined; };
    for (const r of o.todos || []) {
      if (!r.u) continue;
      if (gone[r.u] != null) { if (gone[r.u] >= r.m) continue; delete gone[r.u]; }
      const mine = list.find(t => t.uid === r.u), due = r.due || null;
      if (mine) {
        if (r.m <= (mine.mod || 0)) continue;
        if ((mine.due || null) !== due) mine.notified = !!due && due <= t0;
        Object.assign(mine, { text: String(r.t || ""), done: !!r.d, due, mod: r.m, far: far(r.p) });
        if (((r.p || {})[me] || 0) !== (mine.pics || []).length) mine.mod = Math.max(t0, r.m + 1);     // 另一台不知道這裡有圖：補上去
      } else {
        let id = r.m || t0; while (list.some(t => t.id === id)) id++;
        list.push({ id, text: String(r.t || ""), done: !!r.d, due, notified: !!due && due <= t0, uid: r.u, mod: r.m, far: far(r.p) });
      }
      changed = true;
    }
    for (const [u, at] of Object.entries(o.gone || {})) {
      const mine = list.find(t => t.uid === u);
      if (mine) { if ((mine.mod || 0) > at) continue; pics.drop(mine.pics); list = list.filter(t => t !== mine); changed = true; }
      gone[u] = Math.max(gone[u] || 0, at);
    }
    for (const u of Object.keys(gone)) if (t0 - gone[u] > 90 * 86400000) delete gone[u];
    store.set("todoGone", gone);
    if (changed) store.set("todos", list);     // 直接存，不要重新蓋時間
    return changed;
  },
  async run() {
    if (!this.on()) return { ok: false, msg: "還沒設定同步碼" };
    if (this.busy) return { ok: false, msg: "正在同步中" };
    this.busy = true;
    const cfg = this.cfg;
    try {
      const list = store.get("todos", []);
      if (list.some(t => !t.uid)) store.set("todos", stampTodos(list));     // 舊資料補編號
      const url = this.endpoint(cfg.id), key = await this.aes();
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error("伺服器回應 " + r.status);
      const j = await r.json();
      let plain = null;
      if (j && j.d) {
        const b = b64ToBytes(j.d);
        try { plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, key, b.subarray(12))); }
        catch { throw new Error("雲端資料解不開，同步碼可能打錯了"); }
        this.merge(plain);
      }
      const mine = this.pack();
      if (mine !== plain) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(mine)));
        const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
        const d = bytesToB64(all);
        if (d.length > 190000) throw new Error("待辦太多了，先清掉一些完成的再同步");
        const p = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ d, t: { ".sv": "timestamp" } }) });
        if (!p.ok) throw new Error("伺服器回應 " + p.status);
      }
      this.cfg = { ...this.cfg, at: now(), day: dayKey(), err: "" };
      return { ok: true };
    } catch (e) {
      const msg = e instanceof TypeError ? "連不上網路" : (e.message || String(e));
      this.cfg = { ...this.cfg, err: msg };
      return { ok: false, msg };
    } finally { this.busy = false; refreshIndicators(); if (todoBubble.visible) todoBubble.show(); }
  },
  _try: 0,
  /** 每天自動一次；失敗的話 10 分鐘後再試 */
  async daily() {
    if (!this.on() || this.busy || this.cfg.auto === false || this.cfg.day === dayKey() || now() - this._try < 600000) return;
    this._try = now(); await this.run();
  },
  async stop(wipe) {
    const url = this.on() ? this.endpoint(this.cfg.id) : null;
    this.cfg = {};
    if (!wipe || !url) return true;
    try { return (await fetch(url, { method: "DELETE" })).ok; } catch { return false; }
  }
};
let syncShowCode = false;
function syncCard() {
  const c = sync.cfg;
  const done = r => { toast(r.ok ? "待辦同步好了" : "同步失敗：" + r.msg, r.ok ? 1800 : 3500); renderSettings(); };
  const intro = el("div", {}, el("p", { class: "note", text: "手機、電腦用同一組同步碼，待辦就會一樣。" }),
    fold("安全嗎？會同步哪些？", "", el("p", { class: "note", text: "內容會先在你的裝置上加密才上傳，雲端只看得到亂碼。捷徑、設定、記事附的圖片不會同步。" })));
  if (!sync.on()) {
    const inp = el("input", { type: "text", placeholder: "輸入同步碼，例如 ABCD-EFGH-JKMN", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", "aria-label": "同步碼" });
    const join = async () => { try { await sync.setCode(inp.value); } catch (e) { toast(e.message, 3500); return; } done(await sync.run()); };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") join(); });
    return card("待辦同步", intro,
      el("button", { class: "btn primary full", text: "建立同步碼（第一台裝置）", onclick: async () => { await sync.setCode(sync.makeCode()); syncShowCode = true; done(await sync.run()); } }),
      el("h4", { text: "已經有同步碼了" }), inp,
      el("button", { class: "btn full", text: "接上", onclick: join }));
  }
  const auto = el("input", { type: "checkbox", checked: c.auto !== false });
  auto.addEventListener("change", () => { sync.cfg = { ...sync.cfg, auto: auto.checked }; });
  return card("待辦同步", intro,
    el("div", { class: "synccode", text: syncShowCode ? sync.show(c.code) : "••••-••••-••••" }),
    el("div", { class: "btnrow" },
      el("button", { class: "btn", text: syncShowCode ? "隱藏同步碼" : "顯示同步碼", onclick: () => { syncShowCode = !syncShowCode; renderSettings(); } }),
      el("button", { class: "btn", text: "複製", onclick: async () => { try { await navigator.clipboard.writeText(sync.show(c.code)); toast("同步碼複製好了"); } catch { toast("複製失敗，請按「顯示同步碼」自己抄"); } } })),
    el("p", { class: "note", text: "在其他裝置的設定輸入這組碼就會接上。拿到這組碼的人就看得到你的待辦，不要給別人。" }),
    el("p", { text: c.at ? "上次同步：" + fmtTime(c.at) : "還沒同步過" }),
    c.err ? el("p", { style: "color:var(--danger);font-size:13px", text: "⚠ 上次失敗：" + c.err }) : null,
    el("button", { class: "btn primary full", text: sync.busy ? "同步中…" : "🔄 現在同步", onclick: async e => { e.target.textContent = "同步中…"; done(await sync.run()); } }),
    el("label", { class: "opt" }, el("span", { class: "grow", text: "每天自動同步一次（打開小夥伴時）" }), el("span", { class: "switch" }, auto, el("span"))),
    el("button", { class: "btn full", style: "color:var(--danger)", text: "停止同步", onclick: async () => {
      if (!confirm("停止同步？\n這支手機上的待辦會留著。")) return;
      const wipe = confirm("雲端上加密的那一份要一起刪掉嗎？\n（按「取消」＝只停這台，其他裝置照常同步）");
      const ok = await sync.stop(wipe); toast(ok ? (wipe ? "停止同步了，雲端也刪掉了" : "這台停止同步了") : "停止同步了，但雲端那份沒刪成功", 3000); renderSettings();
    } }));
}

// ================= 備份／還原 =================
const bytesToB64 = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
async function exportBackup() {
  const cats = {}; for (const c of CATS) cats[c.key] = S.catOn(c.key);
  const images = {};
  for (const st of STATES) { const blob = await db.get("user_" + st.key).catch(() => null); if (blob) images[st.key] = bytesToB64(new Uint8Array(await blob.arrayBuffer())); }
  const looks = [];           // 造型組合
  for (const k of combos.list) { const im = {}; for (const st of k.st) { const b = await db.get(`combo_${k.id}_${st}`).catch(() => null); if (b) im[st] = bytesToB64(new Uint8Array(await b.arrayBuffer())); } looks.push({ name: k.name, skin: k.skin, images: im }); }
  const notePics = {};        // 記事附的圖：編號 → 圖檔
  if (S.todos.some(t => !t.uid)) S.todos = S.todos;      // 舊資料補編號
  for (const t of S.todos) for (const k of t.pics || []) { const b = await pics.full(k); if (b) (notePics[t.uid] = notePics[t.uid] || []).push(bytesToB64(new Uint8Array(await b.arrayBuffer()))); }
  const data = {
    app: "LeihuPet", format: 1, from: "web", exportedAt: now(),
    todos: S.todos.map(({ pics: _p, far: _f, ...t }) => t), notePics, links: S.links,
    settings: { todoRange: S.todoRange, remindStyle: S.remindStyle, dragMode: S.dragMode, voiceOn: S.voiceOn, size: S.size, twitchOn: S.twitchOn, cats, birthday: S.birthday || undefined },
    stats: S.stats, unlocked: store.get("unlockedSeen", []), images, combos: looks
  };
  const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })), download: `小夥伴備份-${dayKey().replace(/-/g, "")}.json` });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast("備份檔已下載");
}
async function importBackup(text) {
  const o = JSON.parse(text);
  if (o.app !== "LeihuPet") throw new Error("這不是小夥伴的備份檔");
  const done = [];
  if (Array.isArray(o.todos)) {
    // 目前的先記成刪掉，再放回備份裡的
    const gone = store.get("todoGone", {}), t0 = now();
    for (const t of store.get("todos", [])) { if (t.uid) gone[t.uid] = t0; pics.drop(t.pics); }
    let np = 0;
    const list = o.todos.map(t => ({ id: t.id, text: t.text, done: !!t.done, due: t.due || null, notified: !!t.due && t.due <= t0, uid: t.uid || newUid(), mod: t0 + 1 }));
    for (const t of list) {
      delete gone[t.uid];
      for (const b of ((o.notePics || {})[t.uid] || []).slice(0, PIC_MAX)) {
        try { const by = b64ToBytes(b), p = await pics.read(new Blob([by], { type: by[0] === 0x89 ? "image/png" : by[0] === 0x47 ? "image/gif" : by[0] === 0xFF ? "image/jpeg" : "image/webp" })); (t.pics = t.pics || []).push(await pics.save(p)); np++; } catch {}
      }
    }
    store.set("todoGone", gone); store.set("todos", list); done.push(np ? `待辦（含 ${np} 張圖）` : "待辦");
  }
  if (Array.isArray(o.links)) { store.set("links", o.links.slice(0, 12)); done.push("捷徑"); }
  const st = o.settings;
  if (st) {
    if ("voiceOn" in st) setTimeout(renderVoiceBtn);
    for (const [k, key] of [["todoRange", "todoRange"], ["remindStyle", "remindStyle"], ["dragMode", "dragMode"], ["voiceOn", "voiceOn"], ["twitchOn", "twitchOn"]]) if (k in st) store.set(key, st[k]);
    if (st.size) store.set("size", Math.max(64, Math.min(200, st.size)));
    if (st.cats) for (const c of CATS) if (c.key in st.cats) store.set("cat_" + c.key, !!st.cats[c.key]);
    store.set("birthday", st.birthday && st.birthday.m ? { m: st.birthday.m, d: st.birthday.d } : null);
    done.push("設定");
  }
  if (o.stats) { store.set("stats", { days: o.stats.days || 0, streak: o.stats.streak || 0, taps: o.stats.taps || 0, last: o.stats.last || "" }); done.push("陪伴紀錄"); }
  if (Array.isArray(o.unlocked)) store.set("unlockedSeen", o.unlocked);
  if (o.images) {
    let n = 0;
    for (const s2 of STATES) {
      await db.del("user_" + s2.key);
      const b64 = o.images[s2.key]; if (!b64) continue;
      const bytes = b64ToBytes(b64);
      await db.put("user_" + s2.key, new Blob([bytes], { type: bytes[0] === 0x47 ? "image/gif" : "image/png" })); n++;
    }
    combos.mark("", false);
    if (n) done.push("自選圖樣");
  }
  if (Array.isArray(o.combos)) {
    for (const k of combos.list) await combos.del(k.id);
    const list = [];
    for (const k of o.combos.slice(0, COMBO_MAX)) {
      const id = newUid(), st = [];
      for (const s2 of STATES) { const b64 = (k.images || {})[s2.key]; if (!b64) continue; const by = b64ToBytes(b64); await db.put(`combo_${id}_${s2.key}`, new Blob([by], { type: by[0] === 0x47 ? "image/gif" : "image/png" })); st.push(s2.key); }
      list.push({ id, name: String(k.name || "我的造型").slice(0, 12), skin: String(k.skin || "builtin"), st });
    }
    combos.list = list; if (list.length) done.push(`造型組合 ${list.length} 組`);
  }
  return done.join("、");
}

async function acceptImage(file, st) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
  const gif = bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46;
  if (!png && !gif) { toast("只支援 PNG 或 GIF 圖片"); return false; }
  const blob = new Blob([bytes], { type: gif ? "image/gif" : "image/png" });
  const url = URL.createObjectURL(blob);
  const size = await new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res(null); im.src = url; });
  URL.revokeObjectURL(url);
  if (!size) { toast("讀不到這張圖"); return false; }
  const [w, h] = size;
  if (Math.abs(w - h) > Math.max(w, h) * 0.02) { toast(`圖片須為正方形（目前是 ${w}×${h}）`, 3000); return false; }
  await db.put("user_" + st.key, blob);
  toast(`「${st.label}」換好了！`);
  return true;
}

// ================= 啟動 =================
function greeting() {
  const h = new Date().getHours();
  const base = h >= 5 && h <= 10 ? "早安！雷虎上班囉" : h <= 13 && h >= 11 ? "午安～吃飯了沒？" : h >= 14 && h <= 17 ? "下午好，再撐一下！" : h >= 18 && h <= 23 ? "晚上好！今晚要開台嗎？" : "這麼晚還不睡？";
  const n = pendingTodos().length;
  const rem = n === 0 ? null : S.remindStyle === 1 ? "❗" : `你還有 ${n} 件事沒做喔`;
  return rem ? base + "\n" + rem : base;
}

function init() {
  pet.size = S.size;
  pet.resize();
  const b = pet.bounds(), p = S.pos;
  pet.x = p && p.side === "L" ? b.minX : b.maxX;
  pet.y = clamp(p ? p.yr * stage.clientHeight : stage.clientHeight * 0.4, b.minY, Math.max(b.minY, b.maxY));
  pet.place();
  loadImages().catch(() => {});
  refreshIndicators();
  requestAnimationFrame(frame);
  setTimeout(() => { if (!dailyCheck()) { const g = greeting(); if (g) bubble.show(g, 4500); } }, 700);
  setInterval(() => { pet.updateState(); checkReminders(); twitchTick(); }, 5000);
  setInterval(() => checkUpdate(false), 10 * 60 * 1000);
  checkReminders();
  checkUpdate(false);
  setTimeout(() => pics.sweep().catch(() => {}), 15000);
  sync.load().then(() => { sync.daily(); if (!$("settings").hidden) renderSettings(); });
  window.addEventListener("resize", () => { pet.resize(); pet.snapToEdge(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkReminders(); checkUpdate(false); pet.updateState(); dailyCheck(); twitchTick(); sync.daily(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) push.send(false, true); else push.resume(); });
  window.addEventListener("online", () => push.resume());
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  push.load().then(() => { push.resume(); if (!$("settings").hidden) renderSettings(); });
}
init();
})();
