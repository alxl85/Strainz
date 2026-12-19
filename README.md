# BuffLow website

Two sites from this one repo, both on Cloudflare's free plan:

- **strainz** — the public site for shoppers: strain board, research, new drops, deals, where to buy. No login.
- **strainz-store** — the store tools site: price match and "where competitors beat you", behind a Cloudflare Access email login.

Every hour the *BuffLow Website Sync* bot sends the board from Claude to the public site, which keeps it in Cloudflare KV storage. Both sites read it from there.

## Files

| File | What it is |
|---|---|
| `worker.js` | The Worker: serves the page, `/api/data`, `/api/ingest` (where the bot sends data, needs the sync key) and `/api/store/me` (checks the store login) |
| `public.html` | The public page |
| `store.html` | The store tools page |
| `wrangler.jsonc` | Settings for both sites. Edit the lines marked EDIT |

## Setup, from your phone

### 1. Storage
Cloudflare → **Storage & Databases → KV → Create** → name it `strainz-data` → Create. Copy its **ID**.

### 2. Code repo
1. github.com → **+ → New repository** → `strainz`, Private → Create.
2. **uploading an existing file** → upload `worker.js`, `public.html`, `store.html`, `wrangler.jsonc`, `README.md` → Commit.
3. Open `wrangler.jsonc` → ✏️ edit → paste the KV ID in **both** places that say `PASTE_KV_NAMESPACE_ID`, and put your email under `admins` → Commit.

### 3. Public site
1. Cloudflare → **Workers & Pages → Create → Import a repository** → `strainz` → project name **strainz** → Create and deploy.
2. In BuffLow (Claude) → ⚙️ **Admin → 🔗 Website sync** → check the address → **Make a new sync key** → **Copy**.
3. Cloudflare → the **strainz** Worker → **Settings → Variables and Secrets → Add** → Type **Secret**, name `INGEST_KEY`, paste the key → Save.
4. On claude.ai **in a web browser** → **Settings → Capabilities** → add `strainz.dacut.workers.dev` to the allowed domains. This lets the bot reach your site.
5. Ask Claude to run the website sync (or wait for the next :27). Then open `https://strainz.dacut.workers.dev`.

### 4. Store site
1. **Workers & Pages → Create → Import a repository** → `strainz` again → project name **strainz-store**.
2. Under build settings, set **Deploy command** to `npx wrangler deploy --env store` → Create and deploy.
3. This Worker → **Settings → Domains & Routes → workers.dev → Enable Cloudflare Access**. (The first time, Cloudflare asks you to pick a Zero Trust team name and the Free plan.)
4. **Manage Cloudflare Access**: copy the **Application Audience (AUD) tag**. Your team name is the part before `.cloudflareaccess.com`.
5. On GitHub, edit `wrangler.jsonc` → under `env.store.vars` fill `ACCESS_TEAM` and `ACCESS_AUD` → Commit. Both sites redeploy.
6. In the Access application's **policy**, Include → **Emails** → add your email.

### 5. Add a paying store
1. Add the manager's email to the Access policy (4.6).
2. In `wrangler.jsonc` under `STORE_USERS` → `stores`, add `"their@email.com": ["store-id"]` with an id from the table below → Commit.
3. Send them `https://strainz-store.dacut.workers.dev`. They sign in with a code emailed to them.

To remove a store, take their email out of both places.

## Checking it
`https://strainz.dacut.workers.dev/api/health` shows whether storage and the sync key are connected and when data last arrived.

## Store ids

| Store | id |
|---|---|
| BLOW Cannabis – New Buffalo | `blow-cannabis-new-buffalo` |
| Backpack Boyz – New Buffalo | `backpack-boyz-new-buffalo` |
| Border Buds – New Buffalo | `border-buds-new-buffalo` |
| Bowdega – New Buffalo | `bowdega-new-buffalo` |
| Cannabis Club – New Buffalo | `cannabis-club-new-buffalo` |
| Cookies – New Buffalo | `cookies-new-buffalo` |
| DaCut New Buffalo | `dacut-new-buffalo` |
| Dispo – New Buffalo | `dispo-new-buffalo` |
| Elevated Exotics – New Buffalo | `elevated-exotics-new-buffalo` |
| First Class Cannabis – New Buffalo | `first-class-cannabis-new-buffalo` |
| Gramz – New Buffalo | `gramz-new-buffalo` |
| Herbology Cannabis Co – New Buffalo | `herbology-new-buffalo` |
| High Society – New Buffalo | `high-society-new-buffalo` |
| House of Dank – New Buffalo | `house-of-dank-new-buffalo` |
| Information Entropy – New Buffalo | `information-entropy-new-buffalo` |
| JARS Cannabis – New Buffalo Exit 1 | `jars-new-buffalo-exit-1` |
| JARS Cannabis – New Buffalo US-12 | `jars-new-buffalo-us-12` |
| King of Budz – New Buffalo | `king-of-budz-new-buffalo` |
| Kush E Mart – New Buffalo | `kush-e-mart-new-buffalo` |
| Levels Cannabis – New Buffalo | `levels-cannabis-new-buffalo` |
| Lume Cannabis Co. – New Buffalo | `lume-new-buffalo` |
| Mango Cannabis – New Buffalo | `mango-cannabis-new-buffalo` |
| Mint Cannabis – New Buffalo | `mint-cannabis-new-buffalo` |
| NOXX – New Buffalo (coming soon) | `noxx-new-buffalo` |
| PUFF – New Buffalo | `puff-new-buffalo` |
| Pure Cannabis Outlet – New Buffalo | `pure-cannabis-outlet-new-buffalo` |
| Rolling Embers – New Buffalo | `rolling-embers-new-buffalo` |
| Supergood – New Buffalo | `supergood-new-buffalo` |
| The Bloomery – New Buffalo | `the-bloomery-new-buffalo` |
| The Flower Bowl – New Buffalo | `the-flower-bowl-new-buffalo` |
| The Plug – New Buffalo | `the-plug-new-buffalo` |
| The Refinery – New Buffalo | `the-refinery-new-buffalo` |
| The Trap Cannabis Co. – New Buffalo | `the-trap-cannabis-new-buffalo` |
| Timber Cannabis Co. – New Buffalo | `timber-cannabis-new-buffalo` |
| Trap Stars – New Buffalo | `trap-stars-new-buffalo` |
| Trapperz Alley – New Buffalo | `trapperz-alley-new-buffalo` |
| URB Cannabis – New Buffalo | `urb-cannabis-new-buffalo` |
| Uniq Cannabis – New Buffalo | `uniq-cannabis-new-buffalo` |
| Vibe – New Buffalo | `vibe-new-buffalo` |
| Weed Mart – New Buffalo | `weed-mart-new-buffalo` |

## Notes
- Cloudflare's free plan covers this: Workers, 1 GB of KV storage, and Access for up to 50 users.
- Prices are copied from each store's online menu, so they can be a few days old. Both sites show when each menu was read.
- Check JointCommerce's terms of use before you charge for data that comes from it.
