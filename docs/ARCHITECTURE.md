# Architecture

```mermaid
flowchart LR
  NHL[NHL roster and bios feeds] --> PY[Python validates complete snapshot]
  GEO[Cached GeoNames places] --> PY
  MAN[Sourced manual overrides] --> PY
  PY --> GIT[Versioned JSON and GeoJSON]
  GIT --> BUILD[Vite and nationality HTML build]
  BUILD --> HASH[Release hash compared with active Cloudflare version tags]
  HASH --> CF[Cloudflare Static Assets]
  CF --> UI[React and MapLibre]
  OFM[OpenFreeMap tiles] --> UI
```

There is no database, long-running backend or connection to RiskReport.ie. The only request-time application logic selects prebuilt country HTML for the exact hostname and generates robots/sitemap responses. A second Worker handles the three Finnish alias redirects. All other frontend resources use Static Assets directly.

## Directory responsibilities

| Path | Purpose |
| --- | --- |
| `src/` | React view, shared filtering/URL model, MapLibre map and CSS |
| `scripts/ingest.py` | Bounded source retrieval, normalization, validation, retention, places and GeoJSON |
| `tests/` | Offline Python failure/retention/nationality/geometry tests |
| `data/` | Arena configuration, permanent place cache, sourced overrides and internal roster state |
| `public/data/` | Published international snapshot and GeoJSON |
| `tooling/build-pages.mjs` | Build-time nationality HTML and small hostname registry |
| `tooling/release-hash.mjs` | Deterministic asset/Worker/config release identity |
| `edge/` | Main and alias Workers, routing tests |
| `wrangler*.jsonc` | Preview defaults and explicit production Custom Domains |
| `.github/workflows/` | Offline CI and weekly refresh/conditional publish |

## Data contracts

`docs/CONTRACT.md` describes the shared TypeScript/Python schema. Public `dataset.json` has schema version 1. Player and team IDs are stable source IDs; nationality and birth country are separate. Coordinates may be null for unmapped birthplaces. Player details expose their source and uncertainty.

The pipeline constructs and validates the whole snapshot before writing. Each output file uses temporary-file replacement; these local writes are not a cross-file filesystem transaction. A terminated local writer can be rerun. CI deploys only after the complete successful process, tests, build and Worker dry runs, so partially written local outputs are never intentionally published. Live publication preserves the previous Cloudflare version when preparation fails.

The updater stores all NHL records internally but publishes only international players. Previous unseen absences become UNKNOWN retained records on the last known team until reviewed. Sourced statuses must be maintained; absence must never silently mean IR, retired or assigned.

## AHL phase 2

`league` and `nhlAffiliate` exist now. A future AHL integration should add an authoritative AHL roster source, stable cross-league identity reconciliation, assignment/recall rules, AHL team coordinates and affiliate relationships. It must not reinterpret a disappeared NHL player as an AHL player. Add league selectors and dataset versioning only when that source is implemented and licensed.
