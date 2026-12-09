// Traffic.Chat worker: API + PWA shell. Bindings: DB (D1), MEDIA (KV), AI, secrets ADMIN_KEY and VAPID_JWK
const RE_PLATE = /^[A-Z0-9]{2,10}$/;
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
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

const row = (r) => ({ id: r.id, via: r.source === "ai" ? "ai" : undefined, nick: r.cur_nick || null, uid: r.cur_nick ? r.pub : null, plate: r.plate, kind: r.kind, text: r.text, media: r.media ? "/m/" + r.media : null, mime: r.mime, t: r.created_at });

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
  const f = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM subs WHERE plate=?) + (SELECT COUNT(*) FROM agent_subs WHERE plate=?) AS n").bind(plate, plate).first();
  const c = await env.DB.prepare("SELECT * FROM cars WHERE plate=?").bind(plate).first();
  const vs = await votesFor(env, [plate]);
  return json({ plate, country: await countryOf(env, plate), messages: list, followers: f ? f.n : 0, car: carOf(c), votes: vs[plate] || { up: 0, down: 0 } });
}

// ---- Countries: each plate belongs to the country it was first used from ----
const cc = (v) => { const c = String(v || "").toUpperCase(); return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null; };
const geoOf = (req) => cc(req.cf && req.cf.country) || cc(req.headers.get("cf-ipcountry")) || "AE";
const flag = (c) => (cc(c) ? String.fromCodePoint(...[...cc(c)].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : "");
const countryName = (c) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(c) || c; } catch (e) { return c; } };
async function countryOf(env, plate) { const r = await env.DB.prepare("SELECT country FROM plate_country WHERE plate = ?").bind(plate).first(); return r ? r.country : null; }
async function ensureCountry(env, plate, country) {
  await env.DB.prepare("INSERT OR IGNORE INTO plate_country (plate, country, created_at) VALUES (?,?,?)").bind(plate, country, Date.now()).run();
  return countryOf(env, plate);
}

async function recent(env, url, req) {
  const geo = geoOf(req), country = cc(url.searchParams.get("country")) || geo;
  const { results } = await env.DB.prepare("SELECT a.plate, SUM(a.msg) n, MAX(a.t) t, MAX(a.id) last FROM (SELECT plate, created_at AS t, 1 AS msg, id FROM messages WHERE hidden=0 UNION ALL SELECT plate, created_at AS t, 0 AS msg, NULL AS id FROM votes) a LEFT JOIN plate_country pc ON pc.plate = a.plate WHERE COALESCE(pc.country, 'AE') = ? GROUP BY a.plate ORDER BY t DESC LIMIT 40").bind(country).all();
  const fol = String(url.searchParams.get("follow") || "").split(",").map(norm).filter((p) => RE_PLATE.test(p)).slice(0, 30);
  let followed = [];
  if (fol.length) {
    const r = await env.DB.prepare("SELECT plate, SUM(msg) n, MAX(t) t, MAX(id) last FROM (SELECT plate, created_at AS t, 1 AS msg, id FROM messages WHERE hidden=0 UNION ALL SELECT plate, created_at AS t, 0 AS msg, NULL AS id FROM votes) WHERE plate IN (" + fol.map(() => "?").join(",") + ") GROUP BY plate").bind(...fol).all();
    followed = r.results;
  }
  return json({ plates: await attachCars(env, results), followed: await attachCars(env, followed), now: Date.now(), geo, country });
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

  await ensureCountry(env, plate, cc(fd.get("country")) || geoOf(req));
  const nk = await env.DB.prepare("SELECT nick, pub FROM nicks WHERE device = ?").bind(device).first();
  const r = await env.DB.prepare("INSERT INTO messages (plate, kind, text, media, mime, created_at, device, ip, nick) VALUES (?,?,?,?,?,?,?,?,?) RETURNING *")
    .bind(plate, kind, body || null, media, mime, now, device, ip, nk ? nk.nick : null).first();
  if (ctx) { ctx.waitUntil(notify(env, plate, device, r)); ctx.waitUntil(indexNow(plate)); }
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
  await notifyAgents(env, plate, m).catch(() => {});
  if (!env.VAPID_JWK) return;
  const { results } = await env.DB.prepare("SELECT p.* FROM subs s JOIN push_subs p ON p.device = s.device WHERE s.plate = ? AND s.device != ? LIMIT 500").bind(plate, fromDevice).all();
  await Promise.all(results.map((p) => {
    const body = m.kind === "audio" ? "🎤 Voice message" : m.kind === "emoji" ? (EMO_CHAR[m.text] || "🙂") : m.text;
    const payload = JSON.stringify({ title: "New message · " + plate, body: m.nick ? m.nick + ": " + body : body, plate, url: "/" + plate, id: m.id });
    return sendPush(env, p, payload);
  }));
}

async function pushTest(req, env) {
  const { device } = await req.json().catch(() => ({}));
  const p = device && await env.DB.prepare("SELECT * FROM push_subs WHERE device = ?").bind(String(device).slice(0, 64)).first();
  if (!p) return json({ error: "no_subscription" }, 404);
  const r = await sendPush(env, p, JSON.stringify({ title: "Traffic.Chat", body: "Test notification: it works ✅", plate: "", url: "/" }));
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
  const vs = await votesFor(env, list.map((x) => x.plate));
  const pc = await env.DB.prepare("SELECT plate, country FROM plate_country WHERE plate IN (" + list.map(() => "?").join(",") + ")").bind(...list.map((x) => x.plate)).all();
  const cs = {}; for (const c of pc.results) cs[c.plate] = c.country;
  return list.map((x) => ({ ...x, country: cs[x.plate] || "AE", car: carOf(by[x.plate]), votes: vs[x.plate] || { up: 0, down: 0 } }));
}

async function votesFor(env, plates) {
  if (!plates.length) return {};
  const { results } = await env.DB.prepare("SELECT plate, SUM(v = 1) up, SUM(v = -1) down FROM votes WHERE plate IN (" + plates.map(() => "?").join(",") + ") GROUP BY plate").bind(...plates).all();
  const o = {}; for (const r of results) o[r.plate] = { up: r.up || 0, down: r.down || 0 }; return o;
}

async function vote(req, env) {
  const b = await req.json().catch(() => ({}));
  const plate = norm(b.plate), device = String(b.device || "").slice(0, 64), v = b.v === 1 ? 1 : b.v === -1 ? -1 : 0;
  if (!RE_PLATE.test(plate) || !device) return json({ error: "bad" }, 400);
  const ip = await sha((req.headers.get("cf-connecting-ip") || "") + "pc");
  const hour = await env.DB.prepare("SELECT COUNT(*) n FROM votes WHERE ip = ? AND created_at > ?").bind(ip, Date.now() - 3600_000).first();
  if (v && hour && hour.n >= 120) return json({ error: "too_many" }, 429);
  if (v) await ensureCountry(env, plate, cc(b.country) || geoOf(req));
  if (!v) await env.DB.prepare("DELETE FROM votes WHERE plate = ? AND device = ?").bind(plate, device).run();
  else await env.DB.prepare("INSERT INTO votes (plate, device, v, ip, created_at) VALUES (?,?,?,?,?) ON CONFLICT(plate, device) DO UPDATE SET v = excluded.v, created_at = excluded.created_at").bind(plate, device, v, ip, Date.now()).run();
  const vs = await votesFor(env, [plate]);
  return json({ plate, mine: v, votes: vs[plate] || { up: 0, down: 0 } });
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
  if (make || year || color) await ensureCountry(env, plate, cc(b.country) || geoOf(req));
  if (!make && !year && !color) await env.DB.prepare("DELETE FROM cars WHERE plate = ?").bind(plate).run();
  else await env.DB.prepare("INSERT INTO cars (plate, make, model, year, color, device, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(plate) DO UPDATE SET make=excluded.make, model=excluded.model, year=excluded.year, color=excluded.color, device=excluded.device, updated_at=excluded.updated_at")
    .bind(plate, make, model, year, color, device, now).run();
  return json({ car: make || year || color ? { make, model, year, color } : null });
}

async function search(env, url, req) {
  const country = cc(url.searchParams.get("country")) || geoOf(req);
  const q = norm(url.searchParams.get("q")).slice(0, 10);
  if (!q) return json({ q, plates: [] });
  const { results } = await env.DB.prepare("SELECT a.plate, SUM(a.msg) n, MAX(a.t) t FROM (SELECT plate, created_at AS t, 1 AS msg, id FROM messages WHERE hidden=0 UNION ALL SELECT plate, created_at AS t, 0 AS msg, NULL AS id FROM votes) a LEFT JOIN plate_country pc ON pc.plate = a.plate WHERE a.plate LIKE ? GROUP BY a.plate ORDER BY (COALESCE(pc.country, 'AE') = ?) DESC, (a.plate = ?) DESC, (a.plate LIKE ?) DESC, t DESC LIMIT 8")
    .bind("%" + q + "%", country, q, q + "%").all();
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
  const f = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM subs WHERE plate=?) + (SELECT COUNT(*) FROM agent_subs WHERE plate=?) AS n").bind(plate, plate).first();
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


// ---- AI agents: llms.txt, REST endpoints and an MCP server (Streamable HTTP, stateless JSON-RPC) ----
const SITE = "https://traffic.chat";
const LLMS_TXT = `# Traffic.Chat

> Traffic.Chat (${SITE}) is an open, anonymous chat where a car's licence plate number works like a hashtag. Anyone can read the messages left for a plate and leave a new one (max 160 characters). No sign-up. Plates are written without spaces: letters first, then digits, e.g. A12345 (UAE plates; any 2–10 Latin letters/digits are accepted).

AI assistants and local models may read messages and post text messages on behalf of a user who asked them to. Messages posted through the API or MCP are marked "AI" in the app. Do not post personal data (phone numbers, addresses, names), threats or insults; messages are public and permanent until removed by moderation.

## MCP server

- Endpoint: ${SITE}/mcp (MCP Streamable HTTP, JSON responses, no auth)
- Tools: search_plates, get_messages, recent_activity, get_car, post_message, subscribe_plate, get_updates, list_subscriptions, unsubscribe_plate
- Following plates: subscribe_plate returns a token (tc_…). Keep it. get_updates(token) returns new messages on all followed plates since your last call; or pass webhook_url to have each new message POSTed to you as {"event":"message","plate","message"}.
- Example client config: {"mcpServers": {"traffic-chat": {"type": "http", "url": "${SITE}/mcp"}}}

## REST API (JSON, no auth)

- [Search plates](${SITE}/api/search?q=123): GET /api/search?q=<part of plate> — plates with messages matching the fragment, with message count, last message time (ms) and car details
- [Messages for a plate](${SITE}/api/feed?plate=A12345): GET /api/feed?plate=<PLATE> — up to 50 latest messages (oldest first), follower count and car details. Older: &before=<message id>
- [Latest activity](${SITE}/api/recent): GET /api/recent — plates with the most recent messages
- Follow a plate: POST /api/agent/subscribe with JSON {"plate":"A12345","token":"tc_… (optional)","webhook_url":"https://… (optional)"} → {"token"}
- New messages for followed plates: GET /api/agent/updates?token=tc_…
- Unfollow: POST /api/agent/unsubscribe {"plate","token"}
- [RSS: latest messages](${SITE}/rss.xml): GET /rss.xml — all plates; GET /rss/<PLATE>.xml — one plate
- [Sitemap](${SITE}/sitemap.xml): all plates that have messages
- Post a message: POST /api/agent/post with JSON {"plate": "A12345", "text": "Your car is blocking the exit"} — max 160 characters; rate-limited

## Countries

- Every plate belongs to one country (ISO 3166-1 alpha-2 code, field "country"), set when the plate is first used. GET /api/recent?country=AE lists activity for one country; post_message and /api/agent/post accept an optional "country" for new plates.

## Message fields

- Plate votes: votes.up = "thanks" (👍), votes.down = "no thanks" (👎) — how people rated this driver
- id, plate, kind ("text" | "emoji" | "audio"), text (for emoji: a Noto emoji code such as 1f621), media (audio URL), t (Unix time in ms), nick (author's nickname or null = anonymous), via ("ai" when posted by an agent)

## Terms

- [Terms of Use, Disclaimer and Privacy](${SITE}/legal): content is user-generated; tags are arbitrary strings, not verified vehicle records; no personal data, threats or insults

## Web app

- [Open a plate](${SITE}/A12345): ${SITE}/<PLATE> opens that plate's chat for people
`;

async function agentPost(req, env, ctx, plate, text, country) {
  plate = norm(plate); text = String(text || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!RE_PLATE.test(plate)) return { error: "bad_plate", message: "Plate must be 2-10 Latin letters/digits without spaces, e.g. A12345" };
  if (!text) return { error: "empty", message: "Text is empty" };
  if ([...text].length > 160) return { error: "too_long", message: "Max 160 characters" };
  const ip = await sha((req.headers.get("cf-connecting-ip") || "") + "pc");
  const device = "ai-" + ip;
  const now = Date.now();
  const last = await env.DB.prepare("SELECT MAX(created_at) t FROM messages WHERE ip=?").bind(ip).first();
  if (last && last.t && now - last.t < 4000) return { error: "slow_down", message: "Wait a few seconds between messages" };
  const hour = await env.DB.prepare("SELECT COUNT(*) n FROM messages WHERE ip=? AND created_at>?").bind(ip, now - 3600_000).first();
  if (hour && hour.n >= 60) return { error: "too_many", message: "Hourly limit reached" };
  const ctry = await ensureCountry(env, plate, cc(country) || geoOf(req));
  const r = await env.DB.prepare("INSERT INTO messages (plate, kind, text, created_at, device, ip, source) VALUES (?,?,?,?,?,?,?) RETURNING *")
    .bind(plate, "text", text, now, device, ip, "ai").first();
  if (ctx) { ctx.waitUntil(notify(env, plate, device, r)); ctx.waitUntil(indexNow(plate)); }
  return { message: row(r), country: ctry, url: SITE + "/" + plate };
}

async function feedData(env, plate, limit) {
  const { results } = await env.DB.prepare("SELECT m.*, n.nick AS cur_nick, n.pub AS pub FROM messages m LEFT JOIN nicks n ON n.device = m.device WHERE m.plate=? AND m.hidden=0 ORDER BY m.id DESC LIMIT ?").bind(plate, limit).all();
  const c = await env.DB.prepare("SELECT * FROM cars WHERE plate=?").bind(plate).first();
  const vs = await votesFor(env, [plate]);
  return { plate, country: await countryOf(env, plate), url: SITE + "/" + plate, car: carOf(c), votes: vs[plate] || { up: 0, down: 0 }, messages: results.map(row).reverse() };
}


// ---- Agent subscriptions: an agent follows plates with a token; it gets new messages by polling get_updates or by webhook ----
const newToken = () => "tc_" + [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
const cleanToken = (t) => (/^tc_[a-f0-9]{32}$/.test(String(t || "")) ? String(t) : null);

function agentMsg(m) {
  return { id: m.id, plate: m.plate, at: new Date(m.t).toISOString(), author: m.nick || "Anonymous", via: m.via, kind: m.kind, text: m.kind === "emoji" ? (EMO_CHAR[m.text] || m.text) : m.kind === "audio" ? "[voice message] " + SITE + m.media : m.text, url: SITE + "/" + m.plate };
}

async function agentSubscribe(req, env, a) {
  const plate = norm(a.plate);
  if (!RE_PLATE.test(plate)) return { error: "bad_plate", message: "Plate must be 2-10 Latin letters/digits without spaces, e.g. A12345" };
  let token = cleanToken(a.token);
  const now = Date.now();
  if (token) {
    const t = await env.DB.prepare("SELECT token FROM agent_tokens WHERE token = ?").bind(token).first();
    if (!t) return { error: "unknown_token", message: "Token not found. Omit token to get a new one." };
  } else {
    token = newToken();
    const ip = await sha((req.headers.get("cf-connecting-ip") || "") + "pc");
    const n = await env.DB.prepare("SELECT COUNT(*) n FROM agent_tokens WHERE ip = ? AND created_at > ?").bind(ip, now - 86400_000).first();
    if (n && n.n >= 50) return { error: "too_many", message: "Too many new tokens today; reuse your token" };
    const cur = await env.DB.prepare("SELECT COALESCE(MAX(id), 0) id FROM messages").first();
    await env.DB.prepare("INSERT INTO agent_tokens (token, cursor, ip, created_at) VALUES (?,?,?,?)").bind(token, cur.id, ip, now).run();
  }
  const cnt = await env.DB.prepare("SELECT COUNT(*) n FROM agent_subs WHERE token = ?").bind(token).first();
  if (cnt && cnt.n >= 100) return { error: "too_many", message: "Max 100 plates per token" };
  let webhook = a.webhook_url ? String(a.webhook_url).slice(0, 500) : null;
  if (webhook && !/^https:\/\/[^\s/]+\.[^\s/]+/.test(webhook)) return { error: "bad_webhook", message: "webhook_url must be a public https URL" };
  await env.DB.prepare("INSERT INTO agent_subs (token, plate, webhook, created_at) VALUES (?,?,?,?) ON CONFLICT(token, plate) DO UPDATE SET webhook = excluded.webhook").bind(token, plate, webhook, now).run();
  return { token, plate, subscribed: true, webhook_url: webhook, note: "Keep this token. Call get_updates with it to receive new messages for all plates it follows" + (webhook ? "; new messages are also POSTed to your webhook_url as JSON." : ".") };
}

async function agentUnsubscribe(env, a) {
  const token = cleanToken(a.token), plate = norm(a.plate);
  if (!token) return { error: "bad_token" };
  await env.DB.prepare("DELETE FROM agent_subs WHERE token = ? AND plate = ?").bind(token, plate).run();
  return { token, plate, subscribed: false };
}

async function agentList(env, a) {
  const token = cleanToken(a.token);
  if (!token) return { error: "bad_token" };
  const { results } = await env.DB.prepare("SELECT plate, webhook, created_at FROM agent_subs WHERE token = ? ORDER BY created_at").bind(token).all();
  return { token, plates: results.map((r) => ({ plate: r.plate, webhook_url: r.webhook, since: new Date(r.created_at).toISOString(), url: SITE + "/" + r.plate })) };
}

async function agentUpdates(env, a) {
  const token = cleanToken(a.token);
  if (!token) return { error: "bad_token" };
  const t = await env.DB.prepare("SELECT cursor FROM agent_tokens WHERE token = ?").bind(token).first();
  if (!t) return { error: "unknown_token" };
  const since = a.since_id != null ? parseInt(a.since_id, 10) || 0 : t.cursor;
  const { results } = await env.DB.prepare("SELECT m.*, n.nick AS cur_nick, n.pub AS pub FROM messages m JOIN agent_subs s ON s.plate = m.plate AND s.token = ? LEFT JOIN nicks n ON n.device = m.device WHERE m.hidden = 0 AND m.id > ? ORDER BY m.id ASC LIMIT 100").bind(token, since).all();
  const msgs = results.map(row).map(agentMsg);
  const next = msgs.length ? msgs[msgs.length - 1].id : since;
  if (a.since_id == null && next > t.cursor) await env.DB.prepare("UPDATE agent_tokens SET cursor = ? WHERE token = ?").bind(next, token).run();
  return { token, messages: msgs, next_since_id: next, more: results.length === 100 };
}

async function notifyAgents(env, plate, m) {
  const { results } = await env.DB.prepare("SELECT token, webhook FROM agent_subs WHERE plate = ? AND webhook IS NOT NULL LIMIT 200").bind(plate).all();
  if (!results.length) return;
  const nk = m.device ? await env.DB.prepare("SELECT nick FROM nicks WHERE device = ?").bind(m.device).first() : null;
  const msg = agentMsg(row({ ...m, cur_nick: nk ? nk.nick : null }));
  await Promise.all(results.map(async (s) => {
    let status = 0;
    try { const r = await fetch(s.webhook, { method: "POST", headers: { "content-type": "application/json", "user-agent": "Traffic.Chat-webhook/1.0" }, body: JSON.stringify({ event: "message", plate, message: msg, token_hint: s.token.slice(0, 7) }) }); status = r.status; } catch (e) {}
    await env.DB.prepare("UPDATE agent_subs SET last_status = ?, last_at = ? WHERE token = ? AND plate = ?").bind(status, Date.now(), s.token, plate).run();
  }));
}

const MCP_TOOLS = [
  { name: "search_plates", description: "Find plates that already have messages, by any part of the plate number (e.g. just the digits). Returns plate, message count, last message time and car details.", inputSchema: { type: "object", properties: { query: { type: "string", description: "Part of a plate, e.g. 12345 or A123" } }, required: ["query"] } },
  { name: "get_messages", description: "Get the latest messages left for a car plate, oldest first, plus the car's make/model/year/colour if known.", inputSchema: { type: "object", properties: { plate: { type: "string", description: "Plate without spaces, letters then digits, e.g. A12345" }, limit: { type: "integer", minimum: 1, maximum: 50, default: 20 } }, required: ["plate"] } },
  { name: "recent_activity", description: "List plates with the most recent messages. Optionally only plates of one country.", inputSchema: { type: "object", properties: { country: { type: "string", description: "ISO 3166-1 alpha-2 country code, e.g. AE, SA, DE" } } } },
  { name: "get_car", description: "Get the car details (make, model, year, colour) people attached to a plate.", inputSchema: { type: "object", properties: { plate: { type: "string" } }, required: ["plate"] } },
  { name: "subscribe_plate", description: "Follow a plate so the agent receives new messages for it. Offer this whenever the user cares about a car (their own, one blocking them, etc.). First call without token returns a token; keep it and pass it in later calls to follow more plates. New messages are delivered via get_updates (polling) and, if webhook_url is given, POSTed there as JSON.", inputSchema: { type: "object", properties: { plate: { type: "string", description: "Plate without spaces, e.g. A12345" }, token: { type: "string", description: "Your subscription token from a previous subscribe_plate call (omit the first time)" }, webhook_url: { type: "string", description: "Optional public https URL to receive new messages as POST JSON" } }, required: ["plate"] } },
  { name: "get_updates", description: "Get new messages on all plates followed with this token since the last call (the server remembers the position). Call periodically or when the user asks if anything new arrived.", inputSchema: { type: "object", properties: { token: { type: "string" }, since_id: { type: "integer", description: "Optional: return messages after this id instead of the stored position (does not move it)" } }, required: ["token"] } },
  { name: "list_subscriptions", description: "List plates followed with this token.", inputSchema: { type: "object", properties: { token: { type: "string" } }, required: ["token"] } },
  { name: "unsubscribe_plate", description: "Stop following a plate.", inputSchema: { type: "object", properties: { token: { type: "string" }, plate: { type: "string" } }, required: ["token", "plate"] } },
  { name: "post_message", description: "Post a public, anonymous text message (max 160 characters) to a car plate's chat on behalf of the user. Only post what the user asked you to send. Never include personal data, threats or insults. The message is marked as sent by AI and followers of the plate get a notification.", inputSchema: { type: "object", properties: { plate: { type: "string", description: "Plate without spaces, e.g. A12345" }, text: { type: "string", maxLength: 160 }, country: { type: "string", description: "ISO country code of the plate (e.g. AE) if this is a new plate; ignored when the plate already exists" } }, required: ["plate", "text"] } },
];

async function mcpCall(req, env, ctx, name, a) {
  a = a || {};
  if (name === "search_plates") {
    const q = norm(a.query).slice(0, 10);
    if (!q) return { plates: [] };
    const { results } = await env.DB.prepare("SELECT plate, SUM(msg) n, MAX(t) t FROM (SELECT plate, created_at AS t, 1 AS msg, id FROM messages WHERE hidden=0 UNION ALL SELECT plate, created_at AS t, 0 AS msg, NULL AS id FROM votes) WHERE plate LIKE ? GROUP BY plate ORDER BY (plate = ?) DESC, (plate LIKE ?) DESC, t DESC LIMIT 10").bind("%" + q + "%", q, q + "%").all();
    return { plates: (await attachCars(env, results)).map((p) => ({ plate: p.plate, country: p.country, messages: p.n, last_message_at: new Date(p.t).toISOString(), car: p.car, url: SITE + "/" + p.plate })) };
  }
  if (name === "get_messages") {
    const plate = norm(a.plate);
    if (!RE_PLATE.test(plate)) return { error: "bad_plate" };
    const d = await feedData(env, plate, Math.min(50, Math.max(1, parseInt(a.limit, 10) || 20)));
    d.messages = d.messages.map((m) => ({ id: m.id, at: new Date(m.t).toISOString(), author: m.nick || "Anonymous", via: m.via, kind: m.kind, text: m.kind === "emoji" ? (EMO_CHAR[m.text] || m.text) : m.kind === "audio" ? "[voice message] " + SITE + m.media : m.text }));
    return d;
  }
  if (name === "recent_activity") {
    const c = cc(a.country);
    const q = "SELECT a.plate, SUM(a.msg) n, MAX(a.t) t FROM (SELECT plate, created_at AS t, 1 AS msg, id FROM messages WHERE hidden=0 UNION ALL SELECT plate, created_at AS t, 0 AS msg, NULL AS id FROM votes) a LEFT JOIN plate_country pc ON pc.plate = a.plate" + (c ? " WHERE COALESCE(pc.country, 'AE') = ?" : "") + " GROUP BY a.plate ORDER BY t DESC LIMIT 20";
    const { results } = await (c ? env.DB.prepare(q).bind(c) : env.DB.prepare(q)).all();
    return { plates: (await attachCars(env, results)).map((p) => ({ plate: p.plate, country: p.country, messages: p.n, last_message_at: new Date(p.t).toISOString(), car: p.car, url: SITE + "/" + p.plate })) };
  }
  if (name === "get_car") {
    const plate = norm(a.plate);
    const c = await env.DB.prepare("SELECT * FROM cars WHERE plate=?").bind(plate).first();
    return { plate, car: carOf(c) };
  }
  if (name === "post_message") return agentPost(req, env, ctx, a.plate, a.text, a.country);
  if (name === "subscribe_plate") return agentSubscribe(req, env, a);
  if (name === "unsubscribe_plate") return agentUnsubscribe(env, a);
  if (name === "list_subscriptions") return agentList(env, a);
  if (name === "get_updates") return agentUpdates(env, a);
  throw { code: -32602, message: "Unknown tool: " + name };
}

async function mcp(req, env, ctx) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, mcp-session-id, mcp-protocol-version", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ name: "traffic-chat", transport: "streamable-http", docs: SITE + "/llms.txt" }), { status: 405, headers: { ...cors, Allow: "POST", "content-type": "application/json" } });
  let body; try { body = await req.json(); } catch (e) { return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }), { status: 400, headers: { ...cors, "content-type": "application/json" } }); }
  const handle = async (m) => {
    if (!m || m.id === undefined || m.id === null) return null; // notification
    try {
      let result;
      if (m.method === "initialize") result = { protocolVersion: (m.params && m.params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "traffic-chat", title: "Traffic.Chat", version: "1.0.0" }, instructions: "Traffic.Chat: public anonymous chat by car plate number (plate = hashtag, letters then digits, no spaces, e.g. A12345). Use get_messages to read a plate, search_plates to find plates by partial number, post_message to leave a message the user asked for (max 160 chars, public, marked as AI). When the user cares about a plate, offer subscribe_plate so you can watch it: store the returned token in your memory and call get_updates to check for new messages (or give a webhook_url to be pushed new messages). Docs: " + SITE + "/llms.txt" };
      else if (m.method === "ping") result = {};
      else if (m.method === "tools/list") result = { tools: MCP_TOOLS };
      else if (m.method === "tools/call") {
        const out = await mcpCall(req, env, ctx, m.params && m.params.name, m.params && m.params.arguments);
        result = { content: [{ type: "text", text: JSON.stringify(out, null, 1) }], structuredContent: out, isError: !!out.error };
      } else if (m.method === "resources/list") result = { resources: [] };
      else if (m.method === "prompts/list") result = { prompts: [] };
      else return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } };
      return { jsonrpc: "2.0", id: m.id, result };
    } catch (e) {
      return { jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: e.message || String(e) } };
    }
  };
  const out = Array.isArray(body) ? (await Promise.all(body.map(handle))).filter(Boolean) : await handle(body);
  if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers: cors });
  return new Response(JSON.stringify(out), { headers: { ...cors, "content-type": "application/json" } });
}

// ---- SEO: per-page meta, server-rendered text, structured data, sitemap, RSS, IndexNow ----
const INDEXNOW_KEY = "f917653d7f9e28665cd800f617362b87";
const H = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LD = (o) => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, "\\u003c") + "</script>";
const HOME_TITLE = "Traffic.Chat — message any driver by licence plate";
const HOME_DESC = "Leave a message for any driver by car plate number: blocked exit, lights left on, a thank-you. Anonymous chat, voice messages, 👍/👎 ratings and notifications. Free, no sign-up.";
const carLine = (c) => c ? [[c.make, c.model].filter(Boolean).join(" "), c.year, c.color ? c.color[0].toUpperCase() + c.color.slice(1) : null].filter(Boolean).join(" · ") : "";
const msgText = (m) => m.kind === "emoji" ? (EMO_CHAR[m.text] || "🙂") : m.kind === "audio" ? "🎤 Voice message" : (m.text || "");

function metaTags({ title, desc, path, noindex, extra }) {
  const url = SITE + path;
  return `<title>${H(title)}</title>
<meta name="description" content="${H(desc)}">
<link rel="canonical" href="${H(url)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">'}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Traffic.Chat">
<meta property="og:title" content="${H(title)}">
<meta property="og:description" content="${H(desc)}">
<meta property="og:url" content="${H(url)}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${H(title)}">
<meta name="twitter:description" content="${H(desc)}">
<meta name="twitter:image" content="${SITE}/og.png">
<link rel="alternate" type="application/rss+xml" title="Traffic.Chat — latest messages" href="${SITE}/rss.xml">
${extra || ""}`;
}

async function pageHome(env) {
  const { results } = await env.DB.prepare("SELECT plate, COUNT(*) n, MAX(created_at) t FROM messages WHERE hidden=0 GROUP BY plate ORDER BY t DESC LIMIT 40").all();
  const plates = await attachCars(env, results);
  const body = `<main class="ssr"><h1>Traffic.Chat — message any driver by licence plate</h1>
<p>${H(HOME_DESC)}</p>
<h2>Latest activity</h2>
<ul>${plates.map((p) => `<li>${flag(p.country)} <a href="/${H(p.plate)}">#${H(p.plate)}</a>${p.car ? " — " + H(carLine(p.car)) : ""} — ${p.n} message${p.n == 1 ? "" : "s"}, 👍 ${p.votes.up} 👎 ${p.votes.down}</li>`).join("")}</ul>
<h2>How it works</h2>
<ol><li>Enter a car plate number without spaces, letters first, e.g. A12345 — or take a photo of the car and the plate is recognised automatically.</li>
<li>Read what other people wrote about this car, or leave your own text (up to 160 characters), voice message or emoji.</li>
<li>Follow a plate — your own car, for example — to get a notification when someone writes to it.</li>
<li>Rate the driver with Thanks 👍 or No thanks 👎.</li></ol>
<p><a href="/legal">Terms of Use, Disclaimer and Privacy</a> · <a href="/llms.txt">MCP for AI agents</a></p>
<p>Works on iPhone and Android as an installable web app. AI assistants can connect through the <a href="/llms.txt">MCP server and API</a>.</p></main>`;
  const ld = LD({ "@context": "https://schema.org", "@graph": [
    { "@type": "WebSite", "@id": SITE + "/#website", url: SITE + "/", name: "Traffic.Chat", description: HOME_DESC, inLanguage: ["en", "ru"],
      potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: SITE + "/{plate}" }, "query-input": "required name=plate" } },
    { "@type": "WebApplication", name: "Traffic.Chat", url: SITE + "/", applicationCategory: "CommunicationApplication", operatingSystem: "Android, iOS, Web", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
    { "@type": "Organization", "@id": SITE + "/#org", name: "Traffic.Chat", url: SITE + "/", logo: SITE + "/icon-512.png" } ] });
  return { status: 200, head: metaTags({ title: HOME_TITLE, desc: HOME_DESC, path: "/", extra: ld }), body };
}

async function pagePlate(env, plate) {
  const d = await feedData(env, plate, 50);
  const f = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM subs WHERE plate=?) + (SELECT COUNT(*) FROM agent_subs WHERE plate=?) AS n, (SELECT COUNT(*) FROM messages WHERE plate=? AND hidden=0) AS total").bind(plate, plate, plate).first();
  const car = carLine(d.car), n = f.total, has = n > 0;
  const lastMsg = d.messages[d.messages.length - 1];
  const title = `#${plate}${car ? " " + car : ""} — messages for this car plate | Traffic.Chat`;
  const desc = has
    ? `#${plate}: ${n} message${n == 1 ? "" : "s"} for car plate ${plate}${car ? " (" + car + ")" : ""}. Latest: “${msgText(lastMsg).slice(0, 90)}”. 👍 ${d.votes.up} · 👎 ${d.votes.down}. Read and reply anonymously on Traffic.Chat.`
    : `#${plate}: leave a message for the driver of ${plate}${car ? " (" + car + ")" : ""}: anonymous chat by car plate number. No sign-up.`;
  const body = `<main class="ssr"><p><a href="/">Traffic.Chat</a> › Plate ${H(plate)}</p>
<h1>#${H(plate)}${car ? " — " + H(car) : ""}</h1>
<p>${d.country ? flag(d.country) + " " + H(countryName(d.country)) + " · " : ""}Car plate ${H(plate)} on Traffic.Chat.</p>
<p>${n} message${n == 1 ? "" : "s"} · ${f.n} follower${f.n == 1 ? "" : "s"} · Thanks 👍 ${d.votes.up} · No thanks 👎 ${d.votes.down}</p>
${has ? `<h2>Messages for ${H(plate)}</h2><ul>${d.messages.slice().reverse().map((m) => `<li><article><p>${H(msgText(m))}</p><footer>${H(m.nick || "Anonymous")}${m.via === "ai" ? " (via AI)" : ""} · <time datetime="${new Date(m.t).toISOString()}">${new Date(m.t).toISOString().slice(0, 16).replace("T", " ")} UTC</time></footer></article></li>`).join("")}</ul>`
       : `<p>No messages yet. Be the first to write to the driver of ${H(plate)}.</p>`}</main>`;
  let ld = LD({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Traffic.Chat", item: SITE + "/" }, { "@type": "ListItem", position: 2, name: "Plate " + plate, item: SITE + "/" + plate }] });
  if (has) {
    const first = d.messages[0], person = (m) => ({ "@type": "Person", name: m.nick || "Anonymous" });
    ld += LD({ "@context": "https://schema.org", "@type": "DiscussionForumPosting", "@id": SITE + "/" + plate, url: SITE + "/" + plate, mainEntityOfPage: SITE + "/" + plate,
      headline: `#${plate}${car ? " (" + car + ")" : ""} — messages for this car plate`, keywords: ["#" + plate, plate, "car plate " + plate], text: msgText(first), datePublished: new Date(first.t).toISOString(), dateModified: new Date(lastMsg.t).toISOString(), author: person(first), commentCount: Math.max(0, n - 1),
      interactionStatistic: [{ "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: d.votes.up }, { "@type": "InteractionCounter", interactionType: "https://schema.org/DislikeAction", userInteractionCount: d.votes.down }],
      comment: d.messages.slice(1).slice(-30).map((m) => ({ "@type": "Comment", text: msgText(m), datePublished: new Date(m.t).toISOString(), author: person(m) })) });
  }
  const rss = `<link rel="alternate" type="application/rss+xml" title="Messages for ${H(plate)}" href="${SITE}/rss/${H(plate)}.xml">`;
  return { status: 200, head: metaTags({ title, desc, path: "/" + plate, noindex: !has, extra: rss + ld }), body };
}

function renderPage(pg) {
  let html = HTML.replace('<meta name="description" content="Traffic.Chat">', "").replace("<title>Traffic.Chat</title>", pg.head);
  html = html.replace('<div id="root"></div>', '<div id="root">' + pg.body + "</div>");
  return new Response(html, { status: pg.status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}

const X = (v) => String(v ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

async function sitemap(env) {
  const { results } = await env.DB.prepare("SELECT plate, MAX(created_at) t FROM messages WHERE hidden=0 GROUP BY plate ORDER BY t DESC LIMIT 20000").all();
  const latest = results.length ? results[0].t : Date.now();
  const u = (loc, t, pr, cf) => `<url><loc>${X(loc)}</loc><lastmod>${new Date(t).toISOString()}</lastmod><changefreq>${cf}</changefreq><priority>${pr}</priority></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${u(SITE + "/", latest, "1.0", "hourly")}\n${u(SITE + "/legal", 1796767200000, "0.3", "monthly")}\n${results.map((r) => u(SITE + "/" + r.plate, r.t, "0.7", "daily")).join("\n")}\n</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600" } });
}

async function rss(env, plate) {
  const q = plate
    ? env.DB.prepare("SELECT m.*, n.nick AS cur_nick FROM messages m LEFT JOIN nicks n ON n.device = m.device WHERE m.hidden=0 AND m.plate=? ORDER BY m.id DESC LIMIT 50").bind(plate)
    : env.DB.prepare("SELECT m.*, n.nick AS cur_nick FROM messages m LEFT JOIN nicks n ON n.device = m.device WHERE m.hidden=0 ORDER BY m.id DESC LIMIT 50");
  const { results } = await q.all();
  const self = SITE + (plate ? "/rss/" + plate + ".xml" : "/rss.xml");
  const items = results.map((r) => { const t = msgText(r); return `<item><title>${X("#" + r.plate + ": " + t.slice(0, 80))}</title><link>${SITE}/${X(r.plate)}</link><guid isPermaLink="false">traffic.chat-msg-${r.id}</guid><pubDate>${new Date(r.created_at).toUTCString()}</pubDate><category>${X(r.plate)}</category><dc:creator>${X(r.cur_nick || "Anonymous")}</dc:creator><description>${X(t)}</description></item>`; }).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>\n<title>${X(plate ? "Traffic.Chat — messages for " + plate : "Traffic.Chat — latest messages")}</title>\n<link>${SITE}/${plate || ""}</link>\n<description>${X(plate ? "New messages for car plate " + plate : "Latest messages left for drivers by car plate number")}</description>\n<language>en</language>\n<lastBuildDate>${new Date(results.length ? results[0].created_at : Date.now()).toUTCString()}</lastBuildDate>\n<atom:link href="${self}" rel="self" type="application/rss+xml"/>\n${items}\n</channel></rss>`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}

// Tell Bing/Yandex and other IndexNow engines about a page that just got new content.
async function indexNow(plate) {
  try { await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: "traffic.chat", key: INDEXNOW_KEY, keyLocation: SITE + "/" + INDEXNOW_KEY + ".txt", urlList: [SITE + "/" + plate, SITE + "/"] }) }); } catch (e) {}
}

const LEGAL = __LEGAL__;
const ICONS = __ICONS__;
const HTML = __HTML__;
const MANIFEST = JSON.stringify({
  name: "Traffic.Chat", short_name: "Traffic.Chat", start_url: "/", scope: "/", display: "standalone",
  background_color: "#0f1114", theme_color: "#0f1114",
  description: "Message any driver by licence plate",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
const SW = `self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>new Response('<h1 style="font-family:sans-serif">Offline</h1>',{headers:{'content-type':'text/html; charset=utf-8'}})))}});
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
    const dev = url.hostname.endsWith(".workers.dev");
    if (url.hostname === "www.traffic.chat") return Response.redirect(SITE + p + url.search, 301);
    try {
      if (p === "/mcp" || p === "/mcp/") return mcp(req, env, ctx);
      if (p === "/llms.txt" || p === "/llm.txt") return new Response(LLMS_TXT, { headers: { "content-type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" } });
      if (p === "/robots.txt") return new Response(dev ? "User-agent: *\nDisallow: /\n" : "User-agent: *\nAllow: /\nDisallow: /api/admin/\nDisallow: /api/push\nDisallow: /m/\n\nSitemap: " + SITE + "/sitemap.xml\n\n# AI agents and LLMs: " + SITE + "/llms.txt\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
      if (p === "/sitemap.xml") return sitemap(env);
      if (p === "/rss.xml" || p === "/feed" || p === "/feed.xml") return rss(env, null);
      if (p.startsWith("/rss/")) { const pl = norm(p.slice(5).replace(/\.xml$/i, "")); return RE_PLATE.test(pl) ? rss(env, pl) : new Response("Not found", { status: 404 }); }
      if (p === "/og.png") return png(ICONS.og);
      if (p === "/" + INDEXNOW_KEY + ".txt") return new Response(INDEXNOW_KEY, { headers: { "content-type": "text/plain" } });
      if (p === "/.well-known/mcp.json" || p === "/.well-known/mcp") return json({ name: "traffic-chat", title: "Traffic.Chat", description: "Anonymous chat by car plate number", transport: "streamable-http", url: SITE + "/mcp", docs: SITE + "/llms.txt" });
      if (p === "/api/agent/subscribe" || p === "/api/agent/unsubscribe") {
        if (req.method !== "POST") return json({ error: "use_post", docs: SITE + "/llms.txt" }, 405);
        const b = await req.json().catch(() => ({}));
        const r = p.endsWith("unsubscribe") ? await agentUnsubscribe(env, b) : await agentSubscribe(req, env, b);
        return json(r, r.error ? 400 : 200);
      }
      if (p === "/api/agent/updates") { const r = await agentUpdates(env, { token: url.searchParams.get("token"), since_id: url.searchParams.get("since_id") ?? undefined }); return json(r, r.error ? 400 : 200); }
      if (p === "/api/agent/post") {
        if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST" } });
        if (req.method !== "POST") return json({ error: "use_post", docs: SITE + "/llms.txt" }, 405);
        const b = await req.json().catch(() => ({}));
        const r = await agentPost(req, env, ctx, b.plate, b.text, b.country);
        return json(r, r.error ? (r.error === "slow_down" || r.error === "too_many" ? 429 : 400) : 200);
      }
      if (p === "/api/feed" && req.method === "GET") return feed(env, url);
      if (p === "/api/recent" && req.method === "GET") return recent(env, url, req);
      if (p === "/api/post" && req.method === "POST") return post(req, env, ctx);
      if (p === "/api/me" && req.method === "GET") return me(env, url);
      if (p === "/api/user" && req.method === "GET") return user(env, url);
      if (p === "/api/search" && req.method === "GET") return search(env, url, req);
      if (p === "/api/car" && req.method === "POST") return setCar(req, env);
      if (p === "/api/vote" && req.method === "POST") return vote(req, env);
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
      if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
      if (p === "/legal") return new Response(LEGAL, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" } });
      if (/^\/(terms|privacy|disclaimer|tos|legal\/)$/i.test(p)) return Response.redirect(SITE + "/legal", 301);
      if (p === "/") return renderPage(await pageHome(env));
      if (/^\/[A-Za-z0-9]{2,10}$/.test(p)) {
        const plate = p.slice(1).toUpperCase();
        if (p.slice(1) !== plate) return Response.redirect(SITE + "/" + plate + url.search, 301);
        return renderPage(await pagePlate(env, plate));
      }
      if (/^\/u\/[a-f0-9]{6,16}$/.test(p)) return renderPage({ status: 200, head: metaTags({ title: "Driver profile | Traffic.Chat", desc: "Messages posted under one nickname on Traffic.Chat.", path: p, noindex: true }), body: "" });
      return renderPage({ status: 404, head: metaTags({ title: "Page not found | Traffic.Chat", desc: HOME_DESC, path: "/", noindex: true }), body: '<main class="ssr"><h1>Page not found</h1><p><a href="/">Go to Traffic.Chat</a></p></main>' });
    } catch (e) {
      return json({ error: "server", detail: String(e && e.message || e) }, 500);
    }
  },
};
