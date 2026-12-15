# Impact Dashboard Pipeline Spec

## Scope
Defines how `/impact/` is rendered from generated data and which scripts/workflows own data refresh.

## Page Integration

- Page file: `_pages/impact.md`
- Include shell: `_includes/impact-dashboard.html`
- Client logic: `assets/js/impact-dashboard.js`
- Client styles: `assets/css/impact-dashboard.css`

The page is include-driven (no inline chart logic in `impact.md`).

## Data Inputs

Impact dashboard builder reads:

- `_publications/*.md`
- `_data/scholar_metrics.json`
- `_data/map_data.json`
- `data/altmetric/raw/*.csv`

Impact reach builder reads:

- `data/impact/exports/news_mentions_clean.json` (preferred) or `.csv`
- Tranco top-domain list + historical date snapshots (network fetch with local cache fallback)

## Publication eligibility

- Run `npm ci` before generating impact data. The Python builder invokes `node scripts/site-routes.mjs --publications` to read the same YAML and inclusive `SITE_DATE` cutoff as Jekyll's exclusion overlay and publication statistics. The registry stays in memory.
- Exclude future and `published: false` papers from Scholar results, unmatched and ignored lists, Altmetric input, canonical records, aggregates and downloads. Keep unrelated external records. Score fuzzy Scholar matches against the full registry and discard matches to withheld papers before assigning records to any list, including low-citation non-research outputs. Profile-wide Scholar totals, annual citations and WOS geography retain their upstream meaning.
- A known DOI identifies a specific version. For missing or unfamiliar DOIs, compare normalized titles, including the base titles of peer review reports, corrections, corrigenda and errata. Check the complete title first. For notices, also match the base title without trailing Scholar review details or a parenthesized year, even when punctuation follows the year as in `Study–CORRIGENDUM (2026).` Keep any words following a year when matching titles. Retain years on ordinary titles. Preserve the original notice text for public records. A title also used by an eligible version remains eligible. Keep one research output per Altmetric CSV. Mixed identities fail validation.
- When any publication is withheld, the Pages overlay uses the fresh `mentions_all_clean.json` source filenames to exclude withheld raw CSVs. Without a fresh export the overlay excludes the raw directory. Repository source files remain accessible to anyone with repository access.
- Test this behavior with `node --test scripts/qa/impact-eligibility.test.mjs scripts/qa/site-routes.test.mjs`.

## Generated Outputs

Builder script:

- `scripts/build-impact-dashboard-data.py`

Reach script:

- `scripts/build-impact-reach-data.py`

Default output directory:

- `data/impact/`

Generated files:

- `impact_dashboard.json`
- `impact_reconciliation.json`
- `exports/*.json`
- `exports/*.csv`
- `reach/outlet_reach.json`
- `reach/outlet_reach.csv`
- `reach/reach_metadata.json`
- `reach/time_adjusted_mentions_reach.json`
- `reach/time_adjusted_mentions_reach.csv`
- `reach/time_adjusted_outlet_reach.json`
- `reach/time_adjusted_outlet_reach.csv`
- `reach/tranco_snapshots_used.json`
- `reach/tranco_snapshots_used.csv`

Historical Tranco lookup guardrails (default behavior):

- Uses cache first (`reach/.cache/tranco_cache_index.json` and cached zip files).
- Applies request pacing: `--historical-date-api-delay-ms` (default `250`).
- Applies per-run lookup cap: `--historical-max-date-lookups` (default `250`, `0` disables cap).
- Uses bounded nearest-date probing: `--historical-window-days` (default `10`).

Dataset catalog links in `impact_dashboard.json` are absolute site paths under `/data/impact/exports/`.

Altmetric parse normalization (in `scripts/build-impact-dashboard-data.py`):

- CSV decode order is `utf-8-sig`, then `cp1252`, then `latin-1`, with UTF-8 replacement fallback only if all fail.
- `Mention Date` is parsed directly when present; for `X Post`, missing dates are inferred from `External Mention ID` (Twitter/X snowflake timestamp).
- `mention_url` is emitted as the best direct link (raw `Mention URL` or inferred `https://x.com/i/web/status/<id>` for X).
- Exports retain provenance fields for downstream QA/use:
  - `mention_url_raw`
  - `inferred_mention_url`
  - `details_page_url` (Altmetric details page)
  - `mention_link` (best available display link)
  - `mention_link_source` (`mention_url`, `inferred_x_status`, `altmetric_details_url`)

## Build Hooks

Local preview hook:

- `scripts/local_preview.command`
- Default path skips impact data regeneration for faster UI/content iteration.
- Data-refresh path: run `./scripts/local_preview.command --with-data` to execute `python3 scripts/build-impact-dashboard-data.py` before `jekyll build`.
- With `--with-data`, rebuild reach rows in `_site` from committed ranks and freshly generated mentions. Fast preview uses the saved impact data and may be stale.

Deploy hook:

- `.github/workflows/deploy_site.yml`
- Runs publication metadata validation before data generation/build:
  - `node scripts/qa/validate-publication-tags.mjs`
  - `node scripts/qa/validate-publication-method-tags.mjs`
- Runs `python3 scripts/build-impact-dashboard-data.py` before Jekyll build. Publication records marked unpublished or dated after `SITE_DATE` are excluded. Standalone runs use the current Chicago date.
- Verify committed reach datasets before building. After Jekyll, run `scripts/build-impact-reach-data.py --snapshot-dir data/impact/reach --out-dir _site/data/impact/reach` with Python 3. This uses saved domain ranks and period metadata to rebuild reach rows and summaries from the current news mentions without cache writes or API calls. New periods and domains may lack rankings until a refresh.

Reach refresh hook:

- `.github/workflows/refresh_impact_reach_data.yml`
- Scheduled weekly (`cron: 17 6 * * 1`) and manual (`workflow_dispatch`).
- Generate eligible mentions into the runner temporary directory, then pass those inputs to `python3 scripts/build-impact-reach-data.py` with conservative historical lookup defaults.
- Commits and pushes updated `data/impact/reach/*` outputs only when values changed.

This keeps deploy/build deterministic while still refreshing API-backed reach data on a controlled cadence.

## Runtime Dependencies

Loaded by include:

- Chart.js (CDN)
- topojson-client (CDN)
- chartjs-chart-geo (CDN)

Client data-fetch behavior:

- `assets/js/impact-dashboard.js` loads dashboard JSON with default browser fetch caching (no explicit `cache: "no-store"`).
- `assets/js/impact-dashboard.js` also loads reach datasets for the outlet impact ranking:
  - `/data/impact/reach/time_adjusted_mentions_reach.json`
  - `/data/impact/reach/reach_metadata.json`
- `_includes/impact-dashboard.html` appends `?v={{ site.time | date: '%Y%m%d%H%M%S' }}` to JSON/CSS/JS URLs to force fresh assets after each build/deploy.

World topojson fetch order in client:

1. `https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json`
2. `https://unpkg.com/world-atlas@2/countries-110m.json`

## Notes

- `Mention countries` uses a log-scaled choropleth ramp to reduce US dominance.
- `Attention mix` includes a local scope toggle (`All channels` vs `Exclude social`) that only re-renders the donut + sparkline strip.
- `Citing authors (WOS)` remains unchanged as a bubble map.
- `Outlet impact ranking` uses a horizontal bar chart:
  - Rank: top normalized outlets by impact score (`mentions * mean publish-time reach / 100`)
  - Excludes syndicated/proxy domains from the ranked score
  - Color: reach level (mean publish-time reach score)
  - Tooltip: domains observed, mentions, reach score, publication spread, rank coverage
- `Estimated Impressions` side panel uses a model-based proxy per outlet:
  - Visits model: `visits = 500M * rank^-0.62` (rank from time-adjusted Tranco snapshot)
  - Per-mention article-share bounds: `0.02%` (low), `0.05%` (mid), `0.10%` (high)
  - Displays low/high ranges as horizontal intervals with a mid-point marker
  - Uses a logarithmic x-axis so lower-impression outlets remain readable
  - Uses the same top-outlet set and order as outlet impact ranking
  - Uses same syndication/proxy exclusions as outlet impact ranking
- Reconciliation and export tables are rendered client-side from generated JSON.
