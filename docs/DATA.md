# Data coverage, provenance and publication questions

## NHL endpoints verified on 9 December 2026

The live public endpoints responded without an API key:

- [Standings / active teams](https://api-web.nhle.com/v1/standings/now): 32 records, `standings[].teamAbbrev.default`, `teamName.default`, `placeName.default`, `seasonId`. The `now` URL redirects to a dated snapshot.
- [Dallas roster](https://api-web.nhle.com/v1/roster/DAL/current): `forwards`, `defensemen`, `goalies`; player IDs, localized names, sweater number, position, birth city/country and optional province, plus `headshot`, `heightInCentimeters`, and `weightInKilograms`. `current` redirects to the season URL. A missing birth city leaves the player on the roster without a birthplace marker. International players missing a city appear in the quality report with a null placeKey so no shared country-wide override is created.
- [Player landing](https://api-web.nhle.com/v1/player/8478420/landing): `playerId`, `isActive`, `currentTeamAbbrev`, localized names and birth details. This is supplementary evidence, not proof of IR/LTIR or roster eligibility.
- [Skater bios](https://api.nhle.com/stats/rest/en/skater/bios?limit=100&isAggregate=false&isGame=false&cayenneExp=gameTypeId%3D2%20and%20seasonId%3C%3D20262027%20and%20seasonId%3E%3D20262027) and corresponding `/goalie/bios`: `data[]`, `total`, `playerId`, `nationalityCode`, `birthCountryCode`. Results are paginated; `limit=-1` did not reliably remove the 100-record cap in the live test.

These are public website endpoints, not a contracted developer API with an availability/schema guarantee. Keep the existing snapshot on fetch, parse or validation failure. The implementation uses bounded `curl` requests because default Python urllib requests were rejected with HTTP 403 in this environment. Runtime requests happen in the updater, not in visitors' browsers.

Profile fields come from the roster and paginated NHL bios. Birth date is an ISO date, handedness is L/R, and draft year, round and overall pick come from bios; landing data can fill missing birth date, handedness or draft details and add the draft team. Image URLs are restricted to HTTPS NHL asset mug paths matching the player ID. Measurements outside plausible ranges or invalid values become null. Retained players preserve their last valid profile; older or bootstrap records without profiles receive null fields. A browser displaying a headshot requests the image from NHL's asset host.

## Regular-season statistics

The [skater summary](https://api.nhle.com/stats/rest/en/skater/summary?limit=100&isAggregate=false&isGame=false&cayenneExp=gameTypeId%3D2%20and%20seasonId%3C%3D20262027%20and%20seasonId%3E%3D20262027) and corresponding goalie summary provide current-season regular-season games played, goals, assists and points. The updater reads all pages ordered by player ID and matches records by ID, including goalies and players who changed teams. An absent player record yields null stats; absent individual fields yield null. Numeric zero is preserved only when supplied by the feed. Stats are replaced for active players, including retained and bootstrap records, so previous-season values are never carried forward for active records. Archived snapshots retain their last observed stats. The updater rejects malformed, duplicate, wrong-season or incomplete statistics feeds and leaves the existing published snapshot unchanged on failure; consequently that snapshot may remain from a previous season until the next successful update.

## Career history

The updater fetches a player landing response for each international player in a pool of eight requests, checks the player ID and validates the history. It groups recorded team/league history across regular-season and playoff rows, counts distinct NHL regular seasons with at least one game, and takes career totals directly from `careerTotals.regularSeason` to avoid summing traded-player rows twice. NHL and other-club season bounds are season IDs. Known international competitions and identifiable national teams are excluded, but source naming is inconsistent and club history can include junior or minor league teams, duplicate historical names, and incomplete records. A league name alone does not establish a club's country. A failed or invalid landing response preserves the previously recorded career where available and adds a quality warning; absent history is null.

The journey uses the same landing response and groups consecutive recorded seasons by club and league, preserving returns after gaps. Stops are displayed by ending season first so shorter development stints precede longer overlapping NHL stints. For matching ending seasons, a club present in the immediately following season comes after a club that is not, including when its league changes. Remaining ties put AHL before other leagues and NHL, followed by starting season and source row order. This continuity rule uses recorded club names rather than guessed transfer dates. Multiple clubs in a season still make their actual transfer order uncertain. Playoff-only rows preserve a stop or season but do not supply regular-season statistics; missing regular-season values prevent a complete stint sum. Identical duplicate rows are deduplicated and conflicting values are null. Goalie rates are shown only for single-season stops. Identifiable national selects and regional representative leagues TV-Pucken, MMCR and ODM are excluded along with national teams. Source coverage limitations also apply to this journey.

The current-season summary also supplies goalie wins, losses, overtime losses, starts, shutouts, save percentage, goals-against average, saves and shots against, plus skater shots, shooting percentage, plus/minus, penalty minutes, points per game, time on ice per game, power-play goals and points, and faceoff percentage. Percentages are fractions and time on ice is seconds per game. Inapplicable or missing fields are null.

## Nationality is separate from birthplace

Sporting nationality comes from NHL bios where available, with sourced manual overrides taking precedence. A player without a matched bios record uses birth country and is flagged `nationalityBasis: birth-country`; the UI reports that uncertainty. Both fields are retained. The international view excludes CAN/USA only after this resolution. This includes Canadian-born Sweden international William Nylander, rather than incorrectly excluding him based on birth country.

NHL nationality is the source's classification, not a claim about a person's full citizenship, heritage, passport status or every international eligibility rule. Missing nationality information needs source review. Supporting an unknown three-letter code must never silently discard the player.

Overrides in `data/player_overrides.json` cite evidence. Initial cases include [William Nylander representing Sweden](https://www.nhl.com/news/william-nylander-status-for-sweden-at-milano-cortina), and [André Burakovsky's Sweden representation](https://www.nhl.com/kraken/news/topic/press-releases/seattle-kraken-agree-to-terms-with-left-wing-andre-burakovsky-334967640). Historic nationality evidence can remain useful; a historic team in a source does not establish a current team.

## Roster and injury limitations

Current roster endpoints contain some injured players but provide no dependable public IR/LTIR field. Absence also occurs; an [official Wild injury report](https://www.nhl.com/wild/team/injury-report) identified Olli Määttä as IR during this review, while roster and landing membership evidence differed. Status is sourced explicitly where available. Healthy scratches, injuries and temporary absences are never removed merely for missing a game or having no current-season statistics.

When an international player disappears from a complete roster feed, the updater moves their frozen last-seen snapshot to `archivedPlayers`. A current sourced IR/LTIR inclusion keeps them active; a returning player moves back to `players`. The archive records the last known team and does not establish a reason for departure. Previously retained records are archived as well. Coverage remains uncertain because roster feeds may omit injured players.

The initial snapshot cannot recover every player who was absent before tracking began. The sourced bootstrap mechanism can add missing IR/LTIR players, but an exhaustive current injury/reserve inventory still needs an approved reliable source. No AHL feed is ingested. Source roster inaccuracies may need manual corrections; do not infer assignments from season statistics or lack of appearances.

`data/roster_state.json` is the full internal NHL snapshot, including CAN/USA, used to identify changes and preserve history. Only international records and generated geography are published under `public/data/`. Active `lastSeen` and `updatedAt` are stable material-change timestamps so unchanged daily checks do not trigger deployment. Internal observation metadata tracks the most recent successful roster check; newly archived records use that observation time as `lastSeen`, while legacy retained records preserve their existing timestamp. These public timestamps are not freshness heartbeats. A UI message about snapshot age does not establish a failed updater run; check GitHub Actions for the latest poll result.

## Places, arenas and connections

The NHL supplies birthplaces, not necessarily hometowns. Label them as birthplaces throughout. `data/birthplaces.json` is a permanent cache keyed by normalized city, province and country. GeoNames entries preserve their individual source links and matching method. Automated name/region/population matching is not manual verification; review ambiguous names rather than guessing. Null locations are counted and remain in the list and arena view. Current seed coverage and unresolved names are recorded in VERIFICATION.md.

`data/arenas.json` contains manually seeded coordinates for 32 NHL venues. Coordinates describe arena locations, not team headquarters or city centers. Sponsorship names, team relocations and venue changes need periodic checking; the standings/team-code check deliberately stops publication if a new or relocated team code appears. Verify the seed against each team's current venue before a public launch; no automated arena-discovery service is assumed.

Connections are sampled spherical great-circle routes, split at the antimeridian. They are visual geographic links, not actual travel itineraries or career paths. Both generated GeoJSON and frontend map geometry use longitude, latitude order.

## Rights and third-party services

**Publication rights remain unresolved.** The [NHL terms of service](https://www.nhl.com/info/terms-of-service) place restrictions on NHL content and database/reproduction uses; public API access does not itself grant permission to republish data or display player headshots. Obtain appropriate authorization or a qualified assessment of the intended use before public launch or monetization. The project still needs a decision on factual data redistribution and the `InTheNHL.com` name/trademark presentation. No NHL affiliation is claimed.

The basemap uses the public [OpenFreeMap](https://openfreemap.org/quick_start/) service. Keep the style's attribution control visible, credit [OpenMapTiles](https://www.openmaptiles.org/), and link [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Service availability and future terms are outside this project's control. The map can fail while the accessible roster continues working.

Place data comes from [GeoNames](https://www.geonames.org/) under CC BY 4.0. Preserve provenance in the cache and credit GeoNames in the site. No public Nominatim geocoder is called. No visitor analytics, cookies, database or NHL API credentials are required by the MVP. Visitors' browsers request map resources from OpenFreeMap; disclose this in a public privacy notice if needed for your launch context.

Application source has no added open-source license: the owner should choose one before public distribution. Dependencies retain their own licenses, available in the npm packages/lockfile. Do not treat this project's source ownership as permission to relicense third-party data or map tiles.
