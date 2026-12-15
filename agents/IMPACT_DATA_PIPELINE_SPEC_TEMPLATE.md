# Impact data pipeline spec template

This template documents how `/impact/` dashboard data is generated and maintained.

## Purpose
- Keep dashboard outputs reproducible and deploy-safe.
- Define upstream data dependencies and generated runtime artifacts.
- Define minimum validation checks before publish.

## Runtime consumer
- Page shell: `_pages/impact.md`
- Include shell: `_includes/impact-dashboard.html`
- Client logic: `assets/js/impact-dashboard.js`
- Client styles: `assets/css/impact-dashboard.css`
- Runtime datasets loaded by the client:
  - `data/impact/impact_dashboard.json`
  - `data/impact/impact_reconciliation.json`
- Client fetch/cache expectations:
  - JSON fetch uses default browser caching behavior in `assets/js/impact-dashboard.js`.
  - Include URLs for dashboard JSON/CSS/JS should use a build-time version query (for example `?v={{ site.time | date: '%Y%m%d%H%M%S' }}`) to invalidate stale caches after deploy.

## Build-time generator
- Script: `scripts/build-impact-dashboard-data.py`
- Install Node 24 dependencies with `npm ci` first. The builder reads the YAML registry through `scripts/site-routes.mjs`. Follow [publication eligibility](IMPACT_DASHBOARD_PIPELINE_SPEC.md#publication-eligibility) for matching and exclusion rules.
- Default invocation:
  - `python3 scripts/build-impact-dashboard-data.py --repo-root "$ROOT_DIR" --out-dir "$ROOT_DIR/data/impact"`
- Reach refresh script (API-backed; run on controlled schedule/manual trigger):
  - `scripts/build-impact-reach-data.py`
  - `python3 scripts/build-impact-reach-data.py --repo-root "$ROOT_DIR" --out-dir "$ROOT_DIR/data/impact/reach"`

## Upstream inputs
- `_publications/*.md` (canonical publication registry + metadata)
- `_data/scholar_metrics.json` (citation summary + cites-per-year series)
- `_data/map_data.json` (WOS citation geography points)
- `data/altmetric/raw/*.csv` (Altmetric mention exports)

## Generated outputs
- `data/impact/impact_dashboard.json`
- `data/impact/impact_reconciliation.json`
- `data/impact/exports/*.json`
- `data/impact/exports/*.csv`
- `data/impact/reach/outlet_reach.json`
- `data/impact/reach/outlet_reach.csv`
- `data/impact/reach/reach_metadata.json`
- `data/impact/reach/time_adjusted_mentions_reach.json`
- `data/impact/reach/time_adjusted_mentions_reach.csv`
- `data/impact/reach/time_adjusted_outlet_reach.json`
- `data/impact/reach/time_adjusted_outlet_reach.csv`
- `data/impact/reach/tranco_snapshots_used.json`
- `data/impact/reach/tranco_snapshots_used.csv`

Dataset links in `impact_dashboard.json` should remain site-absolute (`/data/impact/exports/...`) so downloads resolve in local preview and on deployed Pages.

## Data contract: dashboard payload
- File: `data/impact/impact_dashboard.json`
- Required top-level keys:
  - `generated_at_utc`
  - `description`
  - `metrics`
  - `reconciliation_counts`
  - `citation_series`
  - `donut_series`
  - `citation_geography`
  - `altmetric_geography`
  - `canonical_publications`
  - `mentions`
  - `outlets`
  - `stories`
  - `derived_insights`
  - `dataset_catalog`

### Minimal JSON shape
```json
{
  "generated_at_utc": "2026-01-01T00:00:00Z",
  "description": "Build metadata for this dataset.",
  "metrics": {},
  "reconciliation_counts": {},
  "citation_series": {},
  "donut_series": {},
  "citation_geography": {},
  "altmetric_geography": {},
  "canonical_publications": [],
  "mentions": [],
  "outlets": [],
  "stories": [],
  "derived_insights": {},
  "dataset_catalog": []
}
```

## Data contract: reconciliation payload
- File: `data/impact/impact_reconciliation.json`
- Required top-level keys:
  - `generated_at_utc`
  - `summary`
  - `scholar_unmatched`
  - `scholar_ignored_non_research`
  - `altmetric_unmatched`
  - `altmetric_alias_matched`
  - `tracked_doi_count`
  - `tracked_dois`

### Minimal JSON shape
```json
{
  "generated_at_utc": "2026-01-01T00:00:00Z",
  "summary": {},
  "scholar_unmatched": [],
  "scholar_ignored_non_research": [],
  "altmetric_unmatched": [],
  "altmetric_alias_matched": [],
  "tracked_doi_count": 0,
  "tracked_dois": []
}
```

## Update workflows
### Deploy-time generation
- Workflow file: `.github/workflows/deploy_site.yml`
- Required behavior: run `scripts/build-impact-dashboard-data.py` before `jekyll build`.
- Verify committed reach files before Jekyll. Use the filtered mentions to select raw CSVs for the Pages overlay and rebuild reach outputs in `_site` with `--snapshot-dir` after Jekyll.

### Local preview generation
- Script: `scripts/local_preview.command`
- Default behavior: skips impact data regeneration for faster UI/content-only iteration.
- Data-refresh behavior: run with `--with-data` to execute `scripts/build-impact-dashboard-data.py` before local `jekyll build`.
- Required behavior: use committed reach datasets (do not run API-backed reach refresh).

### Reach refresh generation
- Workflow file: `.github/workflows/refresh_impact_reach_data.yml`
- On scheduled and manual runs, generate fresh dashboard exports in a temporary directory and pass the eligible news mentions to `scripts/build-impact-reach-data.py`.
- Required behavior: apply conservative lookup controls (`--historical-window-days`, `--historical-max-date-lookups`, `--historical-date-api-delay-ms`).
- Required behavior: commit only `data/impact/reach/*` outputs when they changed.

### Upstream source refreshes
- Scholar refresh workflow: `.github/workflows/fetch_scholar_data.yml` updates `_data/scholar_metrics.json`.
- Scholar dependencies: Python 3.12 with `scholarly==1.7.11`, `httpx[socks]==0.23.0`, and `bibtexparser==1.4.4`. Keep the BibTeX parser on the tested v1 release while scholarly imports `bibtexparser.bibdatabase`; v2 removes that module and fails before fetching data.
- Validate Scholar dependency changes with `python -m pip check` and `python -c "from scholarly import scholarly, ProxyGenerator"` after installing the workflow dependencies.
- Citation geography refresh: `scripts/analysis/citation_map_parser.R` parses `_data/map.txt` to `_data/map_data.json` when run from the repository root.
- Altmetric refresh: add/update CSV exports under `data/altmetric/raw/`.

## Operational checklist
- Builder exits successfully.
- `data/impact/impact_dashboard.json` and `data/impact/impact_reconciliation.json` parse as valid JSON.
- `dataset_catalog` paths correspond to files present under `data/impact/exports/`.
- `data/impact/reach/reach_metadata.json` reports non-zero ranked domains when network or cache is available.
- `/impact/` loads charts/tables without console errors.
- Deploy and local preview paths avoid live API refresh for reach data.
- Reach refresh workflow updates committed reach outputs on controlled cadence.

## Runbook notes
- If upstream source formats change, update parser/normalization logic in `scripts/build-impact-dashboard-data.py` before regenerating outputs.
- If scholar/map refresh jobs fail, preserve prior valid upstream input files and rerun generation once inputs are healthy.

The publication registry also matches preprint_doi. A declared earlier DOI follows its canonical record’s eligibility and groups with it even after a title change. Preserve the original mention DOI. Recognize 10.1101, 10.64898 and 10.7287/peerj.preprints. as preprint prefixes. The input exports remain manually supplied.
