// 發電小夥伴：網頁通知
// 雲端只存「要通知哪台裝置」和「幾點通知」，待辦內容留在手機裡，由 service worker 自己讀。
import { DurableObject } from "cloudflare:workers";

const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const cat = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { r.set(x, o); o += x.length; } return r; };
const CONTACT = "mailto:leihustore@gmail.com";
const MAX_TIMES = 100, BATCH = 40;

// 只准送到各家瀏覽器的推播伺服器
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
function goodSub(s, env) {
  try {
    const u = new URL(s.endpoint);
    if (env.TEST_PUSH && u.origin === env.TEST_PUSH) return true;
    return s.endpoint.length < 1500 && u.protocol === "https:" && !u.port && HOSTS.some(h => h.test(u.hostname))
      && unb64u(s.p256dh).length === 65 && unb64u(s.auth).length === 16;
  } catch { return false; }
}

// ---------- Web Push：RFC 8291 加密 + RFC 8292 VAPID ----------
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
async function seal(sub, text) {
  const ua = unb64u(sub.p256dh), auth = unb64u(sub.auth);
  const EC = { name: "ECDH", namedCurve: "P-256" };
  const pair = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const peer = await crypto.subtle.importKey("raw", ua, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, pair.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), as, body);
}
async function send(sub, data, vapid, { ttl, topic }) {
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claim = b64u(enc.encode(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT })));
  const key = await crypto.subtle.importKey("jwk", vapid.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claim));
  const r = await fetch(sub.endpoint, {
    method: "POST", body: await seal(sub, JSON.stringify(data)), redirect: "manual", signal: AbortSignal.timeout(10000),
    headers: { authorization: `vapid t=${head}.${claim}.${b64u(sig)}, k=${vapid.pub}`, "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream", ttl: String(ttl), urgency: "high", topic }
  });
  await r.body?.cancel();
  return r.status;
}
const gone = s => s === 404 || s === 410;

// ---------- 每台裝置一個：記住提醒時間，時間到就推播 ----------
export class Device extends DurableObject {
  async save({ id, sub, times, live }) {
    const old = await this.ctx.storage.get("sub");
    const hub = this.env.HUB.getByName("hub");
    if (!(await this.ctx.storage.get("vapid"))) await this.ctx.storage.put("vapid", await hub.vapid());
    if (!old || JSON.stringify(old) !== JSON.stringify(sub)) await this.ctx.storage.put("sub", sub);
    await this.ctx.storage.put({ id, times });
    await hub.follow(id, live ? sub : null);
    await this.plan();
  }
  async test() {
    if (!(await this.ctx.storage.get("sub"))) return false;
    await this.ctx.storage.put("test", Date.now() + 10000);
    await this.plan();
    return true;
  }
  async forget() {
    const id = await this.ctx.storage.get("id");
    if (id) await this.env.HUB.getByName("hub").follow(id, null);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
  async plan() {
    const m = await this.ctx.storage.get(["times", "test"]);
    const list = [...(m.get("times") || [])]; if (m.get("test")) list.push(m.get("test"));
    if (list.length) await this.ctx.storage.setAlarm(Math.min(...list)); else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const m = await this.ctx.storage.get(["sub", "vapid", "times", "test"]);
    const sub = m.get("sub"), vapid = m.get("vapid"), t = Date.now() + 500;
    if (!sub) return;
    const due = (m.get("times") || []).filter(x => x <= t), test = m.get("test") && m.get("test") <= t;
    let status = 0;
    if (due.length) status = await send(sub, { k: "todo", at: Math.max(...due) }, vapid, { ttl: 86400, topic: "todo" });
    if (test && !gone(status)) status = await send(sub, { k: "test" }, vapid, { ttl: 300, topic: "test" });
    if (gone(status)) return this.forget();
    // 丟出錯誤，Cloudflare 會自動隔一段時間重試
    if (status === 429 || status >= 500) throw new Error("push " + status);
    if (status >= 400) console.error("push rejected", status, new URL(sub.endpoint).hostname);
    // 等待送出時可能剛好有新的時間存進來，所以重新讀一次再刪
    const cur = await this.ctx.storage.get("times") || [];
    await this.ctx.storage.put("times", cur.filter(x => x > t));
    if (test) await this.ctx.storage.delete("test");
    await this.plan();
  }
}

// ---------- 全部共用一個：推播金鑰、開台通知名單 ----------
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS live (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, sub TEXT)");
      this.key = await ctx.storage.get("vapid");
      if (!this.key) {   // 第一次啟動自己產生金鑰，不用人工設定
        const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
        const jwk = await crypto.subtle.exportKey("jwk", p.privateKey);
        this.key = { pub: b64u(await crypto.subtle.exportKey("raw", p.publicKey)), jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d } };
        await ctx.storage.put("vapid", this.key);
      }
    });
  }
  vapid() { return this.key; }
  pub() { return this.key.pub; }
  follow(id, sub) {
    const sql = this.ctx.storage.sql, row = sql.exec("SELECT sub FROM live WHERE id=?", id).toArray()[0];
    if (!sub) { if (row) sql.exec("DELETE FROM live WHERE id=?", id); return; }
    const s = JSON.stringify(sub);
    if (!row) sql.exec("INSERT INTO live (id, sub) VALUES (?, ?)", id, s);
    else if (row.sub !== s) sql.exec("UPDATE live SET sub=? WHERE id=?", s, id);
  }
  async check() {   // 一天只通知一次
    const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    if (await this.ctx.storage.get("liveDay") === day) return "done";
    const r = await fetch((this.env.TEST_LIVE || "https://decapi.me/twitch/uptime/") + this.env.TWITCH, { signal: AbortSignal.timeout(10000) });
    const t = r.ok ? await r.text() : "";
    if (!t || /offline/i.test(t) || !/\d+\s*(second|minute|hour)/i.test(t)) { console.log("not live:", r.status, t.slice(0, 80)); return "off"; }
    await this.ctx.storage.put({ liveDay: day, job: { after: 0, at: Date.now() } });
    await this.ctx.storage.setAlarm(Date.now());
    return "live";
  }
  async alarm() {   // 免費方案一次最多 50 個連線，分批送
    const job = await this.ctx.storage.get("job"); if (!job) return;
    const sql = this.ctx.storage.sql;
    const rows = sql.exec("SELECT n, id, sub FROM live WHERE n > ? ORDER BY n LIMIT ?", job.after, BATCH).toArray();
    // 先記進度再送：中途出錯寧可漏幾個，也不要同一個人收到好幾次
    if (rows.length === BATCH) { await this.ctx.storage.put("job", { ...job, after: rows.at(-1).n }); await this.ctx.storage.setAlarm(Date.now() + 1000); }
    else await this.ctx.storage.delete("job");
    await Promise.allSettled(rows.map(async r => {
      const s = await send(JSON.parse(r.sub), { k: "live", at: job.at }, this.key, { ttl: 7200, topic: "live" });
      if (gone(s)) sql.exec("DELETE FROM live WHERE id=?", r.id);
      else if (s >= 400) console.error("live push", s);
    }));
  }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("origin") || "", url = new URL(req.url);
    const ok = env.ORIGINS.split(",").includes(origin);
    const head = { "cache-control": "no-store", vary: "origin", ...(ok ? { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST", "access-control-max-age": "86400" } : {}) };
    const out = (o, status = 200) => Response.json(o, { status, headers: head });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: head });
    if (url.pathname === "/" && req.method === "GET") return new Response("發電小夥伴的通知服務運作中 ⚡", { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (url.pathname === "/key" && req.method === "GET") return out({ key: await env.HUB.getByName("hub").pub() });
    if (req.method !== "POST" || !ok) return out({ error: "not found" }, 404);
    const raw = await req.text();
    if (raw.length > 8000) return out({ error: "too big" }, 413);
    let o; try { o = JSON.parse(raw); } catch { return out({ error: "bad" }, 400); }
    if (!o || !/^[0-9a-f]{32}$/.test(o.id)) return out({ error: "bad" }, 400);
    const dev = env.DEVICE.getByName(o.id);
    if (url.pathname === "/off") { await dev.forget(); return out({ ok: true }); }
    if (url.pathname === "/test") return (await dev.test()) ? out({ ok: true }) : out({ error: "unknown" }, 404);
    if (url.pathname === "/save") {
      if (!o.sub || !goodSub(o.sub, env) || !Array.isArray(o.times)) return out({ error: "bad" }, 400);
      const t = Date.now();
      const times = [...new Set(o.times.filter(x => Number.isInteger(x) && x > t - 60000 && x < t + 5 * 366 * 864e5))].sort((a, b) => a - b).slice(0, MAX_TIMES);
      await dev.save({ id: o.id, sub: { endpoint: o.sub.endpoint, p256dh: o.sub.p256dh, auth: o.sub.auth }, times, live: o.live === true });
      return out({ ok: true, n: times.length });
    }
    return out({ error: "not found" }, 404);
  },
  async scheduled(_e, env) { await env.HUB.getByName("hub").check(); }
};
