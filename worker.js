// Str@!nz website — one Worker, two deployments:
//   strainz        (MODE "public"): the free customer site
//   strainz-store  (MODE "store"):  the store tools site, behind Cloudflare Access
// Data lives in a private GitHub repo (DATA_REPO) that the Str@!nz bots update.
import publicPage from "./public.html";
import storePage from "./store.html";

const DATA_CACHE_SECONDS = 600; // how long the edge keeps a copy of the data (10 minutes)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const mode = env.MODE === "store" ? "store" : "public";
    try {
      if (url.pathname === "/api/data") return await dataResponse(env, ctx);
      if (url.pathname === "/api/store/me") {
        if (mode !== "store") return json({ error: "Store tools live on the store site." }, 404);
        return await storeMe(request, env);
      }
      if (url.pathname === "/api/health") return json({ ok: true, mode });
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

// ---------- data from the private GitHub repo ----------
async function githubFile(env, path) {
  if (!env.GITHUB_TOKEN || !env.DATA_REPO) throw new Error("GITHUB_TOKEN or DATA_REPO is not set.");
  const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/${path}`, {
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github.raw+json",
      "User-Agent": "strainz-worker",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${path}: ${r.status}`);
  return r.json();
}

async function dataResponse(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://strainz-cache.internal/data-v1");
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, hit);
  const [strains, stores, meta] = await Promise.all([githubFile(env, "strains.json"), githubFile(env, "stores.json"), githubFile(env, "meta.json")]);
  const body = JSON.stringify({ updatedAt: meta && meta.updatedAt || null, strains: Array.isArray(strains) ? strains : [], stores: Array.isArray(stores) ? stores : [] });
  const res = new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${DATA_CACHE_SECONDS}` } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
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

async function storeMe(request, env) {
  const email = await accessEmail(request, env);
  if (!email) return json({ error: "Not signed in." }, 401);
  const users = (await githubFile(env, "store-users.json")) || {};
  const admins = (users.admins || []).map((e) => String(e).toLowerCase());
  const map = {};
  Object.keys(users.stores || {}).forEach((e) => { map[e.toLowerCase()] = users.stores[e]; });
  const admin = admins.includes(email);
  const stores = admin ? [] : (Array.isArray(map[email]) ? map[email] : map[email] ? [map[email]] : []).map(String);
  return json({ email, admin, stores });
}
