// BuffLow website — one Worker, two deployments:
//   strainz        (MODE "public"): the free customer site; also receives board data from the BuffLow bots
//   strainz-store  (MODE "store"):  the store tools site, behind Cloudflare Access
// Board data is kept in a Workers KV namespace (binding DATA), key "board".
import publicPage from "./public.html";
import storePage from "./store.html";

const DATA_CACHE_SECONDS = 300; // edge copy of the data (5 minutes); cleared on every sync

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const mode = env.MODE === "store" ? "store" : "public";
    try {
      if (url.pathname === "/api/data") return await dataResponse(env, ctx);
      if (url.pathname === "/api/ingest") {
        if (mode !== "public") return json({ error: "Send data to the public site." }, 404);
        return await ingest(request, env);
      }
      if (url.pathname === "/api/store/me") {
        if (mode !== "store") return json({ error: "Store tools live on the store site." }, 404);
        return await storeMe(request, env);
      }
      if (url.pathname === "/api/health") {
        const meta = env.DATA ? await env.DATA.get("meta", "json") : null;
        return json({ ok: true, mode, kv: !!env.DATA, ingestKey: !!env.INGEST_KEY, data: meta });
      }
      if (url.pathname === "/" || url.pathname === "/index.html") return page(mode === "store" ? storePage : publicPage, env, mode);
      if (url.pathname === "/store" || url.pathname === "/store/") {
        if (mode === "store") return Response.redirect(url.origin + "/", 302);
        if (isHttps(env.STORE_URL)) return Response.redirect(env.STORE_URL, 302);
      }
      return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
    } catch (err) {
      return json({ error: "Something went wrong.", detail: String(err && err.message || err) }, 500);
    }
  },
};

function isHttps(u) { return typeof u === "string" && /^https:\/\//.test(u); }

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
}

function page(html, env, mode) {
  const storeUrl = isHttps(env.STORE_URL) ? env.STORE_URL : "";
  const safe = storeUrl.replace(/["\\<>$]/g, "");
  const body = html.replace("__STORE_URL__", () => safe);
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": mode === "store" ? "private, no-store" : "public, max-age=300",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}

// ---------- board data ----------
const CACHE_KEY = "https://strainz-cache.internal/board-v2";

async function dataResponse(env, ctx) {
  const cache = caches.default;
  const key = new Request(CACHE_KEY);
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, hit);
  if (!env.DATA) throw new Error("The DATA storage (KV) isn't connected.");
  const body = (await env.DATA.get("board")) || JSON.stringify({ updatedAt: null, strains: [], stores: [] });
  const res = new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${DATA_CACHE_SECONDS}` } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

function sameSecret(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  if (x.length !== y.length || x.length === 0) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

async function ingest(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!env.INGEST_KEY || String(env.INGEST_KEY).length < 24) return json({ error: "INGEST_KEY isn't set on this Worker." }, 503);
  const auth = request.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!sameSecret(given, env.INGEST_KEY)) return json({ error: "Wrong sync key." }, 401);
  if (!env.DATA) return json({ error: "The DATA storage (KV) isn't connected." }, 503);
  let stream = request.body;
  if ((request.headers.get("content-encoding") || "").toLowerCase() === "gzip") stream = stream.pipeThrough(new DecompressionStream("gzip"));
  const text = await new Response(stream).text();
  if (text.length > 20e6) return json({ error: "Too big." }, 413);
  let d;
  try { d = JSON.parse(text); } catch (e) { return json({ error: "Not valid JSON." }, 400); }
  if (!d || !Array.isArray(d.strains) || !Array.isArray(d.stores)) return json({ error: "Expected {strains: [], stores: []}." }, 400);
  const strains = d.strains.filter((s) => s && typeof s === "object" && typeof s.slug === "string" && typeof s.name === "string");
  const stores = d.stores.filter((s) => s && typeof s === "object" && typeof s.id === "string" && typeof s.name === "string");
  const updatedAt = typeof d.updatedAt === "string" ? d.updatedAt : new Date().toISOString();
  const b = d.brand && typeof d.brand === "object" ? d.brand : {};
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  const brand = { email: str(b.email, 120), plusPrice: str(b.plusPrice, 40), storePrice: str(b.storePrice, 40), plusOpen: b.plusOpen === true };
  const products = (Array.isArray(d.products) ? d.products : []).filter((p) => p && typeof p === "object" && typeof p.id === "string" && typeof p.store === "string" && Array.isArray(p.items));
  await env.DATA.put("board", JSON.stringify({ updatedAt, strains, stores, brand, products }));
  await env.DATA.put("meta", JSON.stringify({ updatedAt, strains: strains.length, stores: stores.length, products: products.reduce((n, p) => n + p.items.length, 0), receivedAt: new Date().toISOString() }));
  await caches.default.delete(new Request(CACHE_KEY));
  return json({ ok: true, strains: strains.length, stores: stores.length, products: products.reduce((n, p) => n + p.items.length, 0) });
}

// ---------- store login (Cloudflare Access) ----------
let certCache = null;
async function accessKeys(team) {
  if (certCache && certCache.team === team && Date.now() - certCache.at < 3600e3) return certCache.keys;
  const r = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error("Couldn't load Access keys.");
  const keys = (await r.json()).keys || [];
  certCache = { team, keys, at: Date.now() };
  return keys;
}

function b64urlBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function cookie(request, name) {
  const c = request.headers.get("cookie") || "";
  const m = c.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}

// Returns the signed-in email, or null. Fails closed when Access isn't set up.
async function accessEmail(request, env) {
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD) return null;
  const token = request.headers.get("Cf-Access-Jwt-Assertion") || cookie(request, "CF_Authorization");
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const dec = new TextDecoder();
  const header = JSON.parse(dec.decode(b64urlBytes(parts[0])));
  const payload = JSON.parse(dec.decode(b64urlBytes(parts[1])));
  if (header.alg !== "RS256") return null;
  const jwk = (await accessKeys(env.ACCESS_TEAM)).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (payload.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) return null;
  if (typeof payload.exp !== "number" || payload.exp < now) return null;
  return typeof payload.email === "string" ? payload.email.toLowerCase() : null;
}

function storeUsers(env) {
  let u = env.STORE_USERS;
  if (typeof u === "string") { try { u = JSON.parse(u); } catch (e) { u = {}; } }
  return u && typeof u === "object" ? u : {};
}

async function storeMe(request, env) {
  const email = await accessEmail(request, env);
  if (!email) return json({ error: "Not signed in." }, 401);
  const users = storeUsers(env);
  const admins = (users.admins || []).map((e) => String(e).toLowerCase());
  const map = {};
  Object.keys(users.stores || {}).forEach((e) => { map[e.toLowerCase()] = users.stores[e]; });
  const admin = admins.includes(email);
  const stores = admin ? [] : (Array.isArray(map[email]) ? map[email] : map[email] ? [map[email]] : []).map(String);
  return json({ email, admin, stores });
}
