// Traffic.Chat worker: API + PWA shell. Bindings: DB (D1), MEDIA (KV), AI, secrets ADMIN_KEY and VAPID_JWK
const RE_PLATE = /^[A-Z0-9]{2,10}$/;
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const MAX_AUDIO = 3_000_000;
const EMOJI = ["1f621","1f92c","1f644","1f44e","1f60a","1f970","1f44d","1f44f","2764_fe0f","1f602","1f622","1f631","1f64f","1f91d","1f60e","1f525","1f697","1f6a8"];

async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
}

function b64(buf) {
  let s = ""; const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

const row = (r) => ({ id: r.id, nick: r.cur_nick || null, uid: r.cur_nick ? r.pub : null, plate: r.plate, kind: r.kind, text: r.text, media: r.media ? "/m/" + r.media : null, mime: r.mime, t: r.created_at });

async function feed(env, url) {
  const plate = norm(url.searchParams.get("plate"));
  if (!RE_PLATE.test(plate)) return json({ error: "bad_plate" }, 400);
  const after = +url.searchParams.get("after") || 0;
  const before = +url.searchParams.get("before") || 0;
  let q;
  if (after) q = env.DB.prepare("SELECT m.*, n.nick AS cur_nick, n.pub AS pub FROM messages m LEFT JOIN nicks n ON n.device = m.device WHERE m.plate=? AND m.hidden=0 AND m.id>? ORDER BY m.id ASC LIMIT 100").bind(plate, after);
  else if (before) q = env.DB.prepare("SELECT m.*, n.nick AS cur_nick, n.pub AS pub FROM messages m LEFT JOIN nicks n ON n.device = m.device WHERE m.plate=? AND m.hidden=0 AND m.id<? ORDER BY m.id DESC LIMIT 50").bind(plate, before);
  else q = env.DB.prepare("SELECT m.*, n.nick AS cur_nick, n.pub AS pub FROM messages m LEFT JOIN nicks n ON n.device = m.device WHERE m.plate=? AND m.hidden=0 ORDER BY m.id DESC LIMIT 50").bind(plate);
  const { results } = await q.all();
  const list = results.map(row);
  if (!after) list.reverse();
  const f = await env.DB.prepare("SELECT COUNT(*) n FROM subs WHERE plate=?").bind(plate).first();
  const c = await env.DB.prepare("SELECT * FROM cars WHERE plate=?").bind(plate).first();
  return json({ plate, messages: list, followers: f ? f.n : 0, car: carOf(c) });
}

async function recent(env, url) {
  const { results } = await env.DB.prepare("SELECT plate, COUNT(*) n, MAX(created_at) t, MAX(id) last FROM messages WHERE hidden=0 GROUP BY plate ORDER BY t DESC LIMIT 40").all();
  const fol = String(url.searchParams.get("follow") || "").split(",").map(norm).filter((p) => RE_PLATE.test(p)).slice(0, 30);
  let followed = [];
  if (fol.length) {
    const r = await env.DB.prepare("SELECT plate, COUNT(*) n, MAX(created_at) t, MAX(id) last FROM messages WHERE hidden=0 AND plate IN (" + fol.map(() => "?").join(",") + ") GROUP BY plate").bind(...fol).all();
    followed = r.results;
  }
  return json({ plates: await attachCars(env, results), followed: await attachCars(env, followed), now: Date.now() });
}

async function post(req, env, ctx) {
  const fd = await req.formData();
  const plate = norm(fd.get("plate"));
  const device = String(fd.get("device") || "").slice(0, 64);
  const kind = String(fd.get("kind") || "text");
  const text = String(fd.get("text") || "").trim();
  if ([...text].length > 160) return json({ error: "too_long" }, 400);
  if (!RE_PLATE.test(plate)) return json({ error: "bad_plate" }, 400);
  if (!device) return json({ error: "no_device" }, 400);
  if (!["text", "audio", "emoji"].includes(kind)) return json({ error: "bad_kind" }, 400);
  const ip = await sha((req.headers.get("cf-connecting-ip") || "") + "pc");
  const now = Date.now();
  const last = await env.DB.prepare("SELECT MAX(created_at) t FROM messages WHERE device=? OR ip=?").bind(device, ip).first();
  if (last && last.t && now - last.t < 4000) return json({ error: "slow_down" }, 429);
  const hour = await env.DB.prepare("SELECT COUNT(*) n FROM messages WHERE ip=? AND created_at>?").bind(ip, now - 3600_000).first();
  if (hour && hour.n >= 60) return json({ error: "too_many" }, 429);

  let media = null, mime = null, body = text;
  if (kind === "audio") {
    const f = fd.get("file");
    if (!f || typeof f === "string") return json({ error: "no_file" }, 400);
    mime = (f.type || "").split(";")[0];
    if (!/^audio\//.test(mime)) return json({ error: "bad_type" }, 400);
    if (f.size > MAX_AUDIO) return json({ error: "too_big" }, 413);
    media = crypto.randomUUID().replace(/-/g, "");
    await env.MEDIA.put(media, await f.arrayBuffer(), { metadata: { mime: f.type || mime } });
    body = null;
  } else if (kind === "emoji") {
    if (!EMOJI.includes(text)) return json({ error: "bad_emoji" }, 400);
  } else if (!text) return json({ error: "empty" }, 400);

  const nk = await env.DB.prepare("SELECT nick, pub FROM nicks WHERE device = ?").bind(device).first();
  const r = await env.DB.prepare("INSERT INTO messages (plate, kind, text, media, mime, created_at, device, ip, nick) VALUES (?,?,?,?,?,?,?,?,?) RETURNING *")
    .bind(plate, kind, body || null, media, mime, now, device, ip, nk ? nk.nick : null).first();
  if (ctx) ctx.waitUntil(notify(env, plate, device, r));
  return json({ message: row({ ...r, cur_nick: nk ? nk.nick : null, pub: nk ? nk.pub : null }) });
}


// ---- Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) ----
const VAPID_PUBLIC = "BM39zIJbwkbdhANctJma62VhbevLzRKagwLVxG5eMvFuoMbhik5izX2lzkDCCfYvr6s4BQWSA6zwepr-Vfk0XC8";
const enc = new TextEncoder();
const b64u = (u8) => { let s = ""; for (const c of u8) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key, data) { const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return new Uint8Array(await crypto.subtle.sign("HMAC", k, data)); }

let vapidKey = null;
async function vapidAuth(env, endpoint) {
  if (!vapidKey) vapidKey = await crypto.subtle.importKey("jwk", JSON.parse(env.VAPID_JWK), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://traffic.chat" })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, vapidKey, enc.encode(head + "." + body)));
  return "vapid t=" + head + "." + body + "." + b64u(sig) + ", k=" + VAPID_PUBLIC;
}

async function encryptPush(sub, payload) {
  const uaPub = unb64u(sub.p256dh), auth = unb64u(sub.auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, cat(enc.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

const EMO_CHAR = { "1f621": "😡", "1f92c": "🤬", "1f644": "🙄", "1f44e": "👎", "1f60a": "😊", "1f970": "🥰", "1f44d": "👍", "1f44f": "👏", "2764_fe0f": "❤️", "1f602": "😂", "1f622": "😢", "1f631": "😱", "1f64f": "🙏", "1f91d": "🤝", "1f60e": "😎", "1f525": "🔥", "1f697": "🚗", "1f6a8": "🚨" };

async function sendPush(env, p, payload) {
  let status = 0, err = null;
  try {
    const res = await fetch(p.endpoint, { method: "POST", headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high", Authorization: await vapidAuth(env, p.endpoint) }, body: await encryptPush(p, payload) });
    status = res.status;
    if (status >= 300) err = (await res.text()).slice(0, 300);
  } catch (e) { err = String(e && e.message || e).slice(0, 300); }
  if (status === 404 || status === 410) await env.DB.prepare("DELETE FROM push_subs WHERE device = ?").bind(p.device).run();
  else await env.DB.prepare("UPDATE push_subs SET last_status = ?, last_at = ?, last_err = ? WHERE device = ?").bind(status, Date.now(), err, p.device).run();
  return { status, err };
}

async function notify(env, plate, fromDevice, m) {
  if (!env.VAPID_JWK) return;
  const { results } = await env.DB.prepare("SELECT p.* FROM subs s JOIN push_subs p ON p.device = s.device WHERE s.plate = ? AND s.device != ? LIMIT 500").bind(plate, fromDevice).all();
  await Promise.all(results.map((p) => {
    const ru = (p.lang || "").startsWith("ru");
    const body = m.kind === "audio" ? (ru ? "🎤 Голосовое сообщение" : "🎤 Voice message") : m.kind === "emoji" ? (EMO_CHAR[m.text] || "🙂") : m.text;
    const payload = JSON.stringify({ title: (ru ? "Новое сообщение · " : "New message · ") + plate, body: m.nick ? m.nick + ": " + body : body, plate, url: "/" + plate, id: m.id });
    return sendPush(env, p, payload);
  }));
}

async function pushTest(req, env) {
  const { device } = await req.json().catch(() => ({}));
  const p = device && await env.DB.prepare("SELECT * FROM push_subs WHERE device = ?").bind(String(device).slice(0, 64)).first();
  if (!p) return json({ error: "no_subscription" }, 404);
  const ru = (p.lang || "").startsWith("ru");
  const r = await sendPush(env, p, JSON.stringify({ title: "Traffic.Chat", body: ru ? "Тестовое уведомление: всё работает ✅" : "Test notification: it works ✅", plate: "", url: "/" }));
  return json(r, r.status >= 200 && r.status < 300 ? 200 : 502);
}

async function pushSub(req, env) {
  const { device, sub, lang } = await req.json().catch(() => ({}));
  if (!device) return json({ error: "bad" }, 400);
  if (!sub) { await env.DB.prepare("DELETE FROM push_subs WHERE device = ?").bind(String(device).slice(0, 64)).run(); return json({ ok: true }); }
  const ep = String(sub.endpoint || ""), k = sub.keys || {};
  if (!/^https:\/\//.test(ep) || !k.p256dh || !k.auth) return json({ error: "bad_sub" }, 400);
  await env.DB.prepare("INSERT INTO push_subs (device, endpoint, p256dh, auth, lang, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(device) DO UPDATE SET endpoint=excluded.endpoint, p256dh=excluded.p256dh, auth=excluded.auth, lang=excluded.lang")
    .bind(String(device).slice(0, 64), ep.slice(0, 1000), String(k.p256dh).slice(0, 200), String(k.auth).slice(0, 100), String(lang || "").slice(0, 10), Date.now()).run();
  return json({ ok: true });
}

const DAY = 86400_000;
const cleanNick = (s) => String(s || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim();

async function me(env, url) {
  const device = String(url.searchParams.get("device") || "").slice(0, 64);
  if (!device) return json({ error: "bad" }, 400);
  const r = await env.DB.prepare("SELECT nick, changed_at, pub FROM nicks WHERE device = ?").bind(device).first();
  return json({ nick: r ? r.nick : null, uid: r && r.nick ? r.pub : null, next_change: r ? r.changed_at + DAY : 0, now: Date.now() });
}

async function setNick(req, env) {
  const { device, nick } = await req.json().catch(() => ({}));
  const d = String(device || "").slice(0, 64);
  if (!d) return json({ error: "bad" }, 400);
  const n = cleanNick(nick);
  if (n && ([...n].length < 2 || [...n].length > 24)) return json({ error: "bad_nick" }, 400);
  if (/^(anonymous|аноним|admin|админ|moderator|модератор)$/i.test(n)) return json({ error: "bad_nick" }, 400);
  const key = n ? n.toLowerCase() : null;
  const now = Date.now();
  const r = await env.DB.prepare("SELECT nick, changed_at, pub FROM nicks WHERE device = ?").bind(d).first();
  if (key && (!r || (r.nick || "").toLowerCase() !== key)) {
    const taken = await env.DB.prepare("SELECT 1 FROM nicks WHERE nick_key = ? AND device != ? LIMIT 1").bind(key, d).first();
    if (taken) return json({ error: "nick_taken" }, 409);
  }
  if (r && (r.nick || null) === (n || null)) return json({ nick: r.nick, uid: r.nick ? r.pub : null, next_change: r.changed_at + DAY, now });
  if (r && now - r.changed_at < DAY) return json({ error: "too_soon", next_change: r.changed_at + DAY, now }, 429);
  const pub = (r && r.pub) || [...crypto.getRandomValues(new Uint8Array(5))].map((x) => x.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO nicks (device, nick, nick_key, changed_at, pub) VALUES (?,?,?,?,?) ON CONFLICT(device) DO UPDATE SET nick = excluded.nick, nick_key = excluded.nick_key, changed_at = excluded.changed_at, pub = COALESCE(nicks.pub, excluded.pub)").bind(d, n || null, key, now, pub).run();
  return json({ nick: n || null, uid: n ? pub : null, next_change: now + DAY, now });
}

const COLOR_KEYS = ["white","black","silver","grey","blue","red","brown","beige","gold","green","yellow","orange","purple"];
const carOf = (c) => c ? { make: c.make, model: c.model, year: c.year, color: c.color } : null;
async function attachCars(env, list) {
  if (!list.length) return list;
  const { results } = await env.DB.prepare("SELECT * FROM cars WHERE plate IN (" + list.map(() => "?").join(",") + ")").bind(...list.map((x) => x.plate)).all();
  const by = {}; for (const c of results) by[c.plate] = c;
  return list.map((x) => ({ ...x, car: carOf(by[x.plate]) }));
}

async function setCar(req, env) {
  const b = await req.json().catch(() => ({}));
  const plate = norm(b.plate), device = String(b.device || "").slice(0, 64);
  if (!RE_PLATE.test(plate) || !device) return json({ error: "bad" }, 400);
  const txt = (v) => { const s = String(v || "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim(); return s ? s.slice(0, 30) : null; };
  const make = txt(b.make), model = make ? txt(b.model) : null;
  const y = parseInt(b.year, 10), year = y >= 1970 && y <= new Date().getFullYear() + 1 ? y : null;
  const color = COLOR_KEYS.includes(b.color) ? b.color : null;
  const now = Date.now();
  const last = await env.DB.prepare("SELECT MAX(updated_at) t FROM cars WHERE device = ?").bind(device).first();
  if (last && last.t && now - last.t < 5000) return json({ error: "slow_down" }, 429);
  if (!make && !year && !color) await env.DB.prepare("DELETE FROM cars WHERE plate = ?").bind(plate).run();
  else await env.DB.prepare("INSERT INTO cars (plate, make, model, year, color, device, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(plate) DO UPDATE SET make=excluded.make, model=excluded.model, year=excluded.year, color=excluded.color, device=excluded.device, updated_at=excluded.updated_at")
    .bind(plate, make, model, year, color, device, now).run();
  return json({ car: make || year || color ? { make, model, year, color } : null });
}

async function search(env, url) {
  const q = norm(url.searchParams.get("q")).slice(0, 10);
  if (!q) return json({ q, plates: [] });
  const { results } = await env.DB.prepare("SELECT plate, COUNT(*) n, MAX(created_at) t FROM messages WHERE hidden=0 AND plate LIKE ? GROUP BY plate ORDER BY (plate = ?) DESC, (plate LIKE ?) DESC, t DESC LIMIT 8")
    .bind("%" + q + "%", q, q + "%").all();
  return json({ q, plates: await attachCars(env, results), now: Date.now() });
}

async function user(env, url) {
  const id = String(url.searchParams.get("id") || "").toLowerCase().replace(/[^a-f0-9]/g, "");
  const u = id && await env.DB.prepare("SELECT nick, device, pub FROM nicks WHERE pub = ? AND nick IS NOT NULL").bind(id).first();
  if (!u) return json({ error: "not_found" }, 404);
  const { results } = await env.DB.prepare("SELECT * FROM messages WHERE device = ? AND hidden = 0 ORDER BY id DESC LIMIT 100").bind(u.device).all();
  const st = await env.DB.prepare("SELECT COUNT(*) n, COUNT(DISTINCT plate) p FROM messages WHERE device = ? AND hidden = 0").bind(u.device).first();
  return json({ uid: u.pub, nick: u.nick, total: st.n, plates: st.p, messages: results.map((r) => row({ ...r, cur_nick: u.nick, pub: u.pub })) });
}

async function sub(req, env) {
  const { plate: p, device, on } = await req.json().catch(() => ({}));
  const plate = norm(p);
  if (!RE_PLATE.test(plate) || !device) return json({ error: "bad" }, 400);
  if (on) await env.DB.prepare("INSERT OR IGNORE INTO subs (plate, device, created_at) VALUES (?,?,?)").bind(plate, String(device).slice(0, 64), Date.now()).run();
  else await env.DB.prepare("DELETE FROM subs WHERE plate=? AND device=?").bind(plate, String(device).slice(0, 64)).run();
  const f = await env.DB.prepare("SELECT COUNT(*) n FROM subs WHERE plate=?").bind(plate).first();
  return json({ followers: f.n });
}

async function report(req, env) {
  const { id, device } = await req.json().catch(() => ({}));
  if (!id || !device) return json({ error: "bad" }, 400);
  const ins = await env.DB.prepare("INSERT OR IGNORE INTO reports (msg_id, device) VALUES (?,?)").bind(+id, String(device).slice(0, 64)).run();
  if (ins.meta.changes) await env.DB.prepare("UPDATE messages SET reports=reports+1, hidden=CASE WHEN reports+1>=3 THEN 1 ELSE hidden END WHERE id=?").bind(+id).run();
  return json({ ok: true });
}

async function adminDelete(req, env) {
  if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const { id } = await req.json().catch(() => ({}));
  const m = await env.DB.prepare("SELECT media FROM messages WHERE id=?").bind(+id).first();
  if (m && m.media) await env.MEDIA.delete(m.media);
  await env.DB.prepare("DELETE FROM messages WHERE id=?").bind(+id).run();
  return json({ ok: true });
}

async function recognize(req, env) {
  const fd = await req.formData();
  const f = fd.get("file");
  if (!f || typeof f === "string" || f.size > 4_000_000) return json({ error: "bad_file" }, 400);
  const url = "data:" + (f.type || "image/jpeg") + ";base64," + b64(await f.arrayBuffer());
  const prompt = "Find the vehicle licence plate in this photo. Reply with ONLY the plate code: the letter(s) first, then the digits, joined with no spaces (example: A12345). Ignore the emirate or country name, Arabic text and logos. If no plate is readable, reply NONE.";
  try {
    const out = await env.AI.run("@cf/mistralai/mistral-small-3.1-24b-instruct", {
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url } }] }],
      max_tokens: 20, temperature: 0,
    });
    const raw = String(out.response || "").toUpperCase();
    if (raw.includes("NONE")) return json({ plate: null });
    const m = raw.replace(/[^A-Z0-9 ]/g, " ").match(/[A-Z]{0,3}\s?\d{1,6}/);
    const plate = m ? norm(m[0]) : null;
    return json({ plate: plate && RE_PLATE.test(plate) ? plate : null });
  } catch (e) {
    return json({ error: "ai_failed" }, 502);
  }
}

async function media(env, key) {
  const { value, metadata } = await env.MEDIA.getWithMetadata(key, { type: "arrayBuffer" });
  if (!value) return new Response("Not found", { status: 404 });
  return new Response(value, { headers: { "content-type": (metadata && metadata.mime) || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" } });
}

const ICONS = __ICONS__;
const HTML = __HTML__;
const MANIFEST = JSON.stringify({
  name: "Traffic.Chat", short_name: "Traffic.Chat", start_url: "/", scope: "/", display: "standalone",
  background_color: "#0f1114", theme_color: "#0f1114",
  description: "Анонимный чат по номеру машины",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
const SW = `self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>new Response('<h1 style="font-family:sans-serif">Нет сети / Offline</h1>',{headers:{'content-type':'text/html; charset=utf-8'}})))}});
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){}
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
  if(d.plate&&cs.some(c=>c.visibilityState==='visible'&&new URL(c.url).pathname==='/'+d.plate))return;
  return self.registration.showNotification(d.title||'Traffic.Chat',{body:d.body||'',tag:'dc-'+d.plate,renotify:true,icon:'/icon-192.png',badge:'/icon-192.png',data:{url:d.url||'/'}});}));});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'/';
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c){c.navigate(u);return c.focus();}}return self.clients.openWindow(u);}));});`;

function png(b64s) {
  const bin = Uint8Array.from(atob(b64s), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === "/api/feed" && req.method === "GET") return feed(env, url);
      if (p === "/api/recent" && req.method === "GET") return recent(env, url);
      if (p === "/api/post" && req.method === "POST") return post(req, env, ctx);
      if (p === "/api/me" && req.method === "GET") return me(env, url);
      if (p === "/api/user" && req.method === "GET") return user(env, url);
      if (p === "/api/search" && req.method === "GET") return search(env, url);
      if (p === "/api/car" && req.method === "POST") return setCar(req, env);
      if (p === "/api/nick" && req.method === "POST") return setNick(req, env);
      if (p === "/api/push" && req.method === "POST") return pushSub(req, env);
      if (p === "/api/push-test" && req.method === "POST") return pushTest(req, env);
      if (p === "/api/vapid") return json({ key: VAPID_PUBLIC });
      if (p === "/api/sub" && req.method === "POST") return sub(req, env);
      if (p === "/api/report" && req.method === "POST") return report(req, env);
      if (p === "/api/recognize" && req.method === "POST") return recognize(req, env);
      if (p === "/api/admin/delete" && req.method === "POST") return adminDelete(req, env);
      if (p.startsWith("/m/")) return media(env, p.slice(3).replace(/[^a-f0-9]/g, ""));
      if (p === "/manifest.webmanifest") return new Response(MANIFEST, { headers: { "content-type": "application/manifest+json" } });
      if (p === "/sw.js") return new Response(SW, { headers: { "content-type": "text/javascript", "cache-control": "no-cache" } });
      if (p === "/icon-192.png") return png(ICONS.i192);
      if (p === "/icon-512.png" || p === "/apple-touch-icon.png") return png(p === "/icon-512.png" ? ICONS.i512 : ICONS.i180);
      if (p === "/favicon.ico") return png(ICONS.i192);
      if (p.startsWith("/api/")) return json({ error: "not_found" }, 404);
      return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    } catch (e) {
      return json({ error: "server", detail: String(e && e.message || e) }, 500);
    }
  },
};
