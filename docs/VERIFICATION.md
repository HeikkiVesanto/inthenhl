# Verification record — 9 December 2026

## Snapshot

- 32 NHL teams, current season 2026–27.
- 248 international players; 42 Finns; 13 represented international nationalities.
- All Finnish birthplaces mapped. Five unresolved international birthplaces: Linus Ullmark (Lugnvik), Nils Höglander (Bockträsk), Moritz Seider (Zell), Adam Engström (Jarna), Dennis Hildeby (Jarfalla).
- Eight international nationality records use the labeled birth-country fallback.
- No retained absences in the initial published snapshot. IR/UNKNOWN retention and time-limited sourced overrides are exercised by offline tests.
- Live ingestion followed by `--check` reported `changed: false`. A transient NHL connection reset during development left the prior files unchanged; a subsequent retry succeeded.

## Automated and local checks

| Check | Result |
| --- | --- |
| Python unittest | 9 passed: incomplete sources, collapse, duplicates/trades, retention, nationality precedence, expired/excluded bootstrap statuses, coordinates, stable timestamps, sorted bios pagination, antimeridian splitting |
| Frontend Vitest | 5 passed: host/aliases, shared filters and URL serialization, Finland and birthplace camera behavior |
| Node routing tests | 3 passed: exact alias redirects, preserved paths/queries, country HTML selection, asset pass-through, canonical/noindex, robots/sitemap and rejected methods |
| Cloudflare release-state tests | 4 passed using mocked API responses: current release, partial two-Worker state, A→B→A reversion, first/gradual/untagged deployments, auth failures and force override |
| TypeScript and Vite production build | Passed; 21 country HTML shells plus international index generated |
| Production Wrangler dry runs | Both main and alias Worker bundles passed without credentials or deployment |
| Hosted GitHub workflows | CI and daily preparation passed; deployment job skipped because publishing is disabled |
| Cloudflare credential check | Hosted read-only access workflow passed for the intended account and active inthenhl.com zone |
| npm audit | No reported vulnerabilities in the installed production/development dependency graph |
| Local Worker HTTP checks | International/Finnish titles and descriptions, canonical header, security headers, alias 308 with path/query preservation |

Build warning: MapLibre produces a large client bundle (about 1.3 MB before compression, plus a separate worker). The map is functional; further code splitting/performance measurement can follow real usage. No source map or credential files are served.

## Browser checks

Observed in the local Cloudflare Worker preview:

- All-international count 248; Finnish view count 42.
- Dark OpenFreeMap basemap and great-circle connections render.
- Team/position/search filters, no-results state and clear action work; the URL reflects filters.
- Player selection shows name, position/number, birthplace, team, status caveat and source; selection is shareable.
- Keyboard activation changes map modes.
- Finland's Birthplaces view focuses on Finland; other map views remain selectable.
- Ukrainian flag and “Slava Ukraini!” are visible for Russia and Belarus, absent on Finland.
- After updating the missing-image resolver for MapLibre 6, the final reload showed no new console errors or warnings during the observed check.
- Header spacing was checked at 390 × 844 after correction. The page was also checked at 1280 × 900. Screenshots are supplied separately.

The first delegated recheck lost access to the browser; the lead agent subsequently regained access and verified the updated views. No real-device mobile, screen-reader, cross-browser or load testing was performed. The live map depends on the external OpenFreeMap service.

## Production verification and remaining limits

The private GitHub repository is configured, source pushed, credentials saved as encrypted production environment secrets, and hosted CI/data preparation and a read-only Cloudflare credential check have passed. Following the owner's publication authorization, [the first production deployment passed](https://github.com/HeikkiVesanto/inthenhl/actions/runs/48411943888). Both main HTTPS pages, production indexing/canonical/security headers, JSON and robots responses, and all three encoded-path/query-preserving alias redirects passed live checks through public DNS.

The published snapshot has 249 international players, 42 Finns, five unmapped birthplaces and nine nationality fallbacks. This supersedes the earlier local seed counts above. Browser access initially encountered a local negative DNS cache from pre-deployment checks, so live browser visual verification is limited until that cache expires. The public HTTPS checks validate the deployed responses; the local browser checks above validate the same application code. Data licensing, complete injury/reserve coverage and ambiguous places remain unresolved as documented in DATA.md.

Post-deployment account checks passed. A second hosted release workflow successfully read both active version tags and skipped the unchanged release, verifying the conditional-deployment behavior against the actual Cloudflare account. Independent public DNS lookups through Cloudflare and Google returned the live records, and HTTPS checks through both resolvers succeeded without changing this computer's DNS settings.

RiskReport.ie files, repository, web server, domain and Cloudflare settings were untouched.
