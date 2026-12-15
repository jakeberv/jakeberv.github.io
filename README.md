# Jake Berv Website Repository

This repository powers [jakeberv.com](https://jakeberv.com), a Jekyll-based academic website for Jacob S. Berv.

## Repository Structure

Core site content and configuration:

- `_pages/` primary site pages
- `_publications/` publication records (collection items)
- `_news/` news entries (collection items)
- `_research/` research section entries (collection items)
- `_data/` structured data sources used by pages
- `data/career_geo/` generated JSON consumed by the Background page career footprint map
- `data/talkmap/` generated speaking-location JSON consumed by the Talk map page
- `files/` downloadable PDFs and other hosted files
- `images/` site images and media assets
- `agents/` bot-oriented specs, templates, and checklists

## Normal Workflow

This repository is primarily maintained with the following workflow:

1. Edit site files locally (commonly from RStudio).
2. Push changes to `master`.
3. GitHub Actions validates pull requests. Pushes to `master` and manual dispatches on `master` build and deploy GitHub Pages.
4. Career footprint and talk-map data are regenerated from `_news` geo front matter during build.

No special branching workflow is required unless explicitly chosen for a task.

## Automatic publishing

Successful Scholar and impact reach refreshes on `master` trigger a deployment check. The same check runs daily at 06:37 UTC to pick up dated entries and recover missed updates. It compares the current revision and eligible routes with the digest at `/deployment-version.txt`. A match skips the build. A missing or unreachable digest triggers a normal validated build. To force a rebuild, run **Build and Deploy Site** manually on `master`.

Add news and publication Markdown files with a `YYYY-MM-DD` front matter date. The build includes entries from midnight in the site's time zone (America/Chicago), on the next successful deployment. Use `published: false` to withhold an entry or `search: false` to omit its page from search. Use `search_type` to override a news or publication category with News, Publications, Research, Software, Talks, Teaching, or Pages. Keep publication permalinks stable. No count or manifest edits are needed for these collections.

To check publication visibility in the impact dashboard, run `npm ci` and then `./scripts/local_preview.command --with-data --full-build`. Fast preview reuses saved data. The impact builder uses the same publication dates and YAML flags as the site. Profile-wide Scholar totals remain unchanged. Withholding a page does not make its source files private.

## Local Development (Optional)

Runtime contract:

- Ruby `3.3.4`, matching the published GitHub Pages runtime (`.ruby-version`)
- Bundler `2.5.18`, matching `Gemfile.lock`
- Node.js `24`, matching the deployment workflow (`.node-version`)
- npm `11`, used with the committed `package-lock.json`
- Python `3.10` or newer when serving locally or running the content generators; no exact Python patch version is pinned

The preview launcher prefers Homebrew Ruby 3.3 with Bundler `2.5.18`, then a PATH-provided Bundler at that version. If the pinned executable is unavailable or broken, it may use the same candidate's default Bundler only after `bundle check` confirms that the locked dependencies are satisfied; the launcher prints a warning when it does so and never installs or repairs global gems.

Run `npm ci` once after checkout or a lockfile change. The preview and CI use the same YAML parser for dates and routes.

1. Run local preview (build + serve):
   - `./scripts/local_preview.command`
2. Open:
   - `http://127.0.0.1:4001/`
3. Stop preview:
   - `Ctrl+C`

Optional:
- Build only (no server): `./scripts/local_preview.command --build-only`
- Force clean full rebuild (skip incremental): `./scripts/local_preview.command --full-build`
- Run geo/talk-map/impact data regeneration + validation: `./scripts/local_preview.command --with-data`
- Skip geo/talk-map/impact data regeneration explicitly: `./scripts/local_preview.command --skip-data`
- Preview a supported palette without editing `_config.yml`: `./scripts/local_preview.command --theme air`
- Build and preview the production search interface once: `./scripts/local_preview.command --with-search`
- Custom port: `./scripts/local_preview.command --port 4010`
- Always run full data + full build path: `./scripts/local_preview_fullbuild.command`

By default, local preview skips geo/impact data regeneration and uses Jekyll incremental builds for faster iteration. If incremental fails, the script automatically retries once with a full rebuild.

### Containerized development (optional)

Docker is optional developer tooling. Native preview and GitHub Pages deployment are unchanged. The Compose service runs as the non-root `vscode` user with Ruby `3.3.4`, Bundler `2.5.18`, Node `24`, and npm `11`; the repository is bind-mounted while the named `bundle` and `node_modules` volumes isolate container dependencies from the host. Those two cache paths remain recursively writable after Dev Container UID/GID remapping, without making the repository world-writable. Bootstrap runs Bundler in frozen mode so it cannot rewrite the host lockfile, then fingerprints `package.json`, `package-lock.json`, and the installed npm file/symlink tree; a mismatch or failed dependency check runs `npm ci`. Git enforces LF endings for executable `.command` files so Windows checkouts remain Linux-container compatible. The existing preview wrapper reuses `_config.dev.yml`.

To start the portable preview:

1. Run `docker compose up --build`.
2. Open `http://127.0.0.1:4001/`.
3. Stop the foreground Compose process with `Ctrl+C`.
4. Remove the stopped service and network with `docker compose down`.

Compose defaults the container user to UID/GID `1000`. On a Linux host using different positive IDs, preserve bind-mount ownership with `USER_UID="$(id -u)" USER_GID="$(id -g)" docker compose up --build`. Root or nonnumeric IDs are rejected; occupied positive IDs retain the `vscode` account. The published preview port is bound to `127.0.0.1` rather than exposed to the local network.

To explicitly reset the dependency volumes, run `docker compose down --volumes`. This removes the isolated Bundler and `node_modules` caches, so the next startup must bootstrap those dependencies again.

For VS Code, use **Dev Containers: Reopen in Container**. The Dev Container attaches to the Compose service and runs `./scripts/container_bootstrap.command` as its post-create step. Its `overrideCommand: true` setting prevents the Compose preview command from racing that bootstrap, and its local Compose override disables the preview-only health check until the preview is started manually. Start it with the normal wrapper, for example `./scripts/local_preview.command --full-build --skip-data --port 4001`.

The Docker-independent contract check is `npm run check:container`. The Docker-required end-to-end validation is `npm run test:container`, which builds and exercises the container.

The portable environment remains infrastructure-only. Protected surfaces include content, navigation, public data and routes, rendered `/cv/` and its PDF behavior, images, fonts, generated assets, JavaScript bundles, and Gem files. Phase 9 modernizes action versions and pull-request validation without changing scheduled data commands or outputs. Optional AcademicPages v0.9 capabilities remain inactive. Any future JSON CV infrastructure must coexist with the unchanged PDF-based `/cv/` and cannot activate or replace it without approval.

## Content Authoring Tools

Phase 8 provides dependency-free, validation-first Python generators for future publication and optional talk collection records. Existing publications and the visible YAML-backed talks page are not generated or changed.

- `python3 markdown_generator/publications.py check INPUT.csv` validates publication metadata and both canonical taxonomies without persistent output.
- `python3 markdown_generator/publications.py generate INPUT.csv --output-dir DIR` writes reviewed publication Markdown to an explicit staging directory.
- `python3 markdown_generator/talks.py check INPUT.tsv` validates optional `_talks` collection metadata.
- `python3 markdown_generator/talks.py generate INPUT.tsv --output-dir DIR` writes optional talk collection documents without touching `_data/talks.yml`.
- Add `--overwrite` only to replace colliding target filenames; unrelated files are never removed.
- Run `npm run check:generators` for the complete CLI and safety contract.

Inputs may be UTF-8 CSV or TSV with headers in any order. Pipe-delimited fields represent publication tags, authors, student authors, method families, and method tags. Full schemas and exit-code behavior are documented in `markdown_generator/readme.md`.

The read-only [Audit Publications workflow](.github/workflows/audit_publications.yaml) checks public records and external links on the first of each month at 13:23 UTC. In GitHub Actions, open **Audit Publications** to read the job summary or select **Run workflow** for an on-demand check. The audit runs independently of Pages.

Run `npm run audit:publications` locally to compare records with Crossref and DataCite. Use `npm run --silent audit:publications -- --maintenance --summary` for the same report as GitHub Actions. See the [publication metadata guide](agents/PUBLICATIONS_SPEC_TEMPLATE.md#optional-crossref-audit) for single-DOI checks and detailed JSON.

Publication lists and detail pages share annotated bylines and resource links. Jekyll generates the citation and a downloadable BibTeX entry from the same metadata. Imported slides_url and bibtex_url map to slidesurl and bibtexurl. Supplied BibTeX links override generation.

The generator directory is development-only and excluded from `_site`, including its historical notebooks, spreadsheet, sample inputs, and BibTeX script. The artifact checks reject unexpected HTML routes and internal documentation.

## JavaScript Assets

The shared browser bundle follows the AcademicPages v0.9 asset model with local reproducibility hardening:

- `npm ci` installs the exact Node 24/npm 11 dependency graph.
- `npm run build:js` builds the committed `assets/js/main.min.js` module.
- `npm run check:generators` verifies the safe content-authoring CLI contract.
- `npm run check:academicons` verifies the Academicons version, font inventory, delivery order, and academic glyph contract.
- `npm run check:assets` verifies rendered local links, active resources, CSS URLs, manifest icons, and exact path casing.
- `npm run check:comments` verifies the supported provider allowlist, activation guards, HTTPS loaders, canonical URLs, and centralized dispatch.
- `npm run check:comments:built` verifies that the default production site emits no comment UI or provider requests.
- `npm run check:icons` verifies the Font Awesome version, assets, delivery, markup, and icon-name contract.
- `npm run check:integrations` verifies analytics dispatch, author-profile hooks, X presentation, and modern sharing.
- `npm run check:integrations:built` verifies analytics, sharing, publication metadata and local publication PDFs in the rendered production site.
- `npm run check:js` verifies the committed bundle without rewriting it.
- `npm run check:scientific` verifies the opt-in MathJax, Mermaid, and Plotly runtime contract.
- `npm run check:search` verifies the Pagefind dependency, indexing markers, metadata, exclusions, modal, theme, preview, and workflow contracts.
- `npm run check:search:built` verifies the generated index against the expected pages, types, and document count.
- `npm run check:site-artifact` checks production routes and rejects repository-only sources from `_site`. It also uses Python 3’s standard library to check local links, fragments, topic membership, redirects, the sitemap and all three Atom feeds against the same release date. No network access is needed.
- `npm run watch:js` rebuilds when the three shared JavaScript sources change.
- `npm run check:themes` verifies the palette, token, markup, and runtime contract.
- `npm run check:talkmap` verifies deterministic talk-map generation and its page-scoped runtime.
- After deployment, run `GITHUB_SHA="$(git rev-parse HEAD)" node scripts/deployment-state.mjs --verify` from the deployed checkout. This optional network check verifies the live version, core pages, feeds, sitemap, bifrost documentation and recent releases.
- `npm run test:themes` builds all six palettes and requires the same source-derived routes and artifact boundary.
- `npm test` runs the asset, content-generator, theme, executable browser-state, and Docker-independent container-contract tests plus bundle verification.

The deterministic builder reads jQuery `3.7.1`, greedy navigation, optional scientific-content renderers, and the shared site interactions in a fixed order. The Talk map uses an independent page-scoped script and does not enlarge that bundle. GitHub Actions runs `npm ci`, `npm test`, the six-theme build matrix, the final Jekyll build, Pagefind generation, rendered-integration, disabled-comments, local-resource, and artifact validation for pull requests and production, so source, generated assets, integrations, palette support, and the expected routes cannot drift. Pull requests are read-only and never upload or deploy Pages.

Jekyll excludes internal agent/spec documents, lockfiles, notebooks, R/RDS/RStudio state, Python and command sources, `scripts/`, `markdown_generator/`, and root `*_artifacts` directories from `_site`. They are repository inputs, not deployable website assets. `fetch_scholar_metrics.py` remains tracked because the scheduled Scholar workflow runs it under Python 3.12, but it is explicitly excluded and the artifact contract verifies that it is absent from `_site`.

## Site Search

Search infrastructure uses Pagefind `1.5.2`. After Jekyll creates `_site`, GitHub Actions builds a static browser-side index under `_site/pagefind/`; those generated files are deployed but never committed. Search has no server, API key, hosted crawler, or query analytics. When the interface is enabled, a visitor's query remains in the browser and is matched against static index chunks.

Production keeps `search.index_enabled: true` and `search.ui_enabled: false`: Actions generates and validates the index in the background, while visitors receive no search icon, modal, or Pagefind browser assets. Setting `ui_enabled: true` exposes the masthead control, accessible modal, `Cmd/Ctrl+K` shortcut, and filters for `News`, `Publications`, `Research`, `Software`, `Talks`, `Teaching`, and `Pages`. The two manifests under `scripts/qa/expected-*-routes.txt` list fixed HTML paths and searchable `Type path` pairs. `scripts/site-routes.mjs` adds eligible news and publication routes and checks for collisions. Layouts mark meaningful content with `data-pagefind-body`; navigation, profiles, sharing controls, duplicate archive lists, and visualization controls are not indexed.

Both search flags are disabled in `_config.dev.yml`, so ordinary native, Docker, Dev Container, and theme-matrix previews do no indexing and emit no search UI. For a one-time local QA build, run `npm ci` and then `./scripts/local_preview.command --with-search`. The wrapper enables both flags through a temporary config file and runs `npm run build:search` after Jekyll without changing tracked configuration. Use `search: false` to opt out a page, or `search_title`, `search_description`, and `search_type` to customize its index metadata.

## Repository Hygiene

Local R session state, root RDS outputs, and the root `todo` file are ignored and must not be tracked. The manual Web of Science citation-map converter lives at `scripts/analysis/citation_map_parser.R`; historical citation-network prototypes are retained under `scripts/analysis/legacy/` rather than at repository root. The legacy Semantic Scholar analysis reads `SEMANTIC_SCHOLAR_API_KEY` from the environment and must never contain a committed credential. Run `npm run check:hygiene` to validate these boundaries.

## Comment Integrations

Comments are disabled by default because `comments.provider` is blank. Supported providers are `disqus`, `discourse`, `facebook`, and `custom`; Google+ and Staticman are not supported. Disqus requires a nonblank `comments.disqus.shortname`, Discourse requires a full HTTPS `comments.discourse.server`, and Facebook requires both `comments.facebook.appid` and an explicit `comments.facebook.sdk_version`. Provider scripts load only on comment-enabled pages with complete configuration, and the custom provider retains `_includes/comments-providers/custom.html` as its extension boundary.

Run `npm run check:comments` after changing provider configuration or includes. After a production build, run `npm run check:comments:built` to confirm the default artifact remains free of comment markup and third-party requests. Enabling comments later requires a separate privacy and moderation decision.

Local Bundler caches under `.bundle/`, root `vendor/bundle/` and `vendor/cache/`, root `local/`, and VS Code state under `.vscode/` are ignored. `Gemfile.lock`, `package-lock.json`, and tracked source such as `_sass/vendor/` remain part of the repository contract.

## Styling Architecture

The site uses the AcademicPages v0.9 Sass layering model while retaining its established default-light appearance:

- `_sass/_themes.scss` contains typography, breakpoints, grid settings, and shared brand colors.
- `_sass/theme/` contains paired light/dark partials for `default`, `air`, `sunrise`, `mint`, `dirt`, and `contrast`.
- `_sass/_themes.scss` emits 19 core properties plus semantic `--site-*`, `--viz-*`, and syntax roles.
- `_sass/include/` contains reusable Sass mixins and utilities.
- `_sass/layout/` contains the reset, base, navigation, scientific-content, talk-map, page, sidebar, and other structural partials.
- `_sass/_syntax.scss` remains the syntax-highlighting layer.
- `_sass/_custom.scss` loads last so existing page-specific overrides retain precedence.
- `assets/css/main.scss` is the Jekyll-rendered theme and customization entry point.
- `assets/css/fontawesome.scss` compiles the vendored AcademicPages v0.9 Font Awesome 6.7.2 core, solid, and brands layers into a separately cached stylesheet.
- `assets/webfonts/` contains only the solid and brands TTF/WOFF2 files consumed by that stylesheet.
- `assets/css/academicons.css` provides Academicons `1.9.4` separately, backed only by local WOFF and TTF files under `assets/fonts/`; the WOFF file is preloaded before the blocking stylesheet.

`_config.yml` keeps `site_theme: "default"` for deployment. Alternate palettes are build-time choices rather than a visitor-facing selector. Visitors start in light mode and can explicitly toggle dark mode; `localStorage.theme` persists `light` or `dark`, and `site:themechange` notifies custom visualizations. Site markup uses `fa-solid` and `fa-brands`; regular icons and v4 compatibility fonts are intentionally not shipped. JSON CV support and runtime palette selection remain deferred.

Validate the complete styling path with:

- `./scripts/local_preview.command --build-only --full-build --skip-data`
- `npm run check:academicons`
- `npm run check:icons`
- `npm run check:scientific`
- `npm run check:themes`
- `npm run test:themes`

## Identity, Sharing, and Analytics

The author profile supports the AcademicPages v0.9 academic identity fields without activating accounts by default. `academia`, `arxiv`, `inspire-hep`, `mastodon`, `medium`, `scopus`, `semantic`, `ssrn`, `telegram`, and `zotero` are complete profile URLs. `artstation`, `bluesky`, `goodreads`, `kaggle`, `twitter`, and `zhihu` are service handles. The existing `twitter` key remains for Twitter Card compatibility, while visible profile/footer links use X.

Pages with sharing enabled expose Bluesky, Facebook, LinkedIn, Mastodon, and X actions. Each action receives an independently encoded canonical page URL and title. Brand colors remain literal while button layout and contrast continue to use the shared light/dark theme architecture.

Analytics uses an ordered `analytics.providers` list. The deployed list contains `goatcounter` followed by `google-analytics-4`, and the configured `G-...` measurement ID activates both providers in production. GoatCounter remains enabled, while this site does not use Google Analytics for advertising or remarketing. A legacy scalar `analytics.provider` remains supported when the list is absent; setting it to `false` disables analytics globally for local preview, while `page.analytics: false` disables all providers for one page. Review the [privacy policy](/terms/) when changing analytics configuration.

Validate these contracts with `npm run check:integrations`; after a production build, run `npm run check:integrations:built`.

## Scientific Content

Scientific rendering is opt-in so ordinary pages do not request large scientific libraries.

- Add `mathjax: true` to a page's front matter to load MathJax `4.0.0`.
- Use fenced `mermaid` blocks for Mermaid `11.15.0` diagrams.
- Use fenced `plotly` blocks containing JSON with a required `data` array and optional `layout` and `config` objects for Plotly `3.6.0`.
- Mermaid and Plotly renderers use the active `--site-*` and `--viz-*` theme tokens and re-render after `site:themechange`.
- CDN failures preserve the readable source block and add an accessible status message instead of leaving a blank figure.

No Mermaid or Plotly npm package is installed; the pinned runtimes load from CDN only when matching fenced blocks exist.

## UI Experiment Note (Sidebar Rail)

Documented for future iteration; not enabled in current site CSS.

Goal: color the entire fixed left rail on desktop while keeping the top masthead white.

Approach that worked in preview:

```css
@media (min-width: 57.8125em) {
  body {
    --left-rail-w: calc(50vw - 294.5px);
    background-image: linear-gradient(
      to right,
      #eef3f8 0,
      #eef3f8 var(--left-rail-w),
      transparent var(--left-rail-w),
      transparent 100%
    );
    background-repeat: no-repeat;
    background-attachment: fixed;
  }

  .sidebar {
    background-color: #eef3f8;
  }
}

@media (min-width: 80em) {
  body {
    --left-rail-w: calc(50vw - 411px);
  }
}
```

This lets the color rail continue under the fixed white masthead while aligning the rail boundary with the start of page content.

## Career Footprint Data Pipeline

The Background page map reads generated data at:

- `data/career_geo/career_footprint.json`

That file is produced from `_news/*.md` geo front matter by:

- `scripts/build-career-geo-data.mjs`

Validation runs with:

- `scripts/qa/validate-news-geo.mjs`

Runtime map dependencies:

- D3 + TopoJSON from pinned CDN URLs
- World basemap topology from CDN (with fallback URL)

## Talk Map Data Pipeline

The Talk map at `/talkmap.html` reads generated data at `data/talkmap/talk_events.json`. The existing news-geo builder selects nonfuture records tagged `conference_talk`, `invited_talk`, `guest_lecture`, `keynote`, `workshop_led`, or `outreach`, excludes the duplicate award-only entry, and uses committed coordinates without network geocoding.

The page loads D3 `7.9.0`, TopoJSON Client `3.1.0`, and World Atlas `2.0.2` from pinned CDN URLs. Its page-scoped runtime groups coincident locations, preserves filters across `site:themechange`, and leaves an accessible event list available if map rendering fails. `/talkmap/map.html` remains a compatibility redirect. Validate this path with `npm run check:talkmap` and, after building, `npm run check:assets`.

## Impact Reach Data Pipeline

Reach-proxy data for impact news outlets is generated at:

- `data/impact/reach/outlet_reach.json`
- `data/impact/reach/outlet_reach.csv`
- `data/impact/reach/reach_metadata.json`

Builder:

- `scripts/build-impact-reach-data.py`

Default invocation:

- `python3 scripts/build-impact-reach-data.py --repo-root "$ROOT_DIR" --out-dir "$ROOT_DIR/data/impact/reach"`

Source notes:

- Uses `data/impact/exports/news_mentions_clean.json` (or CSV fallback) as outlet-domain input. Regenerate it with `python3 scripts/build-impact-dashboard-data.py` before a manual refresh. The scheduled workflow generates fresh inputs in temporary storage.
- Pages builds and full data previews reapply saved ranks to eligible mentions without contacting Tranco. Rankings for new domains or periods may be missing until the next reach refresh.
- Uses Tranco top-domain ranking as a free reach proxy (with local cache fallback under `data/impact/reach/.cache/`).

## LLM/Bot Collaboration

Repository-level bot operating policy:

- [AGENTS.md](AGENTS.md)

Spec and template index for bot-assisted work:

- [agents/INDEX.md](agents/INDEX.md)

## Attribution

This site is based on the `academicpages` template ecosystem and the `Minimal Mistakes` Jekyll theme.

- Academic Pages: [https://academicpages.github.io/](https://academicpages.github.io/)
- Minimal Mistakes: [https://mmistakes.github.io/minimal-mistakes/](https://mmistakes.github.io/minimal-mistakes/)

License details are available in [LICENSE](LICENSE).
