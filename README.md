# Str@!nz website

Two sites from this one repo, both free on Cloudflare:

- **strainz** — the public site for shoppers: strain board, research, new drops, deals, where to buy. No login.
- **strainz-store** — the store tools site: price match and "where competitors beat you", behind a Cloudflare Access email login.

The data comes from your private **strainz-data** repo. The *Str@!nz Website Sync* bot updates it every hour from the board in Claude, so the bots keep working exactly as they do now.

## Files

| File | What it is |
|---|---|
| `worker.js` | The Worker: serves the page, `/api/data` (cached 10 min), and `/api/store/me` (checks the Access login) |
| `public.html` | The public page |
| `store.html` | The store tools page |
| `wrangler.jsonc` | Settings for both sites. Edit the lines marked EDIT |

## Setup, from your phone

### 1. Data repo
1. github.com → **+** → **New repository** → name `strainz-data`, **Private**, tick **Add a README** → Create.
2. **Add file → Create new file**, name it `store-users.json`, paste the contents of `store-users.example.json` with your email under `admins` → Commit.

### 2. GitHub token (one token for the bot and the website)
1. GitHub → your picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name `strainz`, expiration 1 year, **Repository access: Only select repositories → strainz-data**.
3. **Permissions → Contents: Read and write** → Generate. Copy it.
4. In Str@!nz (Claude) → ⚙️ **Admin → 🔗 Website sync** → paste it → **Save**. The next sync (every hour at :27) fills `strainz-data`. The same screen shows whether it worked.

### 3. Code repo
1. github.com → **New repository** → `strainz`, Private → Create.
2. **uploading an existing file** → upload `worker.js`, `public.html`, `store.html`, `wrangler.jsonc`, `README.md` → Commit.

### 4. Public site
1. Cloudflare → **Workers & Pages → Create → Import a repository** → pick `strainz` → project name **strainz** → Deploy.
2. The Worker → **Settings → Variables and Secrets → Add → Secret**: name `GITHUB_TOKEN`, value = the token → Deploy.
3. Open `https://strainz.<your-subdomain>.workers.dev`. (If your subdomain isn't `dacut`, fix `STORE_URL` in `wrangler.jsonc`.)

### 5. Store site
1. **Workers & Pages → Create → Import a repository** → `strainz` again → project name **strainz-store**.
2. Under **Build settings**, set **Deploy command** to `npx wrangler deploy --env store` → Deploy.
3. Add the same `GITHUB_TOKEN` secret to this Worker.
4. This Worker → **Settings → Domains & Routes → workers.dev → Enable Cloudflare Access**. (First time, Cloudflare asks you to pick a Zero Trust team name and the Free plan.)
5. **Manage Cloudflare Access**: copy the **Application Audience (AUD) tag**. Your team name is the part before `.cloudflareaccess.com`.
6. On GitHub, edit `wrangler.jsonc` → under `env.store.vars` fill `ACCESS_TEAM` and `ACCESS_AUD` → Commit. Both sites redeploy.
7. In the Access application's **policy**, Include → **Emails** → add your email and each paying store's manager.

### 6. Add a paying store
1. Add their email to the Access policy (step 5.7).
2. In `strainz-data/store-users.json`, add `"their@email.com": ["store-id"]` under `stores`, using an id from the table below.
3. Send them the store site link. They sign in with a code emailed to them.

To remove a store, take their email out of both places.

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
- Everything is on Cloudflare's and GitHub's free plans.
- Prices are copied from each store's online menu, so they can be a few days old. Both sites show when each menu was read.
- Check JointCommerce's terms of use before you charge for data that comes from it.
