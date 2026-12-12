# InTheNHL

A map-first atlas of international NHL players. React, TypeScript, Vite and MapLibre render a static NHL snapshot over OpenFreeMap. Python retrieves complete NHL rosters and sporting nationality; GitHub Actions refreshes the snapshot daily. Cloudflare Workers Static Assets serves the website, independently of RiskReport.ie.

## Run locally

Use Node.js 24 LTS, npm and Python 3.12+ with `curl` on PATH. The ingestion script uses Python's standard library; no Python packages or API keys are needed.

```sh
npm ci
npm run dev
```

The checked-in dataset is a real snapshot, not demo records. Open the Vite URL. `/?country=FIN` previews the Finnish view on localhost. Nationality subdomains set the starting nationality, overriding a saved country query: `finns.inthenhl.com` selects Finland and `swedes.inthenhl.com` selects Sweden. The main domain defaults to all international players and accepts country query filters. Filters and selected players are shareable through the URL.

```sh
python -m unittest discover -s tests -v
npm test
npm run test:edge
npm run build
npx wrangler dev
```

`wrangler dev` verifies the built Cloudflare Worker locally. `npm run preview` previews just the static frontend; it does not exercise hostname routing. Nothing in these commands deploys to Cloudflare.

## Data refresh

```sh
python scripts/ingest.py
python scripts/ingest.py --check
```

For new birthplace geocoding, download the [GeoNames cities500 gazetteer](https://download.geonames.org/export/dump/cities500.zip) and pass its local path:

```sh
python scripts/ingest.py --geonames .cache/cities500.zip
```

Coordinates are permanently cached in `data/birthplaces.json`; ambiguous/unresolved places remain unmapped. A player with an unmapped birthplace still appears in the roster and team map. Do not substitute country centroids for birthplaces.

The pipeline requires all 32 teams and all roster groups, rejects duplicate IDs and suspiciously short rosters, and obtains nationality from both skater and goalie bios. Source failures stop the run before publishing changes. `--check` fetches and validates without writing. Dataset timestamps change only when content changes; they describe the last material snapshot change, not the last successful background poll.

IR/LTIR players stay associated with their NHL team when present or explicitly sourced. Players absent from a complete roster move to No longer active with their last recorded stats and journey. Returning players rejoin the active map and stats tables. This deliberately creates a review queue: the public API is not a complete transaction or injury register. See [data coverage and licensing](docs/DATA.md).

## What is included

- All observed international nationalities, listed alphabetically in the shared interface and About directory.
- Team arena, birthplace and great-circle connection views; matching map/list filters and player details.
- Finnish Birthplaces view frames Finland. Russian and Belarusian views show a Ukrainian flag and “Slava Ukraini!” map banner.
- Birth country and sporting nationality stored separately, with explicit provenance and fallback counts.
- NHL only. AHL is phase 2; `league` and `nhlAffiliate` already exist in the model.
- Country-specific HTML titles, descriptions, canonicals and initial roster text generated during builds.
- A separate alias Worker redirects `finnish`, `suomalaiset` and `suomi` to `finns`, retaining path and query.
- Daily refresh at 5:00 a.m. Toronto time (`America/Toronto`), automatically following daylight-saving changes; changed releases publish automatically.

See [deployment](docs/DEPLOYMENT.md), [data and licensing](docs/DATA.md), [architecture](docs/ARCHITECTURE.md) and [verification](docs/VERIFICATION.md).

## Publication status

Source is synchronized to the public [HeikkiVesanto/inthenhl repository](https://github.com/HeikkiVesanto/inthenhl). GitHub CI and the daily preparation workflow have passed. Cloudflare credentials are encrypted in the GitHub `production` environment, and the read-only access workflow has passed against the intended account and active `inthenhl.com` zone.

Published on 9 December 2026 at [inthenhl.com](https://inthenhl.com/) and [finns.inthenhl.com](https://finns.inthenhl.com/). The three Finnish aliases redirect to the Finnish site over HTTPS. Production publishing is enabled (`ENABLE_CLOUDFLARE_DEPLOY=true`); daily refreshes publish only when the release differs from the currently deployed versions. Data coverage and licensing limitations remain documented in `docs/DATA.md`.

Branding uses self-hosted Cal Sans (`@fontsource/cal-sans`); its SIL Open Font License is served at `/licenses/cal-sans.txt`. The static `/about/` page is built from represented nationalities and links to their production domains. All other interface typography uses self-hosted Inter Variable (`@fontsource-variable/inter`), including headings, roster rows, controls and About. Its license is served at `/licenses/inter.txt`.

## Public development demo

`https://inthenhl.com/demo` opens the Arctic projection preview; its Projection selector switches between Standard and EPSG:3413 polar stereographic north. The chosen projection is shareable with `projection=arctic` or `projection=mercator`. The demo shares the validated daily roster, filters and selections. The main and national sites also offer the Projection selector on desktop and mobile. They default to Standard and accept shared `projection=arctic` links on all screen sizes. The borderless selector sits at the bottom left of the map above the legend, with a larger touch target on mobile.

Arctic uses local Natural Earth country polygons and labels (public domain; provenance at `/licenses/natural-earth.txt`). Its proj4 helper is compiled directly into a separate MapLibre worker (`src/arctic-worker.ts`). It does not call `importScriptInWorkers`, use `eval`, or require relaxing CSP. The demo is public and marked noindex, nofollow to keep a development page out of search indexes. The original security headers still apply. Verify with `wrangler dev --local` as well as a live browser check; a plain Vite preview does not exercise Cloudflare asset security headers.

Player rows show GP, G, A and P for the dataset season's NHL regular season (missing values appear as dashes). Selecting a row fits the map to that player's team, birthplace or full connection according to the active view. On the flat map, near-polar and date-line links use bounded illustrative curves to avoid Mercator's polar stretch; the Arctic demo retains geodesic links. Lines show player-to-team associations, not actual travel routes.

## Player career journey

`/journey/?player=ID` opens the separate player career journey on the main or nationality sites. The player ID remains in the URL when `/journey` redirects to `/journey/`. This client-rendered page is marked noindex.

Unmapped journey clubs use the most recent club with known coordinates as a display fallback. The page labels this borrowed location and counts it separately; clubs before the first located club remain unmapped. Manual club coordinates and unresolved-club records stay authoritative and are not changed by this fallback.
