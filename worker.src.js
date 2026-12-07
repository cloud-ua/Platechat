// PlateChat worker: API + PWA shell. Bindings: DB (D1), MEDIA (KV), AI, ADMIN_KEY (secret)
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

const row = (r) => ({ id: r.id, kind: r.kind, text: r.text, media: r.media ? "/m/" + r.media : null, mime: r.mime, t: r.created_at });

async function feed(env, url) {
  const plate = norm(url.searchParams.get("plate"));
  if (!RE_PLATE.test(plate)) return json({ error: "bad_plate" }, 400);
  const after = +url.searchParams.get("after") || 0;
  const before = +url.searchParams.get("before") || 0;
  let q;
  if (after) q = env.DB.prepare("SELECT * FROM messages WHERE plate=? AND hidden=0 AND id>? ORDER BY id ASC LIMIT 100").bind(plate, after);
  else if (before) q = env.DB.prepare("SELECT * FROM messages WHERE plate=? AND hidden=0 AND id<? ORDER BY id DESC LIMIT 50").bind(plate, before);
  else q = env.DB.prepare("SELECT * FROM messages WHERE plate=? AND hidden=0 ORDER BY id DESC LIMIT 50").bind(plate);
  const { results } = await q.all();
  const list = results.map(row);
  if (!after) list.reverse();
  const f = await env.DB.prepare("SELECT COUNT(*) n FROM subs WHERE plate=?").bind(plate).first();
  return json({ plate, messages: list, followers: f ? f.n : 0 });
}

async function recent(env, url) {
  const { results } = await env.DB.prepare("SELECT plate, COUNT(*) n, MAX(created_at) t, MAX(id) last FROM messages WHERE hidden=0 GROUP BY plate ORDER BY t DESC LIMIT 40").all();
  const fol = String(url.searchParams.get("follow") || "").split(",").map(norm).filter((p) => RE_PLATE.test(p)).slice(0, 30);
  let followed = [];
  if (fol.length) {
    const r = await env.DB.prepare("SELECT plate, COUNT(*) n, MAX(created_at) t, MAX(id) last FROM messages WHERE hidden=0 AND plate IN (" + fol.map(() => "?").join(",") + ") GROUP BY plate").bind(...fol).all();
    followed = r.results;
  }
  return json({ plates: results, followed, now: Date.now() });
}

async function post(req, env) {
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

  const r = await env.DB.prepare("INSERT INTO messages (plate, kind, text, media, mime, created_at, device, ip) VALUES (?,?,?,?,?,?,?,?) RETURNING *")
    .bind(plate, kind, body || null, media, mime, now, device, ip).first();
  return json({ message: row(r) });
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
  name: "PlateChat", short_name: "PlateChat", start_url: "/", scope: "/", display: "standalone",
  background_color: "#0f1114", theme_color: "#0f1114",
  description: "Анонимный чат по номеру машины",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
const SW = `self.addEventListener('install',e=>self.skipWaiting());self.addEventListener('activate',e=>self.clients.claim());self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>new Response('<h1 style="font-family:sans-serif">Нет сети</h1>',{headers:{'content-type':'text/html; charset=utf-8'}})))}});`;

function png(b64s) {
  const bin = Uint8Array.from(atob(b64s), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === "/api/feed" && req.method === "GET") return feed(env, url);
      if (p === "/api/recent" && req.method === "GET") return recent(env, url);
      if (p === "/api/post" && req.method === "POST") return post(req, env);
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
