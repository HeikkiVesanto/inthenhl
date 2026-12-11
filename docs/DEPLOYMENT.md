# Deployment and operations

## Initial inspection, 9 December 2026

The separate project at `C:\0vesahe\20261209_inthenhl` started empty. RiskReport.ie files and infrastructure were not changed. Public DNS for `inthenhl.com` delegates to `brynne.ns.cloudflare.com` and `trey.ns.cloudflare.com`. Root and Finnish website names did not resolve to a live HTTP site in the local checks. This establishes nameserver delegation, not ownership, zone activation, billing plan, permissions or existing private configuration. No Cloudflare token/account ID, logged-in Wrangler profile or GitHub remote was available. No production action was attempted.

## Access configured, 9 December 2026

The source is now stored in the public [HeikkiVesanto/inthenhl repository](https://github.com/HeikkiVesanto/inthenhl). The `production` GitHub environment contains encrypted `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets. No plaintext credential was written to source, chat or a local credential file. GitHub read/write access, hosted CI and hosted data preparation were verified.

The account owner reviewed and created the `InTheNHL GitHub Actions` user API token. It grants Workers Scripts Edit for the selected Cloudflare account, plus Workers Routes Edit and Zone Read for `inthenhl.com` only. **Workers script access is account-wide, including existing Workers; it is not restricted to the two InTheNHL Worker names.** RiskReport.ie resources were not modified. The token expires on **9 December 2027**; rotate it in Cloudflare and update the GitHub environment secret before that date.

The [read-only credential check passed](https://github.com/HeikkiVesanto/inthenhl/actions/runs/48410483230), confirming access to the selected account's Workers and active `inthenhl.com` zone. Write permissions have not been exercised. The manual workflow `Verify Cloudflare access (no deployment)` can repeat this check without deploying.

Access setup left `ENABLE_CLOUDFLARE_DEPLOY=false` and did not publish. The owner subsequently authorized publication, as recorded below.

## Published, 9 December 2026

The [first production release succeeded](https://github.com/HeikkiVesanto/inthenhl/actions/runs/48411943888). Both `inthenhl` and `inthenhl-aliases` were deployed through the existing GitHub workflow, and only the five configured InTheNHL Custom Domains were attached. `ENABLE_CLOUDFLARE_DEPLOY=true` enables the daily conditional deployment path.

A [second release workflow run](https://github.com/HeikkiVesanto/inthenhl/actions/runs/48412744095) read both active version tags and correctly skipped `Deploy changed release` for the unchanged release. The [post-deployment credential check](https://github.com/HeikkiVesanto/inthenhl/actions/runs/48412746508) also passed against the newly created Workers.

Live HTTPS checks returned 200 for [inthenhl.com](https://inthenhl.com/) and [finns.inthenhl.com](https://finns.inthenhl.com/), with correct country HTML, canonical headers, security headers, robots responses and the published JSON. All three aliases returned 308 to `https://finns.inthenhl.com`, retaining encoded paths and query strings. The initial public snapshot contains 249 international players and 42 Finns, with five unmapped birthplaces and nine labeled nationality fallbacks.

The local system/browser initially cached the pre-deployment missing DNS records. Verification through public DNS over HTTPS succeeded for all five hostnames without modifying local DNS settings. A local browser may need to wait for its previous negative DNS lookup to expire. No certificate bypass was used. RiskReport.ie resources were not modified.

## Local release review

```sh
npm ci
python -m unittest discover -s tests -v
npm test
npm run test:edge
npm run build
npx wrangler deploy --dry-run --outdir .wrangler/check
npx wrangler deploy --config wrangler.aliases.jsonc --dry-run --outdir .wrangler/check-aliases
npx wrangler dev
```

Review the mapping cache and the retained-player list, especially confirmed assignments/retirements, before publishing. Resolve content redistribution permission as described in DATA.md. Keep credentials out of the repository, screenshots and command arguments.

## Set up GitHub

The separate private repository and `main` branch are configured. The following steps describe the setup for maintenance or recreation; do not replace the existing repository. No RiskReport repository or server is needed. The workflows assume `main`; change both if using another default branch.

1. Enable GitHub Actions. Allow the roster refresh workflow to write repository contents; protected branches may require an approved bot exception or a separate data PR workflow. A rejected push stops publication safely.
2. Create the `production` environment. Configure required reviewers if production changes should need approval.
3. Store `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as environment secrets. Use a token restricted to the intended account with Workers Scripts Read/Edit and Zone Workers Routes Write for `inthenhl.com` only. Creating a new Worker may require product-level Admin under Cloudflare's current role model; pre-create these two Workers in the dashboard if using a narrower Worker-specific token. Consult [current permissions](https://developers.cloudflare.com/workers/authorization/workers/); do not grant rights to the RiskReport zone. The dashboard can attach domains separately if you prefer a narrower deploy token.
4. Leave the repository variable `ENABLE_CLOUDFLARE_DEPLOY` absent until data, terms and domains are approved. Preparation/CI can run with no Cloudflare access. Set it to the literal `true` when production deployments are authorized.
5. Run “Refresh rosters and conditionally deploy” manually. `force_deploy` deliberately redeploys an identical release, bypassing the active-version comparison.

Do not set a paid Cloudflare plan just for this project. Check existing account limits and policy first. Billing and usage allowances are account-wide where Cloudflare specifies them; this guide does not authorize changing account-wide controls that could affect RiskReport.

## Cloudflare resources

`wrangler.jsonc` declares Worker `inthenhl` and Static Assets. Its default config has no production domains and exposes a workers.dev preview only if someone deliberately deploys it. `--env production` attaches only:

- `inthenhl.com`
- `finns.inthenhl.com`

`wrangler.aliases.jsonc` defines Worker `inthenhl-aliases`. Its production config attaches only `finnish.inthenhl.com`, `suomalaiset.inthenhl.com`, and `suomi.inthenhl.com`, responding with HTTPS 308 redirects. Matching is exact; unrelated hostnames cannot become redirect destinations. Paths and queries are preserved. The frontend is a query-based application, so a redirected arbitrary path can correctly return a 404 at the canonical host.

Before enabling production, inspect all five hostnames in the Cloudflare dashboard. Custom Domains create DNS records and certificates; existing CNAMEs or another application on the hostname need deliberate resolution. No wildcard route or RiskReport zone is declared. Do not delete existing records blindly. See [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

The main Worker handles the root, About, demo and journey HTML routes, plus `/robots.txt` and `/sitemap.xml`. JS, CSS and JSON are served directly as assets. Country-specific build output is selected from the hostname before serving HTML. Canonical and robots metadata point to production hosts; preview HTML is noindex. Aliases use a separate Worker because [_redirects does not support domain-level redirects](https://developers.cloudflare.com/workers/static-assets/redirects/). Zone-level Redirect Rules are an alternative if later consolidating the alias Worker.

## Conditional releases and failure handling

The daily workflow uses `0 5 * * *` with `timezone: America/Toronto` to run every day at 5:00 a.m. Toronto time, following daylight-saving changes automatically. It also runs on pushes to `main` or manual request. GitHub schedules can be delayed; public repository schedules can be disabled after prolonged inactivity. This is a daily target, not a real-time SLA.

Preparation checks code and data, fetches all feeds, enriches cached locations, builds HTML/assets, validates both production Worker bundles, then commits only changed validated data and uploads a release artifact. Concurrent release runs queue instead of canceling one another. A non-fast-forward data push fails rather than overwriting work; rerun against the latest branch.

Deployment uses the exact prepared Git commit plus its release artifact and verifies the artifact hash. Each Worker version is tagged `release-<hash>`. The updater reads Cloudflare's latest active deployment and its version tag for both Workers, skipping deployment only when both currently serve this exact release at 100%. It does not confuse previously uploaded versions with the live version. Reverting A→B→A redeploys A correctly; an untagged manual deployment or partially successful release also triggers a redeploy. Failed authorization/state reads stop publishing. Release comparison is covered by mocked tests; authenticated account/zone reads and the first tagged two-Worker production deployment have succeeded.

Failed/partial ingestion never replaces the live dataset. There is no distributed transaction across the two Worker deployments; if aliases fail after the main site succeeds, rerun the workflow. See [versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/) for the difference between uploaded and serving versions.

Every enabled publishing run also attempts to check the five public HTTPS hosts, including runs where deployment is skipped. It validates the two page titles, canonical/indexing/security headers, complete published team data, robots metadata, and all three path/query-preserving alias redirects. Public checks retry briefly for DNS/certificate propagation. These checks use no credentials and change no DNS settings.

Cloudflare can present a bot challenge to requests from GitHub runners. A 403 carrying `cf-mitigated: challenge` is explicitly reported as `challenged` with a GitHub warning, not as a successful public-site check or a failed deployment. Other HTTP failures and invalid site responses fail verification. This distinction preserves Cloudflare protection and does not attempt to solve or bypass challenges; check a normal browser or an independent network when a probe is challenged.

The complete roster state and geocoding cache are tracked in Git. GeoNames' download is cached monthly in Actions. Data timestamps do not cause daily rebuild differences by themselves. GitHub Actions uses its normal bot token only for the data commit; the token does not trigger a recursive push workflow run.

## Expand to another country

The frontend already supports the dataset's international nationalities. Add the desired exact Custom Domain route to the main Worker, matching the country's configured slug, and redeploy after verifying DNS. The build already creates that country's HTML. Add aliases to `edge/routing.mjs` and the alias configuration if wanted; the MVP ships only Finnish aliases. Update tests and include any new permissions in the account owner's review.

## Cost and rollback

Cloudflare currently lists static-asset requests as free and unlimited. The free Worker plan allows 100,000 invocations per day and 10 ms CPU per invocation; HTML/robots/sitemap and alias redirects consume invocations. Free-tier excess can interrupt service; €0 is a target, not a service guarantee. Domain renewal, data rights and GitHub private-repository Actions/storage allowances are separate. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).

For rollback, redeploy a previously reviewed source commit and its matching data after a local build, or use Cloudflare's Worker deployment rollback for each Worker. Do not delete the birthplace cache or roster history. To pause automatic publishing, remove/set false `ENABLE_CLOUDFLARE_DEPLOY`; to pause refreshes disable the workflow in GitHub. No web server on the RiskReport host participates.

## Nationality subdomains

Explicit production custom domains are configured for every nationality currently represented in the roster: `finns.inthenhl.com`, `austrians.inthenhl.com`, `belarusians.inthenhl.com`, `swiss.inthenhl.com`, `czechs.inthenhl.com`, `germans.inthenhl.com`, `danes.inthenhl.com`, `french.inthenhl.com`, `latvians.inthenhl.com`, `norwegians.inthenhl.com`, `russians.inthenhl.com`, `slovaks.inthenhl.com`, `swedes.inthenhl.com`. No wildcard domain is used. Each subdomain selects its nationality on initial load, including when a saved URL contains `country=all`; search, position, team and map view are preserved. The main domain continues to accept country query filters. New nationalities require adding an explicit custom domain route.

## Player career journey

The build produces `dist/journey/index.html` from the React entry shell. The main Worker handles `/journey`, `/journey/` and `/journey/index.html` on every configured host; `/journey` redirects to the trailing-slash URL with its query intact. The journey shell uses a shared canonical URL and is noindex because player-specific content is rendered from the query in the browser. Finnish aliases preserve the path and query before reaching the main Worker.
